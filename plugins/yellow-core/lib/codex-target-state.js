#!/usr/bin/env node
'use strict';

/**
 * codex-target-state.js — say whether a Codex proposal may still be applied.
 *
 * Usage: node codex-target-state.js place
 *        node codex-target-state.js check <token> <place> <operations-file>
 *        node codex-target-state.js undo <place> <operations-file>
 *
 * `/flow:work` runs `place` before it starts `codex-executor`, and `check`
 * right before it applies the proposal.
 *
 * `place` prints a hash of the worktree root and the checked-out branch or
 * detached commit, then the worktree root. It fails when the state
 * cannot be read, so that Codex is not started for a proposal nobody can check.
 *
 * <token> is the report's `Target state`. It is compared with a fresh one from
 * yellow-codex's own `scripts/codex-propose.sh state`: the copy beside this
 * plugin in a source tree, else the active install in the same marketplace.
 * The path is never taken from the report, which is agent output. These are two
 * samples: a file that changed and was restored in between is not noticed.
 *
 * <operations-file> has one `edit <path>`, `create <path>` or `delete <path>`
 * line per file of the proposal, relative to the worktree root. A path that Git
 * ignores is refused, because the token does not cover it, and so are one in a
 * submodule and a `.gitignore`.
 *
 * `check` prints one line and exits 0: `target unchanged`, `target changed`,
 * `target unsupported: <reason>` or `target unreadable: <reason>`. Only the
 * first one allows an edit. A target that changed is reported as such also when
 * the change makes an operation impossible, because a new rescue can then help.
 *
 * `undo` runs before an applied edit is reversed. It prints `undo allowed`, or
 * `undo refused: <reason>` when the worktree, branch or detached commit changed,
 * or an edited file became a link or directory.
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

// A relative PATH entry, or the current directory that Windows looks in first,
// could start a program from the repository. Use absolute entries only.
const SEARCH = (process.env.PATH || '')
  .split(path.delimiter)
  .filter((dir) => path.isAbsolute(dir));
const env = { ...process.env, PATH: SEARCH.join(path.delimiter) };

function program(name) {
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  const found = SEARCH.map((dir) => path.join(dir, file)).find((candidate) => {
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
    env,
  });
}

function worktreeRoot(cwd) {
  const top = git(['rev-parse', '--show-toplevel'], cwd);
  if (top.status !== 0) throw new Error('this is not a Git working tree.');
  return top.stdout.replace(/\r?\n$/, '');
}

function place(root) {
  const branch = git(['symbolic-ref', '-q', 'HEAD'], root);
  if (branch.status !== 0 && branch.status !== 1)
    throw new Error('the current branch could not be read.');
  let ref = branch.stdout.trim();
  // Undo has no target token. On a detached HEAD only the commit identifies it.
  if (branch.status === 1) {
    const head = git(['rev-parse', '--verify', 'HEAD^{commit}'], root);
    if (
      head.status !== 0 ||
      !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(head.stdout.trim())
    )
      throw new Error('the detached commit could not be read.');
    ref = head.stdout.trim();
  }
  return crypto.createHash('sha256').update(`${root}\0${ref}`).digest('hex');
}

function lstat(file) {
  try {
    return fs.lstatSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// The token hashes every file that Git does not ignore. Scratch files inside the
// worktree would change it on every run, so no proposal could ever be applied.
function scratchInside(root) {
  if (!process.env.TMPDIR) return false;
  const base = fs.realpathSync(process.env.TMPDIR);
  const relative = path.relative(fs.realpathSync(root), base);
  if (path.isAbsolute(relative) || relative.split(path.sep)[0] === '..')
    return false;
  // The directories that codex-propose.sh and /flow:work create there.
  return ['codex-propose-XXXXXX/', 'flow-work-XXXXXX/'].some(
    (name) =>
      git(['check-ignore', '-q', '--', `${base}/${name}`], root).status !== 0
  );
}

// Whether a path component can name the Git directory. Windows ignores dots and
// spaces at the end and gives `.git` the short name GIT~1; macOS ignores some
// invisible characters.
function namesGitDirectory(part) {
  const name = part
    .replace(/[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g, '')
    .replace(/[. ]+$/, '')
    .toLowerCase();
  return name === '.git' || /^git~\d+$/.test(name);
}

const MISSING = 'does not exist';

// Why one operation cannot be applied, or null when it can.
function refusal(root, operation, file) {
  // On Windows a backslash separates directories and a colon names a drive or a
  // stream, so neither may hide a part from the checks below.
  if (/[\\:]/.test(file)) return 'has a backslash or a colon';
  const parts = file.split('/');
  if (
    path.isAbsolute(file) ||
    parts.some((part) => ['', '.', '..'].includes(part)) ||
    parts.some(namesGitDirectory)
  )
    return 'is not a plain path inside the worktree';
  // Windows drops these, so two names could mean the same file.
  if (parts.some((part) => /[. ]$/.test(part)))
    return 'has a name that ends in a dot or a space';
  // New rules could put a file that should stay private into the commit, or
  // leave a new file out of it.
  if (parts.at(-1).toLowerCase() === '.gitignore')
    return 'changes what Git ignores';
  // Letters of any script and the signs that route and package names use, such
  // as `app/(shop)/[id]/$item.tsx`, but nothing that looks like an option,
  // and no tilde: on Windows `GITIGN~1` can be a short name for `.gitignore`.
  if (!/^(?![- ])[\p{L}\p{M}\p{N} ._/@+=,()[\]{}$-]+$/u.test(file))
    return 'has characters that are not supported';
  // `/flow:work` puts this path on a command line.
  if (operation === 'delete' && !/^[A-Za-z0-9._][A-Za-z0-9._/-]*$/.test(file))
    return 'has characters that a deletion does not support';
  // A linked parent directory would lead the edit somewhere else.
  let parent = root;
  for (const part of parts.slice(0, -1)) {
    const next = path.join(parent, part);
    const stat = lstat(next);
    if (!stat) break;
    if (!stat.isDirectory()) return 'is not below a regular directory';
    parent = next;
  }
  const stat = lstat(path.join(root, file));
  if (operation === 'create' && stat) return 'already exists';
  if (operation !== 'create' && !stat) return MISSING;
  if (stat && !stat.isFile()) return 'is not a regular file';
  // The commit of this item would not hold a change in another repository.
  if (worktreeRoot(parent) !== root)
    return 'is in a submodule or another repository';
  // Lists untracked files only, which is what the token leaves out. Start in
  // the file's directory, because Git answers only for its own repository.
  const ignored = git(
    ['check-ignore', '-q', '--', path.relative(parent, path.join(root, file))],
    parent
  );
  if (ignored.status === 0) return 'is ignored by Git';
  if (ignored.status !== 1) return 'could not be checked by Git';
  return null;
}

const inside = (file, directory) => file.startsWith(`${directory}/`);

const operationLines = (file) =>
  fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);

// The reason to refuse the whole proposal, or null.
function unsupported(root, operationsFile) {
  const lines = operationLines(operationsFile);
  if (lines.length === 0) return 'the list of operations is empty.';
  // Some file systems take names that differ only in case for the same file.
  const seen = new Set();
  for (const line of lines) {
    const [, operation, file] = /^(edit|create|delete) (.+)$/.exec(line) || [];
    if (!operation)
      return `${JSON.stringify(line)} is not an edit, create or delete.`;
    const key = file.normalize('NFC').toLowerCase();
    if (seen.has(key)) return `${JSON.stringify(file)} is listed twice.`;
    if ([...seen].some((other) => inside(key, other) || inside(other, key)))
      return `${JSON.stringify(file)} and another path need the same name for a file and a directory.`;
    seen.add(key);
    const reason = refusal(root, operation, file);
    if (reason) return `${JSON.stringify(file)} ${reason}.`;
  }
  return null;
}

function readState(pluginRoot) {
  const script = locateScript(pluginRoot);
  if (!script)
    throw new Error(`no active ${PLUGIN} install has codex-propose.sh.`);
  const run = spawnSync(program('bash'), [script, 'state'], {
    encoding: 'utf8',
    env,
  });
  const current = (run.stdout || '').trim();
  if (run.status !== 0 || !TOKEN.test(current)) {
    const [line] = (run.stderr || '').trim().split('\n');
    throw new Error(line || 'codex-propose.sh state failed.');
  }
  return current;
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
    if (readState(pluginRoot) !== token) return 'target changed';
    return reason ? `target unsupported: ${reason}` : 'target unchanged';
  } catch (error) {
    return unreadable(error.message);
  }
}

// Why the applied edit of one line can't be undone, or null when it can.
function keptBy(root, line) {
  // New and deleted files are left to the user.
  const [, file] = /^edit (.+)$/.exec(line) || [];
  const reason = file && refusal(root, 'edit', file);
  // A missing file has nothing to undo. It can be why the apply stopped.
  if (!reason || reason === MISSING) return null;
  return `${JSON.stringify(file)} ${reason}.`;
}

function undo(startPlace, operationsFile) {
  const refused = (reason) => `undo refused: ${reason}`;
  try {
    const root = worktreeRoot();
    if (place(root) !== startPlace)
      return refused('the worktree, branch or detached commit changed.');
    for (const line of operationLines(operationsFile || '')) {
      const reason = keptBy(root, line);
      if (reason) return refused(reason);
    }
    return 'undo allowed';
  } catch (error) {
    return refused(error.message);
  }
}

function main([mode, ...args]) {
  const pluginRoot = path.resolve(__dirname, '..');
  if (mode === 'check') {
    console.log(check(pluginRoot, ...args));
    return 0;
  }
  if (mode === 'undo') {
    console.log(undo(...args));
    return 0;
  }
  try {
    if (mode !== 'place')
      throw new Error('usage: place | check <token> ... | undo <place> ...');
    const root = worktreeRoot();
    if (process.env.TMPDIR && !path.isAbsolute(process.env.TMPDIR))
      throw new Error('TMPDIR is not an absolute path.');
    if (process.env.TMPDIR && !fs.existsSync(process.env.TMPDIR))
      throw new Error('TMPDIR does not exist.');
    // `/flow:work` puts both paths on a command line, in single quotes.
    if (/['\n]/.test(`${root}${process.env.TMPDIR || ''}`))
      throw new Error('the worktree path or TMPDIR has an apostrophe.');
    if (scratchInside(root))
      throw new Error('TMPDIR is inside the working tree and not ignored.');
    // A yellow-codex without this script lets Codex edit the files itself.
    readState(pluginRoot);
    console.log(`${place(root)}\n${root}`);
    return 0;
  } catch (error) {
    console.error(`[flow:work] ${error.message}`);
    return 1;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { check };
