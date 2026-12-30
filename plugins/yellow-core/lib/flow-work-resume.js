#!/usr/bin/env node

/**
 * flow-work-resume.js — evidence that `/flow:work` already did a piece of
 * work, so a fresh session that resumes an interrupted run neither redoes it
 * nor skips work that never happened.
 *
 * Two read-only modes, each printing one JSON object on stdout:
 *
 *   committed-steps --plan-file <file> [--base <ref>]   (or --plan <path>)
 *     Single-branch runs. Phase 2 commits a step before it ticks the step's
 *     plan checkbox, so a session lost in between leaves a committed step
 *     unticked. Each step commit carries a `Flow-Work-Step: <plan>#<N>`
 *     trailer; this mode lists the step numbers whose trailer names this
 *     plan on commits in <merge-base(HEAD, base)>..HEAD. Only the trailer
 *     block counts, and only for this plan path, so an unrelated commit with
 *     a similar subject (or the same words in its body) is never evidence.
 *     -> {"status":"OK","plan":"plans/x.md","base":"origin/main","steps":[1]}
 *
 *   stack-item --branch <name> --base <expected-base> [--trunk <trunk>]
 *              [--repo <owner/name|host/owner/name>]
 *     Stack runs. Phase 1b submits an item and then writes `## Stack
 *     Progress`; a session lost in between leaves a submitted item
 *     unticked. This mode looks for the item's pull request with `gh` and
 *     checks it against the intended repository, head branch, stack base and
 *     local branch tip. It never runs `gt`: the same check serves Graphite
 *     and GitHub-native stacks, and works before or without Graphite.
 *     It also answers for an item whose branch is gone (deleted after its PR
 *     merged): only a merge into the supplied --trunk whose head this
 *     checkout's HEAD reflog holds is SUBMITTED with `branchDeleted: true`.
 *     -> {"status":"SUBMITTED"|"NOT_SUBMITTED"|"MISMATCH"|"UNAVAILABLE",
 *         "localBranch": true|false, ...}
 *
 * HARD RULES:
 *   - Never mutates anything: no git writes, no plan edits, no gh writes.
 *     The command applies the repair after reading the result.
 *   - Runs every tool with an argument vector (no shell), so a branch or
 *     plan name is never re-parsed.
 *   - "Could not read the evidence" (UNAVAILABLE / ERROR) is never folded
 *     into "no evidence" (NOT_SUBMITTED / empty steps). Only a definite
 *     answer lets the caller tick a box or leave one empty.
 *   - Anything ambiguous (several PRs, a base or head that does not match)
 *     is MISMATCH, and the caller leaves the plan and branches as they are.
 *
 * Exit status is 0 whenever a JSON result was printed, 2 on a usage error.
 */

'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const { devNull } = require('os');
const path = require('path');

const TRAILER_KEY = 'Flow-Work-Step';
const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const PR_LIMIT = 20;
const REPO =
  /^(?:([A-Za-z0-9][A-Za-z0-9.-]*(?::\d+)?)\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/;
const GH_MISSING =
  'gh is not installed. Install the GitHub CLI or check the pull request by hand.';

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 16 * 1024 * 1024,
    ...opts,
  });
  return {
    ok: !result.error && result.status === 0,
    missing: Boolean(result.error && result.error.code === 'ENOENT'),
    status: result.status,
    stdout: result.stdout || '',
    stderr: (result.stderr || '').toString().trim(),
  };
}

function git(args, cwd, opts) {
  // A replace ref can change an ancestor's message or parents without
  // moving either tip. Use the original objects throughout the check.
  return run('git', ['--no-replace-objects', ...args], { cwd, ...opts });
}

// rev-parse tries other namespaces, even for a fully qualified name. A tag
// named refs/heads/x is not evidence that the local branch x exists.
function missingBranch(branch, cwd) {
  const exists = git(['show-ref', '--verify', '--quiet', branch], cwd);
  if (exists.stderr) return undefined;
  if (exists.ok) return false;
  if (exists.status !== 1) return undefined;
  // show-ref --quiet also exits 1 for a malformed loose ref. Check for
  // diagnostics and conflicting evidence before declaring it absent.
  const refs = git(['for-each-ref', '--format=%(refname)', branch], cwd);
  if (!refs.ok || refs.stderr || refs.stdout.split('\n').includes(branch))
    return undefined;
  return true;
}

// Check the command status and the entire ID before using a Git result.
// Each caller decides whether a missing or ambiguous ref is recoverable.
function objectId(result) {
  const oid = result.stdout.trim();
  return result.ok && OID.test(oid) ? oid : undefined;
}

// Read the exact ref and its ID together. An earlier rev-parse result
// can be stale even when a later existence check still succeeds.
function exactRefId(ref, cwd) {
  const result = git(['show-ref', '--verify', '--hash', ref], cwd);
  // Both an absent ref and a failed lookup can exit nonzero. Only the
  // caller with separate absence evidence can report a deleted branch.
  if ([1, 128].includes(result.status)) return null;
  return result.stderr ? undefined : objectId(result);
}

// Only a detached checkout reads HEAD directly. A null result means an
// unborn or deleted branch. Failed reads remain indeterminate.
function commitAt(ref, cwd) {
  if (ref !== 'HEAD') {
    if (!ref.startsWith('refs/')) return undefined;
    const id = exactRefId(ref, cwd);
    if (id === null) return missingBranch(ref, cwd) ? null : undefined;
    if (!id) return undefined;
    ref = id;
  }
  const result = git(
    ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`],
    cwd
  );
  return result.stderr ? undefined : objectId(result);
}

function symbolicRef(name, cwd) {
  const ref = git(['symbolic-ref', '-q', name], cwd);
  if (ref.stderr) return undefined;
  if (ref.ok) return ref.stdout.trim() || undefined;
  return ref.status === 1 ? null : undefined; // absent/detached or unreadable
}

// Same rule as /flow:work Phase 1b step 1: a valid ref name with no shell
// metacharacters, quotes or whitespace.
function validBranchName(name, cwd) {
  if (typeof name !== 'string' || name.length === 0) return false;
  if (/[$`;&|()<>'"\s\\]/.test(name)) return false;
  return git(['check-ref-format', '--branch', name], cwd).ok;
}

const KNOWN_FLAGS = new Set([
  'plan',
  'plan-file',
  'base',
  'branch',
  'trunk',
  'repo',
]);

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) return { error: `unexpected argument: ${arg}` };
    const key = arg.slice(2);
    if (!KNOWN_FLAGS.has(key)) return { error: `unknown option: --${key}` };
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      return { error: `missing value for --${key}` };
    }
    opts[key] = value;
    i += 1;
  }
  return { opts };
}

function repoRoot(cwd) {
  const top = git(['rev-parse', '--show-toplevel'], cwd);
  return top.ok ? top.stdout.trim() : null;
}

// Repository-relative, forward-slash plan path, so the trailer written on one
// machine matches the path read on another.
// Validate the path exactly as supplied, before any normalisation, so an
// absolute path or a `..`/`.` component is rejected rather than resolved
// away. The allowlist matches the characters the trailer is written with.
// Exported for tests.
function validatePlanPath(plan, root) {
  if (typeof plan !== 'string' || plan.length === 0) return null;
  if (!/^[A-Za-z0-9._/-]+$/.test(plan)) return null;
  if (plan.startsWith('/') || !plan.endsWith('.md')) return null;
  const parts = plan.split('/');
  if (
    parts.some((c) => c === '' || c === '.' || c === '..' || c.startsWith('-'))
  ) {
    return null;
  }
  // Containment, checked separately: resolved against the repository root,
  // it must stay inside it.
  const rel = path.relative(root, path.resolve(root, plan));
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return plan;
}

function defaultBase(cwd) {
  const head = 'refs/remotes/origin/HEAD';
  const target = symbolicRef(head, cwd);
  if (target === undefined) return undefined;
  // A renamed default can leave a dangling target and an unrelated
  // main branch. Resolve the named ref exactly or stop the scan.
  if (target)
    return target.startsWith('refs/remotes/origin/') ? target : undefined;
  if (missingBranch(head, cwd) !== true) return undefined;
  for (const ref of [
    'refs/remotes/origin/main',
    'refs/remotes/origin/master',
    'refs/heads/main',
    'refs/heads/master',
  ]) {
    const missing = missingBranch(ref, cwd);
    if (missing === undefined) return undefined;
    if (!missing) return ref;
  }
  return null;
}

// --quiet suppresses Git's ambiguity warning and can silently select a tag
// instead of the branch named by --base. Ask for a qualified ref on ambiguity.
function resolveBase(ref, cwd) {
  // Reject options directly, including on Git without --end-of-options.
  if (ref.startsWith('-')) return null;
  if (ref.startsWith('refs/')) {
    // Even refs/heads/x can also name refs/tags/refs/heads/x. Peel
    // the object found by exact lookup so Git cannot choose again.
    const id = exactRefId(ref, cwd);
    if (!id) return null;
    ref = id;
  }
  const result = git(
    [
      '-c',
      'core.warnAmbiguousRefs=true',
      'rev-parse',
      '--verify',
      `${ref}^{commit}`,
    ],
    cwd
  );
  const oid = objectId(result);
  if (!oid) return null;
  return result.stderr ? undefined : oid;
}

/**
 * Parse trailer values ("<plan>#<N>") and keep the step numbers for `plan`.
 * Exported for tests.
 */
function stepsFromTrailerValues(values, plan) {
  const steps = new Set();
  for (const raw of values) {
    const value = raw.trim();
    const hash = value.lastIndexOf('#');
    if (hash <= 0) continue;
    if (value.slice(0, hash) !== plan) continue;
    const num = value.slice(hash + 1);
    if (!/^[1-9][0-9]{0,5}$/.test(num)) continue;
    steps.add(Number(num));
  }
  return [...steps].sort((a, b) => a - b);
}

// Read the plan path from a file the command wrote with the Write tool, so
// the path never passes through a shell command line.
function readPlanFile(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return { error: `cannot read --plan-file: ${err.code || err.message}` };
  }
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length !== 1) {
    return { error: '--plan-file must hold exactly one line: the plan path' };
  }
  return { plan: lines[0] };
}

function resolvePlan(opts, cwd) {
  let raw = opts.plan;
  if (opts['plan-file'] !== undefined) {
    const read = readPlanFile(opts['plan-file']);
    if (read.error) return read;
    raw = read.plan;
  }
  if (!raw) return { error: 'committed-steps needs --plan-file (or --plan)' };
  const root = repoRoot(cwd);
  if (!root) return { error: 'not inside a git repository' };
  const plan = validatePlanPath(raw, root);
  if (!plan) {
    return {
      error: `unsafe plan path (must be a .md file inside the repository, letters, digits, . _ / - only): ${JSON.stringify(raw)}`,
    };
  }
  return checkPlanFile(plan, root);
}

function checkPlanFile(plan, root) {
  const file = path.join(root, plan);
  try {
    if (!fs.lstatSync(file).isFile())
      return { error: `plan is not a regular file: ${plan}` };
    // A symlinked directory can pass the lexical checks.
    const real = path.relative(fs.realpathSync(root), fs.realpathSync(file));
    if (real !== plan.split('/').join(path.sep))
      return { error: `plan path crosses a symlink: ${plan}` };
    return { plan };
  } catch (err) {
    return { error: `cannot inspect plan ${plan}: ${err.code || err.message}` };
  }
}

// The default is only a guess. Existing Graphite metadata can disprove
// it even when origin/HEAD is a perfectly readable branch. Never invoke
// the provider or choose another base on the strength of this file.
function hasOneTrunk({ trunk, trunks }) {
  if (typeof trunk !== 'string' || !trunk) return false;
  if (trunks === undefined) return true;
  return (
    Array.isArray(trunks) && trunks.length === 1 && trunks[0]?.name === trunk
  );
}

function agreesWithTrunk(config, ref, oid, cwd) {
  if (!hasOneTrunk(config)) return false;
  const { trunk, remote = 'origin' } = config;
  const local = 'refs/heads/' + trunk;
  if (ref === local) return true;
  if (ref !== 'refs/remotes/' + remote + '/' + trunk) return false;
  const localOid = resolveBase(local, cwd);
  if (!localOid) return false;
  if (localOid === oid) return true;
  // Fetch can advance the remote without moving the local branch. The
  // remote must include all local trunk commits before we use its range.
  const ancestor = git(['merge-base', '--is-ancestor', localOid, oid], cwd);
  return ancestor.ok && !ancestor.stderr;
}

function checkDefaultTrunk(ref, oid, cwd) {
  const common = git(['rev-parse', '--git-common-dir'], cwd);
  if (!common.ok || common.stderr || !common.stdout.trim()) return false;
  const file = path.resolve(
    cwd,
    common.stdout.replace(/\n$/, ''),
    '.graphite_repo_config'
  );
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) return true;
    if (!stat.isFile()) return false;
    const config = JSON.parse(fs.readFileSync(file, 'utf8'));
    return agreesWithTrunk(config, ref, oid, cwd);
  } catch {
    return false;
  }
}

function resolveTrunk(requested, cwd) {
  const baseRef = requested ?? defaultBase(cwd);
  if (baseRef === undefined)
    return { error: 'cannot read the default trunk refs' };
  if (baseRef === null)
    return {
      error:
        'no trunk ref found (tried origin/HEAD, origin/main, origin/master, main, master); pass --base',
    };
  const base = requested ?? baseRef.replace(/^refs\/(heads|remotes)\//, '');
  const baseOid = resolveBase(baseRef, cwd);
  if (baseOid === null)
    return {
      base,
      error:
        requested === undefined
          ? `default base ref not found or unreadable: ${base}. Refresh origin/HEAD or pass a verified --base`
          : `base ref not found or unreadable: ${base}`,
    };
  if (baseOid === undefined)
    return {
      base,
      error: `cannot resolve ${base} unambiguously, pass a qualified --base ref`,
    };
  return { base, baseRef, baseOid };
}

function checkoutRefs(requested, cwd) {
  const trunk = resolveTrunk(requested, cwd);
  if (trunk.error) return trunk;
  if (
    requested === undefined &&
    !checkDefaultTrunk(trunk.baseRef, trunk.baseOid, cwd)
  )
    return {
      base: trunk.base,
      error:
        'cannot confirm the default base against local Graphite metadata. Verify the intended trunk and pass --base explicitly.',
    };
  const branch = symbolicRef('HEAD', cwd);
  const ref = branch ?? 'HEAD';
  const head = branch === undefined ? undefined : commitAt(ref, cwd);
  // Reading an exact ref still succeeds after switching to a different
  // branch at the same commit. Check the selection around the tip read.
  if (head === undefined || symbolicRef('HEAD', cwd) !== branch)
    return { base: trunk.base, error: 'cannot read HEAD' };
  return { ...trunk, ref, head };
}

function sameRefs(before, after) {
  return (
    before.ref === after.ref &&
    before.head === after.head &&
    before.baseRef === after.baseRef &&
    before.baseOid === after.baseOid
  );
}

function trailerLog(range, separators, cwd) {
  // Unfold each parsed value to one line. A control character used as a
  // delimiter can itself occur inside an unrelated trailer value.
  const log = git(
    [
      '-c',
      `trailer.separators=${separators}`,
      'log',
      '-z',
      '--encoding=UTF-8',
      '--no-show-signature',
      `--format=%(trailers:key=${TRAILER_KEY},valueonly,unfold,separator=%x0a)`,
      range,
      '--',
    ],
    cwd
  );
  if (!log.ok) return { error: `git log failed: ${log.stderr}` };
  return { values: log.stdout.split(/[\0\n]/) };
}

function trailerConfig(args, cwd) {
  // GIT_CONFIG redirects git config alone. Read the same settings as git log.
  const result = git(['config', ...args], cwd, {
    encoding: 'buffer',
    env: { ...process.env, GIT_CONFIG: undefined },
  });
  try {
    // A literal U+FFFD in a marker is valid. Detect bad bytes before
    // decoding can turn them into the same character.
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    return { ...result, stdout: decoder.decode(result.stdout) };
  } catch {
    return { ok: false, stderr: 'invalid Git configuration encoding' };
  }
}

function readTrailers({ head, base, baseOid }, cwd) {
  if (head === null) return { values: [] }; // unborn branch
  const mb = git(['merge-base', head, baseOid], cwd);
  if (!mb.ok) return { error: `no merge base between HEAD and ${base}` };
  const separators = trailerConfig(['--get', 'trailer.separators'], cwd);
  if (!separators.ok && (separators.status !== 1 || separators.stderr)) {
    return { error: 'cannot read Git trailer separators' };
  }
  return scanTrailers(
    `${mb.stdout.trim()}..${head}`,
    separators.stdout.replace(/\n$/, ''),
    cwd
  );
}

function scanTrailers(range, configured, cwd) {
  const key = TRAILER_KEY.toLowerCase();
  const usable = [...configured]
    .filter((char) => !key.includes(char.toLowerCase()))
    .join('');
  const options = trailerOptions(cwd);
  if (!options) return { error: 'cannot read Git trailer aliases' };
  if (usable === configured && !options.args.length)
    return trailerLog(range, `:${usable}`, cwd);
  return scanStepBlocks(range, configured, usable, options, cwd);
}

function configEntries(pattern, cwd) {
  const config = trailerConfig(['--null', '--get-regexp', pattern], cwd);
  if (config.stderr) return null;
  if (config.status === 1 && !config.stdout) return [];
  if (!config.ok || !config.stdout.endsWith('\0')) return null;
  return config.stdout.slice(0, -1).split('\0');
}

// Git recognizes mixed prose and trailers when a configured token is
// present. Register the name and the effective output key with an inert
// placement setting. Never replay a key rewrite or a helper command.
function trailerOptions(cwd) {
  const entries = configEntries(
    '^trailer\\..*\\.(key|where|ifexists|ifmissing|cmd|command)$',
    cwd
  );
  if (!entries) return null;
  const keys = new Map();
  for (const entry of entries) {
    const setting = /^trailer\.(.*)\.([a-z]+)\n([\s\S]*)$/.exec(entry);
    if (!setting) return null;
    const name = setting[1].toLowerCase();
    if (setting[2] === 'key') keys.set(name, setting[3]);
    else if (!keys.has(name)) keys.set(name, '');
  }
  return recognitionOptions(keys);
}

function recognitionOptions(keys) {
  const names = new Set();
  for (const value of [...keys.keys(), ...keys.values()]) {
    const token = /^[a-z0-9-]+/i.exec(value);
    if (token) names.add(token[0].toLowerCase());
  }
  const args = [...names].flatMap((name) => [
    '-c',
    `trailer.${name}.where=end`,
  ]);
  return { names, args };
}

// Replay just the comment settings in Git's configuration order. Git
// before 2.45 ignores commentString, while newer Git treats the names
// as aliases. Let the same Git that reads the log choose its marker.
function parserOptions(cwd, normalize, trailers) {
  const entries = configEntries('^core\\.comment(char|string)$', cwd);
  if (!entries) return null;
  const comments = [];
  for (const entry of entries) {
    const setting = /^(core\.comment(?:char|string))\n([\s\S]*)$/.exec(entry);
    if (!setting) return null;
    comments.push('-c', `${setting[1]}=${setting[2]}`);
  }
  const marker =
    normalize && comments.length ? commentMarker(comments, cwd) : '#';
  return (
    marker && {
      args: [...comments, ...trailers.args],
      marker,
      names: trailers.names,
    }
  );
}

// Ask this Git to comment one blank line. Strip only the final LF, since
// a valid marker can itself contain a carriage return or trailing spaces.
function commentMarker(comments, cwd) {
  const probe = isolatedGit(
    [...comments, 'stripspace', '--comment-lines'],
    cwd,
    '\n'
  );
  if (!probe.ok || probe.stderr || !/^[^\n]+\n$/.test(probe.stdout))
    return null;
  return probe.stdout.slice(0, -1);
}

function scanStepBlocks(range, configured, usable, trailers, cwd) {
  const options = parserOptions(cwd, configured !== usable, trailers);
  if (!options) return { error: 'cannot read Git comment marker' };
  // Git decides whether a whole paragraph is a trailer block before it
  // filters keys. Two partial scans can both miss a block with mixed keys.
  const log = git(
    [
      'log',
      '-z',
      '--encoding=UTF-8',
      '--no-show-signature',
      '--format=%B',
      '--no-notes',
      '--basic-regexp',
      '--regexp-ignore-case',
      `--grep=^${TRAILER_KEY}`,
      range,
      '--',
    ],
    cwd
  );
  if (!log.ok)
    return { error: 'cannot read commits with custom trailer separators' };
  const values = [];
  for (const message of log.stdout.split('\0')) {
    if (!message) continue;
    const result = parseStepBlock(message, configured, usable, options, cwd);
    if (result.error) return result;
    for (const value of result.values) values.push(value);
  }
  return { values };
}

function replaceDelimiter(field, index, usable, { names, marker }) {
  const key = field.slice(0, index);
  // In RefsWissue:42 the colon belongs to the value when Refs is a
  // configured token. Otherwise leave a possible colon key intact.
  if (field.endsWith(':') && !names.has(key.trimEnd().toLowerCase()))
    return field;
  // A synthesized colon can turn a real trailer into a comment. Git allows
  // a space before the colon, or the space alone if it is a separator.
  let delimiter = ':';
  if (marker.startsWith(key + ':'))
    delimiter = usable.includes(' ') ? ' ' : ' :';
  return key + delimiter + field.slice(index + 1);
}

// W splits Flow-Work-Step but can end flow-work-stepW or Reviewed-byW.
// Translate the first configured delimiter of each key in memory. Keep
// colon keys and still-usable step delimiters intact. Git owns paragraph
// boundaries, continuations and the final decision to accept a trailer.
function normalizeField(field, configured, usable, options) {
  const step = /^Flow-Work-Step[ \t]*([^ \t])/i.exec(field);
  if (step && (step[1] === ':' || usable.includes(step[1]))) return field;
  for (let i = 0; i < field.length; i++) {
    if (!configured.includes(field[i])) continue;
    if (!i || usable.includes(field[i])) return field;
    return replaceDelimiter(field, i, usable, options);
  }
  return field;
}

// Keep both the marker probe and trailer parser independent of aliases
// from the worktree, shared Git directory, user, system or command line.
function isolatedGit(args, cwd, input) {
  return git(args, cwd, {
    input,
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_DIR: devNull,
      GIT_COMMON_DIR: devNull,
      GIT_CONFIG_GLOBAL: devNull,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_COUNT: '0',
      GIT_CONFIG_PARAMETERS: '',
    },
  });
}

function parseStepBlock(message, configured, usable, options, cwd) {
  // Git splits on LF. Neither a comment nor a CR inside its marker is
  // the start of a trailer to normalize.
  const input =
    configured === usable
      ? message
      : message.replace(/(?<=^|\n)[a-z0-9-]+[ \t]*.?/gi, (field, offset) =>
          message.startsWith(options.marker, offset)
            ? field
            : normalizeField(field, configured, usable, options)
        );
  const parsed = isolatedGit(
    [
      ...options.args,
      '-c',
      `trailer.separators=:${usable}`,
      'interpret-trailers',
      '--parse',
      '--no-divider',
    ],
    cwd,
    input
  );
  if (!parsed.ok || parsed.stderr)
    return { error: 'cannot parse custom step trailers' };
  const values = [];
  for (const line of parsed.stdout.split('\n')) {
    const match = /^Flow-Work-Step:(.*)$/i.exec(line);
    if (match) values.push(match[1]);
  }
  return { values };
}

function committedSteps(opts, cwd) {
  const { plan, error } = resolvePlan(opts, cwd);
  if (error) return { status: 'ERROR', detail: error };
  const refs = checkoutRefs(opts.base, cwd);
  const { base } = refs;
  if (refs.error) return { status: 'ERROR', plan, base, detail: refs.error };
  const trailers = readTrailers(refs, cwd);
  if (trailers.error)
    return { status: 'ERROR', plan, base, detail: trailers.error };
  if (!sameRefs(refs, checkoutRefs(opts.base, cwd)))
    return {
      status: 'ERROR',
      plan,
      base,
      detail: 'checkout or base changed during the resume check, retry',
    };
  return {
    status: 'OK',
    plan,
    base,
    steps: stepsFromTrailerValues(trailers.values, plan),
  };
}

/**
 * Decide an item's state from `gh pr list` rows. Pure; exported for tests.
 *
 * `localHead` is the local branch tip SHA, or null when there is no local
 * branch. `trunk` is the stack trunk: GitHub retargets a stacked PR to the
 * trunk once the PR below it merges, so a MERGED PR may target either the
 * planned base or the trunk. `inReflog(sha)` says whether this checkout's
 * HEAD reflog holds a commit; it is the evidence that a merged PR whose
 * branch was deleted was built here and is not an older PR that reused the
 * branch name.
 */
function classifyStackItem({
  branch,
  base,
  trunk = null,
  rows,
  localHead,
  inReflog = () => false,
}) {
  const localBranch = Boolean(localHead);
  const own = rows.filter(
    (r) => r && r.isCrossRepository === false && r.headRefName === branch
  );
  // A closed, unmerged PR is not a submission of the current branch.
  const live = own.filter((r) => r.state === 'OPEN' || r.state === 'MERGED');
  if (live.length === 0) {
    return {
      status: 'NOT_SUBMITTED',
      localBranch,
      detail: localBranch
        ? `no open or merged pull request has head ${branch}`
        : `no branch ${branch} and no open or merged pull request for it; the item has not been built`,
    };
  }
  if (live.length > 1) {
    return {
      status: 'MISMATCH',
      localBranch,
      prs: live.map((r) => ({ number: r.number, url: r.url, state: r.state })),
      detail: `${live.length} pull requests have head ${branch}; check which one belongs to this plan`,
    };
  }
  const pr = live[0];
  const summary = {
    number: pr.number,
    url: pr.url,
    state: pr.state,
    base: pr.baseRefName,
    headOid: pr.headRefOid,
  };
  const baseOk =
    pr.baseRefName === base ||
    (pr.state === 'MERGED' &&
      typeof trunk === 'string' &&
      trunk.length > 0 &&
      pr.baseRefName === trunk);
  if (!baseOk) {
    return {
      status: 'MISMATCH',
      localBranch,
      pr: summary,
      detail: `PR #${pr.number} targets ${pr.baseRefName}, but the plan stacks ${branch} on ${base}`,
    };
  }
  if (!localHead) {
    if (pr.state !== 'MERGED') {
      return {
        status: 'MISMATCH',
        localBranch,
        pr: summary,
        detail: `PR #${pr.number} is open but there is no local branch ${branch}; fetch it before resuming`,
      };
    }
    // The branch was deleted after the merge (sync prune, auto-delete). Tick
    // the item only when this checkout built the PR head; otherwise it may
    // be an older PR that reused the branch name.
    // Only a merge into trunk lets the next item restack on trunk. A PR
    // merged into its parent branch leaves its code off trunk.
    if (!trunk) {
      return {
        status: 'UNAVAILABLE',
        localBranch,
        pr: summary,
        detail: `supply --trunk to verify where PR #${pr.number} landed after ${branch} was deleted`,
      };
    }
    if (pr.baseRefName !== trunk) {
      return {
        status: 'MISMATCH',
        localBranch,
        pr: summary,
        detail: `merged PR #${pr.number} was merged into ${pr.baseRefName}, not trunk, and ${branch} is gone; check where its code landed, then tick the row by hand`,
      };
    }
    const seen = typeof pr.headRefOid === 'string' && inReflog(pr.headRefOid);
    if (seen === null) {
      return {
        status: 'UNAVAILABLE',
        localBranch,
        pr: summary,
        detail: 'cannot read the local HEAD reflog',
      };
    }
    if (seen) {
      return {
        status: 'SUBMITTED',
        localBranch,
        branchDeleted: true,
        pr: summary,
      };
    }
    return {
      status: 'MISMATCH',
      localBranch,
      pr: summary,
      detail: `merged PR #${pr.number} has head ${branch}, but the branch is gone and this checkout never had its head commit ${String(pr.headRefOid || 'unknown').slice(0, 12)}; if it is this item, tick the row by hand, otherwise rename the item`,
    };
  }
  // Both states need the PR head to be the local tip. A merged PR whose head
  // differs is most likely an earlier use of the same branch name, and
  // ticking the row would skip an item that was never built.
  if (pr.headRefOid !== localHead) {
    const fix =
      pr.state === 'MERGED'
        ? 'it may be an older PR that reused this branch name; check it, then tick or rename the item by hand'
        : 'push or reset the branch before resuming';
    return {
      status: 'MISMATCH',
      localBranch,
      pr: summary,
      localHead,
      detail: `local ${branch} is at ${localHead.slice(0, 12)} but ${pr.state.toLowerCase()} PR #${pr.number} is at ${String(pr.headRefOid || 'unknown').slice(0, 12)}; ${fix}`,
    };
  }
  return { status: 'SUBMITTED', localBranch, pr: summary, localHead };
}

// SHAs in this checkout's HEAD reflog. Read lazily: only a merged PR with no
// local branch needs it.
function headReflog(cwd) {
  let shas = null;
  return (sha) => {
    if (shas === null) {
      const log = git(['reflog', 'show', '--format=%H', 'HEAD', '--'], cwd);
      if (!log.ok) return null;
      shas = new Set(log.stdout.split('\n').map((l) => l.trim()));
    }
    return OID.test(sha) && shas.has(sha);
  };
}

function repositoryFromUrl(url) {
  if (!url.startsWith('https://')) return null;
  const match = REPO.exec(url.slice('https://'.length));
  if (!match?.[1]) return null;
  return { repo: match[2], qualified: match[0] };
}

// A slug alone can select a different default host on the next gh call.
// Resolve an explicit slug too, even if the checkout has no remote.
function resolveRepository(requested, cwd) {
  const view = run(
    'gh',
    [
      'repo',
      'view',
      ...(requested ? [requested] : []),
      '--json',
      'url',
      '--jq',
      '.url',
    ],
    { cwd }
  );
  if (view.missing) return { error: GH_MISSING };
  const result = repositoryFromUrl(view.stdout.trim());
  if (!view.ok || !result) {
    return {
      error: `gh could not resolve the repository (${view.stderr || 'invalid URL'}). Check --repo and gh auth status.`,
    };
  }
  const names = [result.repo.toLowerCase(), result.qualified.toLowerCase()];
  if (requested && !names.includes(requested.toLowerCase())) {
    return { error: 'gh resolved a different repository than --repo' };
  }
  return result;
}

function matchesPrUrl({ number, url }, qualified) {
  if (!Number.isSafeInteger(number) || number < 1 || typeof url !== 'string')
    return false;
  return (
    url.toLowerCase() === `https://${qualified.toLowerCase()}/pull/${number}`
  );
}

function hasStackRefs({ baseRefName, headRefOid }) {
  return (
    typeof baseRefName === 'string' &&
    baseRefName.length > 0 &&
    typeof headRefOid === 'string' &&
    OID.test(headRefOid)
  );
}

function validRow(row, qualified, branch) {
  if (
    !row ||
    row.headRefName !== branch ||
    typeof row.isCrossRepository !== 'boolean' ||
    !['OPEN', 'MERGED', 'CLOSED'].includes(row.state) ||
    !matchesPrUrl(row, qualified)
  )
    return false;
  // Closed and fork PRs are ignored even when their head no longer exists.
  return row.state === 'CLOSED' || row.isCrossRepository || hasStackRefs(row);
}

function stackItem(opts, cwd) {
  const { branch, base } = opts;
  if (!branch || !base) {
    return {
      status: 'UNAVAILABLE',
      detail: 'stack-item needs --branch and --base',
    };
  }
  if (!repoRoot(cwd))
    return { status: 'UNAVAILABLE', detail: 'not inside a git repository' };
  for (const [label, name] of [
    ['branch', branch],
    ['base', base],
    ...(opts.trunk ? [['trunk', opts.trunk]] : []),
  ]) {
    if (!validBranchName(name, cwd)) {
      return {
        status: 'UNAVAILABLE',
        detail: `invalid ${label} name: ${JSON.stringify(name)}`,
      };
    }
  }
  if (
    opts.repo !== undefined &&
    (!REPO.test(opts.repo) || opts.repo.startsWith('-'))
  ) {
    return {
      status: 'UNAVAILABLE',
      detail: `invalid --repo: ${JSON.stringify(opts.repo)}`,
    };
  }

  const ref = `refs/heads/${branch}`;
  const localHead = commitAt(ref, cwd);
  if (localHead === undefined)
    return {
      status: 'UNAVAILABLE',
      detail: 'cannot read the local branch tip',
    };

  const { repo, qualified, error } = resolveRepository(opts.repo, cwd);
  if (error) return { status: 'UNAVAILABLE', detail: error };

  const list = run(
    'gh',
    [
      'pr',
      'list',
      '--repo',
      qualified,
      '--head',
      branch,
      '--state',
      'all',
      '--limit',
      String(PR_LIMIT + 1), // distinguish a complete page from a truncated one
      '--json',
      'number,url,state,headRefName,baseRefName,headRefOid,isCrossRepository',
    ],
    { cwd }
  );
  if (list.missing) return { status: 'UNAVAILABLE', repo, detail: GH_MISSING };
  if (!list.ok) {
    return {
      status: 'UNAVAILABLE',
      repo,
      detail: `gh pr list failed (${list.stderr || `exit ${list.status}`}); run gh auth login and resume again`,
    };
  }
  let rows;
  try {
    rows = JSON.parse(list.stdout);
  } catch {
    rows = null;
  }
  if (!Array.isArray(rows)) {
    return {
      status: 'UNAVAILABLE',
      repo,
      detail: 'gh pr list returned unreadable JSON',
    };
  }
  if (
    rows.length > PR_LIMIT ||
    !rows.every((row) => validRow(row, qualified, branch)) ||
    new Set(rows.map((row) => row.number)).size !== rows.length
  ) {
    return {
      status: 'UNAVAILABLE',
      repo,
      detail:
        'the PR list may be incomplete or does not match the requested repository and branch',
    };
  }
  const decision = classifyStackItem({
    branch,
    base,
    trunk: opts.trunk || null,
    rows,
    localHead,
    inReflog: headReflog(cwd),
  });
  // A deleted branch may have been restored during the lazy reflog read.
  const currentHead = commitAt(ref, cwd);
  if (currentHead === undefined)
    return {
      status: 'UNAVAILABLE',
      repo,
      detail: 'cannot recheck the local branch tip',
    };
  if (currentHead !== localHead)
    return {
      status: 'MISMATCH',
      repo,
      branch,
      base,
      localBranch: Boolean(currentHead),
      detail: `local branch ${branch} changed during the PR lookup; check it and retry`,
    };
  return { repo, branch, base, ...decision };
}

function main(argv) {
  const [mode, ...rest] = argv;
  const parsed = parseArgs(rest);
  if (parsed.error || (mode !== 'committed-steps' && mode !== 'stack-item')) {
    process.stderr.write(
      `${parsed.error ? `${parsed.error}\n` : ''}usage: flow-work-resume.js committed-steps --plan-file <file holding the plan path> [--base <ref>]\n` +
        '       flow-work-resume.js stack-item --branch <name> --base <expected-base> [--trunk <trunk>] [--repo <owner/name|host/owner/name>]\n'
    );
    return 2;
  }
  const cwd = process.cwd();
  const result =
    mode === 'committed-steps'
      ? committedSteps(parsed.opts, cwd)
      : stackItem(parsed.opts, cwd);
  process.stdout.write(`${JSON.stringify(result)}\n`);
  return 0;
}

module.exports = {
  TRAILER_KEY,
  stepsFromTrailerValues,
  validatePlanPath,
  classifyStackItem,
  committedSteps,
  stackItem,
};

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
