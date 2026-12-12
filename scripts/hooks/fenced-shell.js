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
const REL_PLUGIN_MD_RE =
  /^plugins\/[a-z0-9][a-z0-9-]*\/(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_][a-zA-Z0-9_.-]*\.md$/;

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
    if (!REL_PLUGIN_MD_RE.test(rel)) continue;
    // The validator's walker skips dependencies before isExcludedPluginPath.
    if (rel.split('/').includes('node_modules')) continue;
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

function findFirstViolation(content, rel) {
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
  return (
    applyAllowlist(candidates, config.allowlist || {}).violations[0] || null
  );
}

async function inspect() {
  const event = await readStdinJson();
  if (!isSupportedEvent(event)) return ALLOW;
  const entry = editedFile(event.cwd, event.tool_input.file_path);
  if (!entry) return ALLOW;
  const { isExcludedPluginPath, RULES } = require('../validate-shell-compat');
  if (isExcludedPluginPath(entry.rel)) return ALLOW;
  const snapshot = readCheckedFile(entry.target, event);
  if (!snapshot) return ALLOW;
  const first = findFirstViolation(snapshot.content, entry.rel);
  if (
    !first ||
    fs.realpathSync(entry.target) !== entry.target ||
    !sameVersion(snapshot.version, fs.lstatSync(entry.target, { bigint: true }))
  ) {
    return ALLOW;
  }
  const prefix = `Fenced shell: ${first.rule} at line ${first.line}.`;
  const message = `${prefix} ${RULES[first.rule].hint}`;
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
