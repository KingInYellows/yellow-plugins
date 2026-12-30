import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const COMMAND = resolve(
  __dirname,
  '../../plugins/yellow-docs/commands/docs/refresh.md'
);
// The block that takes the two checked values.
const BLOCK = [
  ...readFileSync(COMMAND, 'utf8').matchAll(/^```bash\n([\s\S]*?)^```$/gm),
]
  .map((match) => match[1] ?? '')
  .find((text) => text.includes("SCOPE_ARG='<path>'"));

let base: string;
let repo: string;

function git(cwd: string, ...args: string[]) {
  const run = spawnSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
    { cwd, encoding: 'utf8' }
  );
  expect(run.stderr + run.stdout, args.join(' ')).toSatisfy(
    () => run.status === 0
  );
}

function write(file: string, text = 'x\n') {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function refresh(scope: string, cwd = repo, ref = 'start', time = '') {
  const script = (BLOCK ?? '')
    .replace('<ref>', () => ref)
    .replace('<time>', () => time)
    .replace('<path>', () => scope);
  const run = spawnSync('bash', ['-c', script], { cwd, encoding: 'utf8' });
  const files = run.stdout.split(/^changed files: .*\n/m)[1] ?? '';
  return { ...run, files: files.split('\n').filter(Boolean).sort() };
}

describe('/docs:refresh scope', () => {
  beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'docs-refresh-')));
    repo = join(base, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    write(join(repo, 'README.md'));
    git(repo, 'add', '.');
    git(repo, 'commit', '-qm', 'start');
    git(repo, 'tag', 'start');
    for (const file of ['top.ts', 'src/a.ts', 'src/deep/b.py', '[s]rc/c.ts']) {
      write(join(repo, file));
    }
    git(repo, 'add', '.');
    git(repo, 'commit', '-qm', 'change');
  });

  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it('lists the whole repository without a path, also from a subfolder', () => {
    const all = ['[s]rc/c.ts', 'src/a.ts', 'src/deep/b.py', 'top.ts'];
    expect(refresh('').files).toEqual(all);
    expect(refresh('', join(repo, 'src')).files).toEqual(all);
  });

  it('keeps names relative to the root when diff.relative is set', () => {
    git(repo, 'config', 'diff.relative', 'true');
    expect(refresh('src').files).toEqual(['src/a.ts', 'src/deep/b.py']);
    expect(refresh('deep', join(repo, 'src')).files).toEqual(['src/deep/b.py']);
  });

  it('reads glob characters in the folder name literally', () => {
    expect(refresh('[s]rc').files).toEqual(['[s]rc/c.ts']);
  });

  it('refuses a folder that belongs to a nested repository', () => {
    const nested = join(repo, 'vendor');
    mkdirSync(nested);
    git(nested, 'init', '-q', '-b', 'main');
    write(join(nested, 'n.ts'));
    git(nested, 'add', '.');
    git(nested, 'commit', '-qm', 'nested');
    git(nested, 'tag', 'start');
    const run = refresh('vendor');
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('belongs to another git repository');
  });

  describe('with a time', () => {
    const since = (time: string, ref = '') => refresh('', repo, ref, time);
    const gitAt = (date: string, ...args: string[]) => {
      const run = spawnSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
        {
          cwd: repo,
          encoding: 'utf8',
          env: { ...process.env, GIT_COMMITTER_DATE: date },
        }
      );
      expect(run.status, run.stderr).toBe(0);
    };

    beforeEach(() => {
      // A second history: one commit long ago, one of ten days ago, one of now.
      git(repo, 'checkout', '-q', '--orphan', 'dated');
      for (const [file, date] of [
        ['old.ts', '2020-05-05T12:00:00Z'],
        ['middle.ts', new Date(Date.now() - 864e6).toISOString()],
        ['new.ts', new Date().toISOString()],
      ] as const) {
        write(join(repo, file));
        git(repo, 'add', '.');
        gitAt(date, 'commit', '-qm', file);
      }
    });

    it.each(['1 week ago', '3 days ago', '36 hours ago'])(
      'compares with the last commit before %s',
      (time) => {
        expect(since(time).files).toEqual(['new.ts']);
      }
    );

    it('lists a branch merged after that time whose commits are older', () => {
      git(repo, 'checkout', '-q', '-b', 'topic', 'HEAD~1');
      write(join(repo, 'topic.ts'));
      git(repo, 'add', '.');
      // Newer than middle.ts, so it is the last commit before the cutoff.
      const date = new Date(Date.now() - 8 * 864e5).toISOString();
      gitAt(date, 'commit', '-qm', 'topic.ts');
      git(repo, 'checkout', '-q', 'dated');
      git(repo, 'merge', '-q', '--no-ff', '-m', 'merge', 'topic');
      expect(since('1 week ago').files).toEqual(['new.ts', 'topic.ts']);
    });

    it('compares with the start of a day', () => {
      expect(since('2020-05-06').files).toEqual(['middle.ts', 'new.ts']);
      // The commit was made at noon on that day, whatever the time is now.
      expect(since('2020-05-05').stderr).toContain('no commit before');
    });

    it('stops when no commit is that old', () => {
      const run = since('2001-01-01');
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('no commit before');
      expect(run.stdout).toBe('');
    });

    it.each([
      'last week',
      'yesterday',
      '2020-13-01',
      '0 days ago',
      '--all',
      '90 years ago',
      '1950-01-01',
      // East of UTC, its midnight is before 1970.
      '1970-01-01',
    ])('refuses the time %s', (time) => {
      const run = since(time);
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('time not understood');
    });

    it.each(['2025-02-30', '2025-02-29', '2025-04-31'])(
      'refuses %s, a day that does not exist',
      (time) => {
        const run = since(time);
        expect(run.status).toBe(1);
        expect(run.stderr).toContain('no such date');
      }
    );

    it('accepts a leap day', () => {
      expect(since('2024-02-29').files).toEqual(['middle.ts', 'new.ts']);
    });

    it('refuses a ref and a time together', () => {
      expect(since('1 week ago', 'start').stderr).toContain('not both');
    });
  });
});
