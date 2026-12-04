#!/usr/bin/env node

/**
 * validate-arg-substitution.js (CLAUDE-418)
 *
 * When a command or skill is invoked with arguments, Claude Code replaces
 * every bare `$0`..`$9` in its text — shell fences included — with the
 * positional arguments, before the model sees it. A shell `"$1"` inside a
 * command fence therefore becomes the user's first argument, not the
 * function's parameter. Verified on CLI 2.1.336:
 *
 *   - `$N` is replaced when N < argument count and the next character is not
 *     a word character (`$1"`, `$1/`, `$1.` are replaced; `$1x`, `$1_` are not).
 *   - `${N}`, `$(N)` (an awk field) and `$NF` pass through unchanged.
 *   - `\$1` loses its backslash when arguments are given and keeps it
 *     otherwise, so it is not an escape.
 *   - Files loaded with Read (step references) are never substituted.
 *
 * The rule: no bare `$0`..`$9` in the files Claude Code expands —
 * `plugins/<name>/commands/**\/*.md` and `plugins/<name>/skills/<s>/SKILL.md`.
 * Write `${1}` in shell and `$(1)` in awk.
 *
 * `scripts/arg-substitution-allowlist.json` maps a file to the exact number
 * of occurrences it may still carry while a fix is in flight elsewhere. The
 * count is a ratchet: more fails, and fewer fails until the entry is lowered
 * or removed, so fixed occurrences cannot quietly come back.
 *
 * VALIDATE_ARG_SUBSTITUTION_ROOT overrides the repository root (tests).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = process.env.VALIDATE_ARG_SUBSTITUTION_ROOT
  ? path.resolve(process.env.VALIDATE_ARG_SUBSTITUTION_ROOT)
  : path.join(__dirname, '..');
const ALLOWLIST_PATH = path.join(
  ROOT,
  'scripts',
  'arg-substitution-allowlist.json'
);

// A bare positional: `$` + one digit, not preceded by `$` (`$$1` is the PID
// followed by a literal 1) and not followed by a word character.
const BARE_RE = /(?<!\$)\$[0-9](?![0-9A-Za-z_])/g;

function listDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    // A plugin without commands/ or skills/ is normal; anything else
    // (permissions, I/O) must not pass as "no files to check".
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return [];
    throw err;
  }
}

function walkMarkdown(dir, out) {
  for (const e of listDir(dir)) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkMarkdown(p, out);
    else if (e.isFile() && e.name.endsWith('.md')) out.push(p);
  }
}

function collectTargets() {
  const out = [];
  const pluginsDir = path.join(ROOT, 'plugins');
  for (const plugin of listDir(pluginsDir)) {
    if (!plugin.isDirectory()) continue;
    const base = path.join(pluginsDir, plugin.name);
    walkMarkdown(path.join(base, 'commands'), out);
    for (const skill of listDir(path.join(base, 'skills'))) {
      if (!skill.isDirectory()) continue;
      const p = path.join(base, 'skills', skill.name, 'SKILL.md');
      if (fs.existsSync(p)) out.push(p);
    }
  }
  return out.sort();
}

function findBare(text) {
  const lines = text.split('\n');
  const hits = [];
  let start = 0;
  // Frontmatter is metadata, not expanded body text.
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) start = end + 1;
  }
  for (let i = start; i < lines.length; i++) {
    BARE_RE.lastIndex = 0;
    let m;
    while ((m = BARE_RE.exec(lines[i])) !== null) {
      hits.push({
        line: i + 1,
        col: m.index + 1,
        token: m[0],
        text: lines[i].trim(),
      });
    }
  }
  return hits;
}

function loadAllowlist() {
  if (!fs.existsSync(ALLOWLIST_PATH)) return {};
  return JSON.parse(fs.readFileSync(ALLOWLIST_PATH, 'utf8'));
}

function main() {
  const allow = loadAllowlist();
  let failed = 0;
  let checked = 0;
  for (const file of collectTargets()) {
    checked++;
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const hits = findBare(fs.readFileSync(file, 'utf8'));
    const cap = Number.isInteger(allow[rel]) ? allow[rel] : 0;
    if (cap && hits.length < cap) {
      failed++;
      console.error(
        `[arg-substitution] ✗ ${rel}: ${hits.length} bare positional reference(s), below its allowlist count of ${cap}; ` +
          (hits.length
            ? `lower the entry to ${hits.length}`
            : 'remove the entry')
      );
      continue;
    }
    if (hits.length <= cap) continue;
    failed++;
    console.error(
      `[arg-substitution] ✗ ${rel}: ${hits.length} bare positional reference(s)` +
        (cap ? ` (allowlist caps it at ${cap})` : '')
    );
    for (const h of hits.slice(0, 20)) {
      console.error(
        `    ${rel}:${h.line}:${h.col} ${h.token}  ${h.text.slice(0, 120)}`
      );
    }
    if (hits.length > 20) console.error(`    … ${hits.length - 20} more`);
  }
  for (const rel of Object.keys(allow)) {
    if (!fs.existsSync(path.join(ROOT, rel))) {
      failed++;
      console.error(
        `[arg-substitution] ✗ allowlist entry ${rel} names a missing file; remove it`
      );
    }
  }
  if (failed) {
    console.error(
      '[arg-substitution] Claude Code replaces bare $0-$9 with command arguments. ' +
        'Write ${1} in shell and $(1) in awk, or move the block to a Read-loaded reference.'
    );
    process.exit(1);
  }
  console.log(
    `[arg-substitution] ✓ ${checked} command/skill files have no bare $0-$9`
  );
}

if (require.main === module) main();

module.exports = { findBare, BARE_RE };
