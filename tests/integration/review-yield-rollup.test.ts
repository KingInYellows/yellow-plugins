import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

const script = resolve(__dirname, '../../scripts/review-yield-rollup.js');
let repo: string;
let archive: string;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'review-yield-'));
  execFileSync('git', ['init', '-q', repo]);
  archive = join(repo, '.git', 'yellow-review', 'findings-yield');
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

function run(month: string) {
  return spawnSync(process.execPath, [script, '--month', month], {
    cwd: repo,
    encoding: 'utf8',
  });
}

function snapshot(
  pr: number,
  closedAt: string,
  reviewers: Array<{
    reviewer: string;
    raised: number;
    kept: number;
    dismissed: number;
    unresolved: number;
  }>,
  findingCount: number,
  rework = reviewers.some((row) => row.kept > 0),
  version = 2
) {
  mkdirSync(archive, { recursive: true });
  writeFileSync(
    join(archive, `${pr}-${closedAt.replace(/[-:]/g, '')}.json`),
    JSON.stringify({
      v: version,
      pr,
      state: 'CLOSED',
      closed_at: closedAt,
      finding_count: findingCount,
      rework,
      reviewers,
    })
  );
}

it('sums every closure of a PR in the month and the reviewer yield', () => {
  const kept = {
    reviewer: 'alpha',
    raised: 1,
    kept: 1,
    dismissed: 0,
    unresolved: 0,
  };
  const dismissed = { ...kept, kept: 0, dismissed: 1 };
  const unresolved = { ...kept, reviewer: 'beta', kept: 0, unresolved: 1 };

  snapshot(12, '2026-10-08T10:00:00Z', [kept], 1);
  snapshot(12, '2026-10-20T10:00:00Z', [dismissed, unresolved], 2);
  snapshot(13, '2026-10-21T10:00:00Z', [kept], 1);
  snapshot(14, '2026-10-22T10:00:00Z', [], 0);
  snapshot(12, '2026-11-01T00:00:01Z', [kept], 1);

  const october = run('2026-10');
  expect(october.status).toBe(0);
  expect(october.stdout).toContain('Captured PRs: 3 (#12, #13, #14).');
  expect(october.stdout).toContain('Findings summed across closures: 4.');
  expect(october.stdout).toContain('Rework: 2/3 PRs (66.7%).');
  expect(october.stdout).toContain('| `alpha` | 3 | 2 | 1 | 0 |');
  expect(october.stdout).toContain('| `beta` | 1 | 0 | 0 | 1 |');
  expect(run('2026-11').stdout).toContain('Captured PRs: 1 (#12).');
});

it('keeps the latest cumulative v1 archive and adds later v2 closures', () => {
  const alpha = {
    reviewer: 'alpha',
    raised: 1,
    kept: 0,
    dismissed: 0,
    unresolved: 1,
  };
  const kept = { ...alpha, reviewer: 'beta', kept: 1, unresolved: 0 };
  // v1 ledgers survived a reopen, so the second v1 archive repeats the first
  snapshot(12, '2026-10-08T10:00:00Z', [alpha], 1, false, 1);
  snapshot(
    12,
    '2026-10-12T10:00:00Z',
    [{ ...alpha, raised: 2, unresolved: 2 }],
    2,
    false,
    1
  );
  // a later v2 closure is independent of the v1 ones
  snapshot(12, '2026-10-20T10:00:00Z', [kept], 1, true, 2);
  const result = run('2026-10');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Findings summed across closures: 3.');
  expect(result.stdout).toContain('Rework: 1/1 PRs (100.0%).');
  expect(result.stdout).toContain('| `alpha` | 2 | 0 | 0 | 2 |');
  expect(result.stdout).toContain('| `beta` | 1 | 1 | 0 | 0 |');
});

it('counts rework from the archive, not from the kept counts', () => {
  // applied, then dismissed: reworked once, nothing kept at closure
  snapshot(
    12,
    '2026-10-08T10:00:00Z',
    [{ reviewer: 'alpha', raised: 1, kept: 0, dismissed: 1, unresolved: 0 }],
    1,
    true
  );
  const result = run('2026-10');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Rework: 1/1 PRs (100.0%).');
  expect(result.stdout).toContain('| `alpha` | 1 | 0 | 1 | 0 |');
});

it('distinguishes an unavailable month from a clean captured review', () => {
  const empty = run('2026-10');
  expect(empty.status).toBe(0);
  expect(empty.stdout).toContain(
    'Captured PRs: 0. Reviewer yield and rework unavailable.'
  );
  snapshot(12, '2026-10-08T10:00:00Z', [], 0);
  const clean = run('2026-10');
  expect(clean.status).toBe(0);
  expect(clean.stdout).toContain('Rework: 0/1 PRs (0.0%).');
  expect(clean.stdout).toContain('No findings in captured reviews.');
});

it('rejects a malformed snapshot without printing its contents', () => {
  mkdirSync(archive, { recursive: true });
  writeFileSync(
    join(archive, '12-20261008T100000Z.json'),
    'untrusted sentinel'
  );
  const result = run('2026-10');
  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain(
    'Invalid reviewer yield archive 12-20261008T100000Z.json'
  );
  expect(result.stderr).not.toContain('untrusted sentinel');
  expect(run('2026-13').status).toBe(2);
});
