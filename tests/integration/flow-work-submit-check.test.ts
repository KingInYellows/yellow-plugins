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
const OK = { status: 'OK' };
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

function expectRefusal(reason: string) {
  for (const mode of ['draft', 'committed']) {
    const result = check(args(mode, 'closes', 'ENG-123'), LINK);
    expect(result).toEqual({ status: 'STOP', reason });
  }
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
    expect(check(args('draft', ...choice), draft)).toEqual(OK);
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
    expect(check(args('committed', ...choice))).toEqual(OK);
    const wrong = mode === 'none' ? ['closes', 'ENG-123'] : ['none'];
    expect(check(args('committed', ...wrong)).reason).toBe('linear-line');
  });
});

describe('approved branch and tip', () => {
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
    ).toEqual(OK);
    expect(check(args('committed', 'closes', 'ENG-123'))).toEqual(OK);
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
});

describe('Linear decisions and trailer placement', () => {
  it.each([
    ['Example: <code>', false],
    ['<code>', false],
    ['Example: <CODE title="a > b">', false],
    ['Example: <code>`</code>`', false],
    ['Example: <code><!-- </code> -->', false],
    ['Example: <code><span title="</code>">sample</span>', false],
    ['Example: <code>sample</code>', true],
    ['Example: <CODE>sample\n</code >', true],
    ['Example: \\<code>', true],
    ['Example: `<code>`', true],
    ['Example: <!-- <code> -->', true],
    ['Example: <codepoint>', true],
    ['Example: <code>[docs](/u\\name "</code>")', false],
    ['Example: <code class=>', true],
    ['Example: <code class=test>', false],
    ['Example: <code>\n\nDone: </code> `<!--`\n', true],
    [
      '- Item\n  - Nested\n\n    [ref]: /guide\n\n[outer [ref]](url "<pre>")',
      false,
    ],
    [
      '- Item\n  - Nested\n\n        [ref]: /guide\n\n[outer [ref]](url "<pre>")',
      true,
    ],
    [
      '1. Item\n   1. Nested\n\n      [ref]: /guide\n\n[outer [ref]](url "<pre>")',
      false,
    ],
    ['- - Item\n\n      [ref]: /guide\n\n[outer [ref]](url "<pre>")', false],
    ['- - Item\n\n        [ref]: /guide\n\n[outer [ref]](url "<pre>")', true],
    ['1. - Item\n\n       [ref]: /guide\n\n[outer [ref]](url "<pre>")', false],
    ['> - Item\n>\n>     [ref]: /u\n\n[outer [ref]](url "<pre>")', false],
    ['> - Item\n>\n>       [ref]: /u\n\n[outer [ref]](url "<pre>")', true],
    ['> - Item\n\n    [ref]: /u\n\n[outer [ref]](url "<pre>")', true],
    ['[outer <foo [ref]>](url "<pre>")\n\n[ref]: /guide', false],
    ['[outer <foo a="[ref]">](url "<pre>")\n\n[ref]: /guide', true],
    ['- Item\n\n\t[ref]: /u\n\n[outer [ref]](url "<pre>")', false],
    ['- Item\n\n\t\t[ref]: /u\n\n[outer [ref]](url "<pre>")', true],
    ['- > - Item\n  >\n  >     [ref]: /u\n\n[outer [ref]](url "<pre>")', false],
    [
      '- > - Item\n  >\n  >       [ref]: /u\n\n[outer [ref]](url "<pre>")',
      true,
    ],
    [
      '- a\n  - b\n    - c\n\n        [ref]: /u\n\n[outer [ref]](url "<pre>")',
      false,
    ],
    [
      '- a\n  - b\n    - c\n\n          [ref]: /u\n\n[outer [ref]](url "<pre>")',
      true,
    ],
    ['- a\n  > x\n> [ref]: /u\n\n[outer [ref]](url "<pre>")', false],
    ['- a\n  > x\n  > [ref]: /u\n\n[outer [ref]](url "<pre>")', true],
    ['- a\n  > x\n[ref]: /u\n\n[outer [ref]](url "<pre>")', true],
    [
      '- a\n\n  <div>\n  </div>\n[ref]: /u\n\n[outer [ref]](url "<pre>")',
      false,
    ],
    [
      '- a\n\n  <div>\n  </div>\n  [ref]: /u\n\n[outer [ref]](url "<pre>")',
      true,
    ],
    [
      '[outer <https://example.org/[ref]>](url "<code>")\n\n[ref]: /guide\n',
      true,
    ],
    [
      'Example: <code>[outer <https://example.org/[ref]>](url "</code>")\n\n[ref]: /guide\n',
      false,
    ],
    [
      '[outer <https://example.org/ [ref]>](url "<code>")\n\n[ref]: /guide\n',
      false,
    ],
    ['[outer <?xml version="[ref]"?>](url "<code>")\n\n[ref]: /u\n', true],
    ['Example: <code>[outer <?x [ref]?>](url "</code>")\n\n[ref]: /u\n', false],
    ['[outer <!DOCTYPE [ref]>](url "<code>")\n\n[ref]: /u\n', true],
    ['[outer <!doctype [ref]>](url "<code>")\n\n[ref]: /u\n', false],
    ['[outer <?x [ref]>](url "<code>")\n\n[ref]: /u\n', false],
    ['[outer <![CDATA[[ref]]]>](url "<code>")\n\n[ref]: /u\n', false],
    ['- item\n  - nested\n\n    ~~~\n    sample\n    ~~~\n', true],
    [
      '- - item\n\n    ~~~\n    [ref]: /u\n    ~~~\n\n[outer [ref]](url "<pre>")',
      true,
    ],
    ['> <div>\n> </div>\n[ref]: /u\n\n[outer [ref]](url "<pre>")', false],
    ['> <div>\n> </div>\n> [ref]: /u\n\n[outer [ref]](url "<pre>")', true],
    ['prose\n2. not a list\n\n    <pre>', true],
    ['prose <code>\n2. not a list\n\n    </code>', false],
    ['1. first\n2. second\n\n    <code>', false],
    ['prose\n\n2. second\n\n    <code>', false],
    ['> ~~~\n> <code>\n> ~~~', true],
    ['Example: <code>\n\n> ~~~\n> </code>\n> ~~~', false],
    [
      '> - a\n>\n>   <div>\n>   </div>\n> [ref]: /u\n\n[outer [ref]](url "<pre>")',
      false,
    ],
    [
      '> - a\n>\n>   <div>\n>   </div>\n>   [ref]: /u\n\n[outer [ref]](url "<pre>")',
      true,
    ],
    ['>     <code>', true],
    ['Example: <code>\n\n>     </code>', false],
    ['>    <code>', false],
    [
      '[ref]: /u\n2. item\n\n    [inner]: /u\n\n[outer [inner]](u "<pre>")',
      true,
    ],
    [
      '[ref]: /u\n\n2. item\n\n    [inner]: /u\n\n[outer [inner]](u "<pre>")',
      false,
    ],
    ['> ~~~\n> sample', true],
    ['~~~\nsample', false],
    ['- ~~~\n  <code>\n  ~~~', true],
    ['- - ~~~\n    <code>\n    ~~~', true],
    ['-     <code>', true],
    ['Example: <code>\n\n-     </code>', false],
    ['> <pre>\n> <code>\n> `</code>`\n> </pre>', true],
    ['> <pre>\n> `<code>`\n> </pre>', false],
    ['- <pre>\n  <code>\n  `</code>`\n  </pre>', true],
    ['> - <pre>\n>   `<code>`\n>   </pre>', false],
    ['> <pre>\n> <code>\n> </code>', false],
    ['- <div>\n  <code>\n  `</code>`\n  </div>', true],
    ['- <div>\n  `<code>`\n  </div>', false],
    ['- > <div>\n  > `<code>`\n  > </div>', false],
    ['- - -\n\n    [ref]: /guide\n\n[outer [ref]](url "<pre>")', true],
    ['[docs](https://example.org "<code>")\n', true],
    ['![<code>](icon.png)', true],
    ['[docs]: /guide "<code>"\n', true],
    ['Example: <code>[docs](url "</code>")', false],
    ['Example: <code>![</code>](icon.png)', false],
    ['Example: <code>\n\n[docs]: /guide "</code>"\n', false],
    ['[<code>](url)', false],
    ['\\[docs](url "<code>")', false],
    ['[one [two](url)](url "<code>")', false],
    ['[outer [inner][ref]](url "<pre>")\n\n[ref]: /guide', false],
    ['[outer [ref]](url "<code>")\n\n> - [ref]: /guide', false],
    ['> [a\n> b]: /guide\n\n[outer [a b]](url "<pre>")', false],
    ['> [x](\n> /url "<code>")', true],
    ['>> [x](\n> > /url "<code>")', true],
    ['> <code>[x](\n> /url "</code>")', false],
    ['> [x](\n>> /url "<code>")', false],
    ['[outer ![a [b](u)](i)](v "<code>")\n', false],
    ['[outer ![a b](i)](v "<code>")\n', true],
    ['[REF]: /guide\n\n[outer [inner][ref]](url "<code>")', false],
    ['[outer [ref][]](url "<code>")\n\n[ref]: /guide', false],
    ['[outer [ref]](url "<code>")\n\n[ref]: /guide', false],
    ['[outer [inner][missing]](url "<code>")\n\n[inner]: /guide', true],
    ['[outer [ref]](url "<code>")\n\n~~~\n[ref]: /guide\n~~~\n', true],
    ['[outer ![image][ref]](url "<code>")\n\n[ref]: /guide', true],
    ['Example: <code>![</code>][ref]\n\n[ref]: /guide', false],
    ['[docs](url "<code>"', false],
    ['\\![<code>](url)', false],
    ['Prose\n[docs]: /guide "<code>"', false],
  ])('checks for an open HTML code example after %s', (example, visible) => {
    const message = `fix: login\n\n${example}\nCloses ENG-123`;
    const expected = visible ? OK : { status: 'STOP', reason: 'linear-line' };
    git('commit', '-q', '--allow-empty', '-m', message);
    tip = git('rev-parse', 'HEAD');
    expect(check(args('draft', 'closes', 'ENG-123'), message)).toEqual(
      expected
    );
    expect(check(args('committed', 'closes', 'ENG-123'))).toEqual(expected);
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
    'Closes **\nOPS-77**',
    '**Part** of OPS-77',
    'Closes [the bug](https://linear.app/team/issue/OPS-77/title)',
    'Closes [the bug][id]\n\n[ID]: https://linear.app/team/issue/OPS-77',
    'Refs <a href="https://linear.app/team/issue/OPS-77">the bug</a>',
    'Part of <code>OPS-77</code>',
    'Fixes [[OPS-77]]',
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
    expect(check(args('draft', 'none'), message)).toEqual(OK);
  });

  it('rechecks the actual commit when Git cleanup drops the approved directive', () => {
    const message = `${LINK}\n\n${STEPS}\n`;
    git('config', 'commit.cleanup', 'strip');
    git('config', 'core.commentChar', 'C');
    expect(check(args('draft', 'closes', 'ENG-123'), message)).toEqual(OK);
    const file = join(repo, 'message.txt');
    writeFileSync(file, message);
    git('commit', '-q', '--allow-empty', '-F', file);
    tip = git('rev-parse', 'HEAD');
    const stored = git('log', '-1', '--format=%B');
    expect(stored).not.toContain('Closes ENG-123');
    expect(stored).toContain(STEPS);
    expect(check(args('committed', 'closes', 'ENG-123'))).toEqual({
      status: 'STOP',
      reason: 'linear-line',
    });
  });

  it('rejects a duplicate even if the final line is correct', () => {
    expect(
      check(args('draft', 'closes', 'ENG-123'), `${LINK}\n\nCloses ENG-123`)
        .status
    ).toBe('STOP');
  });

  it.each([
    [
      `fix: login\n\n# ------------------------ >8 ------------------------\nCloses ENG-123\n\n${STEPS}`,
      'STOP',
      '',
    ],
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
});

describe('checkout and input errors', () => {
  it('refuses the trunk, a detached checkout and an unborn branch', () => {
    const current = args('draft', 'none');
    const trunk = current.map((s) => (s === 'main' ? BRANCH : s));
    expect(check(trunk, 'fix: test').reason).toBe('trunk');
    git('switch', '-q', '--detach');
    expect(check(current, 'fix: test').status).toBe('STOP');
    git('switch', '--orphan', 'fresh', '-q');
    const fresh = current.map((s) => (s === BRANCH ? 'fresh' : s));
    expect(check(fresh, 'fix: test').status).toBe('STOP');
  });

  it('respects the operator’s protected directory list without adding an exception', () => {
    wrapGit('export GIT_TEST_ASSUME_DIFFERENT_OWNER=1');
    const current = args('committed', 'closes', 'ENG-123');
    expect(check(current).status).toBe('STOP');
    git('config', '--global', '--add', 'safe.directory', realpathSync(repo));
    expect(check(current)).toEqual(OK);
  });

  it('can use Git without the --no-recurse option', () => {
    wrapGit('for arg do [ "$arg" != --no-recurse ] || exit 129; done');
    expect(check(args('committed', 'closes', 'ENG-123'))).toEqual(OK);
  });

  it('refuses a branch that points through a symbolic ref to the trunk at the same tip', () => {
    git('update-ref', 'refs/heads/main', tip);
    git('symbolic-ref', `refs/heads/${BRANCH}`, 'refs/heads/main');
    expect(git('branch', '--show-current')).toBe('main');
    expectRefusal('branch-changed');
  });

  it('refuses a symbolic trunk that ultimately points to the approved branch', () => {
    git('symbolic-ref', 'refs/heads/alias', `refs/heads/${BRANCH}`);
    git('symbolic-ref', 'refs/heads/main', 'refs/heads/alias');
    expect(git('symbolic-ref', 'refs/heads/main')).toBe(`refs/heads/${BRANCH}`);
    expectRefusal('trunk');
  });

  it('allows a trunk name that has no local branch', () => {
    git('branch', '-D', 'main');
    expect(check(args('committed', 'closes', 'ENG-123'))).toEqual(OK);
  });

  it.each(['tip', 'nested/TIP', 'TIP-old'])(
    'stops when refs/replace/%s hides the approved line',
    (name) => {
      const tree = git('rev-parse', 'HEAD^{tree}');
      const other = git('commit-tree', '-m', 'fix: no line', tree);
      const suffix =
        name === 'tip' ? tip : name.replace('TIP', tip.toUpperCase());
      const ref = 'refs/replace/' + suffix;
      git('update-ref', ref, other);
      expect(git('log', '-1', '--format=%B')).toBe('fix: no line');
      const stop = { status: 'STOP', reason: 'replaced-tip' };
      expect(check(args('committed', 'none'))).toEqual(stop);
      expect(check(args('committed', 'closes', 'ENG-123'))).toEqual(stop);
      expect(check(args('draft', 'closes', 'ENG-123'), LINK)).toEqual(stop);

      git('update-ref', '-d', ref);
      git('replace', other, tip);
      expect(check(args('committed', 'closes', 'ENG-123'))).toEqual(OK);
    }
  );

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

  it('refuses a case variant of the trunk even on a case-sensitive checkout', () => {
    for (const mode of ['draft', 'committed']) {
      const argv = args(mode, 'closes', 'ENG-123').map((s) =>
        s === 'main' ? BRANCH.toUpperCase() : s
      );
      expect(check(argv, LINK).reason).toBe('trunk');
    }
  });

  it.each([
    'GIT_DIR',
    'GIT_COMMON_DIR',
    'GIT_WORK_TREE',
    'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    'GIT_NAMESPACE',
    'GIT_REPLACE_REF_BASE',
  ])('refuses a %s override', (key) => {
    env[key] = join(repo, '.git');
    expectRefusal('git-environment');
  });

  it.each([
    {
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.bare',
      GIT_CONFIG_VALUE_0: 'true',
    },
    { GIT_CONFIG_PARAMETERS: "'core.bare=true'" },
  ])('refuses inherited runtime configuration %j', (settings) => {
    Object.assign(env, settings);
    expect(git('config', '--get', 'core.bare')).toBe('true');
    expectRefusal('git-environment');
  });

  it('refuses a bare repository', () => {
    repo = join(repo, '.git');
    expect(check(args('committed', 'closes', 'ENG-123')).status).toBe('STOP');
  });

  it.each([
    ['real-git switch -qc feat/other', 'branch-changed'],
    ['real-git update-ref HEAD main', 'tip-changed'],
    ['real-git replace HEAD main', 'replaced-tip'],
    [`real-git symbolic-ref refs/heads/main refs/heads/${BRANCH}`, 'trunk'],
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

  it('refuses a commit whose encoding changes how Git reads the decision', () => {
    const body = 'fix: docs\n\nRefs ENG-+ADk-';
    const encoding = 'i18n.commitEncoding=UTF-7';
    git('-c', encoding, 'commit', '-q', '--allow-empty', '-m', body);
    tip = git('rev-parse', 'HEAD');
    expect(git('cat-file', 'commit', tip)).toContain('encoding UTF-7');
    expect(check(args('committed', 'none')).reason).toBe('unreadable');
  });

  it('refuses an oversized commit without showing its content', () => {
    const file = join(root, 'large');
    writeFileSync(file, 'fix: private\n\n' + 'x'.repeat(1024 * 1024));
    git('commit', '-q', '--allow-empty', '-F', file);
    tip = git('rev-parse', 'HEAD');
    expect(check(args('committed', 'none'))).toEqual({
      status: 'STOP',
      reason: 'unreadable',
    });
  });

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
