/**
 * Resume evidence for /flow:work (CLAUDE-384, CLAUDE-385).
 *
 * The command is markdown, so the decisions it takes on resume live in
 * plugins/yellow-core/lib/flow-work-resume.js and are exercised here against
 * real temporary git repositories and a stub `gh`. A stub `gt` records any
 * call, so every case also proves the check never needs Graphite.
 */

import { execFileSync, spawnSync } from 'child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const resume = require('../../plugins/yellow-core/lib/flow-work-resume.js');

const LIB = resolve(
  __dirname,
  '../../plugins/yellow-core/lib/flow-work-resume.js'
);
const PLAN = 'plans/feature.md';

let tmp: string;
let repo: string;
let bin: string;

function sh(cmd: string, args: string[], cwd = repo): string {
  return execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@example.invalid',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@example.invalid',
    },
  });
}

function commit(message: string, file: string): void {
  writeFileSync(join(repo, file), `${file}\n${Math.random()}\n`);
  sh('git', ['add', '--', file]);
  const msgFile = join(tmp, 'msg.txt');
  writeFileSync(msgFile, message);
  sh('git', ['commit', '-q', '-F', msgFile]);
}

function amend(message: string, file: string): void {
  writeFileSync(join(repo, file), `${file}\n${Math.random()}\n`);
  sh('git', ['add', '--', file]);
  const msgFile = join(tmp, 'msg.txt');
  writeFileSync(msgFile, message);
  sh('git', ['commit', '-q', '--amend', '-F', msgFile]);
}

// Run the CLI with PATH limited to `bin` (stubs plus a real git link).
function cli(
  args: string[],
  repoUrl = 'https://github.com/owner/repo',
  extraEnv: Record<string, string> = {}
): Record<string, unknown> {
  const out = execFileSync(process.execPath, [LIB, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: {
      ...extraEnv,
      PATH: bin,
      HOME: tmp,
      GH_FIXTURE: join(tmp, 'gh.json'),
      GH_FIXTURE_REPO: repoUrl,
      GH_LOG: join(tmp, 'gh.log'),
      GT_LOG: join(tmp, 'gt.log'),
    },
  });
  return JSON.parse(out);
}

function stubGh(rows: unknown, exitCode = 0, beforeList = ''): void {
  writeFileSync(join(tmp, 'gh.json'), JSON.stringify(rows));
  const script = `#!/bin/sh
printf '%s\\n' "$*" >> "$GH_LOG"
if [ "$1" = repo ]; then printf '%s\\n' "$GH_FIXTURE_REPO"; exit 0; fi
if [ ${exitCode} -ne 0 ]; then echo 'HTTP 401: Bad credentials' >&2; exit ${exitCode}; fi
${beforeList}
cat "$GH_FIXTURE"
`;
  writeFileSync(join(bin, 'gh'), script);
  chmodSync(join(bin, 'gh'), 0o755);
}

// Like stubGh, but `gh pr list` prints `body` verbatim and `gh repo view`
// can be made to fail.
function stubGhRaw(body: string, repoViewOk = true): void {
  writeFileSync(join(tmp, 'gh.json'), body);
  const script = `#!/bin/sh
printf '%s\\n' "$*" >> "$GH_LOG"
if [ "$1" = repo ]; then
  if [ ${repoViewOk ? 1 : 0} -eq 1 ]; then printf '%s\\n' "$GH_FIXTURE_REPO"; exit 0; fi
  echo 'no git remotes found' >&2; exit 1
fi
cat "$GH_FIXTURE"
`;
  writeFileSync(join(bin, 'gh'), script);
  chmodSync(join(bin, 'gh'), 0o755);
}

function stubGt(): void {
  writeFileSync(
    join(bin, 'gt'),
    '#!/bin/sh\nprintf "%s\\n" "$*" >> "$GT_LOG"\nexit 1\n'
  );
  chmodSync(join(bin, 'gt'), 0o755);
}

function interceptGit(pattern: string, action: string): void {
  const file = join(bin, 'git');
  // Apple's command-line tools dispatch on the executable's basename.
  mkdirSync(join(tmp, 'real'));
  symlinkSync(readlinkSync(file), join(tmp, 'real', 'git'));
  rmSync(file);
  writeFileSync(
    file,
    `#!/bin/sh
real_git() { "$HOME/real/git" "$@"; }
case " $* " in
  *"${pattern}"*) ${action} ;;
esac
real_git "$@"
`,
    { mode: 0o755 }
  );
}

function head(ref: string): string {
  return sh('git', ['rev-parse', ref]).trim();
}

function pr(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    number: 41,
    url: 'https://github.com/owner/repo/pull/41',
    state: 'OPEN',
    headRefName: 'feat/one',
    baseRefName: 'main',
    headRefOid: head('feat/one'),
    isCrossRepository: false,
    ...over,
  };
}

// The PR row for feat/one, built before the branch is deleted.
function deleteFeatOne(
  over: Record<string, unknown> = {}
): Record<string, unknown> {
  const row = pr(over);
  sh('git', ['checkout', '-q', 'main']);
  sh('git', ['branch', '-q', '-D', 'feat/one']);
  return row;
}

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'flow-work-resume-'));
  repo = join(tmp, 'repo');
  bin = join(tmp, 'bin');
  mkdirSync(repo);
  mkdirSync(bin);
  const gitPath = execFileSync('sh', ['-c', 'command -v git'], {
    encoding: 'utf8',
  }).trim();
  symlinkSync(gitPath, join(bin, 'git'));
  // The gh stub is a /bin/sh script that needs cat; nothing else is on PATH.
  const catPath = execFileSync('sh', ['-c', 'command -v cat'], {
    encoding: 'utf8',
  }).trim();
  symlinkSync(catPath, join(bin, 'cat'));
  sh('git', ['init', '-q', '-b', 'main']);
  mkdirSync(join(repo, 'plans'));
  writeFileSync(join(repo, PLAN), '# Plan\n\n- [ ] one\n- [ ] two\n');
  commit('chore: initial', 'README.md');
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('committed-steps (CLAUDE-384)', () => {
  it('refuses steps if another branch takes over the checkout mid-read', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    sh('git', ['branch', 'feat/also']);
    interceptGit(' log ', 'real_git switch -q feat/also || exit 1');
    const result = cli(['committed-steps', '--plan', PLAN, '--base', 'main']);
    expect(sh('git', ['branch', '--show-current']).trim()).toBe('feat/also');
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it('detects a branch switch during the final tip read', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit('feat: task\n\nFlow-Work-Step: ' + PLAN + '#1', 'a.txt');
    sh('git', ['branch', 'feat/also']);
    interceptGit(
      ' show-ref --verify --hash refs/heads/feat/x ',
      'if [ -e "$HOME/read-tip" ]; then real_git switch -q feat/also || exit 1; else : >"$HOME/read-tip"; fi'
    );
    const result = cli(['committed-steps', '--plan', PLAN, '--base', 'main']);
    expect(sh('git', ['branch', '--show-current']).trim()).toBe('feat/also');
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it.each([
    ' symbolic-ref -q HEAD ',
    ' show-ref --verify --hash refs/heads/main ',
    ' trailer.separators ',
  ])(
    'does not report a fresh start on a Git read failure for %s',
    (pattern) => {
      interceptGit(pattern, 'exit 128');
      const result = cli(['committed-steps', '--plan', PLAN, '--base', 'main']);
      expect(result.status).toBe('ERROR');
      expect(result.steps).toBeUndefined();
    }
  );
  it('finds the first committed task of a two-task plan with both boxes empty', () => {
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    commit(`feat: task one\n\n- body\n\nFlow-Work-Step: ${PLAN}#1\n`, 'a.txt');
    const result = cli(['committed-steps', '--plan', PLAN, '--base', 'main']);
    expect(result).toMatchObject({ status: 'OK', plan: PLAN, steps: [1] });
  });

  it('one-task plan: the only step is found, so the run goes straight to quality checks', () => {
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    commit(`feat: only task\n\nFlow-Work-Step: ${PLAN}#1\n`, 'a.txt');
    expect(
      cli(['committed-steps', '--plan', PLAN, '--base', 'main']).steps
    ).toEqual([1]);
  });

  it('a fresh plan has no evidence, on trunk or on a new branch', () => {
    expect(
      cli(['committed-steps', '--plan', PLAN, '--base', 'main'])
    ).toMatchObject({ status: 'OK', steps: [] });
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    expect(
      cli(['committed-steps', '--plan', PLAN, '--base', 'main']).steps
    ).toEqual([]);
  });

  it('ignores an unrelated commit with a similar subject, body text, or another plan', () => {
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    commit(
      'feat: task one\n\nSee Flow-Work-Step: plans/feature.md#1 in the notes, and\nthis line keeps the paragraph from being a trailer block.\n',
      'a.txt'
    );
    commit('feat: task one\n\nFlow-Work-Step: plans/other.md#1\n', 'b.txt');
    commit(`feat: task one\n\nFlow-Work-Step: ${PLAN}#x1\n`, 'c.txt');
    expect(
      cli(['committed-steps', '--plan', PLAN, '--base', 'main']).steps
    ).toEqual([]);
  });

  it('ignores commits already on trunk', () => {
    commit(`feat: old run\n\nFlow-Work-Step: ${PLAN}#1\n`, 'a.txt');
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    expect(
      cli(['committed-steps', '--plan', PLAN, '--base', 'main']).steps
    ).toEqual([]);
  });

  it('reads accumulated trailers after Graphite-style amends with a Linear line', () => {
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    commit(
      `feat: task one\n\nPart of CLAUDE-1\n\nFlow-Work-Step: ${PLAN}#1\n`,
      'a.txt'
    );
    amend(
      `feat: task two\n\nPart of CLAUDE-1\n\nFlow-Work-Step: ${PLAN}#1\nFlow-Work-Step: ${PLAN}#2\n`,
      'b.txt'
    );
    expect(
      cli(['committed-steps', '--plan', PLAN, '--base', 'main']).steps
    ).toEqual([1, 2]);
  });

  it('finds the default base', () => {
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#2\n`, 'a.txt');
    expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
      status: 'OK',
      base: 'main',
      steps: [2],
    });
  });

  it('refuses a redirect of origin/HEAD during the scan', () => {
    sh('git', ['update-ref', 'refs/remotes/origin/main', 'main']);
    sh('git', [
      'symbolic-ref',
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/main',
    ]);
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: landed\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    sh('git', ['update-ref', 'refs/remotes/origin/develop', 'HEAD']);
    commit(`feat: current\n\nFlow-Work-Step: ${PLAN}#2`, 'b.txt');
    interceptGit(
      ' log ',
      'real_git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/develop || exit 1'
    );
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args).status).toBe('ERROR');
    expect(cli(args)).toMatchObject({
      status: 'OK',
      base: 'origin/develop',
      steps: [2],
    });
  });

  it.each([
    [' refs/remotes/origin/HEAD ', 'exit 128'],
    [' refs/remotes/origin/main ', 'echo unreadable >&2; exit 1'],
    [' trailer.separators ', 'echo unreadable >&2; exit 1'],
  ])('does not fall back on a failed read of %s', (pattern, action) => {
    interceptGit(pattern, action);
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(result.detail).not.toContain('no trunk ref found');
  });

  it('refuses stale main after a renamed trunk leaves a dangling origin/HEAD', () => {
    const head = 'refs/remotes/origin/HEAD';
    const remote = 'refs/remotes/origin/trunk';
    sh('git', ['symbolic-ref', head, 'refs/remotes/origin/old']);
    sh('git', ['switch', '-qc', 'trunk']);
    commit(`feat: landed\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    sh('git', ['update-ref', remote, 'HEAD']);
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: current\n\nFlow-Work-Step: ${PLAN}#2`, 'b.txt');
    const args = ['committed-steps', '--plan', PLAN];
    const stale = cli(args);
    expect(stale.status).toBe('ERROR');
    expect(stale.detail).toContain('origin/old');
    expect(stale.detail).toContain('--base');
    expect(stale.steps).toBeUndefined();
    sh('git', ['update-ref', 'refs/remotes/origin/main', 'main']);
    sh('git', ['tag', 'refs/remotes/origin/old']);
    expect(cli(args).status).toBe('ERROR');
    expect(cli([...args, '--base', remote])).toMatchObject({
      status: 'OK',
      steps: [2],
    });
    sh('git', ['symbolic-ref', head, remote]);
    expect(cli(args)).toMatchObject({
      status: 'OK',
      base: 'origin/trunk',
      steps: [2],
    });
  });

  it('does not guess from a non-symbolic origin/HEAD', () => {
    sh('git', ['update-ref', 'refs/remotes/origin/HEAD', 'HEAD']);
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it('distinguishes a dangling origin/HEAD from a missing default without a fallback', () => {
    sh('git', [
      'symbolic-ref',
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/old',
    ]);
    sh('git', ['branch', '-m', 'main', 'trunk']);
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args)).toMatchObject({
      status: 'ERROR',
      detail: expect.stringContaining('origin/old'),
    });
    expect(cli([...args, '--base', 'trunk'])).toMatchObject({
      status: 'OK',
      base: 'trunk',
      steps: [],
    });
  });

  it('does not hide a broken default ref by falling through to local main', () => {
    const remote = join(repo, '.git', 'refs', 'remotes', 'origin');
    mkdirSync(remote, { recursive: true });
    writeFileSync(join(remote, 'main'), 'broken\n');
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(result.detail).not.toContain('no trunk ref found');
  });

  it('never reads a tag as the default trunk and refuses ambiguous explicit bases', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    sh('git', ['tag', 'main']);
    sh('git', ['config', 'core.warnAmbiguousRefs', 'false']);
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args).steps).toEqual([1]);
    expect(cli([...args, '--base', 'main'])).toMatchObject({
      status: 'ERROR',
      detail: expect.stringContaining('unambiguously'),
    });
    expect(cli([...args, '--base', 'refs/heads/main']).steps).toEqual([1]);
  });

  it('uses an exact branch even with a tag named after its full ref', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    sh('git', ['tag', 'refs/heads/feat/x', 'main']);
    sh('git', ['tag', 'refs/heads/main']);
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args)).toMatchObject({ status: 'OK', steps: [1] });
    expect(cli([...args, '--base', 'refs/heads/main'])).toMatchObject({
      status: 'OK',
      steps: [1],
    });
    sh('git', ['tag', '-a', 'landed', '-m', 'landed', 'main']);
    expect(cli([...args, '--base', 'refs/tags/landed']).steps).toEqual([1]);
  });

  it('never substitutes a tag for a missing qualified --base', () => {
    sh('git', ['tag', 'refs/heads/missing']);
    const result = cli([
      'committed-steps',
      '--plan',
      PLAN,
      '--base',
      'refs/heads/missing',
    ]);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
    expect(result.detail).toContain('base ref not found');
  });

  it('stops before reporting steps if Graphite and origin disagree in a linked worktree', () => {
    stubGt();
    sh('git', ['update-ref', 'refs/remotes/origin/main', 'main']);
    sh('git', [
      'symbolic-ref',
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/main',
    ]);
    sh('git', ['switch', '-qc', 'develop']);
    commit(`feat: landed\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    writeFileSync(
      join(repo, '.git', '.graphite_repo_config'),
      JSON.stringify({ trunk: 'develop', trunks: [{ name: 'develop' }] })
    );
    const linked = join(tmp, 'linked');
    sh('git', ['worktree', 'add', '-q', '-b', 'feat/x', linked]);
    repo = linked;
    mkdirSync(join(repo, 'plans'));
    writeFileSync(join(repo, PLAN), '# Plan\n');
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#2`, 'b.txt');
    const planFile = join(tmp, 'path');
    writeFileSync(planFile, PLAN + '\n');
    const args = ['committed-steps', '--plan-file', planFile];
    const result = cli(args);
    expect(result.status).toBe('ERROR');
    expect(result.detail).toContain('--base');
    expect(result.steps).toBeUndefined();
    expect(cli([...args, '--base', 'develop'])).toMatchObject({
      status: 'OK',
      steps: [2],
    });
    expect(existsSync(join(tmp, 'gt.log'))).toBe(false);
  });

  it('accepts a fetched trunk ahead of local but refuses a failed ancestry check', () => {
    writeFileSync(
      join(repo, '.git', '.graphite_repo_config'),
      '{"trunk":"main"}'
    );
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: upstream\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    sh('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    commit(`feat: new work\n\nFlow-Work-Step: ${PLAN}#2`, 'b.txt');
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args)).toMatchObject({
      status: 'OK',
      base: 'origin/main',
      steps: [2],
    });
    interceptGit(' merge-base --is-ancestor ', 'exit 128');
    const failed = cli(args);
    expect(failed.status).toBe('ERROR');
    expect(failed.steps).toBeUndefined();
  });

  it('rejects a default remote that diverged from the local trunk', () => {
    writeFileSync(
      join(repo, '.git', '.graphite_repo_config'),
      '{"trunk":"main"}'
    );
    sh('git', ['switch', '-qc', 'feat/x']);
    commit('feat: upstream', 'upstream.txt');
    sh('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    sh('git', ['switch', '-q', 'main']);
    commit(`feat: local\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it('rejects a default remote behind the recorded local trunk', () => {
    sh('git', ['update-ref', 'refs/remotes/origin/main', 'main']);
    writeFileSync(
      join(repo, '.git', '.graphite_repo_config'),
      '{"trunk":"main","trunks":[{"name":"main"}]}'
    );
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args)).toMatchObject({
      status: 'OK',
      base: 'origin/main',
      steps: [],
    });
    commit(`feat: landed\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    sh('git', ['switch', '-qc', 'feat/x']);
    const result = cli(args);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
    expect(cli([...args, '--base', 'refs/heads/main']).steps).toEqual([]);
  });

  it('rechecks the recorded trunk before returning steps', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    const config = join(repo, '.git', '.graphite_repo_config');
    writeFileSync(config, JSON.stringify({ trunk: 'main' }));
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args)).toMatchObject({ status: 'OK', steps: [1] });
    interceptGit(
      ' log ',
      `printf '%s' '{"trunk":"develop"}' > .git/.graphite_repo_config`
    );
    const changed = cli(args);
    expect(changed.status).toBe('ERROR');
    expect(changed.steps).toBeUndefined();
  });

  it.each([
    '{',
    '{}',
    '{"trunk":"main","trunks":[{"name":"main"},{"name":"develop"}]}',
  ])('requires an explicit base for ambiguous Graphite metadata %s', (text) => {
    writeFileSync(join(repo, '.git', '.graphite_repo_config'), text);
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args)).toMatchObject({
      status: 'ERROR',
      detail: expect.stringContaining('--base'),
    });
    expect(cli([...args, '--base', 'main']).status).toBe('OK');
  });

  it('uses the supplied trunk even with a different origin/HEAD and an empty child', () => {
    sh('git', ['update-ref', 'refs/remotes/origin/main', 'main']);
    sh('git', [
      'symbolic-ref',
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/main',
    ]);
    sh('git', ['switch', '-qc', 'develop']);
    commit(`feat: landed\n\nFlow-Work-Step: ${PLAN}#1`, 'old.txt');
    sh('git', ['switch', '-qc', 'feat/parent']);
    commit(`feat: parent\n\nFlow-Work-Step: ${PLAN}#2`, 'parent.txt');
    sh('git', ['switch', '-qc', 'feat/child']);
    const steps = (base: string) =>
      cli(['committed-steps', '--plan', PLAN, '--base', base]).steps;
    expect(steps('develop')).toEqual([2]);
    expect(steps('feat/parent')).toEqual([]);
    expect(existsSync(join(tmp, 'gt.log'))).toBe(false);
  });

  it.each([':', 'W%'])(
    'reads stored steps when an earlier commit is replaced under separators %s',
    (separators) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      sh('git', ['config', 'trailer.separators', separators]);
      commit(`feat: first\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
      const first = head('HEAD');
      commit(`feat: second\n\nFlow-Work-Step: ${PLAN}#2`, 'b.txt');
      const tip = head('HEAD');
      const other = sh('git', [
        'commit-tree',
        'HEAD^{tree}',
        '-p',
        'main',
        '-m',
        `feat: different\n\nFlow-Work-Step: ${PLAN}#3`,
      ]).trim();
      sh('git', ['replace', first, other]);
      expect(sh('git', ['show', '-s', '--format=%B', first])).toContain(
        `${PLAN}#3`
      );
      expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
        status: 'OK',
        steps: [1, 2],
      });
      expect(head('HEAD')).toBe(tip);
      expect(head('refs/replace/' + first)).toBe(other);
    }
  );

  it.each([
    [':', 'flow-work-step', 'Flow-Work-Step: '],
    [':', 'fws', 'Flow-Work-Step'],
    [':', 'other', 'Other: '],
    ['W%', 'flow-work-step', 'Flow-Work-Step% '],
    ['W%', 'fws', 'Flow-Work-Step'],
    ['W%', 'other', 'Other: '],
  ])(
    'reads literal steps with separators %s and configured output keys trailer.%s.key=%j',
    (separators, alias, key) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      const setting = `trailer.${alias}.key`;
      sh('git', ['config', 'trailer.separators', separators]);
      sh('git', ['config', setting, key]);
      const second = separators === ':' ? 'Flow-Work-Step:' : 'flow-work-stepW';
      commit(
        `feat: work\n\nFlow-Work-Step: ${PLAN}#1\nfws: ${PLAN}#3\n${second} ${PLAN}#2`,
        'a.txt'
      );
      commit(`feat: unrelated\n\nfws: ${PLAN}#4`, 'b.txt');
      expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
        status: 'OK',
        steps: [1, 2],
      });
      expect(sh('git', ['config', '--get', setting])).toBe(key + '\n');
    }
  );

  it('ignores aliases from inherited, global and common Git configuration', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.fws.key', 'Flow-Work-Step']);
    writeFileSync(
      join(tmp, '.gitconfig'),
      '[trailer "extra"]\nkey = Flow-Work-Step\n'
    );
    commit(
      `feat: work\n\nFlow-Work-Step: ${PLAN}#1\nfws: ${PLAN}#2\nextra: ${PLAN}#3\nalt: ${PLAN}#4`,
      'a.txt'
    );
    const result = cli(['committed-steps', '--plan', PLAN], undefined, {
      GIT_COMMON_DIR: join(repo, '.git'),
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'trailer.alt.key',
      GIT_CONFIG_VALUE_0: 'Flow-Work-Step',
    });
    expect(result).toMatchObject({ status: 'OK', steps: [1] });
  });

  it.each([':', 'W%'])(
    'recognizes configured trailer names in mixed paragraphs with separators %s',
    (separators) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      sh('git', ['config', 'trailer.separators', separators]);
      sh('git', ['config', 'trailer.link.key', 'Refs: ']);
      const args = ['committed-steps', '--plan', PLAN];
      const step = separators === ':' ? 'Flow-Work-Step:' : 'flow-work-stepW';
      commit(`feat: task\n\n${step} ${PLAN}#1\nRefs: issue\nMore detail.`, 'a');
      commit(`feat: task\n\n${step} ${PLAN}#2\nlink: issue\nMore detail.`, 'b');
      commit(
        `feat: prose\n\n${step} ${PLAN}#3\nOther: issue\nMore detail.`,
        'c'
      );
      expect(cli(args)).toMatchObject({ status: 'OK', steps: [1, 2] });
    }
  );

  it('preserves a configured legacy trailer with a colon inside its value', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', 'W%']);
    sh('git', ['config', 'trailer.link.key', 'Refs']);
    for (const [index, key] of ['Refs', 'link', 'Other'].entries()) {
      commit(
        `feat: task\n\nflow-work-step: ${PLAN}#${index + 1}\n${key}Wissue:42\nMore detail.`,
        `file-${index}`
      );
    }
    const format = '--format=%(trailers:key=Flow-Work-Step,valueonly)';
    const native = sh('git', ['-c', 'trailer.separators=:W%', 'log', format]);
    expect(native.trim().split(/\n+/)).toEqual([`${PLAN}#2`, `${PLAN}#1`]);
    expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
      status: 'OK',
      steps: [1, 2],
    });
  });

  it('recognizes the output key of an empty trailer subsection', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer..key', 'Refs']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a');
    commit(
      `feat: task\n\nFlow-Work-Step: ${PLAN}#2\nRefs: issue\nMore detail.`,
      'b'
    );
    expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
      status: 'OK',
      steps: [1, 2],
    });
  });

  it('keeps literal keys in mixed trailer blocks without invoking configured helpers', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(
      `feat: task\n\nFlow-Work-Step: ${PLAN}#1\nfws: ${PLAN}#2\nRefs: issue\nMore detail.`,
      'a'
    );
    sh('git', ['config', 'trailer.refs.key', 'Refs']);
    sh('git', ['config', 'trailer.flow-work-step.key', 'Other']);
    sh('git', ['config', 'trailer.fws.key', 'Flow-Work-Step']);
    sh('git', ['config', 'trailer.refs.cmd', 'echo ran > helper-ran']);
    expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
      status: 'OK',
      steps: [1],
    });
    expect(existsSync(join(repo, 'helper-ran'))).toBe(false);
  });

  it.each([
    ['ISO-8859-1', '§'],
    ['ISO-8859-1', '\ufffd'],
    ['UTF-16LE', '§'],
  ])(
    'keeps step evidence under log encoding %s and marker %s',
    (encoding, marker) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      sh('git', ['config', 'commit.cleanup', 'verbatim']);
      sh('git', ['config', 'core.commentString', marker]);
      commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1\n§ retained`, 'a');
      commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#2`, 'b');
      const args = ['committed-steps', '--plan', PLAN];
      // Git before 2.45 ignores commentString. Preserve this Git's answer
      // even when the log would recode § into an invalid UTF-8 byte.
      const native = cli(args);
      expect(native.status).toBe('OK');
      expect(native.steps).toContain(2);
      if (marker === '\ufffd') expect(native.steps).toEqual([2]);
      sh('git', ['config', 'i18n.logOutputEncoding', encoding]);
      expect(cli(args)).toEqual(native);
      sh('git', ['config', 'trailer.other.key', 'Other']);
      expect(cli(args)).toEqual(native);
      expect(sh('git', ['config', 'i18n.logOutputEncoding']).trim()).toBe(
        encoding
      );
    }
  );

  it('distinguishes a literal U+FFFD comment marker from invalid UTF-8', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'commit.cleanup', 'verbatim']);
    sh('git', ['config', 'core.commentString', '\ufffd']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1\n\ufffd retained`, 'a');
    const args = ['committed-steps', '--plan', PLAN];
    const native = cli(args);
    expect(native.status).toBe('OK');
    sh('git', ['config', 'trailer.other.key', 'Other']);
    expect(cli(args)).toEqual(native);
    interceptGit('^core', "printf 'core.commentstring\\n\\377\\000'; exit 0");
    const result = cli(args);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it('keeps the Git comment marker when a trailer alias forces isolated parsing', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'commit.cleanup', 'verbatim']);
    sh('git', ['config', 'core.commentChar', ';']);
    const args = ['committed-steps', '--plan', PLAN];
    for (const [step, marker] of [';', '//', '#'].entries()) {
      commit(
        `feat: task\n\nFlow-Work-Step: ${PLAN}#${step + 1}\n${marker} retained comment`,
        `file-${step}`
      );
    }
    expect(cli(args)).toMatchObject({ status: 'OK', steps: [1] });
    sh('git', ['config', 'trailer.other.key', 'Other']);
    expect(cli(args)).toMatchObject({ status: 'OK', steps: [1] });

    // Git before 2.45 ignores commentString. Compare with this Git's
    // native trailer scan, including a later override in either direction.
    for (const [key, value] of [
      ['core.commentString', '//'],
      ['core.commentChar', ';'],
    ] as const) {
      sh('git', ['config', '--unset', 'trailer.other.key']);
      sh('git', ['config', '--add', key, value]);
      const native = cli(args);
      expect(native.status).toBe('OK');
      expect(native.steps).toHaveLength(1);
      sh('git', ['config', 'trailer.other.key', 'Other']);
      expect(cli(args)).toEqual(native);
      sh('git', ['config', 'trailer.separators', 'W%']);
      expect(cli(args)).toEqual(native);
      sh('git', ['config', '--unset', 'trailer.separators']);
    }
  });

  it.each(['exit 128', 'echo unreadable >&2; exit 1', 'echo partial; exit 0'])(
    'returns no steps when reading the comment marker fails with %s',
    (action) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      sh('git', ['config', 'trailer.other.key', 'Other']);
      commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
      interceptGit('^core', action);
      const result = cli(['committed-steps', '--plan', PLAN]);
      expect(result.status).toBe('ERROR');
      expect(result.steps).toBeUndefined();
    }
  );

  it('stops if the trailer alias configuration cannot be read', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: work\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    interceptGit(' --get-regexp ', 'exit 128');
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it('checks the same trailer settings as git log even with GIT_CONFIG', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', '%']);
    sh('git', ['config', 'trailer.fws.key', 'Flow-Work-Step']);
    commit(`feat: step\n\nFlow-Work-Step% ${PLAN}#1`, 'a.txt');
    commit(`feat: unrelated\n\nfws: ${PLAN}#2`, 'b.txt');
    const config = join(tmp, 'alternate.config');
    writeFileSync(config, '[trailer]\nseparators = :\n');
    const result = cli(['committed-steps', '--plan', PLAN], undefined, {
      GIT_CONFIG: config,
    });
    expect(result).toMatchObject({ status: 'OK', steps: [1] });
  });

  it('retains a case-sensitive separator that does not split the trailer key', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', 'O']);
    commit(`feat: task\n\nFlow-Work-StepO ${PLAN}#1`, 'a.txt');
    expect(cli(['committed-steps', '--plan', PLAN]).steps).toEqual([1]);
  });

  it.each([
    ['f', 'flow-work-step'],
    ['L', 'FLOW-WORK-STEP'],
    ['T', 'Flow-Work-STep'],
  ])(
    'protects colon trailers when %s occurs only in the older spelling %s',
    (separator, key) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      sh('git', ['config', 'trailer.separators', separator]);
      commit(`feat: old\n\n${key}: ${PLAN}#1`, 'a.txt');
      commit(
        `feat: configured\n\nFlow-Work-Step${separator} ${PLAN}#2`,
        'b.txt'
      );
      expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
        status: 'OK',
        steps: [1, 2],
      });
    }
  );

  it('never passes a leading-dash base to the revision parser', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    interceptGit(
      ' rev-parse ',
      'case "$*" in *-leading*) : >"$HOME/flag" ;; esac'
    );
    expect(
      cli(['committed-steps', '--plan', PLAN, '--base', '-leading']).status
    ).toBe('ERROR');
    expect(existsSync(join(tmp, 'flag'))).toBe(false);
  });

  it('reads qualified refs when Git lacks the newer rev-parse option terminator', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    interceptGit(' --end-of-options ', 'exit 129');
    expect(
      cli(['committed-steps', '--plan', PLAN, '--base', 'refs/heads/main'])
    ).toMatchObject({ status: 'OK', steps: [1] });
  });

  it('keeps legacy keys with different casing alongside canonical steps', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', 'W']);
    commit(`feat: old\n\nflow-work-stepW ${PLAN}#1`, 'a.txt');
    commit(`feat: current\n\nFlow-Work-Step: ${PLAN}#2`, 'b.txt');
    expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
      status: 'OK',
      steps: [1, 2],
    });
  });

  it('preserves Git evidence when the attribution also uses the legacy delimiter', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', 'W']);
    commit(
      `feat: old\n\nReviewed-byW A <a@example.invalid>\nflow-work-stepW ${PLAN}#1`,
      'a.txt'
    );
    const format = '--format=%(trailers:key=Flow-Work-Step,valueonly)';
    expect(sh('git', ['log', '-1', format]).trim()).toBe(`${PLAN}#1`);
    expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
      status: 'OK',
      steps: [1],
    });
  });

  it.each([
    '',
    'Reviewed-by: A <a@example.invalid>\n',
    'Reviewed-byW A <a@example.invalid>\n',
    'Reviewed-by W A <a@example.invalid>\n',
  ])(
    'reads mixed separator spellings in one trailer block with attribution %j',
    (attribution) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      sh('git', ['config', 'trailer.separators', 'W']);
      commit(
        `feat: work\n\nFlow-Work-Step: ${PLAN}#1\n${attribution}flow-work-stepW ${PLAN}#2`,
        'a.txt'
      );
      const result = cli(['committed-steps', '--plan', PLAN]);
      expect(result).toMatchObject({ status: 'OK', steps: [1, 2] });
      expect(sh('git', ['config', '--get', 'trailer.separators']).trim()).toBe(
        'W'
      );
    }
  );

  it('keeps the active Git comment marker out of delimiter normalization', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'commit.cleanup', 'verbatim']);
    sh('git', ['config', 'core.commentString', 'NoteW']);
    sh('git', ['config', 'trailer.refs.key', 'Refs']);
    sh('git', ['config', 'trailer.separators', 'W%']);
    for (const [index, token] of ['NoteW', 'NoteworthyW'].entries()) {
      commit(
        `feat: example\n\nflow-work-step: ${PLAN}#${index + 1}\nRefs: issue\n` +
          'More prose.\n'.repeat(7) +
          `${token} retained`,
        `file-${index}`
      );
    }
    // Lowercase step keys let Git parse both delimiters directly. Before
    // Git 2.45, NoteW is a trailer because commentString is ignored.
    const format = '--format=%(trailers:key=Flow-Work-Step,valueonly)';
    const native = sh('git', ['-c', 'trailer.separators=:W%', 'log', format]);
    const args = ['committed-steps', '--plan', PLAN];
    expect(native).toContain(`${PLAN}#2`);
    expect(cli(args)).toMatchObject({
      status: 'OK',
      steps: native.includes(`${PLAN}#1`) ? [1, 2] : [2],
    });
    sh('git', ['config', 'core.commentChar', ';']);
    expect(cli(args)).toMatchObject({ status: 'OK', steps: [1, 2] });
  });

  it.each([
    ['flow-work-step:', 'W%'],
    ['flow-work-step: plans/', 'W%'],
    ['flow-work-step:', 'W% '],
  ])(
    'keeps a legacy trailer when normalization would create comment marker %s with %j',
    (marker, separators) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      sh('git', ['config', 'commit.cleanup', 'verbatim']);
      sh('git', ['config', 'core.commentString', marker]);
      sh('git', ['config', 'trailer.separators', separators]);
      commit(
        `feat: task\n\nflow-work-stepW ${PLAN}#1\nflow-work-step: ${PLAN}#2`,
        'a'
      );
      // Older Git ignores commentString and sees the second line as a trailer.
      const format = '--format=%(trailers:key=Flow-Work-Step,valueonly)';
      const native = sh('git', [
        '-c',
        `trailer.separators=:${separators}`,
        'log',
        '-1',
        format,
      ]);
      expect(native).toContain(`${PLAN}#1`);
      expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
        status: 'OK',
        steps: native.includes(`${PLAN}#2`) ? [1, 2] : [1],
      });
    }
  );

  it('preserves a carriage return inside a configured Git comment marker', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'commit.cleanup', 'verbatim']);
    sh('git', ['config', 'core.commentString', 'Mark\rNoteW']);
    commit(
      `feat: task\n\nFlow-Work-Step: ${PLAN}#1\nMark\rNoteW retained`,
      'a'
    );
    const args = ['committed-steps', '--plan', PLAN];
    const native = cli(args);
    expect(native.status).toBe('OK');
    sh('git', ['config', 'trailer.other.key', 'Other']);
    expect(cli(args)).toEqual(native);
    sh('git', ['config', 'trailer.separators', 'W%']);
    expect(cli(args)).toEqual(native);
  });

  it('stops when Git cannot identify the active comment marker', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'core.commentString', 'NoteW']);
    sh('git', ['config', 'trailer.separators', 'W%']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a');
    interceptGit(' stripspace ', 'echo partial; exit 128');
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it('keeps mixed trailer-like prose out of the resume result', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', 'W']);
    commit(
      `feat: flow-work-stepW ${PLAN}#1\n\nflow-work-stepW ${PLAN}#2\n\nExample only.\n\nFlow-Work-Step: ${PLAN}#3`,
      'a.txt'
    );
    expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
      status: 'OK',
      steps: [3],
    });
  });

  it('returns no partial answer when Git cannot parse a mixed block', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', 'W']);
    commit(
      `feat: work\n\nFlow-Work-Step: ${PLAN}#1\nflow-work-stepW ${PLAN}#2`,
      'a.txt'
    );
    interceptGit(' interpret-trailers ', 'exit 128');
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it('returns no partial answer if the legacy trailer scan fails', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', 'W']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    interceptGit(' --format=%B ', 'exit 128');
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it.each(['%', '%:', ':%', '-%', 'W%'])(
    'recovers a missing checkbox under trailer.separators=%s',
    (separators) => {
      sh('git', ['switch', '-qc', 'feat/x']);
      sh('git', ['config', 'trailer.separators', separators]);
      commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
      amend(
        `feat: revised\n\nPart of TEAM-123\n\nFlow-Work-Step: ${PLAN}#1\nFlow-Work-Step% ${PLAN}#2`,
        'a.txt'
      );
      expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
        status: 'OK',
        steps: [1, 2],
      });
      expect(sh('git', ['config', '--get', 'trailer.separators']).trim()).toBe(
        separators
      );
    }
  );

  it('cannot turn a delimiter in another trailer into a finished step', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(
      `feat: task\n\nFlow-Work-Step: plans/other.md#1\x1f${PLAN}#2\nFlow-Work-Step: ${PLAN}#1`,
      'a.txt'
    );
    expect(cli(['committed-steps', '--plan', PLAN]).steps).toEqual([1]);
  });

  it('rejects absolute and traversal forms before normalising them', () => {
    for (const plan of [
      join(repo, PLAN),
      'plans/../plans/feature.md',
      './plans/feature.md',
      'plans//feature.md',
    ]) {
      expect(
        cli(['committed-steps', '--plan', plan, '--base', 'main']).status,
        plan
      ).toBe('ERROR');
    }
  });

  it('reads the plan path from --plan-file', () => {
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    commit(`feat: task one\n\nFlow-Work-Step: ${PLAN}#1\n`, 'a.txt');
    const planFile = join(tmp, 'plan-arg.txt');
    writeFileSync(planFile, `${PLAN}\r\n`);
    expect(
      cli(['committed-steps', '--plan-file', planFile, '--base', 'main'])
    ).toMatchObject({ status: 'OK', plan: PLAN, steps: [1] });
  });

  it('rejects unsafe or missing plan paths with ERROR', () => {
    const bad = [
      'plans/$(touch PWNED).md',
      'plans/a b.md',
      'plans/-x.md',
      '../outside.md',
      'plans/feature.txt',
      'plans/missing.md',
    ];
    for (const plan of bad) {
      const planFile = join(tmp, 'plan-arg.txt');
      writeFileSync(planFile, `${plan}\n`);
      const result = cli([
        'committed-steps',
        '--plan-file',
        planFile,
        '--base',
        'main',
      ]);
      expect(result.status, plan).toBe('ERROR');
    }
    expect(existsSync(join(repo, 'PWNED'))).toBe(false);
  });

  it('rejects a symlinked plan file', () => {
    symlinkSync('feature.md', join(repo, 'plans/link.md'));
    const result = cli([
      'committed-steps',
      '--plan',
      'plans/link.md',
      '--base',
      'main',
    ]);
    expect(result.status).toBe('ERROR');
  });

  it('rejects a plan reached through a symlinked directory outside the repo', () => {
    const outside = join(tmp, 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'plan.md'), '# Elsewhere\n\n- [ ] one\n');
    symlinkSync(outside, join(repo, 'ext'));
    const result = cli([
      'committed-steps',
      '--plan',
      'ext/plan.md',
      '--base',
      'main',
    ]);
    expect(result.status).toBe('ERROR');
    expect(String(result.detail)).toContain('symlink');
  });

  it('rejects a --plan-file with more than one line', () => {
    const planFile = join(tmp, 'plan-arg.txt');
    writeFileSync(planFile, `${PLAN}\nplans/other.md\n`);
    const result = cli([
      'committed-steps',
      '--plan-file',
      planFile,
      '--base',
      'main',
    ]);
    expect(result.status).toBe('ERROR');
  });

  it.each([
    [undefined, 'cannot read --plan-file'],
    ['', 'exactly one line'],
    ['\r\n', 'exactly one line'],
    ['  \n', 'unsafe plan path'],
    ['plans/fea\rture.md\n', 'unsafe plan path'],
  ])(
    'returns ERROR for missing or malformed --plan-file input %j',
    (content, detail) => {
      const file = join(tmp, 'plan-arg.txt');
      if (content !== undefined) writeFileSync(file, content);
      const result = cli(['committed-steps', '--plan-file', file]);
      expect(result.status).toBe('ERROR');
      expect(result.detail).toContain(detail);
      expect(result.steps).toBeUndefined();
    }
  );

  it.each([
    ['bogus-mode'],
    ['committed-steps', '--nope', 'x'],
    ['committed-steps', '--plan-file'],
    ['committed-steps', '--plan-file', '--base', 'main'],
    ['committed-steps', PLAN],
  ])('exits 2 on usage error (case %#)', (...args) => {
    const run = spawnSync(process.execPath, [LIB, ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: { PATH: bin, HOME: tmp },
    });
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('usage:');
  });

  it('reports ERROR when HEAD and the base share no history (CLAUDE-399)', () => {
    sh('git', ['checkout', '-q', '--orphan', 'unrelated']);
    commit(`feat: task one\n\nFlow-Work-Step: ${PLAN}#1\n`, 'a.txt');
    const result = cli(['committed-steps', '--plan', PLAN, '--base', 'main']);
    expect(result.status).toBe('ERROR');
    expect(String(result.detail)).toContain('no merge base');
    expect(result.steps).toBeUndefined();
  });

  it('an unborn HEAD has no committed steps (CLAUDE-399)', () => {
    sh('git', ['checkout', '-q', '--orphan', 'fresh']);
    const result = cli(['committed-steps', '--plan', PLAN, '--base', 'main']);
    expect(result).toMatchObject({ status: 'OK', steps: [] });
  });

  it('never reads step evidence from a tag called HEAD on an unborn branch', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    sh('git', ['update-ref', 'refs/tags/HEAD', 'HEAD']);
    sh('git', ['symbolic-ref', 'HEAD', 'refs/heads/fresh']);
    expect(cli(['committed-steps', '--plan', PLAN])).toMatchObject({
      status: 'OK',
      steps: [],
    });
  });

  it('reads a detached HEAD and stops on an unreadable detached commit', () => {
    sh('git', ['switch', '-q', '--detach', 'main']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1`, 'a.txt');
    const args = ['committed-steps', '--plan', PLAN];
    expect(cli(args)).toMatchObject({ status: 'OK', steps: [1] });
    interceptGit(' HEAD^{commit} ', 'exit 1');
    expect(cli(args).status).toBe('ERROR');
  });

  it('falls back to a local master when there is no origin or main (CLAUDE-399)', () => {
    sh('git', ['branch', '-m', 'main', 'master']);
    sh('git', ['checkout', '-q', '-b', 'feat/x']);
    commit(`feat: task\n\nFlow-Work-Step: ${PLAN}#1\n`, 'a.txt');
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result).toMatchObject({ status: 'OK', base: 'master', steps: [1] });
  });

  it('reports ERROR when no trunk ref can be found (CLAUDE-399)', () => {
    sh('git', ['branch', '-m', 'main', 'trunk']);
    const result = cli(['committed-steps', '--plan', PLAN]);
    expect(result.status).toBe('ERROR');
    expect(String(result.detail)).toContain('no trunk ref found');
  });

  it('reports ERROR, not an empty list, when the base cannot be read', () => {
    const result = cli(['committed-steps', '--plan', PLAN, '--base', 'nope']);
    expect(result.status).toBe('ERROR');
    expect(result.detail).toContain('base ref not found');
    expect(result.steps).toBeUndefined();
  });
});

describe('stack-item (CLAUDE-385)', () => {
  beforeEach(() => {
    sh('git', ['checkout', '-q', '-b', 'feat/one']);
    commit('feat: item one', 'one.txt');
  });

  for (const provider of ['github-native (no gt)', 'graphite (gt present)']) {
    it(`confirms a submitted item without calling gt: ${provider}`, () => {
      if (provider.startsWith('graphite')) stubGt();
      stubGh([pr()]);
      const result = cli([
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'main',
      ]);
      expect(result).toMatchObject({
        status: 'SUBMITTED',
        repo: 'owner/repo',
        pr: { number: 41 },
      });
      expect(existsSync(join(tmp, 'gt.log'))).toBe(false);
    });
  }

  it.each([{ state: 'CLOSED' }, { isCrossRepository: true }])(
    'ignores an unrelated row with missing refs (%o)',
    (ignored) => {
      stubGh([pr({ ...ignored, baseRefName: null, headRefOid: null })]);
      const result = cli([
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'main',
      ]);
      expect(result.status).toBe('NOT_SUBMITTED');
    }
  );

  it('negative control: a branch with no pull request stays NOT_SUBMITTED', () => {
    stubGt();
    stubGh([]);
    expect(
      cli(['stack-item', '--branch', 'feat/one', '--base', 'main']).status
    ).toBe('NOT_SUBMITTED');
    expect(existsSync(join(tmp, 'gt.log'))).toBe(false);
  });

  it('a PR on the wrong base is MISMATCH', () => {
    stubGh([pr({ baseRefName: 'feat/zero' })]);
    expect(
      cli(['stack-item', '--branch', 'feat/one', '--base', 'main']).status
    ).toBe('MISMATCH');
  });

  it('a local tip that differs from the PR head is MISMATCH', () => {
    stubGh([pr({ headRefOid: '0'.repeat(40) })]);
    expect(
      cli(['stack-item', '--branch', 'feat/one', '--base', 'main']).status
    ).toBe('MISMATCH');
  });

  it('pins an explicit repository to its resolved host', () => {
    stubGh([pr({ url: 'https://github.com/me/proj/pull/41' })]);
    const result = cli(
      [
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'main',
        '--repo',
        'me/proj',
      ],
      'https://github.com/me/proj'
    );
    const log = execFileSync('cat', [join(tmp, 'gh.log')], {
      encoding: 'utf8',
    });
    expect(log).toContain('repo view me/proj --json url');
    expect(log).toContain('pr list --repo github.com/me/proj --head feat/one');
    expect(result.status).toBe('SUBMITTED');
  });

  it('pins the requested enterprise host even with a different CLI default', () => {
    const target = 'git.example.invalid/owner/repo';
    stubGh([pr({ url: `https://${target}/pull/41` })]);
    const args = [
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
      '--repo',
      target,
    ];
    const result = cli(args, 'https://' + target);
    expect(result).toMatchObject({ status: 'SUBMITTED', repo: 'owner/repo' });
    const log = sh('cat', [join(tmp, 'gh.log')]);
    expect(log).toContain('repo view ' + target + ' --json url');
    expect(log).toContain('pr list --repo ' + target + ' --head feat/one');
    stubGh([]);
    expect(cli(args, 'https://' + target).status).toBe('NOT_SUBMITTED');
  });

  it.each(['github.com/owner/repo', 'git.example.invalid/other/repo'])(
    'rejects a different host or slug before listing PRs on %s',
    (mirror) => {
      stubGh([]);
      const result = cli(
        [
          'stack-item',
          '--branch',
          'feat/one',
          '--base',
          'main',
          '--repo',
          'git.example.invalid/owner/repo',
        ],
        'https://' + mirror
      );
      expect(result.status).toBe('UNAVAILABLE');
      const log = sh('cat', [join(tmp, 'gh.log')]);
      expect(log).toContain('repo view git.example.invalid/owner/repo');
      expect(log).not.toContain('pr list');
    }
  );

  it('binds even an empty list to the host from the checkout', () => {
    stubGh([]);
    const result = cli(
      ['stack-item', '--branch', 'feat/one', '--base', 'main'],
      'https://git.example.invalid/owner/repo'
    );
    expect(result.status).toBe('NOT_SUBMITTED');
    expect(sh('cat', [join(tmp, 'gh.log')])).toContain(
      'pr list --repo git.example.invalid/owner/repo --head feat/one'
    );
  });

  it('rejects a mirror PR with the same slug, number, branch and commit', () => {
    stubGh([pr()]);
    const result = cli(
      ['stack-item', '--branch', 'feat/one', '--base', 'main'],
      'https://git.example.invalid/owner/repo'
    );
    expect(result.status).toBe('UNAVAILABLE');
    expect(sh('cat', [join(tmp, 'gh.log')])).toContain(
      'pr list --repo git.example.invalid/owner/repo'
    );
  });

  it.each([
    'owner/repo',
    'https://github.com/owner/other',
    'https://github.com/owner/repo/extra',
  ])('refuses ambiguous or mismatched repository evidence %s', (url) => {
    stubGh([]);
    const args = ['stack-item', '--branch', 'feat/one', '--base', 'main'];
    expect(cli([...args, '--repo', 'owner/repo'], url).status).toBe(
      'UNAVAILABLE'
    );
    expect(sh('cat', [join(tmp, 'gh.log')])).not.toContain('pr list');
  });

  it('stops on incomplete, ambiguous or mismatched PR evidence', () => {
    const args = ['stack-item', '--branch', 'feat/one', '--base', 'main'];
    for (const rows of [
      [{}],
      [null],
      [pr({ isCrossRepository: undefined })],
      [pr(), pr({ state: 'CLOSED' })],
      [pr({ state: 'UNKNOWN' })],
      [pr({ number: 42 })],
      [pr({ url: 'https://github.com/owner/elsewhere/pull/41' })],
      [pr({ headRefName: 'feat/other' })],
      [pr({ url: 'https://host/?redirect=/owner/repo/pull/41' })],
    ]) {
      stubGh(rows);
      expect(cli(args).status, JSON.stringify(rows[0])).toBe('UNAVAILABLE');
    }
  });

  it('accepts exactly 20 rows from an enterprise host and stops on overflow', () => {
    const args = ['stack-item', '--branch', 'feat/one', '--base', 'main'];
    const item = pr();
    const rows = Array.from({ length: 21 }, (_, i) => ({
      ...item,
      state: i === 0 ? 'OPEN' : 'CLOSED',
      number: i + 1,
      url: `https://git.example.invalid/Owner/Repo/pull/${i + 1}`,
    }));
    const url = 'https://git.example.invalid/owner/repo';
    stubGh(rows.slice(0, 20));
    expect(cli(args, url).status).toBe('SUBMITTED');
    expect(sh('cat', [join(tmp, 'gh.log')])).toContain('--limit 21');
    stubGh(rows);
    expect(cli(args, url).status).toBe('UNAVAILABLE');
  });

  it('does not tick a stale submission when the item moves during the lookup', () => {
    const row = pr();
    stubGh(
      [row],
      0,
      'git -c user.name=t -c user.email=t@example.invalid commit --allow-empty -qm later || exit 1'
    );
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
      '--repo',
      'owner/repo',
    ]);
    expect(head('feat/one')).not.toBe(row['headRefOid']);
    expect(result.status).toBe('MISMATCH');
  });

  it.each([true, false])(
    'refuses a branch deleted or restored during PR lookup (initially present: %s)',
    (present) => {
      const row = pr({ state: 'MERGED' });
      sh('git', ['switch', '-q', 'main']);
      if (!present) sh('git', ['branch', '-D', 'feat/one']);
      const change = present
        ? 'git branch -D feat/one >/dev/null'
        : `git branch feat/one ${row['headRefOid']}`;
      stubGh([row], 0, `${change} || exit 1`);
      const result = cli([
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'main',
      ]);
      expect(result).toMatchObject({
        status: 'MISMATCH',
        localBranch: !present,
        detail: expect.stringContaining('changed during'),
      });
      expect(result.branchDeleted).toBeUndefined();
    }
  );

  it('sees a branch advance just before the final exact ref lookup', () => {
    const row = pr();
    stubGh([row]);
    interceptGit(
      ' refs/heads/feat/one ',
      'if [ -f "$GH_LOG" ]; then real_git -c user.name=t -c user.email=t@example.invalid commit --allow-empty -qm later || exit 1; fi'
    );
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
    ]);
    expect(head('feat/one')).not.toBe(row['headRefOid']);
    expect(result).toMatchObject({ status: 'MISMATCH', localBranch: true });
  });

  it('stops on an unreadable branch recheck after the PR lookup', () => {
    stubGh([pr()]);
    interceptGit(
      ' show-ref --verify --hash refs/heads/feat/one ',
      'if [ -f "$GH_LOG" ]; then exit 128; fi'
    );
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
    ]);
    expect(result).toMatchObject({
      status: 'UNAVAILABLE',
      detail: 'cannot recheck the local branch tip',
    });
  });

  it('stops when the pinned branch object cannot be read as a commit', () => {
    stubGh([]);
    interceptGit(` ${head('feat/one')}^{commit} `, 'exit 1');
    expect(
      cli(['stack-item', '--branch', 'feat/one', '--base', 'main']).status
    ).toBe('UNAVAILABLE');
    expect(existsSync(join(tmp, 'gh.log'))).toBe(false);
  });

  it('an invalid --repo is UNAVAILABLE before gh runs', () => {
    stubGh([pr()]);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
      '--repo',
      'me/proj;rm',
    ]);
    expect(result.status).toBe('UNAVAILABLE');
    expect(existsSync(join(tmp, 'gh.log'))).toBe(false);
  });

  it('gh failing is UNAVAILABLE, never NOT_SUBMITTED', () => {
    stubGh([], 4);
    expect(
      cli(['stack-item', '--branch', 'feat/one', '--base', 'main']).status
    ).toBe('UNAVAILABLE');
  });

  it.each([1, 128])(
    'distinguishes Git exit %i on an existing ref from deletion',
    (status) => {
      stubGh([]);
      interceptGit(
        ' show-ref --verify --hash refs/heads/feat/one ',
        `exit ${status}`
      );
      expect(
        cli(['stack-item', '--branch', 'feat/one', '--base', 'main']).status
      ).toBe('UNAVAILABLE');
      expect(existsSync(join(tmp, 'gh.log'))).toBe(false);
    }
  );

  it.each([[], ['--repo', 'owner/repo']])(
    'gh missing is UNAVAILABLE (case %#)',
    (...repoArgs) => {
      const result = cli([
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'main',
        ...repoArgs,
      ]);
      expect(result.status).toBe('UNAVAILABLE');
      expect(result.detail).toContain('gh is not installed');
    }
  );

  it('missing --branch or --base is UNAVAILABLE (CLAUDE-399)', () => {
    stubGh([pr()]);
    expect(cli(['stack-item', '--branch', 'feat/one']).status).toBe(
      'UNAVAILABLE'
    );
    expect(existsSync(join(tmp, 'gh.log'))).toBe(false);
  });

  it('an invalid --base or --trunk is UNAVAILABLE before gh runs (CLAUDE-399)', () => {
    stubGh([pr()]);
    for (const args of [
      ['--base', 'main;id'],
      ['--base', 'main', '--trunk', 'ma in'],
    ]) {
      expect(cli(['stack-item', '--branch', 'feat/one', ...args]).status).toBe(
        'UNAVAILABLE'
      );
    }
    expect(existsSync(join(tmp, 'gh.log'))).toBe(false);
  });

  it('gh repo view failing without --repo is UNAVAILABLE (CLAUDE-399)', () => {
    stubGhRaw(JSON.stringify([pr()]), false);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
    ]);
    expect(result.status).toBe('UNAVAILABLE');
    expect(String(result.detail)).toContain('could not resolve the repository');
  });

  it('unreadable or non-array gh JSON is UNAVAILABLE (CLAUDE-399)', () => {
    for (const body of ['not json', '{"number":41}']) {
      stubGhRaw(body);
      const result = cli([
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'main',
      ]);
      expect(result.status).toBe('UNAVAILABLE');
      expect(String(result.detail)).toContain('unreadable JSON');
    }
  });

  it('an open PR with no local branch is MISMATCH through the CLI (CLAUDE-399)', () => {
    stubGh([deleteFeatOne()]);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
    ]);
    expect(result).toMatchObject({ status: 'MISMATCH', localBranch: false });
  });

  it('does not use a tag named for the missing local branch as submission evidence', () => {
    const row = deleteFeatOne();
    sh('git', ['tag', 'refs/heads/feat/one', String(row['headRefOid'])]);
    const args = ['stack-item', '--branch', 'feat/one', '--base', 'main'];
    stubGh([row]);
    expect(cli(args)).toMatchObject({ status: 'MISMATCH', localBranch: false });
    stubGh([]);
    expect(cli(args)).toMatchObject({
      status: 'NOT_SUBMITTED',
      localBranch: false,
    });
  });

  it('a merged PR whose branch was deleted is SUBMITTED, so resume does not rebuild it (CLAUDE-399)', () => {
    stubGh([deleteFeatOne({ state: 'MERGED' })]);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
      '--trunk',
      'main',
    ]);
    expect(result).toMatchObject({
      status: 'SUBMITTED',
      localBranch: false,
      branchDeleted: true,
      pr: { number: 41 },
    });
  });

  it.each([
    ['real_git branch feat/one main || exit 1', 'MISMATCH'],
    ['exit 128', 'UNAVAILABLE'],
  ])(
    'rejects unreliable deleted-branch evidence during reflog lookup (%s)',
    (action, status) => {
      stubGh([deleteFeatOne({ state: 'MERGED' })]);
      interceptGit(' reflog show ', action);
      const result = cli([
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'main',
        '--trunk',
        'main',
      ]);
      expect(result.status).toBe(status);
      expect(result.branchDeleted).toBeUndefined();
    }
  );

  it('does not treat the planned parent of a deleted branch as a verified trunk', () => {
    stubGh([deleteFeatOne({ state: 'MERGED', baseRefName: 'feat/zero' })]);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'feat/zero',
    ]);
    expect(result).toMatchObject({
      status: 'UNAVAILABLE',
      localBranch: false,
      detail: expect.stringContaining('--trunk'),
    });
    expect(result.branchDeleted).toBeUndefined();
  });

  it('a deleted branch whose PR merged into its parent, not trunk, is MISMATCH', () => {
    stubGh([deleteFeatOne({ state: 'MERGED', baseRefName: 'feat/zero' })]);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'feat/zero',
      '--trunk',
      'main',
    ]);
    expect(result).toMatchObject({ status: 'MISMATCH', localBranch: false });
    expect(String(result.detail)).toContain('not trunk');
  });

  it('a merged PR this checkout never built is MISMATCH when its branch is gone (CLAUDE-399)', () => {
    stubGh([deleteFeatOne({ state: 'MERGED', headRefOid: 'a'.repeat(40) })]);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
      '--trunk',
      'main',
    ]);
    expect(result.status).toBe('MISMATCH');
    expect(String(result.detail)).toContain('tick the row by hand');
  });

  it('no branch and no PR is NOT_SUBMITTED with localBranch false (CLAUDE-399)', () => {
    deleteFeatOne();
    stubGh([]);
    expect(
      cli(['stack-item', '--branch', 'feat/one', '--base', 'main'])
    ).toMatchObject({ status: 'NOT_SUBMITTED', localBranch: false });
  });

  it('a merged PR retargeted to trunk matches only when --trunk names it (CLAUDE-399)', () => {
    stubGh([pr({ state: 'MERGED' })]);
    expect(
      cli(['stack-item', '--branch', 'feat/one', '--base', 'feat/zero']).status
    ).toBe('MISMATCH');
    expect(
      cli([
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'feat/zero',
        '--trunk',
        'main',
      ]).status
    ).toBe('SUBMITTED');
  });

  it('an open PR retargeted to trunk is still MISMATCH (CLAUDE-399)', () => {
    stubGh([pr()]);
    expect(
      cli([
        'stack-item',
        '--branch',
        'feat/one',
        '--base',
        'feat/zero',
        '--trunk',
        'main',
      ]).status
    ).toBe('MISMATCH');
  });

  it('rejects a branch name with shell metacharacters before any lookup', () => {
    stubGh([pr()]);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/$(id)',
      '--base',
      'main',
    ]);
    expect(result.status).toBe('UNAVAILABLE');
    expect(existsSync(join(tmp, 'gh.log'))).toBe(false);
  });
});

describe('classifyStackItem', () => {
  const base = { branch: 'feat/one', base: 'main', localHead: 'abc' };
  const row = {
    number: 1,
    url: 'u',
    state: 'OPEN',
    headRefName: 'feat/one',
    baseRefName: 'main',
    headRefOid: 'abc',
    isCrossRepository: false,
  };

  it('ignores fork PRs and closed PRs', () => {
    expect(
      resume.classifyStackItem({
        ...base,
        rows: [
          { ...row, isCrossRepository: true },
          { ...row, state: 'CLOSED' },
        ],
      }).status
    ).toBe('NOT_SUBMITTED');
  });

  it('two live PRs for one head are MISMATCH', () => {
    expect(
      resume.classifyStackItem({ ...base, rows: [row, { ...row, number: 2 }] })
        .status
    ).toBe('MISMATCH');
  });

  it('a merged PR at the local tip is SUBMITTED', () => {
    expect(
      resume.classifyStackItem({
        ...base,
        rows: [{ ...row, state: 'MERGED' }],
      }).status
    ).toBe('SUBMITTED');
  });

  it('an old merged PR from a reused branch name is MISMATCH, not SUBMITTED', () => {
    const result = resume.classifyStackItem({
      ...base,
      rows: [{ ...row, state: 'MERGED', headRefOid: 'old' }],
    });
    expect(result.status).toBe('MISMATCH');
    expect(result.detail).toContain('reused this branch name');
  });

  it('a PR without a head SHA is MISMATCH', () => {
    expect(
      resume.classifyStackItem({
        ...base,
        rows: [{ ...row, headRefOid: undefined }],
      }).status
    ).toBe('MISMATCH');
  });

  it('no local branch is MISMATCH', () => {
    expect(
      resume.classifyStackItem({ ...base, localHead: null, rows: [row] }).status
    ).toBe('MISMATCH');
  });

  it('keeps a failed reflog read distinct from an unseen merged commit', () => {
    const result = resume.classifyStackItem({
      ...base,
      localHead: null,
      trunk: 'main',
      rows: [{ ...row, state: 'MERGED' }],
      inReflog: () => null,
    });
    expect(result.status).toBe('UNAVAILABLE');
    expect(result.branchDeleted).toBeUndefined();
  });
});

describe('stepsFromTrailerValues', () => {
  it('keeps only this plan and well-formed numbers', () => {
    expect(
      resume.stepsFromTrailerValues(
        [
          'plans/a.md#2',
          'plans/a.md#1',
          'plans/b.md#3',
          'plans/a.md#0',
          'plans/a.md#',
          '#4',
        ],
        'plans/a.md'
      )
    ).toEqual([1, 2]);
  });
});
