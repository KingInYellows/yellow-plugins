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
  const root = fs.realpathSync(process.env.CLAUDE_PROJECT_DIR);
  if (!path.isAbsolute(event.cwd)) return ALLOW;
  const full = path.resolve(event.cwd, input);
  const rel = path.relative(root, full).split(path.sep).join('/');
  if (!rel.startsWith('plugins/')) return ALLOW;
  const {
    isExcludedPluginPath,
    lintMarkdown,
    applyAllowlist,
  } = require('../../validate-shell-compat');
  const config = require('../../shell-compat-config.json');
  if (!/^plugins\/[a-z0-9][a-z0-9-]*\//.test(rel) || isExcludedPluginPath(rel))
    return ALLOW;
  if (fs.realpathSync(full) !== full) return ALLOW;

  // Skip special files and keep the per-edit read bounded.
  const fd = fs.openSync(
    full,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  );
  let content;
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_DOCUMENT_BYTES) return ALLOW;
    const buffer = Buffer.alloc(stat.size);
    const read = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (read !== stat.size) return ALLOW;
    content = buffer.toString('utf8');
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
  if (!first) return ALLOW;
  return {
    continue: true,
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: `Fenced shell: ${first.rule} at line ${first.line}. Run pnpm validate:shell-compat for the full diagnostics.`,
    },
  };
}

inspect()
  .catch(() => ALLOW)
  .then((result) => {
    process.stdout.write(JSON.stringify(result) + '\n');
  });
