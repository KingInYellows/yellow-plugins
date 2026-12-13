#!/usr/bin/env node
'use strict';

// PostToolUse check for this marketplace's authoring checkout.
// Best-effort only: node:fs has no openat(2), so this assumes a trusted, stable checkout.
const { isUtf8 } = require('node:buffer');
const fs = require('node:fs');
const path = require('node:path');
const ALLOW = { continue: true };
const MAX_EVENT_BYTES = 256 * 1024;
// A full 82 KB command exceeded the per-edit budget. Larger documents keep
// the normal full-repository validator as their only check.
const MAX_DOCUMENT_BYTES = 16 * 1024;
const MAX_SESSIONS = 1024;

function isPluginMarkdown(rel) {
  const parts = rel.split('/');
  // Match the validator's walker, including ordinary hidden references.
  return (
    parts[0] === 'plugins' &&
    parts.length >= 3 &&
    rel.endsWith('.md') &&
    parts.every(
      (part) =>
        /^[a-zA-Z0-9_.][a-zA-Z0-9_.-]*$/.test(part) &&
        part !== '.' &&
        part !== '..' &&
        !part.startsWith('.git') &&
        part !== 'node_modules'
    )
  );
}

function isValidPathInputs(project, cwd, input) {
  if (!project || !path.isAbsolute(project)) return false;
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) return false;
  if (input.split(path.sep).includes('..')) return false;
  return !cwd.split(path.sep).includes('..');
}

function hasRealAncestors(root, rel) {
  const parts = rel.split('/');
  let current = root;
  for (let i = 0; i < parts.length - 1; i++) {
    current = path.join(current, parts[i]);
    const stat = fs.lstatSync(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
  }
  return true;
}

// The host sends absolute file paths for normal Edit and Write events.
// Accept the configured checkout's own spelling (including a checkout-root
// symlink) and validate every intermediate directory before opening anything.
function editedFile(cwd, input) {
  const project = process.env.CLAUDE_PROJECT_DIR;
  if (!isValidPathInputs(project, cwd, input)) return null;
  const root = fs.realpathSync(project);
  const full = path.resolve(cwd, input);
  for (const spelling of new Set([path.resolve(project), root])) {
    const rel = path.relative(spelling, full).split(path.sep).join('/');
    if (!isPluginMarkdown(rel)) continue;
    if (!hasRealAncestors(root, rel)) continue;
    const target = path.join(root, rel);
    if (fs.realpathSync(target) !== target) continue;
    // Skip shared and special files before opening or loading the validator.
    const preStat = fs.lstatSync(target, { bigint: true });
    if (!preStat.isFile() || preStat.nlink !== 1n) return null;
    return { rel, target, preStat };
  }
  return null;
}

function sameVersion(a, b) {
  return (
    a.nlink === 1n &&
    b.nlink === 1n &&
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.ctimeNs === b.ctimeNs &&
    a.mtimeNs === b.mtimeNs
  );
}

async function readStdinJson() {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > MAX_EVENT_BYTES) return null;
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  return isUtf8(buffer) ? JSON.parse(buffer.toString('utf8')) : null;
}

function isSupportedEvent(event) {
  if (event?.hook_event_name !== 'PostToolUse') return false;
  if (!['Edit', 'Write', 'MultiEdit'].includes(event.tool_name)) return false;
  if (
    typeof event.session_id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(event.session_id)
  )
    return false;
  const input = event.tool_input?.file_path;
  return typeof input === 'string' && input.endsWith('.md');
}

function readCheckedFile({ target, preStat }) {
  const fd = fs.openSync(
    target,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  );
  try {
    const version = fs.fstatSync(fd, { bigint: true });
    if (!version.isFile() || version.size > MAX_DOCUMENT_BYTES) return null;
    if (!sameVersion(preStat, version) || fs.realpathSync(target) !== target)
      return null;
    const buffer = Buffer.alloc(Number(version.size));
    if (fs.readSync(fd, buffer, 0, buffer.length, 0) !== buffer.length)
      return null;
    // Lossy decoding could otherwise match an edit containing a literal U+FFFD.
    if (!isUtf8(buffer)) return null;
    return { content: buffer.toString('utf8'), version };
  } finally {
    fs.closeSync(fd);
  }
}

function originalContent(event) {
  const response = event.tool_response;
  if (response?.filePath !== event.tool_input.file_path) return null;
  if (response.userModified) return null;
  const before = response.originalFile;
  if (event.tool_name === 'Write' && response.type === 'create') {
    return before === null ? '' : null;
  }
  if (
    typeof before !== 'string' ||
    Buffer.byteLength(before) > MAX_DOCUMENT_BYTES
  ) {
    return null;
  }
  return before;
}

function writeChange(input, response, before) {
  if (!['create', 'update'].includes(response.type)) return null;
  if ('content' in response && response.content !== input.content) return null;
  return [{ old_string: before, new_string: input.content }];
}

function multipleChanges(input, response) {
  if (!Array.isArray(input.edits) || !input.edits.length) return null;
  if (
    'edits' in response &&
    !require('node:util').isDeepStrictEqual(response.edits, input.edits)
  )
    return null;
  return input.edits;
}

function changesFor(event, before) {
  const input = event.tool_input;
  const response = event.tool_response;
  if (event.tool_name === 'MultiEdit') return multipleChanges(input, response);
  if (event.tool_name === 'Write') return writeChange(input, response, before);
  // Claude returns the actual replacements. A user-modified or
  // contradictory payload cannot prove which version this hook saw.
  if (
    response.oldString !== input.old_string ||
    response.newString !== input.new_string ||
    response.replaceAll !== (input.replace_all ?? false)
  )
    return null;
  return [input];
}

function originalLines(text) {
  const lines = new Uint16Array(text.length);
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    lines[i] = line;
    if (text[i] === '\n') line++;
  }
  return lines;
}

// Keep the common ends of a replacement only where the correspondence
// is unambiguous. Replacing X with XX alone cannot identify the old X.
function retainedEnds(oldText, newText) {
  const limit = Math.min(oldText.length, newText.length);
  let left = 0;
  let right = 0;
  while (left < limit && oldText[left] === newText[left]) left++;
  while (right < limit && oldText.at(-1 - right) === newText.at(-1 - right))
    right++;
  const overlap = Math.max(0, left + right - limit);
  return [left - overlap, right - overlap];
}

// Preserve original line numbers for copied text, including the unchanged
// pieces between replace_all matches. Zero denotes new or uncertain text.
function copiedLines(lines, parts, oldText, newText, length) {
  const next = new Uint16Array(length);
  const [prefix, suffix] = retainedEnds(oldText, newText);
  let from = 0;
  let to = 0;
  for (const part of parts) {
    const start = from ? suffix : 0;
    const end = from + part.length + prefix;
    next.set(lines.subarray(from - start, end), to - start);
    from += part.length + oldText.length;
    to += part.length + newText.length;
  }
  return next;
}

function isReplacement(oldText, newText, all) {
  return (
    typeof oldText === 'string' &&
    oldText.length > 0 &&
    typeof newText === 'string' &&
    typeof all === 'boolean'
  );
}

function matchesEdit(text, oldText, all) {
  const first = text.indexOf(oldText);
  return first >= 0 && (all || text.indexOf(oldText, first + 1) < 0);
}

function applyChange(state, change) {
  const {
    old_string: oldText,
    new_string: newText,
    replace_all: all = false,
  } = change ?? {};
  if (!isReplacement(oldText, newText, all)) return null;
  if (!matchesEdit(state.text, oldText, all)) return null;
  const parts = state.text.split(oldText);
  const length =
    state.text.length + (parts.length - 1) * (newText.length - oldText.length);
  if (length > MAX_DOCUMENT_BYTES) return null;
  // Literal replacement avoids interpreting dollar sequences in shell text.
  const text = parts.join(newText);
  if (Buffer.byteLength(text) > MAX_DOCUMENT_BYTES) return null;
  return {
    text,
    lines: copiedLines(state.lines, parts, oldText, newText, length),
  };
}

function replayChanges(before, changes) {
  let state = { text: before, lines: originalLines(before) };
  let remaining = MAX_EVENT_BYTES;
  for (const change of changes) {
    // Bound the aggregate work of sequential edits as well as each result.
    remaining -= Buffer.byteLength(state.text);
    if (remaining < 0) return null;
    state = applyChange(state, change);
    if (!state) return null;
  }
  return state;
}

function matchedLines(event, before, content) {
  const changes = changesFor(event, before);
  if (!changes) return null;
  if (!before && event.tool_name === 'Write') {
    return changes[0].new_string === content ? new Uint16Array(0) : null;
  }
  const state = replayChanges(before, changes);
  return state?.text === content ? state.lines : null;
}

// Scan each fence as a unit so a continuation keeps its quote state.
// Whitespace before a compact comment preserves the validator's offsets.
function trimFindingComments(content, findings) {
  const wanted = new Set(
    findings.filter((f) => f.text.includes('#')).map((f) => f.line)
  );
  if (!wanted.size) return;
  const { extractRawFencedBlocks } = require('../lib/markdown-fences');
  const { maskShell } = require('../validate-shell-compat');
  const lines = content.split('\n');
  for (const { body, bodyStartLine } of extractRawFencedBlocks(content)) {
    const prepared = body.replace(/\\[\\ \t;&|)]|[;&|)]#/g, (pair) =>
      pair[0] === '\\' ? '\\_' : ' #'
    );
    let start = 0;
    let line = bodyStartLine;
    maskShell(prepared, (offset) => {
      while (start < offset) {
        const next = body.indexOf('\n', start);
        if (next < 0 || next >= offset) break;
        start = next + 1;
        line++;
      }
      if (!wanted.has(line)) return;
      const end = body.indexOf('\n', offset);
      const suffix = body.slice(offset, end < 0 ? undefined : end);
      const raw = lines[line - 1].replace(/\r$/, '');
      if (raw.endsWith(suffix))
        lines[line - 1] = raw.slice(0, -suffix.length).trimEnd();
    });
  }
  return lines.join('\n');
}

function eligibleViolations(content, rel) {
  // SHC-008 requires a full plugin inventory. The CI validator also checks
  // cross-file SHC-001 handoffs; a single-file check can only see local ones.
  const { lintMarkdown, applyAllowlist } = require('../validate-shell-compat');
  const config = require('../shell-compat-config.json');
  const options = {
    shellFiles: [],
    tier3: new Set(),
    tier4: new Set(),
    aliasGuarded: config.aliasGuardedCommands,
  };
  let findings = lintMarkdown(content, rel, options);
  // An example inside a trailing comment can itself look like another
  // violation. Recheck the code once instead of just changing the map key.
  const code = trimFindingComments(content, findings);
  if (code !== undefined) findings = lintMarkdown(code, rel, options);
  const candidates = findings.filter((f) => f.rule !== 'SHC-008');
  return applyAllowlist(candidates, config.allowlist || {}).violations;
}

function priorFindings(before, rel) {
  const prior = new Map();
  for (const { rule, text, detail, line } of eligibleViolations(before, rel)) {
    // A single command can have several redirects, even to the same
    // destination. Preserve counts without copying its text per finding.
    const id = rule + '\0' + detail;
    if (!prior.has(id)) prior.set(id, new Map());
    const byText = prior.get(id);
    if (!byText.has(text)) byText.set(text, new Map());
    const counts = byText.get(text);
    counts.set(line, (counts.get(line) || 0) + 1);
  }
  return ({ rule, text, detail }) => prior.get(rule + '\0' + detail)?.get(text);
}

function takeOccurrence(counts, line) {
  const count = counts?.get(line);
  if (!count) return false;
  if (count === 1) counts.delete(line);
  else counts.set(line, count - 1);
  return true;
}

function firstNewViolation(content, before, rel, lines) {
  const current = eligibleViolations(content, rel);
  if (!current.length || !before) return current[0] || null;
  const priorLine = [0];
  let offset = 0;
  for (const line of content.split('\n')) {
    priorLine.push(lines[offset + line.length - line.trimStart().length]);
    offset += line.length + 1;
  }
  const counts = priorFindings(before, rel);
  // Match every retained occurrence before considering any insertion.
  // An unmatched prior copy makes an identical new occurrence ambiguous.
  const added = current.filter(
    (item) => !takeOccurrence(counts(item), priorLine[item.line])
  );
  return added.find((item) => !counts(item)?.size) || null;
}

function ownedDirectory(dir, uid, forbiddenMode) {
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  return (
    stat?.isDirectory() &&
    stat.uid === uid &&
    (stat.mode & forbiddenMode) === 0 &&
    fs.realpathSync(dir) === dir
  );
}

function ensureCache(dir, uid, forbiddenMode) {
  try {
    fs.mkdirSync(dir, { mode: 0o700 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  return ownedDirectory(dir, uid, forbiddenMode);
}

function overlapsProject(dir, root) {
  return (
    dir === root ||
    dir.startsWith(path.join(root, path.sep)) ||
    root.startsWith(path.join(dir, path.sep))
  );
}

// Never resolve state from the edit, project, HOME or a cache override.
// The OS account owns each directory. A link or a writable parent disables
// suggestions rather than lending another process control of the budget.
function sessionDirectory(checkDirectory) {
  const { homedir, uid } = require('node:os').userInfo();
  if (uid < 0 || !path.isAbsolute(homedir)) return null;
  const root = fs.realpathSync(process.env.CLAUDE_PROJECT_DIR);
  const cache = path.join(homedir, '.cache');
  const dir = path.join(cache, 'yellow-plugins-fenced-shell');
  if (
    overlapsProject(dir, root) ||
    !ownedDirectory(homedir, uid, 0o022) ||
    !checkDirectory(cache, uid, 0o022) ||
    !checkDirectory(dir, uid, 0o077)
  ) {
    return null;
  }
  return dir;
}

function withinLimit(dir, limit) {
  const entries = fs.opendirSync(dir);
  try {
    for (let count = 0; entries.readSync(); count += 1)
      if (count >= limit) return false;
    return true;
  } finally {
    entries.closeSync();
  }
}

function cacheFull() {
  process.stderr.write(
    'Fenced-shell suggestion skipped. Session cache full. See scripts/eval/prompt-hooks/README.md for cleanup.\n'
  );
  return false;
}

function sessionMarker(dir, session) {
  const key = require('node:crypto')
    .createHash('sha256')
    .update(session)
    .digest('hex');
  return path.join(dir, key);
}

// Only an existing marker can short-circuit the edit. Do not create any
// state here. A miss still needs a fresh ownership check and atomic claim.
function alreadySpent(session) {
  const dir = sessionDirectory(ownedDirectory);
  return (
    dir && fs.lstatSync(sessionMarker(dir, session), { throwIfNoEntry: false })
  );
}

function claimCorrection(session, current) {
  const dir = sessionDirectory(ensureCache);
  if (!dir) {
    process.stderr.write(
      'Fenced-shell suggestion skipped. Unsafe session cache.\n'
    );
    return false;
  }
  const marker = sessionMarker(dir, session);
  if (fs.lstatSync(marker, { throwIfNoEntry: false })) return false;
  if (!withinLimit(dir, MAX_SESSIONS - 1)) return cacheFull();
  // Exclusive creation claims a session even with simultaneous edits.
  // No global lock can strand other sessions after an interruption.
  try {
    fs.closeSync(fs.openSync(marker, 'wx', 0o600));
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  }
  // Distinct sessions can race for the last slot. Roll back only our
  // unspent claim, never a marker that could belong to a resumed session.
  // An interruption before this check can leave excess entries. Treat
  // them as spent until the owner retires the corresponding sessions.
  if (!withinLimit(dir, MAX_SESSIONS)) {
    fs.unlinkSync(marker);
    return cacheFull();
  }
  let valid = false;
  try {
    valid = current();
    return valid;
  } finally {
    if (!valid) fs.unlinkSync(marker);
  }
}

function stillCurrent(target, version) {
  return (
    fs.realpathSync(target) === target &&
    sameVersion(version, fs.lstatSync(target, { bigint: true }))
  );
}

function currentViolation(entry, event) {
  const { isExcludedPluginPath } = require('../validate-shell-compat');
  if (isExcludedPluginPath(entry.rel)) return null;
  const before = originalContent(event);
  if (before === null) return null;
  const snapshot = readCheckedFile(entry);
  if (!snapshot || snapshot.content === before) return null;
  const lines = matchedLines(event, before, snapshot.content);
  if (!lines) return null;
  const first = firstNewViolation(snapshot.content, before, entry.rel, lines);
  return first && stillCurrent(entry.target, snapshot.version)
    ? { first, version: snapshot.version }
    : null;
}

async function inspect() {
  const event = await readStdinJson();
  if (!isSupportedEvent(event)) return ALLOW;
  const entry = editedFile(event.cwd, event.tool_input.file_path);
  if (!entry || alreadySpent(event.session_id)) return ALLOW;
  const result = currentViolation(entry, event);
  if (!result) return ALLOW;
  const { first, version } = result;
  const { RULES } = require('../validate-shell-compat');
  const prefix = `Fenced shell: ${first.rule} at line ${first.line}.`;
  const message = `${prefix} ${RULES[first.rule].hint}`;
  if (
    !claimCorrection(event.session_id, () =>
      stillCurrent(entry.target, version)
    )
  )
    return ALLOW;
  return {
    continue: true,
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: Buffer.byteLength(message) <= 512 ? message : prefix,
    },
  };
}

inspect()
  .catch((error) => {
    if (!['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) {
      process.stderr.write('Fenced-shell hook could not inspect this edit.\n');
    }
    return ALLOW;
  })
  .then((result) => {
    process.stdout.write(JSON.stringify(result) + '\n');
  });
