/**
 * Integration test for the RULE 27 advisory in
 * scripts/validate-agent-authoring.js. Claude Code gives a subagent no
 * AskUserQuestion, so an agent that lists it has an approval step that never
 * reaches the user.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runValidator, writeAgent } from './helpers/validator-harness';

function agent(tool: string): string {
  return `---\nname: demo-agent\ndescription: Fixture agent. Use when testing RULE 27.\nmodel: inherit\ntools:\n  - Read\n  - ${tool}\n---\n\nBody.\n`;
}

describe('validate-agent-authoring RULE 27 (AskUserQuestion in agents)', () => {
  let root: string;
  let dir: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'rule27-'));
    dir = join(root, 'plugins');
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('warns without failing when an agent lists AskUserQuestion', () => {
    writeAgent(
      dir,
      'alpha/agents/workflow/demo-agent.md',
      agent('AskUserQuestion')
    );
    const { status, stdout, stderr } = runValidator(dir);
    expect(status).toBe(0);
    expect(stdout + stderr).toContain('RULE 27 advisory');
  });

  it('is silent for an agent without it, and for a command that lists it', () => {
    writeAgent(dir, 'alpha/agents/workflow/demo-agent.md', agent('Grep'));
    writeAgent(
      dir,
      'alpha/commands/alpha/run.md',
      '---\nname: alpha:run\ndescription: Fixture command. Use when testing RULE 27.\nallowed-tools:\n  - AskUserQuestion\n---\n\nBody.\n'
    );
    const { status, stdout, stderr } = runValidator(dir);
    expect(status).toBe(0);
    expect(stdout + stderr).not.toContain('RULE 27');
  });
});
