#!/usr/bin/env node
'use strict';

/**
 * codex-target-state.js — say whether a Codex proposal may still be applied.
 *
 * Usage: node codex-target-state.js place
 *        node codex-target-state.js check <token> <place> <operations-file>
 *
 * `/flow:work` runs `place` before it starts `codex-executor`, and `check`
 * right before it applies the proposal.
 *
 * `place` prints a hash of the worktree root and the checked-out branch, which
 * the token does not hold.
 *
 * <token> is the report's `Target state`. It is compared with a fresh one from
 * yellow-codex's own `scripts/codex-propose.sh state`: the copy beside this
 * plugin in a source tree, else the active install in the same marketplace.
 * The path is never taken from the report, which is agent output. These are two
 * samples: a file that changed and was restored in between is not noticed.
 *
 * <operations-file> has one `edit <path>`, `create <path>` or `delete <path>`
 * line per file of the proposal, relative to the worktree root. A path that Git
 * ignores is refused, because the token does not cover it.
 *
 * `check` prints one line and exits 0: `target unchanged`, `target changed`,
 * `target unsupported: <reason>` or `target unreadable: <reason>`. Only the
 * first one allows an edit.
 */

const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const { activeVersion } = require('./run-github-stack-runtime');

const PLUGIN = 'yellow-codex';
const TOKEN = /^(unborn|[0-9a-f]{40,64})(:[0-9a-f]{40,64}){1,2}$/;
const PLACE = /^[0-9a-f]{64}$/;

function locateScript(pluginRoot) {
  const cache = path.join(pluginRoot, '..', '..', PLUGIN);
  const active = activeVersion(cache, PLUGIN);
  return [
    path.join(pluginRoot, '..', PLUGIN),
    active && path.join(cache, active),
  ]
    .filter(Boolean)
    .map((dir) => path.join(dir, 'scripts', 'codex-propose.sh'))
    .find((file) => fs.existsSync(file));
}

// Windows looks in the current directory before PATH, so a bare name could
// start a program from the repository. Use absolute PATH entries only.
function program(name) {
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  const found = (process.env.PATH || '')
    .split(path.delimiter)
    .filter((dir) => path.isAbsolute(dir))
    .map((dir) => path.join(dir, file))
    .find((candidate) => {
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return fs.statSync(candidate).isFile();
      } catch {
        return false;
      }
    });
  if (!found) throw new Error(`${name} is not on PATH.`);
  return found;
}

function git(args, cwd) {
  return spawnSync(program('git'), ['-c', 'core.fsmonitor=false', ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function worktreeRoot() {
  const top = git(['rev-parse', '--show-toplevel']);
  if (top.status !== 0) throw new Error('this is not a Git working tree.');
  return top.stdout.replace(/\r?\n$/, '');
}

function place(root) {
  // Exit 1 means a detached HEAD; the token holds its commit.
  const branch = git(['symbolic-ref', '-q', 'HEAD'], root);
  if (branch.status !== 0 && branch.status !== 1)
    throw new Error('the current branch could not be read.');
  return crypto
    .createHash('sha256')
    .update(`${root}\0${branch.stdout.trim()}`)
    .digest('hex');
}

function lstat(file) {
  try {
    return fs.lstatSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// Why one operation cannot be applied, or null when it can.
function refusal(root, operation, file) {
  const parts = file.split('/');
  if (
    path.isAbsolute(file) ||
    parts.some((part) => ['', '.', '..'].includes(part)) ||
    parts.some((part) => part.toLowerCase() === '.git')
  )
    return 'is not a plain path inside the worktree';
  // `/flow:work` puts this path on a command line.
  if (operation === 'delete' && !/^[A-Za-z0-9._][A-Za-z0-9._/-]*$/.test(file))
    return 'has characters that a deletion does not support';
  // A linked parent directory would lead the edit somewhere else.
  let parent = root;
  for (const part of parts.slice(0, -1)) {
    parent = path.join(parent, part);
    const stat = lstat(parent);
    if (!stat) break;
    if (!stat.isDirectory()) return 'is not below a regular directory';
  }
  const stat = lstat(path.join(root, file));
  if (operation === 'create' && stat) return 'already exists';
  if (operation !== 'create' && !stat) return 'does not exist';
  if (stat && !stat.isFile()) return 'is not a regular file';
  // Lists untracked files only, which is what the token leaves out.
  const ignored = git(['check-ignore', '-q', '--', file], root);
  if (ignored.status === 0) return 'is ignored by Git';
  if (ignored.status !== 1) return 'could not be checked by Git';
  return null;
}

// The reason to refuse the whole proposal, or null.
function unsupported(root, operationsFile) {
  const lines = fs
    .readFileSync(operationsFile, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean);
  if (lines.length === 0) return 'the list of operations is empty.';
  const seen = new Set();
  for (const line of lines) {
    const [, operation, file] = /^(edit|create|delete) (.+)$/.exec(line) || [];
    if (!operation)
      return `${JSON.stringify(line)} is not an edit, create or delete.`;
    if (seen.has(file)) return `${JSON.stringify(file)} is listed twice.`;
    seen.add(file);
    const reason = refusal(root, operation, file);
    if (reason) return `${JSON.stringify(file)} ${reason}.`;
  }
  return null;
}

function check(pluginRoot, token, startPlace, operationsFile) {
  const unreadable = (reason) => `target unreadable: ${reason}`;
  if (!TOKEN.test(token || ''))
    return unreadable('the report has no valid target state.');
  if (!PLACE.test(startPlace || ''))
    return unreadable('the branch was not recorded before Codex started.');
  try {
    const root = worktreeRoot();
    if (place(root) !== startPlace) return 'target changed';
    const reason = unsupported(root, operationsFile || '');
    if (reason) return `target unsupported: ${reason}`;
    const script = locateScript(pluginRoot);
    if (!script)
      return unreadable(`no active ${PLUGIN} install has codex-propose.sh.`);
    const run = spawnSync(program('bash'), [script, 'state'], {
      encoding: 'utf8',
    });
    const current = (run.stdout || '').trim();
    if (run.status !== 0 || !TOKEN.test(current)) {
      const [line] = (run.stderr || '').trim().split('\n');
      return unreadable(line || 'codex-propose.sh state failed.');
    }
    return current === token ? 'target unchanged' : 'target changed';
  } catch (error) {
    return unreadable(error.message);
  }
}

function main([mode, ...args]) {
  if (mode === 'check') {
    console.log(check(path.resolve(__dirname, '..'), ...args));
    return 0;
  }
  try {
    if (mode !== 'place') throw new Error('usage: place | check <token> ...');
    console.log(place(worktreeRoot()));
    return 0;
  } catch (error) {
    console.error(`[flow:work] ${error.message}`);
    return 1;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { check };
