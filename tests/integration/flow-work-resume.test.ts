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
function cli(args: string[]): Record<string, unknown> {
  const out = execFileSync(process.execPath, [LIB, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: {
      PATH: bin,
      HOME: tmp,
      GH_FIXTURE: join(tmp, 'gh.json'),
      GH_LOG: join(tmp, 'gh.log'),
      GT_LOG: join(tmp, 'gt.log'),
    },
  });
  return JSON.parse(out);
}

function stubGh(rows: unknown, exitCode = 0): void {
  writeFileSync(join(tmp, 'gh.json'), JSON.stringify(rows));
  const script = `#!/bin/sh
printf '%s\\n' "$*" >> "$GH_LOG"
if [ "$1" = repo ]; then printf 'owner/repo\\n'; exit 0; fi
if [ ${exitCode} -ne 0 ]; then echo 'HTTP 401: Bad credentials' >&2; exit ${exitCode}; fi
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
  if [ ${repoViewOk ? 1 : 0} -eq 1 ]; then printf 'owner/repo\\n'; exit 0; fi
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
  symlinkSync(readlinkSync(file), join(bin, 'real-git'));
  rmSync(file);
  writeFileSync(
    file,
    `#!/bin/sh
case " $* " in
  *"${pattern}"*) ${action} ;;
esac
exec real-git "$@"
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
    interceptGit(' log ', 'real-git switch -q feat/also || exit 1');
    const result = cli(['committed-steps', '--plan', PLAN, '--base', 'main']);
    expect(sh('git', ['branch', '--show-current']).trim()).toBe('feat/also');
    expect(result.status).toBe('ERROR');
    expect(result.steps).toBeUndefined();
  });

  it.each([' HEAD^{commit} ', ' trailer.separators '])(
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
      'real-git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/develop || exit 1'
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
    [' trailer.separators ', 'echo unreadable >&2; exit 1'],
  ])('does not fall back on a failed read of %s', (pattern, action) => {
    interceptGit(pattern, action);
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
    expect(cli([...args, '--base', 'main']).status).toBe('ERROR');
    expect(cli([...args, '--base', 'refs/heads/main']).steps).toEqual([1]);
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

  it('retains a case-sensitive separator that does not split the trailer key', () => {
    sh('git', ['switch', '-qc', 'feat/x']);
    sh('git', ['config', 'trailer.separators', 'O']);
    commit(`feat: task\n\nFlow-Work-StepO ${PLAN}#1`, 'a.txt');
    expect(cli(['committed-steps', '--plan', PLAN]).steps).toEqual([1]);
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

  it('exits 2 on a usage error', () => {
    const run = spawnSync(process.execPath, [LIB, 'bogus-mode'], {
      cwd: repo,
      encoding: 'utf8',
      env: { PATH: bin, HOME: tmp },
    });
    expect(run.status).toBe(2);
    const missing = spawnSync(
      process.execPath,
      [LIB, 'committed-steps', '--nope', 'x'],
      {
        cwd: repo,
        encoding: 'utf8',
        env: { PATH: bin, HOME: tmp },
      }
    );
    expect(missing.status).toBe(2);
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

  it('passes the intended repository to gh', () => {
    stubGh([pr({ url: 'https://github.com/me/proj/pull/41' })]);
    const result = cli([
      'stack-item',
      '--branch',
      'feat/one',
      '--base',
      'main',
      '--repo',
      'me/proj',
    ]);
    const log = execFileSync('cat', [join(tmp, 'gh.log')], {
      encoding: 'utf8',
    });
    expect(log).toContain('pr list --repo me/proj --head feat/one');
    expect(result.status).toBe('SUBMITTED');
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
    stubGh(rows.slice(0, 20));
    expect(cli(args).status).toBe('SUBMITTED');
    expect(sh('cat', [join(tmp, 'gh.log')])).toContain('--limit 21');
    stubGh(rows);
    expect(cli(args).status).toBe('UNAVAILABLE');
  });

  it('does not tick a stale submission when the item moves during the lookup', () => {
    const row = pr();
    const script = `#!/bin/sh
git -c user.name=t -c user.email=t@example.invalid commit --allow-empty -qm later || exit 1
cat "$GH_FIXTURE"
`;
    writeFileSync(join(tmp, 'gh.json'), JSON.stringify([row]));
    writeFileSync(join(bin, 'gh'), script, { mode: 0o755 });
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
      interceptGit(' refs/heads/feat/one^{commit} ', `exit ${status}`);
      expect(
        cli(['stack-item', '--branch', 'feat/one', '--base', 'main']).status
      ).toBe('UNAVAILABLE');
      expect(existsSync(join(tmp, 'gh.log'))).toBe(false);
    }
  );

  it('gh missing is UNAVAILABLE', () => {
    expect(
      cli(['stack-item', '--branch', 'feat/one', '--base', 'main']).status
    ).toBe('UNAVAILABLE');
  });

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
    ['real-git branch feat/one main || exit 1', 'MISMATCH'],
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
      ]);
      expect(result.status).toBe(status);
      expect(result.branchDeleted).toBeUndefined();
    }
  );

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
