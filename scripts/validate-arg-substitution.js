#!/usr/bin/env node

/**
 * validate-arg-substitution.js (CLAUDE-418, CLAUDE-484, CLAUDE-425)
 *
 * When a command or skill is invoked with arguments, Claude Code replaces
 * every bare `$0`..`$9` in its text — shell fences included — with the
 * positional arguments, before the model sees it. A shell `"$1"` inside a
 * command fence therefore becomes the user's first argument, not the
 * function's parameter. Verified on CLI 2.1.357:
 *
 *   - `$N` is replaced when N < argument count and the next character is not
 *     a word character (`$1"`, `$1/`, `$1.` are replaced; `$1x`, `$1_` are not).
 *   - Only one digit counts, so `$10` stays, whatever the argument count.
 *   - A `$` in front does not protect it: `$$1` keeps one `$` and loses `$1`.
 *   - `${N}`, `$(N)` (an awk field) and `$NF` pass through unchanged.
 *   - `\$1` always loses its backslash, so shell or awk never sees the escape.
 *   - Files loaded with Read (step references) are never substituted.
 *
 * The rule: no bare `$0`..`$9` in the files Claude Code expands — the Markdown
 * under a plugin's `commands/` and each `skills/<s>/SKILL.md`, plus the same
 * below any `commands` or `skills` path its `.claude-plugin/plugin.json` names.
 * Write `${1}` in shell and `$(1)` in awk.
 *
 * A second rule covers `$ARGUMENTS` in the same files. Claude Code pastes the
 * whole argument string in its place without escaping, so in a shell block a
 * quote, backtick or `$(...)` in the argument runs as shell, before any check in
 * that block and even inside a quoted here-document, which the text can end. A
 * longer name does not protect it: `$ARGUMENTS_COUNT` is replaced up to the `_`.
 * No fence may hold it unless its language is plain data (DATA_LANGS), so an
 * untagged fence is refused too. Comments count, because a line break ends a
 * comment. `${ARGUMENTS}` is refused as well: it is never replaced, so the
 * script always sees an empty value. Have the model read the argument in prose,
 * check it, and write only the checked value into the block. This rule does not
 * see commands in inline code.
 *
 * VALIDATE_ARG_SUBSTITUTION_ROOT overrides the repository root (tests).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const { extractRawFencedBlocks } = require('./lib/markdown-fences');

const ROOT = process.env.VALIDATE_ARG_SUBSTITUTION_ROOT
  ? path.resolve(process.env.VALIDATE_ARG_SUBSTITUTION_ROOT)
  : path.join(__dirname, '..');

// A bare positional: `$` + one digit, not followed by a word character.
const BARE_RE = /\$[0-9](?![0-9A-Za-z_])/g;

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

// Whether `target` is really below `base`, with every link followed. A missing
// path is reported by validate-plugin.js; here it is only skipped.
function insidePlugin(base, target) {
  if (!fs.existsSync(target)) return false;
  const rel = path.relative(fs.realpathSync(base), fs.realpathSync(target));
  if (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel))
    return true;
  throw new Error(`${path.relative(ROOT, target)} leads out of its plugin`);
}

// The component paths a manifest names under `key`: a string or an array.
function declaredPaths(base, key) {
  const manifest = path.join(base, '.claude-plugin', 'plugin.json');
  if (!fs.existsSync(manifest)) return [];
  const value = JSON.parse(fs.readFileSync(manifest, 'utf8'))[key];
  return [value]
    .flat()
    .filter((entry) => typeof entry === 'string')
    .map((entry) => path.resolve(base, entry))
    .filter((entry) => insidePlugin(base, entry));
}

function collectTargets() {
  const found = [];
  const pluginsDir = path.join(ROOT, 'plugins');
  for (const plugin of listDir(pluginsDir)) {
    if (!plugin.isDirectory()) continue;
    const base = path.join(pluginsDir, plugin.name);
    for (const root of ['commands', ...declaredPaths(base, 'commands')]) {
      const dir = path.resolve(base, root);
      if (!insidePlugin(base, dir)) continue;
      // A manifest may also name one command file.
      if (fs.statSync(dir).isDirectory()) walkMarkdown(dir, found);
      else if (dir.endsWith('.md')) found.push(dir);
    }
    for (const root of ['skills', ...declaredPaths(base, 'skills')]) {
      const dir = path.resolve(base, root);
      if (!insidePlugin(base, dir)) continue;
      const skills = listDir(dir).filter((entry) => entry.isDirectory());
      for (const name of ['.', ...skills.map((entry) => entry.name)]) {
        const file = path.join(dir, name, 'SKILL.md');
        if (insidePlugin(base, file)) found.push(file);
      }
    }
  }
  return [...new Set(found)].sort();
}

// The index of the first body line. Frontmatter is metadata, not expanded text.
// Without a closing line there is none, and Claude Code expands the whole file.
function bodyStart(lines) {
  if (!/^---\s*$/.test(lines[0])) return 0;
  return lines.findIndex((line, i) => i > 0 && /^---\s*$/.test(line)) + 1;
}

function findBare(text) {
  const lines = text.split('\n');
  const start = bodyStart(lines);
  return lines.slice(start).flatMap((line, i) =>
    [...line.matchAll(BARE_RE)].map((m) => ({
      line: start + i + 1,
      col: m.index + 1,
      token: m[0],
      text: line.trim(),
    }))
  );
}

// Fences that hold data, not something the model would run.
const DATA_LANGS = new Set(
  'text txt markdown md json jsonl yaml yml toml xml html'.split(' ')
);
const RAW_ARGS_RE = /\$ARGUMENTS|\$\{ARGUMENTS(?![0-9A-Za-z_])/;

// List markers (also in a quote) in front of a fence on the same line. The fence
// reader does not see such a fence, so the markers are blanked out first. The `>`
// stays, because the reader needs it to find the end of the fence.
const LIST_FENCE_RE = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)+(?=`{3}|~{3})/gm;

// Lines inside runnable fences that hold the raw argument string.
function findRawArguments(text) {
  const plain = text.replace(LIST_FENCE_RE, (m) => m.replace(/[^\s>]/g, ' '));
  return extractRawFencedBlocks(plain)
    .filter((block) => !DATA_LANGS.has(block.lang))
    .flatMap((block) =>
      block.body.split('\n').map((line, i) => ({
        line: block.bodyStartLine + i,
        text: line.trim(),
      }))
    )
    .filter((hit) => RAW_ARGS_RE.test(hit.text));
}

// Prints what one rule found in one file. Returns whether it found anything.
function report(rel, hits, what) {
  if (!hits.length) return false;
  console.error(`[arg-substitution] ✗ ${rel}: ${hits.length} ${what}`);
  for (const h of hits.slice(0, 20)) {
    const at = h.col ? `${h.line}:${h.col} ${h.token} ` : h.line;
    console.error(`    ${rel}:${at} ${h.text.slice(0, 120)}`);
  }
  if (hits.length > 20) console.error(`    … ${hits.length - 20} more`);
  return true;
}

function main() {
  const targets = collectTargets();
  let bare = false;
  let raw = false;
  for (const file of targets) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8');
    raw =
      report(
        rel,
        findRawArguments(text),
        'line(s) with the raw argument in a block that can run'
      ) || raw;
    bare = report(rel, findBare(text), 'bare positional reference(s)') || bare;
  }
  if (bare) {
    console.error(
      '[arg-substitution] Claude Code replaces bare $0-$9 with command arguments. ' +
        'Write ${1} in shell and $(1) in awk, or move the block to a Read-loaded reference.'
    );
  }
  if (raw) {
    console.error(
      '[arg-substitution] Claude Code pastes $ARGUMENTS into a shell block unescaped, so the argument can run as shell. ' +
        'Have the model read and check the argument, and write only the checked value into the block. ' +
        'Tag a block that is only data as text.'
    );
  }
  if (bare || raw) process.exit(1);
  console.log(
    `[arg-substitution] ✓ ${targets.length} command/skill files have no bare $0-$9 and no $ARGUMENTS in shell blocks`
  );
}

if (require.main === module) main();

module.exports = { findBare, findRawArguments, BARE_RE };
