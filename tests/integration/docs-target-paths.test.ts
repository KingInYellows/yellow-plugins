/**
 * Runs the shell blocks that check a path argument in /docs:audit,
 * /docs:generate, /docs:review and /flow:deepen-plan.
 */

import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const PLUGINS = resolve(__dirname, '../../plugins');

// The one block of a command that holds `placeholder`, with `value` in its place.
function block(file: string, placeholder: string, value: string) {
  const text = readFileSync(join(PLUGINS, file), 'utf8');
  const found = [...text.matchAll(/^( *)```bash\n([\s\S]*?)^\1```$/gm)]
    .map((match) => match[2] ?? '')
    .filter((body) => body.includes(`'${placeholder}'`));
  expect(found).toHaveLength(1);
  return (found[0] ?? '').replace(placeholder, () => value);
}

const COMMANDS = {
  audit: ['yellow-docs/commands/docs/audit.md', '<path>'],
  generate: ['yellow-docs/commands/docs/generate.md', '<target>'],
  review: ['yellow-docs/commands/docs/review.md', '<document>'],
  deepen: ['yellow-research/commands/flow/deepen-plan.md', '<plan-path>'],
} as const;
type Command = keyof typeof COMMANDS;
const ALL = Object.keys(COMMANDS) as Command[];

let base: string;
let repo: string;

function check(command: Command, value: string, cwd = repo) {
  const [file, placeholder] = COMMANDS[command];
  return spawnSync('bash', ['-c', block(file, placeholder, value)], {
    cwd,
    encoding: 'utf8',
  });
}

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'docs-paths-')));
  repo = join(base, 'repo');
  mkdirSync(join(repo, 'docs'), { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repo });
  writeFileSync(join(repo, 'docs', 'a b.md'), '# A\n');
  writeFileSync(join(base, 'secret.md'), 'secret\n');
  symlinkSync(join(base, 'secret.md'), join(repo, 'docs', 'out.md'));
  symlinkSync('a b.md', join(repo, 'docs', 'in.md'));
  symlinkSync(base, join(repo, 'away'));
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

describe.each(ALL)('path check of %s', (command) => {
  it('accepts a file in the repository', () => {
    const run = check(command, 'docs/a b.md');
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });

  it.each(['docs/out.md', 'docs/in.md'])(
    'refuses the linked file %s',
    (path) => {
      const run = check(command, path);
      expect(run.status).toBe(1);
      expect(run.stdout).toBe('');
      expect(run.stderr).toMatch(
        /symlinks not permitted|symbolic link|outside/
      );
    }
  );

  it.each(['away/secret.md', '../secret.md', 'docs/none.md', '-x'])(
    'refuses %s',
    (path) => {
      const run = check(command, path);
      expect(run.status).toBe(1);
      expect(run.stdout).toBe('');
    }
  );

  it('does not run shell syntax in the path', () => {
    check(command, '$(touch ran)`touch ran`');
    expect(spawnSync('ls', [repo], { encoding: 'utf8' }).stdout).not.toContain(
      'ran'
    );
  });
});

describe.each(['audit', 'generate'] as const)(
  'folder check of %s',
  (command) => {
    it('prints the resolved folder', () => {
      symlinkSync('docs', join(repo, 'link'));
      expect(check(command, 'link').stdout).toContain(join(repo, 'docs'));
      expect(check(command, '.').stdout).toContain(repo);
    });

    it('refuses a linked folder outside the repository', () => {
      const run = check(command, 'away');
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('path escapes repository');
    });

    it('finds a path from the root when run in a subfolder', () => {
      const run = check(command, 'docs/a b.md', join(repo, 'docs'));
      expect(run.stdout).toContain(join(repo, 'docs', 'a b.md'));
    });
  }
);
