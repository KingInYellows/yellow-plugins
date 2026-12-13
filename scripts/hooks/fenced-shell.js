#!/usr/bin/env node
'use strict';

// PostToolUse check for this marketplace's authoring checkout.
// Best-effort only: node:fs has no openat(2), so this assumes a trusted, stable checkout.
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
    if (fs.realpathSync(target) === target) return { rel, target };
  }
  return null;
}

function sameVersion(a, b) {
  return (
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
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function isSupportedEvent(event) {
  if (event?.hook_event_name !== 'PostToolUse') return false;
  if (!['Edit', 'Write', 'MultiEdit'].includes(event.tool_name)) return false;
  const input = event.tool_input?.file_path;
  return typeof input === 'string' && input.endsWith('.md');
}

function writeContentMatches(event, content) {
  if (event.tool_name !== 'Write') return true;
  const payload = event.tool_input?.content;
  return typeof payload === 'string' && payload === content;
}

function readCheckedFile(target, event) {
  const preStat = fs.lstatSync(target, { bigint: true });
  if (!preStat.isFile()) return null;
  // Skip special files and keep the per-edit read bounded.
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
    const content = buffer.toString('utf8');
    if (!writeContentMatches(event, content)) return null;
    return { content, version };
  } finally {
    fs.closeSync(fd);
  }
}

function originalContent(event) {
  const response = event.tool_response;
  if (response?.filePath !== event.tool_input.file_path) return null;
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

function eligibleViolations(content, rel) {
  // SHC-008 requires a full plugin inventory. The CI validator also checks
  // cross-file SHC-001 handoffs; a single-file check can only see local ones.
  const { lintMarkdown, applyAllowlist } = require('../validate-shell-compat');
  const config = require('../shell-compat-config.json');
  const candidates = lintMarkdown(content, rel, {
    shellFiles: [],
    tier3: new Set(),
    tier4: new Set(),
    aliasGuarded: config.aliasGuardedCommands,
  }).filter((f) => f.rule !== 'SHC-008');
  return applyAllowlist(candidates, config.allowlist || {}).violations;
}

function firstNewViolation(content, before, rel) {
  const current = eligibleViolations(content, rel);
  if (!current.length || !before) return current[0] || null;
  // A prose insertion can shift every line below it. Compare rule and
  // trimmed offending line, consuming each prior occurrence at most once.
  // The text is used only in memory, never in a marker or hook response.
  const key = (finding) => finding.rule + '\0' + finding.text;
  const prior = new Map();
  for (const item of eligibleViolations(before, rel)) {
    const id = key(item);
    prior.set(id, (prior.get(id) || 0) + 1);
  }
  for (const item of current) {
    const id = key(item);
    if (!prior.get(id)) return item;
    prior.set(id, prior.get(id) - 1);
  }
  return null;
}

function ownedDirectory(dir, uid, forbiddenMode) {
  const stat = fs.lstatSync(dir);
  return (
    stat.isDirectory() &&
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
function sessionDirectory() {
  const { homedir, uid } = require('node:os').userInfo();
  if (uid < 0 || !path.isAbsolute(homedir)) return null;
  const root = fs.realpathSync(process.env.CLAUDE_PROJECT_DIR);
  const cache = path.join(homedir, '.cache');
  const dir = path.join(cache, 'yellow-plugins-fenced-shell');
  if (
    overlapsProject(dir, root) ||
    !ownedDirectory(homedir, uid, 0o022) ||
    !ensureCache(cache, uid, 0o022) ||
    !ensureCache(dir, uid, 0o077)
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

function correctionDirectory(session) {
  if (typeof session !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(session))
    return null;
  const dir = sessionDirectory();
  if (!dir) {
    process.stderr.write(
      'Fenced-shell suggestion skipped. Unsafe session cache.\n'
    );
  }
  return dir;
}

function claimCorrection(session) {
  const dir = correctionDirectory(session);
  if (!dir) return false;
  const key = require('node:crypto')
    .createHash('sha256')
    .update(session)
    .digest('hex');
  const marker = path.join(dir, key);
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
  if (!withinLimit(dir, MAX_SESSIONS)) {
    fs.unlinkSync(marker);
    return cacheFull();
  }
  return true;
}

function currentViolation(entry, event) {
  const { isExcludedPluginPath } = require('../validate-shell-compat');
  if (isExcludedPluginPath(entry.rel)) return null;
  const before = originalContent(event);
  if (before === null) return null;
  const snapshot = readCheckedFile(entry.target, event);
  if (!snapshot || snapshot.content === before) return null;
  const first = firstNewViolation(snapshot.content, before, entry.rel);
  if (
    !first ||
    fs.realpathSync(entry.target) !== entry.target ||
    !sameVersion(snapshot.version, fs.lstatSync(entry.target, { bigint: true }))
  ) {
    return null;
  }
  return first;
}

async function inspect() {
  const event = await readStdinJson();
  if (!isSupportedEvent(event)) return ALLOW;
  const entry = editedFile(event.cwd, event.tool_input.file_path);
  if (!entry) return ALLOW;
  const first = currentViolation(entry, event);
  if (!first) return ALLOW;
  const { RULES } = require('../validate-shell-compat');
  const prefix = `Fenced shell: ${first.rule} at line ${first.line}.`;
  const message = `${prefix} ${RULES[first.rule].hint}`;
  if (!claimCorrection(event.session_id)) return ALLOW;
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
