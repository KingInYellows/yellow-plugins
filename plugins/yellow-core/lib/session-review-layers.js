#!/usr/bin/env node

/**
 * session-review-layers.js — what /flow:review may read, and which branch it
 * may change next.
 *
 * It never edits, commits, switches a branch or pushes. The command does that
 * through the selected stacked-PR provider and asks this helper before and
 * after each step. Progress is kept in the git directory of the worktree
 * (yellow-session-review-<run>.json), so a stopped branch stays recorded.
 *
 * `pin` returns a `run`. Every other operation needs it as `--run <run>`, so
 * two reviews in one worktree never use each other's pins. `begin` takes the
 * worktree for one review, and nobody else can begin until its `release`.
 *
 *   pin <pr|branch>...               pin each open PR to commits; read-only diffs
 *   begin graphite|github            may fixes start here? records the provider, the
 *                                    branch to restore and the Git hooks that would run
 *   check <branch>                   may the provider switch to this branch now?
 *   check <branch> --file <p>...     after `ready`: is the stack still the reviewed one,
 *                                    and are these files all that a commit would hold?
 *                                    `retry`: a read failed, nothing is recorded
 *   ready <branch>                   is this branch checked out at the reviewed head?
 *   committed <branch> --file <p>... is it one commit with exactly these files?
 *   submitted <branch>               is that commit on the remote?
 *   stop <branch> --reason <text>    record a failed step and block its stack
 *   finish                           what is left: restack, submit, restore, or nothing
 *   release                          let another review begin here
 *   resume <branch>                  may that restack or submit run from this checkout now?
 *
 * Prints one JSON object. `status` is OK or STOP, with exit 0 either way; exit
 * 1 means wrong usage. After STOP the caller changes nothing in that stack.
 */

'use strict';

const { spawnSync } = require('child_process');
const { createHash, randomBytes } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BRANCH_RE = /^[A-Za-z0-9_][A-Za-z0-9._/@+#=-]*$/;
// `gh pr view 12` and a stack checkout read this as a PR, never as a branch.
const NUMBER_RE = /^[0-9]+$/;
// Paths that are safe between single quotes. A PR chooses its own file names.
const PATH_RE = /^[A-Za-z0-9._@+()[\]][A-Za-z0-9._/@+#=,()[\] -]*$/;
const RUN_RE = /^[0-9a-f]{12}$/;
const SHA_RE = /^[0-9a-f]{40,64}$/;
const PR_FIELDS =
  'number,state,headRefName,headRefOid,baseRefName,isCrossRepository,url';

class Stop extends Error {}
/** GitHub, the remote or the provider gave no answer; a second try may get one. */
class Unread extends Stop {}

/**
 * core.fsmonitor can name a program in the working tree, and `git status` runs
 * it. A fetch can start maintenance, which runs the pre-auto-gc hook. This
 * helper reads before the user allowed any such program.
 */
const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
function configure(key, value) {
  const n = Number(ENV.GIT_CONFIG_COUNT) || 0;
  ENV[`GIT_CONFIG_KEY_${n}`] = key;
  ENV[`GIT_CONFIG_VALUE_${n}`] = value;
  ENV.GIT_CONFIG_COUNT = String(n + 1);
}
configure('core.fsmonitor', 'false');
configure('maintenance.auto', 'false');
configure('gc.auto', '0');
// Every path is relative to the top, also in a subdirectory.
configure('diff.relative', 'false');

/**
 * Content filters are programs too, and `git status` runs them on a file with a
 * new timestamp. Without them such a file can only look changed, which stops
 * the fixes; the user's own `git status` clears that.
 */
function withoutFilters() {
  const names = ['config', '--null', '--name-only', '--get-regexp'];
  const res = run('git', [...names, '^filter\\..*\\.(clean|smudge|process)$']);
  for (const key of new Set(res.out.split('\0').filter(Boolean))) {
    configure(key, '');
    configure(key.replace(/[^.]*$/, 'required'), 'false');
  }
}

function run(bin, args) {
  const res = spawnSync(bin, args, {
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 64 * 1024 * 1024,
    env: ENV,
  });
  return {
    ok: !res.error && res.status === 0,
    code: res.error ? null : res.status,
    out: res.stdout || '',
    err: res.stderr || '',
  };
}

function git(...args) {
  const res = run('git', args);
  if (!res.ok) throw new Stop(`git ${args[0]} failed`);
  return res.out.trim();
}

function tryGit(...args) {
  const res = run('git', args);
  return res.ok ? res.out.trim() : null;
}

/** The commit of a local branch, or null without one. A failed read is neither. */
function localHead(branch) {
  const ref = `refs/heads/${branch}`;
  const res = run('git', ['rev-parse', '--verify', '--quiet', ref]);
  if (res.ok) return res.out.trim();
  if (res.code === 1 && res.err === '') return null;
  throw new Stop(`could not read the local branch ${branch}`);
}

function contains(head, commit) {
  const res = run('git', ['merge-base', '--is-ancestor', commit, head]);
  if (!res.ok && res.code !== 1) throw new Stop('git merge-base failed');
  return res.ok;
}

/** @returns {Map<string, string>} ref name -> commit, read from the remote now */
function remoteRefs(remote, refs) {
  const res = run('git', ['ls-remote', remote, ...refs]);
  if (!res.ok) throw new Unread(`could not read ${remote}`);
  return new Map(
    res.out
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('\t').reverse())
  );
}

/**
 * The remotes, the likeliest one that `gh` reads first. A push default is often
 * the user's fork, so pin() takes the first that has the pull requests.
 */
function reviewRemotes() {
  const names = git('remote').split('\n').filter(Boolean);
  if (names.length === 0) throw new Stop('this repository has no git remote');
  const marked = names.filter((name) =>
    tryGit('config', `remote.${name}.gh-resolved`)
  );
  const pushDefault = tryGit('config', 'remote.pushDefault');
  return [...new Set([...marked, pushDefault, 'origin', ...names])].filter(
    (name) => names.includes(name)
  );
}

let gitDir;
/** Read once, so that a stop can be recorded after Git stopped working. */
const stateDir = () => (gitDir ??= git('rev-parse', '--absolute-git-dir'));
const stateFile = (id) =>
  path.join(stateDir(), `yellow-session-review-${id}.json`);
/**
 * Holds one empty file, named after the one review that may change branches in
 * this worktree. So a release can only remove the hold of the run it names,
 * also when another review took the worktree a moment ago.
 */
const holdDir = () => path.join(stateDir(), 'yellow-session-review.hold');

function readState(id) {
  try {
    return JSON.parse(fs.readFileSync(stateFile(id), 'utf8'));
  } catch {
    return null;
  }
}

function holder() {
  try {
    const names = fs.readdirSync(holdDir());
    return names.length === 1 && RUN_RE.test(names[0]) ? names[0] : null;
  } catch {
    return null;
  }
}

function load(id) {
  const state = readState(id);
  if (!state) throw new Stop('no pinned session with this run: run pin first');
  return state;
}

/** The state of the review that holds the worktree; only that one may go on. */
function loadActive(id) {
  const state = load(id);
  if (!state.original) throw new Stop('run begin first');
  if (holder() !== id) throw new Stop("this review doesn't hold the worktree");
  return state;
}

const writePrivate = (file, text) =>
  fs.writeFileSync(file, text, { mode: 0o600 });
const save = (state) =>
  writePrivate(stateFile(state.run), `${JSON.stringify(state, null, 2)}\n`);

/** Drop the state of reviews that nobody touched for a week. */
function prune() {
  const active = holder();
  for (const name of fs.readdirSync(stateDir())) {
    const id = /^yellow-session-review-([0-9a-f]{12})\.json$/.exec(name)?.[1];
    if (!id || id === active) continue;
    const file = stateFile(id);
    try {
      if (Date.now() - fs.statSync(file).mtimeMs > 7 * 24 * 3600 * 1000)
        fs.unlinkSync(file);
    } catch {
      // Another review removed it.
    }
  }
}

/** Splits `-z` output; a name may start or end with a space. */
function listed(...args) {
  const res = run('git', args);
  if (!res.ok) throw new Stop(`git ${args[0]} failed`);
  return res.out.split('\0').filter(Boolean);
}

const newFiles = () =>
  listed(
    ...['ls-files', '--others', '--exclude-standard'],
    ...['--full-name', '-z', ':/']
  );

/** What a commit now would hold; a submodule only when it is staged. */
const stagedFiles = () =>
  listed(
    ...['diff', '--cached', '--name-only', '--no-renames'],
    ...['--ignore-submodules=none', '-z', 'HEAD']
  );

/**
 * Record names at the stop. A retry can see the user's later saves too.
 * Keep those candidates separate and never claim them as the fix's.
 * The caller saves this with the stop or the first successful retry.
 */
function recordLeftover(state, layer) {
  const error = problemOf(() => {
    const key = layer.unlisted ? 'uncertain' : 'leftover';
    const added = newFiles().filter(
      (file) =>
        !layer.untracked.includes(file) && !state.uncertain?.includes(file)
    );
    state[key] = [...new Set([...(state[key] || []), ...added])];
    // An implicit stop stays ready. Later finishes must not classify fresh
    // saves against the baseline of the fix that already stopped.
    if (layer.unlisted && layer.step === 'ready') layer.recoveredList = true;
  });
  if (error) layer.unlisted = error;
  else delete layer.unlisted;
  return error;
}

/**
 * An unfinished rebase, merge, cherry-pick or revert; changed tracked files; or
 * new files that a stopped fix left behind. Git leaves a submodule's directory
 * alone when it switches branches, so after `begin` a pointer that differs from
 * the branch's is no change of the user's.
 */
function treeProblem(state, starting = false) {
  const busy = [
    'rebase-merge',
    'rebase-apply',
    'MERGE_HEAD',
    'CHERRY_PICK_HEAD',
    'REVERT_HEAD',
  ].find((name) =>
    fs.existsSync(path.resolve(git('rev-parse', '--git-path', name)))
  );
  if (busy) return `a git operation is unfinished (${busy})`;
  const status = ['status', '--porcelain', '--untracked-files=no'];
  if (!starting) status.push('--ignore-submodules=all');
  if (git(...status) !== '' || (!starting && stagedFiles().length > 0))
    return 'tracked files have uncommitted changes';
  const pending = state.layers.find((l) => l.unlisted);
  if (pending)
    return `the new files of a stopped fix are unknown (${pending.unlisted})`;
  if (state.uncertain?.length || state.leftover?.length) {
    const now = newFiles();
    const uncertain = state.uncertain?.filter((file) => now.includes(file));
    if (uncertain?.length)
      return `new files of uncertain origin after a stopped fix (${uncertain.join(', ')})`;
    const left = (state.leftover || []).filter((file) => now.includes(file));
    if (left.length > 0)
      return `a stopped fix left new files (${left.join(', ')})`;
  }
  return null;
}

/**
 * Files that Git doesn't track here and that a switch to `commits` would write.
 * Git replaces an ignored file without a word, and nothing has a copy of it.
 */
function overwritten(commits) {
  const top = git('rev-parse', '--show-toplevel');
  const found = new Set();
  for (const commit of new Set(commits)) {
    const res = run('git', [
      ...['diff-tree', '-r', '-z', '--raw', '--no-renames'],
      ...['--diff-filter=A', 'HEAD', commit],
    ]);
    if (!res.ok) throw new Stop('git diff-tree failed');
    const fields = res.out.split('\0');
    for (let i = 0; i + 1 < fields.length; i += 2) {
      // Git leaves the directory of a submodule alone.
      if (fields[i].split(' ')[1] === '160000') continue;
      // This name isn't UTF-8, so its file can't be looked up.
      if (fields[i + 1].includes('\uFFFD'))
        return `a branch adds a file whose name can't be checked (${fields[i + 1]})`;
      const parts = fields[i + 1].split('/');
      for (let n = 1; n <= parts.length; n += 1) {
        const at = parts.slice(0, n).join('/');
        const stat = fs.lstatSync(path.join(top, at), {
          throwIfNoEntry: false,
        });
        if (!stat) break;
        if (n < parts.length && stat.isDirectory()) continue;
        found.add(at);
        break;
      }
    }
  }
  if (found.size === 0) return null;
  const list = ['-C', top, '--literal-pathspecs', 'ls-files', '--others', '-z'];
  const res = run('git', [...list, '--', ...found]);
  if (!res.ok) throw new Stop('git ls-files failed');
  const files = res.out.split('\0').filter(Boolean);
  return files.length > 0
    ? `a checkout would overwrite local files that git doesn't track (${files.slice(0, 5).join(', ')})`
    : null;
}

const headsOf = (stack) => stack.map((l) => l.local || l.remote);

const currentBranch = () =>
  tryGit('symbolic-ref', '--quiet', '--short', 'HEAD');

/** The remote heads of a stack's branches, read now. */
const stackHeads = (state, stack) =>
  remoteRefs(
    state.remote,
    stack.map((l) => `refs/heads/${l.branch}`)
  );

/**
 * The layer that `layer` sits on. A PR's base is a branch of the repository
 * itself, never a fork's branch with the same name.
 */
const belowOf = (layers, layer) =>
  layers.find((l) => !l.fork && l.branch === layer.base);

/** Is this branch of the repository one of the session's? */
const pinnedIn = (layers, branch) =>
  layers.some((l) => !l.fork && l.branch === branch);

/** Every layer that shares a stack with `layer`, itself included. */
function stackOf(state, layer) {
  const rootOf = (l) => {
    const seen = new Set();
    let at = l;
    for (;;) {
      seen.add(at);
      const below = belowOf(state.layers, at);
      if (!below || seen.has(below)) return at;
      at = below;
    }
  };
  const root = rootOf(layer);
  return state.layers.filter((l) => rootOf(l) === root);
}

/** Head branches of the open PRs that match `--base` or `--head <branch>`. */
function openPrs(flag, branch) {
  const res = run('gh', [
    ...['pr', 'list', '--state', 'open', flag, branch],
    ...['--limit', '100', '--json', 'headRefName'],
  ]);
  try {
    if (res.ok) return JSON.parse(res.out).map((pr) => pr.headRefName);
  } catch {
    // Reported below as a failed lookup.
  }
  throw new Unread(`could not list the open pull requests for ${branch}`);
}

/**
 * A local branch outside this session that a commit on `layer` could make the
 * provider rewrite or push. Nobody reviewed it, so it holds the stack.
 */
function unpinned(layers, layer, baseHead) {
  const outside = (branch) => !pinnedIn(layers, branch);
  const head = layer.local || layer.remote;
  const [first] = git('rev-list', '--reverse', `${layer.from}..${head}`).split(
    '\n'
  );
  const above = [
    ...(first
      ? git(
          'for-each-ref',
          '--format=%(refname:lstrip=2)',
          `--contains=${first}`,
          'refs/heads'
        ).split('\n')
      : []),
    // A branch that waits for a restack no longer holds these commits.
    ...openPrs('--base', layer.branch).filter((branch) => localHead(branch)),
  ].find(
    (branch) =>
      branch &&
      outside(branch) &&
      // A copy of a reviewed head, also from before a restack, is not above it.
      !layers.some((l) =>
        [l.local, l.to].some((at) => at && contains(at, localHead(branch)))
      )
  );
  if (above) return `${above} builds on it and is not in this session`;
  if (outside(layer.base)) {
    const local = localHead(layer.base);
    if (
      local &&
      baseHead &&
      !contains(baseHead, local) &&
      openPrs('--head', layer.base).length > 0
    )
      return `${layer.base} below it has unpushed commits and is not in this session`;
  }
  return null;
}

/** Why this stack may not be changed or submitted any more, read again now. */
function stackProblem(state, stack) {
  for (const l of stack) {
    const res = run('gh', ['pr', 'view', String(l.pr), '--json', PR_FIELDS]);
    let pr;
    try {
      pr = res.ok ? JSON.parse(res.out) : null;
    } catch {
      pr = null;
    }
    if (!pr) throw new Unread(`the lookup of #${l.pr} failed`);
    if (pr.state !== 'OPEN')
      return `#${l.pr} is now ${String(pr.state).toLowerCase()}`;
    if (pr.headRefName !== l.branch || pr.baseRefName !== l.base)
      return `#${l.pr} now has another head or base branch`;
    const why = unpinned(state.layers, l, l.baseHead);
    if (why) return `#${l.pr}: ${why}`;
  }
  return null;
}

/**
 * The provider's own stack for `branch`: the branches below it, the rest, and
 * what each branch sits on directly.
 */
function providerStack(provider, branch) {
  const why = `could not read ${branch}'s stack from ${provider}`;
  const unread = new Unread(why);
  const res =
    provider === 'graphite'
      ? run('gt', ['state', '--no-interactive'])
      : run(process.execPath, [
          path.join(__dirname, 'run-github-stack-runtime.js'),
          'view',
        ]);
  if (!res.ok) throw unread;
  try {
    if (provider === 'github') {
      const view = JSON.parse(res.out);
      if (view.status !== 'SUCCESS') throw unread;
      let text = view.stdout;
      if (view.stdoutTruncated) {
        // The runtime shortens a long answer, so read it from the source.
        const full = run('gh', ['stack', 'view', '--json']);
        if (!full.ok) throw unread;
        text = full.out;
      }
      // Bottom first, and always the stack of the branch that is checked out.
      const names = JSON.parse(text)
        .branches.filter((b) => !b.isMerged)
        .map((b) => b.name);
      const at = names.indexOf(branch);
      if (at < 0) throw new Stop(why);
      return {
        below: names.slice(0, at),
        others: names.slice(at + 1),
        parents: new Map(
          names.map((name, i) => [name, names.slice(i ? i - 1 : 0, i)])
        ),
      };
    }
    const all = JSON.parse(res.out);
    const parentsOf = (name) =>
      all[name].trunk ? [] : all[name].parents.map((parent) => parent.ref);
    const below = [];
    const queue = parentsOf(branch);
    while (queue.length > 0) {
      const name = queue.shift();
      if (all[name].trunk || below.includes(name)) continue;
      below.push(name);
      queue.push(...parentsOf(name));
    }
    const stack = new Set([branch, ...below]);
    for (let size = 0; size !== stack.size; ) {
      size = stack.size;
      for (const name of Object.keys(all))
        if (parentsOf(name).some((ref) => stack.has(ref))) stack.add(name);
    }
    stack.delete(branch);
    return {
      below,
      others: [...stack].filter((b) => !below.includes(b)),
      parents: new Map([branch, ...stack].map((b) => [b, parentsOf(b)])),
    };
  } catch (error) {
    if (error instanceof Unread) throw error;
    // An answer that isn't JSON is none.
    throw error instanceof SyntaxError ? unread : new Stop(why);
  }
}

/**
 * Why the provider's stack is not the reviewed one. It can hold a branch that
 * only the provider places there, such as an unpublished one that waits for a
 * restack, or link the pinned branches in another way than their PRs do. Run
 * it with `branch` checked out. A read that failed is not an answer, so it throws.
 */
function strangers(state, branch) {
  const pinned = (name) => pinnedIn(state.layers, name);
  const outside = (name) => !pinned(name) && localHead(name);
  try {
    const { below, others, parents } = providerStack(state.provider, branch);
    // Each pinned branch must sit directly on the branch that its PR names.
    const names = [
      ...others,
      ...below,
      ...stackOf(state, layerOf(state, branch)).map((l) => l.branch),
    ];
    const differs = names.find((name) => {
      if (!pinned(name) || !localHead(name)) return false;
      const { base } = layerOf(state, name);
      const on = parents.get(name) || [];
      // The lowest branch of a GitHub stack has no parent listed.
      return on.length > 0
        ? !on.includes(base)
        : pinned(base) && Boolean(localHead(base));
    });
    if (differs)
      return `${state.provider} and the pull requests place ${differs} differently`;
    const other = others.find(outside);
    if (other)
      return `${other} is in the same ${state.provider} stack and not in this session`;
    const lower = below.filter(outside);
    if (lower.length === 0) return null;
    // A submit pushes these too, so they may hold nothing new.
    const live = remoteRefs(
      state.remote,
      lower.map((name) => `refs/heads/${name}`)
    );
    const ahead = lower.find((name) => {
      const remote = live.get(`refs/heads/${name}`);
      // Without its commit here, nobody can say what the branch lacks.
      const known = remote && tryGit('cat-file', '-e', remote) !== null;
      return !known || !contains(remote, localHead(name));
    });
    return ahead
      ? `${ahead} below it is not fully on ${state.remote} and is not in this session`
      : null;
  } catch (error) {
    if (error instanceof Stop && !(error instanceof Unread))
      return error.message;
    throw error;
  }
}

/** Changed files whose names must never be put in a shell command. */
const oddPaths = (from, to) =>
  listed('diff', '--name-only', '--no-renames', '-z', from, to).filter(
    (file) => !PATH_RE.test(file)
  );

/** The open PRs behind the targets, and why the other targets have none. */
function lookUp(targets) {
  const layers = [];
  const skipped = [];
  for (const target of targets) {
    if (!BRANCH_RE.test(target)) {
      skipped.push({ target, why: 'not a usable branch name or number' });
      continue;
    }
    const number = NUMBER_RE.test(target);
    if (number && localHead(target)) {
      skipped.push({ target, why: 'both a branch name and a PR number' });
      continue;
    }
    const res = run('gh', ['pr', 'view', target, '--json', PR_FIELDS]);
    let pr = null;
    try {
      pr = res.ok ? JSON.parse(res.out) : null;
    } catch {
      // Reported below as a failed lookup.
    }
    if (!pr) {
      const none = /no pull requests? found/i.test(res.err);
      skipped.push({
        target,
        why: none ? 'no pull request' : 'the pull request lookup failed',
      });
    } else if (pr.state !== 'OPEN') {
      skipped.push({ target, why: String(pr.state).toLowerCase() });
    } else if (
      !BRANCH_RE.test(pr.headRefName) ||
      !BRANCH_RE.test(pr.baseRefName) ||
      !SHA_RE.test(pr.headRefOid)
    ) {
      skipped.push({ target, why: 'its branch names or head are not usable' });
    } else if (target !== String(number ? pr.number : pr.headRefName)) {
      skipped.push({ target, why: 'the lookup found another pull request' });
    } else if (!layers.some((l) => l.pr === pr.number)) {
      layers.push({
        pr: pr.number,
        branch: pr.headRefName,
        base: pr.baseRefName,
        to: pr.headRefOid,
        fork: pr.isCrossRepository !== false,
        repo: /^https:\/\/([^/]+\/[^/]+\/[^/]+)\/pull\/[0-9]+$/.exec(
          pr.url
        )?.[1],
      });
    }
  }
  return { layers, skipped };
}

/**
 * The remote that has these PRs at these heads, or `moved`: why none does. A
 * remote at another address is only read when no remote is the repository, for
 * example after a rename; `doubt` then says so, and no fix may start.
 */
function findRemote(remotes, layers) {
  const refs = [
    ...new Set(
      layers.flatMap((l) => [
        `refs/pull/${l.pr}/head`,
        `refs/heads/${l.branch}`,
        `refs/heads/${l.base}`,
      ])
    ),
  ];
  let failed = null;
  let moved = null;
  // A mirror can have the PRs but old bases, so the repository goes first.
  const known = remotes.filter((name) => {
    const url = git('remote', 'get-url', name);
    return layers.every((l) => isRepository(url, l.repo));
  });
  for (const name of known.length > 0 ? known : remotes) {
    let found;
    try {
      found = remoteRefs(name, refs);
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      failed = failed || error.message;
      continue;
    }
    const off = layers.find(
      (l) => found.get(`refs/pull/${l.pr}/head`) !== l.to
    );
    if (!off) {
      const doubt =
        known.length > 0
          ? null
          : `the address of ${name} is not known to be ${layers[0].repo || 'the repository of the pull requests'}`;
      return { remote: name, live: found, refs, doubt };
    }
    moved =
      moved ||
      `#${off.pr} moved while it was read, or ${name} is another repository`;
  }
  if (!moved) throw new Stop(failed);
  return { moved };
}

function pin(targets) {
  if (targets.length === 0)
    throw new Stop('name at least one pull request or branch');
  const remotes = reviewRemotes();
  let layers;
  let skipped;
  let at;
  for (let tries = 0; !at || at.moved; tries += 1) {
    if (tries === 2) throw new Stop(at.moved);
    // Someone pushed meanwhile, or GitHub's API is behind: look once more.
    if (tries > 0)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
    ({ layers, skipped } = lookUp(targets));
    if (layers.length === 0) break;
    at = findRemote(remotes, layers);
  }
  // A merged or closed PR has nothing left to review; the others do.
  const unread = skipped
    .filter(({ why }) => !['merged', 'closed'].includes(why))
    .map(({ target }) => target);
  if (layers.length === 0)
    return { status: 'OK', layers, aggregates: [], skipped, unread };
  const { remote, live, refs, doubt } = at;
  // Objects only: no FETCH_HEAD, no tracking ref, no checkout.
  git(
    'fetch',
    '--quiet',
    '--no-tags',
    '--no-write-fetch-head',
    '--refmap=',
    remote,
    ...refs.filter((ref) => live.has(ref))
  );

  for (const l of layers) {
    const base = live.get(`refs/heads/${l.base}`) || belowOf(layers, l)?.to;
    l.from = base ? tryGit('merge-base', base, l.to) : null;
    if (!l.from)
      throw new Stop(`#${l.pr} has no readable merge base with ${l.base}`);
    l.remote = live.get(`refs/heads/${l.branch}`) || null;
    l.local = localHead(l.branch);
    l.step = 'pending';
    l.baseHead = live.get(`refs/heads/${l.base}`) || null;
    if (doubt) l.why = doubt;
    else if (l.fork) l.why = 'its branch is in a fork';
    else if (NUMBER_RE.test(l.branch))
      l.why = 'its branch name can be read as a PR number';
    else if (l.remote !== l.to)
      l.why = 'the remote branch is not at the reviewed head';
    else if (l.local && l.local !== l.to)
      l.why = 'the local branch is not at the reviewed head';
    else {
      try {
        l.why = unpinned(layers, l, l.baseHead) || undefined;
      } catch (error) {
        // The diffs are still good; only fixes need this answer.
        if (!(error instanceof Stop)) throw error;
        l.why = error.message;
      }
    }
  }
  // A submit can push the whole stack, so one unusable layer holds all of it.
  const state = { run: randomBytes(6).toString('hex'), remote, layers };
  for (const l of layers) {
    const bad = stackOf(state, l).find((x) => x.why);
    l.held = bad ? `#${bad.pr}: ${bad.why}` : null;
  }
  const tips = layers.filter(
    (l) => !layers.some((x) => belowOf(layers, x) === l)
  );
  const aggregates = tips.map((tip) => {
    let bottom = tip;
    for (let i = 0; i < layers.length; i += 1)
      bottom = belowOf(layers, bottom) || bottom;
    const outdated = [];
    for (let l = tip, i = 0; l && i < layers.length; i += 1) {
      if (!contains(tip.to, l.to)) outdated.push(l.branch);
      l = belowOf(layers, l);
    }
    return {
      branch: tip.branch,
      from: tryGit('merge-base', bottom.from, tip.to) || bottom.from,
      to: tip.to,
      // Lower branches with commits that the tip was not restacked onto.
      outdated,
    };
  });
  prune();
  save(state);
  return {
    status: 'OK',
    run: state.run,
    layers: layers.map(({ pr, branch, base, from, to, held }) => ({
      pr,
      branch,
      base,
      from,
      to,
      oddPaths: oddPaths(from, to),
      fixable: !held,
      ...(held ? { why: held } : {}),
    })),
    aggregates,
    skipped,
    unread,
    ...(doubt ? { doubt } : {}),
  };
}

/**
 * Can Git's configuration, and with it the hook directory, change with the
 * branch? It can through an include for certain branches, or of a file that a
 * checkout can change.
 */
function branchConfig(inTree) {
  const res = run('git', [
    'config',
    '--null',
    '--show-origin',
    '--get-regexp',
    '^include(if)?\\.',
  ]);
  if (!res.ok) return false;
  const fields = res.out.split('\0');
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const origin = fields[i].replace(/^file:/, '');
    const [key, value = ''] = fields[i + 1].split('\n');
    if (/^includeif\.onbranch:/i.test(key)) return true;
    const file = value.replace(/^~(?=\/)/, os.homedir());
    const from = path.dirname(path.resolve(origin));
    if (inTree(path.isAbsolute(file) ? file : `${from}/${file}`)) return true;
  }
  return false;
}

/** Hooks that Git's configuration defines (`hook.<name>.command`), if enabled. */
function configuredHooks() {
  const pattern = '^hook\\..*\\.(command|enabled)$';
  const res = run('git', ['config', '--null', '--get-regexp', pattern]);
  if (!res.ok && res.code !== 1) return ['(unreadable)'];
  const found = new Map();
  for (const entry of res.out.split('\0').filter(Boolean)) {
    const cut = entry.indexOf('\n');
    const key = cut < 0 ? entry : entry.slice(0, cut);
    const [, name, kind] = /^hook\.(.*)\.(command|enabled)$/s.exec(key);
    found.set(name, {
      ...found.get(name),
      [kind]: cut < 0 ? 'true' : entry.slice(cut + 1),
    });
  }
  return [...found]
    .filter(
      ([, h]) => h.command && !/^(false|no|off|0|)$/i.test(h.enabled ?? 'true')
    )
    .map(([name, h]) => `${name}: ${h.command}`);
}

/**
 * The Git hooks that a checkout, commit, rebase or push here would run. A
 * directory in the working tree changes with every branch, so it counts even
 * when it holds no hook yet.
 */
function activeHooks() {
  const top = git('rev-parse', '--show-toplevel');
  const set = tryGit('config', '--type=path', 'core.hooksPath');
  const dir = set
    ? // Not normalized: after a link, `..` leads elsewhere.
      (path.isAbsolute(set) ? '' : `${top}/`) + set
    : path.resolve(git('rev-parse', '--git-path', 'hooks'));
  /** Where a path leads, also when this branch doesn't have the target. */
  const real = (file, hops = 0) => {
    try {
      return fs.realpathSync(file);
    } catch {
      if (hops > 20 || path.dirname(file) === file) return file;
    }
    const at = path.join(real(path.dirname(file), hops), path.basename(file));
    try {
      return real(
        path.resolve(path.dirname(at), fs.readlinkSync(at)),
        hops + 1
      );
    } catch {
      return at;
    }
  };
  const within = (file, folder) => {
    const rel = path.relative(folder, file);
    return rel !== '..' && !rel.startsWith(`..${path.sep}`);
  };
  const gitDirs = ['--absolute-git-dir', '--git-common-dir'].map((flag) =>
    real(path.resolve(git('rev-parse', flag)))
  );
  /** Is this a place in the working tree that a checkout can change? */
  const tracked = (at) =>
    at !== real(top) &&
    within(at, real(top)) &&
    ![...gitDirs, path.join(real(top), '.git')].some((dir) => within(at, dir));
  /**
   * Does a checkout decide what is there? It does when any step to the file is
   * in the working tree, such as a tracked link that now leads out of it.
   */
  const inTree = (file) => {
    if (real(file) === real(top)) return true;
    const steps = file.split(path.sep).filter(Boolean);
    let at = path.sep;
    for (let hops = 0; steps.length > 0; ) {
      const next = path.join(at, steps.shift());
      if (tracked(next)) return true;
      let link = null;
      try {
        link = fs.readlinkSync(next);
      } catch {
        // Not a link.
      }
      if (link === null) {
        at = next;
        continue;
      }
      hops += 1;
      if (hops > 40) return true;
      steps.unshift(...link.split(path.sep).filter(Boolean));
      if (path.isAbsolute(link)) at = path.sep;
    }
    return false;
  };
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((name) => {
      if (name.includes('.')) return false;
      if (inTree(path.join(dir, name))) return true;
      try {
        const stat = fs.statSync(path.join(dir, name));
        return stat.isFile() && (stat.mode & 0o111) !== 0;
      } catch {
        return false;
      }
    });
  } catch (error) {
    // Without the directory no hook runs; any other error hides what would.
    if (error.code !== 'ENOENT') files = ['(unreadable)'];
  }
  const commands = configuredHooks();
  const fromBranch =
    // Nobody can tell what such a command runs, so it may be the branch's.
    commands.length > 0 ||
    branchConfig(inTree) ||
    inTree(dir) ||
    files.some((name) => inTree(path.join(dir, name)));
  if (!fromBranch && files.length === 0) return null;
  return {
    dir,
    fromBranch,
    files,
    ...(commands.length > 0 ? { commands } : {}),
  };
}

/** `gt repo remote` prints this too, but Graphite is removing that command. */
function graphiteRemote() {
  const file = path.resolve(
    git('rev-parse', '--git-common-dir'),
    '.graphite_repo_config'
  );
  if (!fs.existsSync(file)) return 'origin';
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).remote || 'origin';
  } catch {
    return 'an unknown remote';
  }
}

/** Take the worktree for this run, in one step. True when it is newly taken. */
function hold(run) {
  const own = `${holdDir()}.${run}`;
  fs.rmSync(own, { recursive: true, force: true });
  fs.mkdirSync(own, { mode: 0o700 });
  writePrivate(path.join(own, run), '');
  try {
    // This replaces an empty directory, never one that names a review.
    fs.renameSync(own, holdDir());
    return true;
  } catch (error) {
    fs.rmSync(own, { recursive: true, force: true });
    if (!['ENOTEMPTY', 'EEXIST', 'ENOTDIR', 'EPERM'].includes(error.code))
      throw error;
  }
  const other = holder();
  if (other === run) return false;
  throw new Stop(
    other
      ? `another review (run ${other}) holds this worktree`
      : `${holdDir()} is unreadable; remove it if no other review runs here`
  );
}

function release(run) {
  try {
    fs.unlinkSync(path.join(holdDir(), run));
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    throw new Stop("this review doesn't hold the worktree");
  }
  try {
    fs.rmdirSync(holdDir());
  } catch {
    // Another review has it already.
  }
  return { status: 'OK' };
}

function begin(run, provider) {
  const state = load(run);
  const taken = hold(run);
  try {
    return start(state, provider);
  } catch (error) {
    if (taken) release(run);
    throw error;
  }
}

/**
 * Is this address the repository of the pull requests? Matching refs alone
 * don't prove it, because a mirror has them too. `repo` is host/owner/name.
 * A path or proxy on this machine has no host to compare. An SSH alias has the
 * host that the user's SSH configuration gives it; one that it doesn't know can
 * be such a proxy.
 */
function isRepository(url, repo) {
  if (!repo) return false;
  const [host, ...name] = repo.toLowerCase().split('/');
  const plain = url
    .toLowerCase()
    .replace(/\/+$/, '')
    .replace(/\.git$/, '');
  const [, scheme = '', at, rest] =
    /^([a-z][a-z0-9+.-]*):\/\/(?:[^@/]*@)?([^/:]*)(?::[0-9]+)?(\/.*)$/.exec(
      plain
    ) ||
    /^()(?:[^@/:]+@)?([^/:]+):(.*)$/.exec(plain) ||
    [];
  if (!`/${rest ?? plain}`.endsWith(`/${name.join('/')}`)) return false;
  if (!at || at === host) return true;
  if (/^https?$/.test(scheme)) return ['localhost', '127.0.0.1'].includes(at);
  // This only prints the configuration; it connects to nothing. A `Match` rule
  // can depend on the user in the address.
  const user = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^@/:]+)@/i.exec(url)?.[1];
  const dest = user ? `${user}@${at}` : at;
  const real = /^hostname (.*)$/m.exec(run('ssh', ['-G', '--', dest]).out)?.[1];
  // `github.com-work` is a usual alias; `github.com-work.io` is a real host.
  const alias =
    !at.includes('.') ||
    (at.startsWith(`${host}-`) && !at.slice(host.length).includes('.'));
  if (alias && (!real || real === at)) return true;
  return [at, real].some((name) => name === host || name === `ssh.${host}`);
}

function start(state, provider) {
  const original = currentBranch();
  if (!original) throw new Stop('HEAD is detached');
  // The command puts this name in a shell line when it returns there.
  if (!BRANCH_RE.test(original))
    throw new Stop(
      'the checked-out branch has a name that is unsafe in a shell'
    );
  if (!BRANCH_RE.test(state.remote))
    throw new Stop('the remote has a name that is unsafe in a shell');
  const problem = treeProblem(state, true);
  if (problem) throw new Stop(problem);
  // A push can go to other addresses than the one that was read.
  const refs = state.layers.map((l) => `refs/pull/${l.pr}/head`);
  const read = git('remote', 'get-url', state.remote);
  for (const url of git(
    ...['remote', 'get-url', '--push', '--all', state.remote]
  ).split('\n')) {
    const other = state.layers.find((l) => !isRepository(url, l.repo));
    // The address may hold a password, so it is not repeated.
    if (other)
      throw new Stop(
        `${state.remote} pushes to an address that is not ${other.repo || 'known to be the repository'} of #${other.pr}`
      );
    if (url === read) continue;
    const elsewhere = problemOf(() => {
      const live = remoteRefs(url, refs);
      return state.layers.some((l, i) => live.get(refs[i]) !== l.to);
    });
    if (elsewhere)
      throw new Stop(
        `${state.remote} pushes to an address where the pull requests were not found`
      );
  }
  // The GitHub commands take the remote as an argument; Graphite has its own.
  if (provider === 'graphite') {
    const own = graphiteRemote();
    if (own !== state.remote)
      throw new Stop(
        `Graphite pushes to ${own}, but the pull requests are on ${state.remote}`
      );
  }
  state.untracked = newFiles();
  state.original = original;
  state.originalHead = localHead(original);
  state.provider = provider;
  save(state);
  return {
    status: 'OK',
    original,
    remote: state.remote,
    hooks: activeHooks(),
  };
}

function layerOf(state, branch) {
  const own = state.layers.filter((l) => l.branch === branch);
  const layer = own.find((l) => !l.fork) || own[0];
  if (!layer) throw new Stop(`${branch} is not part of this session`);
  return layer;
}

/**
 * The problem that `check` returns, or the reason that it could not be made. A
 * lost connection must stop the layer like any other failure, unless the caller
 * can try again and asks to `rethrow` it.
 */
function problemOf(check, rethrow = false) {
  try {
    return check();
  } catch (error) {
    if (error instanceof Stop && !(rethrow && error instanceof Unread))
      return error.message;
    throw error;
  }
}

/** Record why a layer stopped, and report what that holds back. */
function stopLayer(state, layer, reason) {
  const from = layer.step;
  layer.step = 'stopped';
  layer.reason = reason;
  // The stop must be recorded, also when Git can't be read any more.
  const headless = problemOf(() => {
    layer.local = localHead(layer.branch);
  });
  // A recovered list already covers this fix. A new read would add later saves.
  const unlisted =
    from === 'ready' && !layer.recoveredList && recordLeftover(state, layer);
  // A commit that failed or never reached its check is looked at first. A
  // provider can also fail after it made one, for example while restacking.
  // A last restack or submit may have changed the remote before it failed.
  if (layer.last) layer.resumeAt = 'remote';
  else if (from === 'pending' || from === 'submitted')
    layer.resumeAt = 'checkout';
  else if (from === 'committed') layer.resumeAt = 'submit';
  else
    layer.resumeAt =
      !headless && layer.local === layer.before ? 'commit' : 'inspect';
  save(state);
  return {
    status: 'STOP',
    branch: layer.branch,
    resumeAt: layer.resumeAt,
    reason,
    ...(headless || unlisted ? { gitError: headless || unlisted } : {}),
    blocked: stackOf(state, layer)
      .filter((l) => l !== layer && l.step !== 'submitted')
      .map((l) => l.branch),
    tree: problemOf(() => treeProblem(state)) || 'clean',
  };
}

/** Why the stack is no longer what was reviewed. */
function notReviewed(state, stack) {
  const live = stackHeads(state, stack);
  for (const l of stack) {
    if (live.get(`refs/heads/${l.branch}`) !== l.remote)
      return `${l.branch} has a new head on ${state.remote}`;
    // The provider's checkout may create a local branch; it must be the reviewed one.
    if (!l.local) l.local = localHead(l.branch) === l.remote ? l.remote : null;
    if (localHead(l.branch) !== l.local)
      return `${l.branch} changed locally since it was reviewed`;
  }
  return null;
}

/** Why a commit now would not hold exactly the named files. */
function unnamed(files) {
  const changed = new Set([
    ...stagedFiles(),
    // Not yet staged. A submodule's directory follows no branch.
    ...listed(
      ...['diff', '--name-only', '--no-renames'],
      ...['--ignore-submodules=all', '-z', 'HEAD']
    ),
  ]);
  const other = [...changed].filter((file) => !files.includes(file));
  if (other.length > 0)
    return `files that the commit doesn't name have changed (${other.join(', ')})`;
  const added = newFiles();
  const same = files.filter((f) => !changed.has(f) && !added.includes(f));
  return same.length > 0
    ? `a named file has no change (${same.join(', ')})`
    : null;
}

/**
 * The look before every checkout: a checkout can already run what a new head
 * brought, and `ready` or `resume` would see that head too late.
 */
function check(run, branch, files) {
  const state = loadActive(run);
  const layer = layerOf(state, branch);
  const stack = stackOf(state, layer);
  // Before a commit: tests can take long, and a commit can restack a branch
  // that somebody attached meanwhile.
  if (layer.step === 'ready') {
    if (files.length === 0)
      throw new Stop('name every changed file with --file before the commit');
    let changed;
    try {
      changed = problemOf(() => {
        if (currentBranch() !== branch || localHead(branch) !== layer.before)
          return 'another branch or commit was checked out during the fix';
        return (
          unnamed(files) ||
          notReviewed(state, stack) ||
          stackProblem(state, stack) ||
          strangers(state, branch)
        );
      }, true);
    } catch (error) {
      if (!(error instanceof Unread)) throw error;
      // The fix is not committed yet, so stopping here would hold every stack.
      return { status: 'STOP', branch, reason: error.message, retry: true };
    }
    return changed
      ? stopLayer(state, layer, changed)
      : { status: 'OK', branch };
  }
  const stopped = stack.find((l) => l.step === 'stopped');
  if (stopped)
    throw new Stop(
      `${stopped.branch} in the same stack stopped: ${stopped.reason}`
    );
  // Recover missed lists before deciding whether another stack can start.
  // A failed read must not permanently stop an unrelated pending branch.
  for (const pending of state.layers) {
    if (!pending.unlisted) continue;
    const error = recordLeftover(state, pending);
    if (error) return { status: 'STOP', branch, reason: error, retry: true };
    save(state);
  }
  const problem =
    layer.held ||
    treeProblem(state) ||
    problemOf(() => notReviewed(state, stack) || overwritten(headsOf(stack)));
  if (!problem) return { status: 'OK', branch };
  if (layer.step === 'pending') return stopLayer(state, layer, problem);
  throw new Stop(problem);
}

function ready(run, branch) {
  const state = loadActive(run);
  const layer = layerOf(state, branch);
  const active = state.layers.find(
    (l) => l !== layer && (l.step === 'ready' || l.step === 'committed')
  );
  if (active) throw new Stop(`${active.branch} is not finished`);
  const stack = stackOf(state, layer);
  const stopped = stack.find((l) => l.step === 'stopped');
  if (stopped)
    throw new Stop(
      `${stopped.branch} in the same stack stopped: ${stopped.reason}`
    );
  if (layer.step !== 'pending')
    throw new Stop(`${branch} was already changed in this cycle`);

  const stop = (reason) => stopLayer(state, layer, reason);
  if (layer.held) return stop(layer.held);
  const problem = treeProblem(state);
  if (problem) return stop(problem);
  if (currentBranch() !== branch)
    return stop(
      `${currentBranch() || 'a detached HEAD'} is checked out instead`
    );
  const changed = problemOf(() => {
    return (
      notReviewed(state, stack) ||
      overwritten(headsOf(stack)) ||
      stackProblem(state, stack) ||
      strangers(state, branch)
    );
  });
  if (changed) return stop(changed);
  // What this branch ignores can differ from the one that the user started on.
  layer.untracked = [...state.untracked, ...newFiles()];
  delete layer.recoveredList;
  layer.before = layer.local;
  layer.step = 'ready';
  save(state);
  return { status: 'OK', branch, head: layer.before };
}

function committed(run, branch, files) {
  const state = loadActive(run);
  const layer = layerOf(state, branch);
  if (layer.step !== 'ready')
    throw new Stop(`${branch} is not ready for a commit`);
  const stop = (reason) => stopLayer(state, layer, reason);
  const problem = treeProblem(state);
  if (problem) return stop(problem);
  if (currentBranch() !== branch)
    return stop(
      `${currentBranch() || 'a detached HEAD'} is checked out instead`
    );
  if (
    git('rev-list', '--parents', '-n', '1', 'HEAD')
      .split(' ')
      .slice(1)
      .join() !== layer.before
  ) {
    return stop('HEAD is not one new commit on the reviewed head');
  }
  const range = [layer.before, 'HEAD'];
  const changed = listed('diff', '--name-only', '--no-renames', '-z', ...range);
  const wrong = [
    ...changed.filter((f) => !files.includes(f)),
    ...files.filter((f) => !changed.includes(f)),
  ];
  if (wrong.length > 0)
    return stop(
      `the commit does not hold exactly the named files (${wrong.join(', ')})`
    );
  layer.local = git('rev-parse', 'HEAD');
  // The next step is a submit, which can push the whole stack.
  const stack = stackOf(state, layer);
  const moved = problemOf(
    () =>
      refresh(state, stack, stackHeads(state, stack)) ||
      stackProblem(state, stack) ||
      strangers(state, branch)
  );
  if (moved) return stop(moved);
  // From here on a stop resumes at the submit.
  layer.step = 'committed';
  save(state);
  return { status: 'OK', branch, head: layer.local, files: changed };
}

/**
 * A branch's own commits, without what a clean restack changes: hashes, line
 * numbers and context.
 */
function ownChange(below, head) {
  const log = git(
    'log',
    '--reverse',
    '--format=%x00%an <%ae>%n%at%n%B',
    '--patch',
    '--unified=0',
    '--binary',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    '--no-color',
    `${below}..${head}`
  );
  const kept = log.split('\n').filter((line) => !/^(index |@@ )/.test(line));
  return createHash('sha256').update(kept.join('\n')).digest('hex');
}

/**
 * The commit of the base branch that a stack's lowest branch now sits on. A
 * GitHub restack also moves the stack onto what was merged meanwhile.
 */
function newerBase(state, layer, local) {
  const ref = `refs/heads/${layer.base}`;
  const live = remoteRefs(state.remote, [ref]).get(ref);
  if (!live) return null;
  const quiet = ['--quiet', '--no-tags', '--no-write-fetch-head', '--refmap='];
  git('fetch', ...quiet, state.remote, ref);
  const onto = tryGit('merge-base', live, local);
  if (!onto || !contains(onto, layer.from)) return null;
  layer.baseHead = live;
  return onto;
}

/**
 * Take over heads the provider moved for a stack that was just changed. A new
 * local head counts only when it is the same commits on the current head below
 * it, and a new remote head only when it is that local head.
 */
function refresh(state, stack, live) {
  for (const l of stack) {
    const local = localHead(l.branch);
    if (local !== l.local) {
      const below = belowOf(stack, l);
      const onto =
        local &&
        (below
          ? localHead(below.branch) || below.remote
          : newerBase(state, l, local));
      const restacked =
        local &&
        onto &&
        contains(local, onto) &&
        ownChange(onto, local) === ownChange(l.from, l.local || l.remote);
      if (!restacked && local !== l.remote)
        return `${l.branch} changed outside this review`;
      if (restacked) l.from = onto;
      l.local = local;
    }
    const remote = live.get(`refs/heads/${l.branch}`) || null;
    if (remote !== l.remote && remote !== l.local)
      return `${l.branch} has a new head on ${state.remote}`;
    l.remote = remote;
  }
  return null;
}

function submitted(run, branch) {
  const state = loadActive(run);
  const layer = layerOf(state, branch);
  if (layer.step !== 'committed')
    throw new Stop(`${branch} has no checked commit to submit`);
  const stop = (reason) => stopLayer(state, layer, reason);
  const problem = treeProblem(state);
  if (problem) return stop(problem);
  if (localHead(branch) !== layer.local)
    return stop('the branch moved after its commit was checked');
  const stack = stackOf(state, layer);
  const moved = problemOf(() => {
    const live = stackHeads(state, stack);
    return live.get(`refs/heads/${branch}`) === layer.local
      ? refresh(state, stack, live)
      : `the commit is not on ${state.remote}`;
  });
  if (moved) return stop(moved);
  layer.step = 'submitted';
  save(state);
  return { status: 'OK', branch, head: layer.local };
}

/** The last look before a restack or submit that finish() listed. */
function resume(run, branch) {
  const state = loadActive(run);
  const layer = layerOf(state, branch);
  const problem = treeProblem(state);
  if (problem) throw new Stop(problem);
  if (currentBranch() !== branch)
    throw new Stop(
      `${currentBranch() || 'a detached HEAD'} is checked out instead`
    );
  const stack = stackOf(state, layer);
  const unfinished = stack.find((l) =>
    ['ready', 'committed', 'stopped'].includes(l.step)
  );
  if (unfinished) throw new Stop(`${unfinished.branch} is not finished`);
  if (!stack.some((l) => l.step === 'submitted'))
    throw new Stop(`nothing was submitted in the stack of ${branch}`);
  const moved =
    refresh(state, stack, stackHeads(state, stack)) ||
    overwritten(headsOf(stack)) ||
    stackProblem(state, stack) ||
    strangers(state, branch);
  if (moved) throw new Stop(moved);
  layer.last = true;
  save(state);
  return { status: 'OK', branch, head: localHead(branch) };
}

function finish(run) {
  const state = loadActive(run);
  // A fix that was left without a commit or a stop can have new files too.
  for (const l of state.layers)
    if (l.unlisted || (l.step === 'ready' && !l.recoveredList))
      recordLeftover(state, l);
  // Retire a name only after observing its absence. An ignored file or a
  // replacement at the same path may still be the user's only copy.
  if (state.uncertain?.length) {
    const top = tryGit('rev-parse', '--show-toplevel');
    if (top)
      state.uncertain = state.uncertain.filter((file) => {
        if (file.includes('\uFFFD')) return true;
        try {
          fs.lstatSync(path.join(top, file));
          return true;
        } catch (error) {
          return error.code !== 'ENOENT';
        }
      });
  }
  // A second read failure must not lose an unlisted marker before save().
  const problem = problemOf(() => treeProblem(state));
  const restack = [];
  const submit = [];
  const held = [];
  const roots = new Set();
  for (const layer of state.layers) {
    const stack = stackOf(state, layer);
    // By PR: a fork's branch can have the same name as one of the stack.
    if (roots.has(stack[0].pr)) continue;
    roots.add(stack[0].pr);
    if (!stack.some((l) => l.step === 'submitted' || l.last)) continue;
    const stopped = stack.find((l) => l.step === 'stopped');
    if (problem || stopped) {
      held.push({
        branches: stack.map((l) => l.branch),
        why: stopped ? `${stopped.branch}: ${stopped.reason}` : problem,
      });
      continue;
    }
    const moved = problemOf(() =>
      refresh(state, stack, stackHeads(state, stack))
    );
    if (moved) {
      held.push({ branches: stack.map((l) => l.branch), why: moved });
      continue;
    }
    // Also with nothing left to push: a PR can have another base by now.
    const changed = problemOf(() => stackProblem(state, stack));
    if (changed) {
      held.push({ branches: stack.map((l) => l.branch), why: changed });
      continue;
    }
    const under = (l) => belowOf(stack, l);
    const head = (l) => l.local || l.remote;
    const stale = stack.filter(
      (l) => under(l) && !contains(head(l), head(under(l)))
    );
    if (stale.length > 0) {
      // Restacking from the lowest changed layer covers everything above it.
      const lowest = new Set(
        stale.map((l) => {
          let from = under(l);
          for (let x = from; x; x = under(x))
            if (stale.includes(x)) from = under(x);
          return from.branch;
        })
      );
      restack.push(...lowest);
    } else {
      const waiting = stack.filter((l) => l.local && l.local !== l.remote);
      submit.push(
        ...waiting
          .filter((l) => !waiting.some((x) => x.base === l.branch))
          .map((l) => l.branch)
      );
    }
  }
  save(state);
  const here = currentBranch();
  const restore =
    !state.original || here === state.original
      ? null
      : {
          branch: state.original,
          inSession: pinnedIn(state.layers, state.original),
        };
  const lost =
    restore &&
    problemOf(() => {
      const head = localHead(state.original);
      if (!head) return `${state.original} is gone`;
      // A branch of this session may have been fixed or restacked since.
      const own = state.layers.find(
        (l) => !l.fork && l.branch === state.original
      )?.local;
      if (head !== state.originalHead && head !== own)
        return `${state.original} moved during the review`;
      return overwritten([head]);
    });
  return {
    status: problem || held.length > 0 ? 'STOP' : 'OK',
    restack,
    submit,
    held,
    tree: problem || 'clean',
    // Restoring comes last, and never over an unfinished step.
    restore: restore && {
      ...restore,
      safe: !problem && !lost && restack.length === 0 && submit.length === 0,
      ...(lost ? { why: lost } : {}),
    },
    layers: state.layers.map((l) => ({
      branch: l.branch,
      step: l.step,
      ...(l.step === 'stopped'
        ? { reason: l.reason, resumeAt: l.resumeAt }
        : {}),
      onRemote: !l.local || l.local === l.remote,
    })),
  };
}

function main(argv) {
  const [op, ...rest] = argv;
  const files = [];
  const words = [];
  let reason = null;
  let run = null;
  let unknown = false;
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--file' && rest[i + 1]) files.push(rest[(i += 1)]);
    else if (rest[i] === '--reason' && rest[i + 1]) reason = rest[(i += 1)];
    else if (rest[i] === '--run' && rest[i + 1]) run = rest[(i += 1)];
    else if (rest[i].startsWith('--')) unknown = true;
    else words.push(rest[i]);
  }
  const one = words.length === 1;
  const ops = {
    pin: () => pin(words),
    begin:
      one &&
      ['graphite', 'github'].includes(words[0]) &&
      (() => begin(run, words[0])),
    check: one && (() => check(run, words[0], files)),
    ready: one && (() => ready(run, words[0])),
    committed:
      one && files.length > 0 && (() => committed(run, words[0], files)),
    submitted: one && (() => submitted(run, words[0])),
    stop:
      one &&
      reason &&
      (() => {
        const state = load(run);
        return stopLayer(state, layerOf(state, words[0]), reason.slice(0, 300));
      }),
    finish: () => finish(run),
    release: () => release(run),
    resume: one && (() => resume(run, words[0])),
  };
  const odd =
    files.some((file) => !PATH_RE.test(file)) ||
    (op === 'pin' ? run !== null : !RUN_RE.test(run || ''));
  if (odd || unknown || !Object.hasOwn(ops, op || '') || !ops[op]) {
    console.error(
      'usage: session-review-layers.js pin <pr|branch>... or begin|check|ready|committed|submitted|stop|finish|resume|release --run <run> (see the file header)'
    );
    return 1;
  }
  let result;
  // The user has not allowed any program yet.
  if (op === 'pin' || op === 'begin') withoutFilters();
  try {
    result = ops[op]();
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    result = { status: 'STOP', reason: error.message };
  }
  console.log(JSON.stringify(result, null, 2));
  return 0;
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}
