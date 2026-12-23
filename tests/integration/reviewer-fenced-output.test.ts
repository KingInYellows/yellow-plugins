/**
 * The CLI reviewers hand /council a fenced file as evidence for their vote.
 * Runs the last part of each agent's shell block (from the fenced file on)
 * with a working `ln`, a failing one, and one that makes no regular file.
 */
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '..', '..');
const START = "FENCED_OUTPUT_FILE=''\nif FENCED_BASE=";

const AGENTS = [
  [
    'gemini',
    'plugins/yellow-council/agents/review/gemini-reviewer.md',
    'ERROR',
    'N/A',
    '',
  ],
  [
    'opencode',
    'plugins/yellow-council/agents/review/opencode-reviewer.md',
    'ERROR',
    'N/A',
    '',
  ],
  // review-pr.md takes Codex's findings from the return but skips ERROR, so the
  // verdict stays; /council drops a vote that has no path.
  [
    'codex',
    'plugins/yellow-codex/agents/review/codex-reviewer.md',
    'APPROVE',
    'HIGH',
    'a finding',
  ],
] as const;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'fenced-output-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(agent: string, ln?: string): { stdout: string; path: string } {
  const md = readFileSync(join(REPO_ROOT, agent), 'utf8');
  const from = md.indexOf(START);
  expect(from).toBeGreaterThan(-1);
  const block = md.slice(from, md.indexOf('\n```', from));
  writeFileSync(join(dir, 'redacted'), 'a finding\n');
  const setup = [
    `REDACTED_FILE='${dir}/redacted' PACK_FILE='${dir}/pack' OUTPUT_FILE='${dir}/out'`,
    `STDERR_FILE='${dir}/err' TEXT_FILE='${dir}/text' SESSION_ID=''`,
    "VERDICT=APPROVE CONFIDENCE=HIGH SUMMARY='all good' FINDINGS='a finding'",
  ].join('\n');
  if (ln !== undefined) {
    writeFileSync(join(dir, 'ln'), `#!/bin/sh\n${ln}\n`);
    chmodSync(join(dir, 'ln'), 0o755);
  }
  const stdout = execFileSync('bash', ['-c', `${setup}\n${block}`], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${dir}:${process.env.PATH ?? ''}` },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return {
    stdout,
    path: /^fenced_output_path=(.*)$/m.exec(stdout)?.[1] ?? 'missing',
  };
}

describe.each(AGENTS)(
  '%s fenced output',
  (name, agent, verdict, confidence, findings) => {
    it('writes the file and keeps the verdict', () => {
      const { stdout, path } = run(agent);
      expect(path).toMatch(
        new RegExp(`^/tmp/council-${name}-fenced-[A-Za-z0-9]{6}\\.txt$`)
      );
      try {
        expect(readFileSync(path, 'utf8')).toContain('a finding');
      } finally {
        rmSync(path, { force: true });
      }
      expect(stdout).toMatch(/^verdict=APPROVE$/m);
    });

    it.each([
      ['fails', 'exit 1'],
      ['reports success without making a file', 'exit 0'],
    ])(`returns ${verdict} and no path when ln %s`, (_case, ln) => {
      const { stdout, path } = run(agent, ln);
      expect(path).toBe('');
      expect(stdout).toContain(`verdict=${verdict}\n`);
      expect(stdout).toContain(`confidence=${confidence}\n`);
      expect(
        /findings_block_begin\n([\s\S]*?)\n?findings_block_end/
          .exec(stdout)?.[1]
          .trim()
      ).toBe(findings);
    });
  }
);
