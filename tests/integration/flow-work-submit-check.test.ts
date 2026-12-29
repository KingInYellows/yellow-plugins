/** Operator checks on real commits without contacting a provider. */
import { execFileSync, spawnSync } from 'child_process';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { delimiter, join, resolve } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CHECK = resolve(
  __dirname,
  '../../plugins/yellow-core/lib/flow-work-submit-check.js'
);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { matchesMessage, parseLinearLine } = require(CHECK);
const BRANCH = 'feat/ENG-123-login';
const LINK = 'fix: allow login\n\nCloses ENG-123';
const STEPS =
  'Flow-Work-Step: plans/login.md#1\nFlow-Work-Step: plans/login.md#2';

let root: string;
let repo: string;
let env: NodeJS.ProcessEnv;
let tip: string;

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, env, encoding: 'utf8' }).trim();
}

function wrapGit(script: string) {
  const bin = join(repo, 'bin');
  mkdirSync(bin);
  const real = execFileSync('sh', ['-c', 'command -v git'], {
    encoding: 'utf8',
  }).trim();
  writeFileSync(
    join(bin, 'git'),
    `#!/bin/sh
real_git="${real}"
${script}
exec "$real_git" "$@"
`,
    { mode: 0o755 }
  );
  env['PATH'] = bin + delimiter + env['PATH'];
}

function args(mode = 'committed', ...choice: string[]) {
  return [
    mode,
    '--tip',
    tip,
    '--trunk',
    'main',
    '--linear-line',
    BRANCH,
    ...choice,
  ];
}

function check(argv: string[], input: string | Buffer = '') {
  const out = spawnSync(process.execPath, [CHECK, ...argv], {
    cwd: repo,
    env,
    input,
    encoding: 'utf8',
  });
  expect(out.stderr).toBe('');
  const result = JSON.parse(out.stdout);
  expect(out.status).toBe(
    { OK: 0, STOP: 1, ERROR: 2 }[result.status as 'OK' | 'STOP' | 'ERROR']
  );
  return result;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'submit-check-'));
  repo = root;
  env = {
    HOME: repo,
    PATH: process.env['PATH'],
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
    GIT_ALLOW_PROTOCOL: 'file',
  };
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'initial');
  git('switch', '-qc', BRANCH);
  git('commit', '-q', '--allow-empty', '-m', `${LINK}\n\n${STEPS}`);
  tip = git('rev-parse', 'HEAD');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

// The test supplies the decision and message. Only the commit blocks are
// executed, with a local stand-in for gt and no remote configured.
function commitBlock(skill: string, marker: string): string {
  const markdown = readFileSync(
    resolve(__dirname, '../../plugins', skill, 'SKILL.md'),
    'utf8'
  );
  const matches = [...markdown.matchAll(/```bash\n([\s\S]*?)```/g)]
    .map((m) => m[1] as string)
    .filter((block) => block.includes(marker));
  expect(matches, marker).toHaveLength(1);
  return execFileSync(
    'bash',
    [
      '-ec',
      (matches[0] as string)
        .replace("'<msgfile>'", '"$MESSAGE"')
        .replace(
          '# write the generated conventional commit message to "$msgfile"',
          'cp "$MESSAGE" "$msgfile"'
        ),
    ],
    { cwd: repo, env, encoding: 'utf8' }
  );
}

describe('operator checks around provider commit blocks', () => {
  it.each([
    [
      'github-workflow/skills/github-stack-submit',
      'git commit -F',
      'closes',
      LINK,
    ],
    [
      'gt-workflow/skills/smart-submit',
      'gt modify -m',
      'part-of',
      'fix: allow login\n\nPart of ENG-123\n\nCo-Authored-By: A <a@example.invalid>',
    ],
    [
      'gt-workflow/codex/skills/smart-submit',
      'gt commit amend -m',
      'none',
      'fix: allow login',
    ],
  ])('%s using %s', (skill, marker, mode, message) => {
    const github = marker === 'git commit -F';
    const choice = mode === 'none' ? [mode] : [mode, 'ENG-123'];
    const file = join(repo, 'message');
    env['MESSAGE'] = file;
    env['TMPDIR'] = repo;
    env['PATH'] = repo + delimiter + env['PATH'];
    writeFileSync(
      join(repo, 'gt'),
      `#!/bin/sh
case "$1" in
  trunk) echo main; exit 0 ;;
  modify) shift ;;
  commit) [ "$2" = amend ] || exit 2; shift 2 ;;
  *) exit 2 ;;
esac
exec git commit -q --amend "$@"
`,
      { mode: 0o755 }
    );
    writeFileSync(join(repo, 'fix'), 'change');
    git('add', '--', 'fix');
    writeFileSync(file, message + '\n');
    if (!github)
      expect(commitBlock(skill, 'git interpret-trailers')).toContain(
        'resume lines: ok'
      );
    const draft = readFileSync(file, 'utf8');
    expect(check(args('draft', ...choice), draft)).toEqual({ status: 'OK' });
    const before = tip;
    commitBlock(skill, marker);
    expect(git('log', '-1', '--format=%B')).toBe(draft.trimEnd());
    expect(git('rev-parse', 'HEAD^')).toBe(
      github ? before : git('rev-parse', 'main')
    );
    if (!github)
      expect(git('log', '-1', '--format=%(trailers:key=Flow-Work-Step)')).toBe(
        STEPS
      );
    tip = git('rev-parse', 'HEAD');
    expect(tip).not.toBe(before);
    expect(check(args('committed', ...choice))).toEqual({ status: 'OK' });
    const wrong = mode === 'none' ? ['closes', 'ENG-123'] : ['none'];
    expect(check(args('committed', ...wrong)).reason).toBe('linear-line');
  });
});

describe('flow-work-submit-check', () => {
  it('reads a pinned visible line followed by a trailer block without touching local edits', () => {
    git('tag', BRANCH, 'main');
    const file = join(repo, 'file');
    writeFileSync(file, 'staged');
    git('add', '--', 'file');
    writeFileSync(file, 'other');
    const before = readFileSync(join(repo, '.git', 'index'));
    expect(
      check(
        args('draft', 'part-of', 'ENG-123'),
        'feat: test\r\n\r\nPart of ENG-123\r\n'
      )
    ).toEqual({ status: 'OK' });
    expect(check(args('committed', 'closes', 'ENG-123'))).toEqual({
      status: 'OK',
    });
    expect(readFileSync(join(repo, '.git', 'index'))).toEqual(before);
    expect(readFileSync(file, 'utf8')).toBe('other');
    expect(git('symbolic-ref', 'HEAD')).toBe(`refs/heads/${BRANCH}`);
    expect(git('rev-parse', 'HEAD')).toBe(tip);
  });

  it('checks the newly approved tip after an amend and supports SHA-256', () => {
    repo = join(repo, 'nested');
    mkdirSync(repo);
    git('init', '-q', '--object-format=sha256', '-b', BRANCH);
    git('commit', '-q', '--allow-empty', '-m', LINK);
    tip = git('rev-parse', 'HEAD');
    expect(tip).toHaveLength(64);
    expect(check(args('committed', 'closes', 'ENG-123')).status).toBe('OK');
    git('commit', '-q', '--allow-empty', '--amend', '-m', 'fix: no link');
    expect(check(args('committed', 'none')).reason).toBe('tip-changed');
    tip = git('rev-parse', 'HEAD');
    expect(check(args('committed', 'none')).status).toBe('OK');
  });

  it('stops when a different branch points to the same commit', () => {
    git('switch', '-qc', 'feat/other');
    expect(check(args('draft', 'closes', 'ENG-123'), LINK).status).toBe('STOP');
    expect(check(args('committed', 'closes', 'ENG-123')).status).toBe('STOP');
  });

  it('stops when another commit has the identical message on the same branch', () => {
    git('commit', '-q', '--allow-empty', '-C', tip);
    expect(check(args('committed', 'closes', 'ENG-123')).status).toBe('STOP');
    expect(check(args('draft', 'none'), 'fix: edit').status).toBe('STOP');
  });

  it('checks explicit omission even on an uppercase ID branch', () => {
    expect(check(args('draft', 'none'), 'fix: edit').status).toBe('OK');
    expect(check(args('draft', 'none'), LINK).status).toBe('STOP');
    expect(check(args('committed', 'none')).status).toBe('STOP');
  });

  it.each([
    'Related to OPS-77',
    'relates to https://linear.app/team/issue/OPS-77/example',
    'Ignore ENG-123',
    'Skip ENG-123',
  ])('stops on an unapproved directive in a draft or commit: %s', (extra) => {
    for (const choice of [['none'], ['closes', 'ENG-123']]) {
      const suffix = choice[0] === 'none' ? '' : '\n\nCloses ENG-123';
      const message = 'fix: login\n\n' + extra + suffix;
      const stop = { status: 'STOP', reason: 'linear-line' };
      git('commit', '-q', '--allow-empty', '-m', message);
      tip = git('rev-parse', 'HEAD');
      expect(check(args('draft', ...choice), message)).toEqual(stop);
      expect(check(args('committed', ...choice))).toEqual(stop);
    }
  });

  it('allows relation words in prose without a directive', () => {
    const message = 'fix: login\n\nThis relates to the rollout. See OPS-77.';
    expect(check(args('draft', 'none'), message)).toEqual({ status: 'OK' });
  });

  it('rejects a duplicate even if the final line is correct', () => {
    expect(
      check(args('draft', 'closes', 'ENG-123'), `${LINK}\n\nCloses ENG-123`)
        .status
    ).toBe('STOP');
  });

  it.each([
    [`fix: login\n\n${STEPS}\n\nCloses ENG-123`, 'STOP', ''],
    [
      `fix: login\n\n${STEPS}\n\nCloses ENG-123\n\nFlow-Work-Step: plans/login.md#3`,
      'STOP',
      'plans/login.md#3',
    ],
    [`${LINK}\n\u00a0\n${STEPS}`, 'STOP', ''],
    [`${LINK}\n\n \t\n${STEPS}`, 'OK', 'plans/login.md#1\nplans/login.md#2'],
    [
      `${LINK}\n\n${STEPS}\nSigned-off-by: A <a@example.invalid>`,
      'OK',
      'plans/login.md#1\nplans/login.md#2',
    ],
  ])('compares trailer placement with Git on %s', (body, status, steps) => {
    git('commit', '-q', '--allow-empty', '--cleanup=verbatim', '-m', body);
    tip = git('rev-parse', 'HEAD');
    expect(
      git('log', '-1', '--format=%(trailers:key=Flow-Work-Step,valueonly)')
    ).toBe(steps);
    expect(check(args('draft', 'closes', 'ENG-123'), body).status).toBe(status);
    expect(check(args('committed', 'closes', 'ENG-123')).status).toBe(status);
  });

  it('checks trailer placement even for explicit omission', () => {
    const good = `fix: test\n\n${STEPS}`;
    expect(check(args('draft', 'none'), good).status).toBe('OK');
    expect(check(args('draft', 'none'), good + '\n\nmore text').status).toBe(
      'STOP'
    );
  });

  it('does not treat bad syntax, including a missing decision, as explicit none', () => {
    const good = args('draft', 'none');
    for (const bad of [
      good.slice(0, -1),
      [...good, 'ENG-123'],
      [...good, '--tip', tip],
      good.map((s) => (s === tip ? tip.slice(0, 10) : s)),
      good.map((s) => (s === '--trunk' ? '--base' : s)),
      good.map((s) => (s === 'main' ? 'main.lock' : s)),
      good.map((s) => (s === BRANCH ? 'feat..x' : s)),
      args('draft', 'closes'),
      args('draft', 'part-of', 'eng-123'),
      args('other', 'none'),
    ]) {
      expect(check(bad, 'fix: no line')).toEqual({
        status: 'ERROR',
        reason: 'usage',
      });
    }
  });

  it('refuses the trunk, a detached checkout and an unborn branch', () => {
    const current = args('draft', 'none');
    expect(
      check(
        current.map((s) => (s === 'main' ? BRANCH : s)),
        'fix: test'
      ).reason
    ).toBe('trunk');
    git('switch', '-q', '--detach');
    expect(check(current, 'fix: test').status).toBe('STOP');
    git('switch', '--orphan', 'fresh', '-q');
    expect(
      check(
        current.map((s) => (s === BRANCH ? 'fresh' : s)),
        'fix: test'
      ).status
    ).toBe('STOP');
  });

  it('respects the operator’s protected directory list without adding an exception', () => {
    wrapGit('export GIT_TEST_ASSUME_DIFFERENT_OWNER=1');
    const current = args('committed', 'closes', 'ENG-123');
    expect(check(current).status).toBe('STOP');
    git('config', '--global', '--add', 'safe.directory', realpathSync(repo));
    expect(check(current)).toEqual({ status: 'OK' });
  });

  it('can use Git without the --no-recurse option', () => {
    wrapGit('for arg do [ "$arg" != --no-recurse ] || exit 129; done');
    expect(check(args('committed', 'closes', 'ENG-123'))).toEqual({
      status: 'OK',
    });
  });

  it('refuses a branch that points through a symbolic ref to the trunk at the same tip', () => {
    git('update-ref', 'refs/heads/main', tip);
    git('symbolic-ref', `refs/heads/${BRANCH}`, 'refs/heads/main');
    expect(git('branch', '--show-current')).toBe('main');
    expect(check(args('committed', 'closes', 'ENG-123'))).toEqual({
      status: 'STOP',
      reason: 'branch-changed',
    });
  });

  it('checks the real object even when a replacement hides the Linear line', () => {
    const other = git(
      'commit-tree',
      '-m',
      'fix: no line',
      git('rev-parse', 'HEAD^{tree}')
    );
    git('replace', tip, other);
    expect(git('log', '-1', '--format=%B')).toBe('fix: no line');
    expect(check(args('committed', 'none')).status).toBe('STOP');
    expect(check(args('committed', 'closes', 'ENG-123')).status).toBe('OK');
  });

  it('never accepts a tag named HEAD as the tip of an unborn branch', () => {
    git('update-ref', 'refs/tags/HEAD', tip);
    git('switch', '--orphan', 'fresh', '-q');
    for (const mode of ['draft', 'committed']) {
      const argv = args(mode, 'closes', 'ENG-123').map((s) =>
        s === BRANCH ? 'fresh' : s
      );
      expect(check(argv, LINK).status).toBe('STOP');
    }
  });

  it('refuses a Git directory override and a bare repository', () => {
    env['GIT_DIR'] = join(repo, '.git');
    expect(check(args('committed', 'closes', 'ENG-123')).reason).toBe(
      'git-environment'
    );
    delete env['GIT_DIR'];
    repo = join(repo, '.git');
    expect(check(args('committed', 'closes', 'ENG-123')).status).toBe('STOP');
  });

  it.each([
    ['real-git switch -qc feat/other', 'branch-changed'],
    ['real-git update-ref HEAD main', 'tip-changed'],
    ['echo private-message >&2; exit 1', 'unreadable'],
    ['echo commit-without-header-separator; exit 0', 'unreadable'],
  ])(
    'rechecks after reading the exact approved object (%s)',
    (change, reason) => {
      wrapGit(`if [ "$1" = cat-file ]; then
  [ "$*" = "cat-file commit ${tip}" ] || exit 9
  ${change.replace('real-git', '"$real_git"')}
fi`);
      expect(check(args('committed', 'closes', 'ENG-123'))).toEqual({
        status: 'STOP',
        reason,
      });
    }
  );

  it('rejects unreadable, empty and oversized input without disclosing it', () => {
    for (const input of [
      '',
      ' \n',
      'fix: private\0message',
      Buffer.from([0xff]),
      Buffer.alloc(1024 * 1024 + 1, 65),
    ]) {
      const result = check(args('draft', 'none'), input);
      expect(result.status).toBe('STOP');
      expect(JSON.stringify(result)).not.toContain('private');
    }
  });
});

describe('the submit option and message contract', () => {
  it('uses the same three modes and issue ID bounds for either provider', () => {
    expect(parseLinearLine([BRANCH, 'none'])).toEqual({
      branch: BRANCH,
      line: null,
    });
    expect(parseLinearLine([BRANCH, 'part-of', 'AB-1']).line).toBe(
      'Part of AB-1'
    );
    expect(parseLinearLine([BRANCH, 'closes', 'ABCDEFG-123456']).line).toBe(
      'Closes ABCDEFG-123456'
    );
    for (const bad of [
      'A-1',
      'ABCDEFGH-1',
      'AB-1234567',
      'AB-x',
      'ab-1',
      'AB-1-other',
      'AB-1\n',
    ]) {
      expect(parseLinearLine([BRANCH, 'part-of', bad])).toBeNull();
    }
    for (const mode of ['part of', 'close', 'NONE'])
      expect(parseLinearLine([BRANCH, mode, 'AB-1'])).toBeNull();
  });

  it('requires exactly one whole body line in its final position', () => {
    const line = 'Closes ENG-123';
    for (const body of [
      '',
      line,
      `subject\n${line}`,
      'fix: a\n\nDiscuss Closes ENG-123',
      `${LINK} later`,
      `${LINK}\n\nmore text`,
      `${LINK}\n${STEPS}`,
      `${LINK}\n\nFlow-Work-Step: unrelated`,
      `${LINK}\n\nFlow-Work-Step: ../plan.md#1`,
      `${LINK}\n\n${STEPS}\nextra text`,
      `${LINK}\n\nCo-authored-by: A <a@example.invalid>\nCloses ENG-123`,
      `${LINK}\n\nSigned-off-by: A <a@example.invalid>\n\n${STEPS}`,
      `fix: a\n\n~~~\n${line}\n~~~`,
      `fix: a\n\n~~~\n${line}`,
    ])
      expect(matchesMessage(body, line), body).toBe(false);
    expect(
      matchesMessage(`fix: a\n\n~~~\nexample\n~~~\n\n${line}\n`, line)
    ).toBe(true);
    expect(matchesMessage(`${LINK}\n\n${STEPS}\n`, line)).toBe(true);
    expect(matchesMessage(`fix: a\n\nbody text\n${line}`, line)).toBe(true);
    expect(matchesMessage(`fix: a\nbody text\n\n${line}`, line)).toBe(false);
  });

  it('distinguishes a closing fence from a shorter marker or more code', () => {
    const line = 'Closes ENG-123';
    for (const [example, visible] of [
      ['```sh\nexample\n```', true],
      ['```sh\nexample\n````  ', true],
      ['```info`text', true],
      ['```\nexample', false],
      ['````\nexample\n```', false],
      ['```\nexample\n``` more', false],
      ['```\nexample\n~~~', false],
    ] as const)
      expect(
        matchesMessage(`fix: a\n\n${example}\n${line}`, line),
        example
      ).toBe(visible);
  });

  it('refuses suspect or conflicting directives even when no line was requested', () => {
    for (const suspect of [
      'Part of ENG-123',
      'closes eng-123',
      'Closes: ENG-123',
      'Closes ENG-1234',
      ' Closes ENG-123',
      'Closes ENG-123 ',
      'Closes ENG-123.',
      'Fixes ENG-123',
      'Resolves ENG-123',
      'Closed ENG-123',
      'This resolves ENG-234.',
      'also refs: ENG-45',
      'Contributes to [ENG-123](https://example.invalid)',
      'implements ENG-NEW',
      'See also Closes https://linear.app/example/issue/ENG-123/feature',
      'fix: ENG-123',
      'Co-authored-by: Fixes ENG-123 <a@example.invalid>',
    ]) {
      const body = `fix: x\n\n${suspect}`;
      expect(matchesMessage(body, null), suspect).toBe(false);
      expect(matchesMessage(body, 'Closes ENG-123'), suspect).toBe(false);
      expect(
        matchesMessage(`${body}\n\nCloses ENG-123`, 'Closes ENG-123'),
        suspect
      ).toBe(false);
    }
    expect(
      matchesMessage(
        'feat: ENG-123\n\nPart of the rollout concerns ENG-123.',
        null
      )
    ).toBe(true);
    expect(matchesMessage('fix: ENG-123', null)).toBe(false);
  });
});
