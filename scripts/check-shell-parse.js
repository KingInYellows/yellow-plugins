#!/usr/bin/env node

/**
 * check-shell-parse.js
 *
 * Differential syntax check for fenced shell blocks in plugin markdown.
 * Every block tagged bash/sh/shell is parsed with `bash -n` and `zsh -n`;
 * a block FAILS when exactly one shell accepts it. Template blocks
 * with `<placeholder>` tokens fail both shells, so a block both shells
 * reject is parsed again with every placeholder replaced by a plain word:
 * it passes as a template only when both shells then accept it. Anything
 * else (a quote closed early, pseudo-code) FAILS, so a real syntax error
 * cannot hide among the templates.
 *
 * The body of each Tier 2 wrapper (`bash /dev/fd/3 3<<'TAG'`) is data to
 * zsh, so it is also parsed on its own with `bash -n` and fails when bash
 * rejects it.
 *
 * `zsh -n` is a syntax backstop, not a compatibility proof: it passes most
 * silent bash/zsh differences (word splitting, noclobber, 1-based arrays).
 * scripts/validate-shell-compat.js covers those.
 *
 * Scope matches validate-shell-compat.js (plugin sources only; generated
 * codex/cursor skill copies, tests/ and CHANGELOG.md are excluded).
 *
 * zsh missing: prints SKIP and exits 0 locally — a SKIP verifies nothing.
 * It exits 1 instead when SHELL_COMPAT_REQUIRE_ZSH=1 or CI is set (to
 * anything but '', 'false' or '0'), so a CI job cannot silently check
 * nothing. Finding zero blocks also exits 1.
 *
 * Usage: node scripts/check-shell-parse.js
 * VALIDATE_SHELL_COMPAT_ROOT overrides the repo root.
 * SHELL_PARSE_ZSH / SHELL_PARSE_BASH override the shell binaries and
 * SHELL_PARSE_TIMEOUT_MS the per-driver timeout (tests).
 */

'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Same scope and fence reading as the lint, so both layers see the same blocks.
const { extractRawFencedBlocks } = require('./lib/markdown-fences');
const {
  findFdWrappers,
  listMarkdownFiles,
  SHELL_LANGS,
} = require('./validate-shell-compat');

const TAG = '[check-shell-parse]';
// Per shell driver: ~800 `-n` parses take seconds; a stuck parser must not
// hold a required CI job until its job-level timeout.
const PARSE_TIMEOUT_MS = 120000;
// A template placeholder: `<PR#>`, `<finding_id>`, `<specific files, never
// -A/.>`. It starts with a letter, # or _, so `< file`, `<(…)` and `<<TAG`
// (the lookbehind skips the second `<`) are not placeholders.
const PLACEHOLDER = /(?<!<)<[A-Za-z#_][^<>\n]*>/g;

function isTruthy(value) {
  return value !== undefined && !['', 'false', '0'].includes(value);
}

function zshRequired(env) {
  return env.SHELL_COMPAT_REQUIRE_ZSH === '1' || isTruthy(env.CI);
}

function shellAvailable(bin) {
  const result = spawnSync(bin, ['-c', 'exit 0'], { stdio: 'ignore' });
  return !result.error && result.status === 0;
}

// Parse every block file with one driver process: for each file it runs
// `<bin> <flags> -n <file>` and prints "<index> 0|1", plus "<index> err <text>"
// with the first error line. One driver per shell keeps the check at a few
// seconds for ~900 blocks. zsh runs with -f so the contributor's ~/.zshrc
// cannot change the result; bash with --norc --noprofile likewise.
const DRIVER = [
  'bin=$1; flags=$2; shift 2',
  'i=0',
  'for f in "$@"; do',
  '  if err=$("$bin" $flags -n "$f" 2>&1); then',
  '    printf "%s 0\\n" "$i"',
  '  else',
  '    printf "%s 1\\n" "$i"',
  '    printf \'%s err %s\\n\' "$i" "${err%%$\'\\n\'*}"',
  '  fi',
  '  i=$((i+1))',
  'done',
].join('\n');

function parseAll(bin, flags, files, timeout) {
  const result = spawnSync(
    'bash',
    ['--norc', '--noprofile', '-c', DRIVER, 'driver', bin, flags, ...files],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout,
      killSignal: 'SIGKILL',
    }
  );
  if (result.error) throw result.error;
  if (result.signal || result.status !== 0) {
    throw new Error(
      `${bin} parse driver ${result.signal ? `killed by ${result.signal}` : `exited ${result.status}`}`
    );
  }
  const status = new Map();
  const errors = new Map();
  for (const line of result.stdout.split('\n')) {
    const m = /^(\d+) (?:(0|1)|err (.*))$/.exec(line);
    if (!m) continue;
    const index = Number(m[1]);
    if (m[2] !== undefined) status.set(index, m[2] === '0');
    else errors.set(index, m[3]);
  }
  // Every block must get a verdict; a hole would read as "not a failure".
  if (status.size !== files.length) {
    throw new Error(
      `${bin} parse driver reported ${status.size} of ${files.length} blocks`
    );
  }
  return { status, errors };
}

// The body of every fd-3 wrapper in a block, with the markdown line it
// starts on. An unclosed wrapper is reported instead of parsed.
function wrapperBodies(rel, block, failures) {
  const lines = block.body.split('\n');
  const bodies = [];
  for (const { open, close, tag } of findFdWrappers(lines)) {
    if (close === -1) {
      failures.push({
        file: rel,
        line: block.startLine + 1 + open,
        error: `wrapper tag ${tag} is never closed`,
      });
      continue;
    }
    let body = lines.slice(open + 1, close);
    if (/<<-/.test(lines[open])) body = body.map((l) => l.replace(/^\t+/, ''));
    bodies.push({
      rel,
      line: block.startLine + 2 + open,
      body: body.join('\n'),
    });
  }
  return bodies;
}

// Report the first rejecting shell. Bash prefixes errors with "line N:",
// whereas zsh uses just "N:" after the temporary filename.
function parseFailure(i, bashResult, zshResult) {
  const [shell, result] = bashResult.status.get(i)
    ? ['zsh', zshResult]
    : ['bash', bashResult];
  const error = (result.errors.get(i) || `${shell} -n failed with no message`)
    .replace(/^.*?(?:block|template)-\d+\.sh: ?/, '')
    .replace(/^(\d+):/, 'line $1:');
  return { shell, error };
}

// Blocks both shells reject: parse again with placeholders replaced. Both
// shells accepting the result makes the block a template; otherwise the
// first shell that still rejects it names the failure. Returns the number
// of templates.
function checkTemplates(bothFail, failures, write, { bash, zsh, timeout }) {
  if (bothFail.length === 0) return 0;
  const files = bothFail.map(({ block }, i) =>
    write(`template-${i}.sh`, block.body.replace(PLACEHOLDER, 'PLACEHOLDER'))
  );
  const bashResult = parseAll(bash, '--norc --noprofile', files, timeout);
  const zshResult = parseAll(zsh, '-f', files, timeout);
  let templates = 0;
  bothFail.forEach(({ rel, block }, i) => {
    if (bashResult.status.get(i) && zshResult.status.get(i)) {
      templates++;
      return;
    }
    const { shell, error } = parseFailure(i, bashResult, zshResult);
    failures.push({
      file: rel,
      line: block.startLine,
      error: `both shells reject it (${shell}, placeholders replaced): ${error}`,
    });
  });
  return templates;
}

function run(
  root,
  { zsh = 'zsh', bash = 'bash', timeout = PARSE_TIMEOUT_MS } = {}
) {
  const blocks = [];
  const failures = [];
  const wrapped = [];
  for (const rel of listMarkdownFiles(root)) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const block of extractRawFencedBlocks(content)) {
      if (!SHELL_LANGS.has(block.lang)) continue;
      blocks.push({ rel, block });
      wrapped.push(...wrapperBodies(rel, block, failures));
    }
  }
  if (blocks.length === 0) {
    throw new Error(`no shell blocks found under ${root}/plugins`);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shell-parse-'));
  const write = (name, text) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, `${text}\n`);
    return file;
  };
  try {
    const files = blocks.map(({ block }, i) =>
      write(`block-${i}.sh`, block.body)
    );
    const wrappedFiles = wrapped.map((w, i) =>
      write(`wrapped-${i}.sh`, w.body)
    );
    const bashResult = parseAll(bash, '--norc --noprofile', files, timeout);
    const zshResult = parseAll(zsh, '-f', files, timeout);
    const bothFail = [];
    blocks.forEach(({ rel, block }, i) => {
      const bashOk = bashResult.status.get(i);
      const zshOk = zshResult.status.get(i);
      if (bashOk !== zshOk) {
        const { shell, error } = parseFailure(i, bashResult, zshResult);
        failures.push({
          file: rel,
          line: block.startLine,
          error: `${shell}: ${error}`,
        });
      } else if (!bashOk) {
        bothFail.push({ rel, block });
      }
    });
    const templates = checkTemplates(bothFail, failures, write, {
      bash,
      zsh,
      timeout,
    });
    if (wrappedFiles.length > 0) {
      const wrappedResult = parseAll(
        bash,
        '--norc --noprofile',
        wrappedFiles,
        timeout
      );
      wrapped.forEach((w, i) => {
        if (wrappedResult.status.get(i)) return;
        failures.push({
          file: w.rel,
          line: w.line,
          error: `bash wrapper body: ${(wrappedResult.errors.get(i) || '').replace(/^.*?wrapped-\d+\.sh: /, '')}`,
        });
      });
    }
    return {
      blocks: blocks.length,
      wrapped: wrapped.length,
      templates,
      failures,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function main(env = process.env) {
  const root = env.VALIDATE_SHELL_COMPAT_ROOT
    ? path.resolve(env.VALIDATE_SHELL_COMPAT_ROOT)
    : path.join(__dirname, '..');
  const zsh = env.SHELL_PARSE_ZSH || 'zsh';
  const bash = env.SHELL_PARSE_BASH || 'bash';

  if (!shellAvailable(zsh)) {
    if (zshRequired(env)) {
      console.error(
        `${TAG} ERROR: zsh not found (${zsh}); install it (apt-get install zsh) — CI or SHELL_COMPAT_REQUIRE_ZSH=1 requires it.`
      );
      return 1;
    }
    console.warn(
      `${TAG} SKIP: zsh not found (${zsh}); nothing was verified. The check runs in CI.`
    );
    return 0;
  }

  let result;
  try {
    const timeout = Number(env.SHELL_PARSE_TIMEOUT_MS) || PARSE_TIMEOUT_MS;
    result = run(root, { zsh, bash, timeout });
  } catch (err) {
    console.error(`${TAG} ERROR: ${err.message}`);
    return 1;
  }
  const summary = `${result.blocks} shell block(s) and ${result.wrapped} wrapper body(ies) parsed; ${result.templates} template(s) parsed with placeholders replaced`;
  if (result.failures.length === 0) {
    console.log(`${TAG} OK: ${summary}.`);
    return 0;
  }
  console.error(
    `${TAG} FAILED: ${result.failures.length} block(s) failed dual-shell syntax or wrapper checks; ${summary}.`
  );
  for (const f of result.failures) {
    console.error(`  ${f.file}:${f.line} — ${f.error}`);
  }
  console.error(
    `${TAG} Rewrite the construct so both shells accept it (a template placeholder must read <name>), or run the block in bash: bash /dev/fd/3 3<<'TAG' … TAG.`
  );
  return 1;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = { run, main, zshRequired };
