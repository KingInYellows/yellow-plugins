#!/usr/bin/env node
'use strict';

// Opt-in PostToolUse candidate for this marketplace's authoring checkout.
const fs = require('node:fs');
const path = require('node:path');
const ALLOW = { continue: true };
const MAX_EVENT_BYTES = 256 * 1024;
// A full 82 KB command exceeded the per-edit budget. Larger documents keep
// the normal full-repository validator as their only check.
const MAX_DOCUMENT_BYTES = 16 * 1024;

// The host sends absolute file paths for normal Edit and Write events.
// Accept the configured checkout's own spelling (including a checkout-root
// symlink) and validate the remaining components before opening anything.
function editedFile(cwd, input) {
  const project = process.env.CLAUDE_PROJECT_DIR;
  if (
    !project ||
    !path.isAbsolute(project) ||
    typeof cwd !== 'string' ||
    !path.isAbsolute(cwd)
  )
    return null;
  if (
    input.split(path.sep).includes('..') ||
    cwd.split(path.sep).includes('..')
  )
    return null;
  const root = fs.realpathSync(project);
  const full = path.resolve(cwd, input);
  for (const spelling of new Set([path.resolve(project), root])) {
    const rel = path.relative(spelling, full).split(path.sep).join('/');
    if (
      !/^plugins\/[a-z0-9][a-z0-9-]*\/(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_][a-zA-Z0-9_.-]*\.md$/.test(
        rel
      )
    )
      continue;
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

async function inspect() {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > MAX_EVENT_BYTES) return ALLOW;
    chunks.push(chunk);
  }
  const event = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (
    event?.hook_event_name !== 'PostToolUse' ||
    !['Edit', 'Write', 'MultiEdit'].includes(event.tool_name)
  )
    return ALLOW;

  const input = event.tool_input?.file_path;
  if (typeof input !== 'string' || !input.endsWith('.md')) return ALLOW;
  const entry = editedFile(event.cwd, input);
  if (!entry) return ALLOW;
  const { rel, target } = entry;
  const {
    isExcludedPluginPath,
    lintMarkdown,
    applyAllowlist,
  } = require('../../validate-shell-compat');
  const config = require('../../shell-compat-config.json');
  if (isExcludedPluginPath(rel)) return ALLOW;

  // Skip special files and keep the per-edit read bounded.
  const fd = fs.openSync(
    target,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  );
  let content;
  let version;
  try {
    version = fs.fstatSync(fd, { bigint: true });
    if (!version.isFile() || version.size > MAX_DOCUMENT_BYTES) return ALLOW;
    const buffer = Buffer.alloc(Number(version.size));
    const read = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (read !== buffer.length) return ALLOW;
    content = buffer.toString('utf8');
    if (
      event.tool_name === 'Write' &&
      typeof event.tool_input.content === 'string' &&
      event.tool_input.content !== content
    )
      return ALLOW;
  } finally {
    fs.closeSync(fd);
  }
  // SHC-008 requires a full plugin inventory. The CI validator also checks
  // cross-file SHC-001 handoffs; a single-file check can only see local ones.
  const candidates = lintMarkdown(content, rel, {
    shellFiles: [],
    tier3: new Set(),
    tier4: new Set(),
    aliasGuarded: config.aliasGuardedCommands,
  }).filter((f) => f.rule !== 'SHC-008');
  const first = applyAllowlist(candidates, config.allowlist || {})
    .violations[0];
  if (!first || !sameVersion(version, fs.lstatSync(target, { bigint: true })))
    return ALLOW;
  return {
    continue: true,
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: `Fenced shell: ${first.rule} at line ${first.line}. Run pnpm validate:shell-compat for the full diagnostics.`,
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
