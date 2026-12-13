import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runValidator, writeAgent } from './helpers/validator-harness';

describe('validate-agent-authoring RULE 26: ignored plugin agent fields', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'yellow-plugin-fields-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function check(...metadata: string[]) {
    writeAgent(
      root,
      'yellow-test/agents/workflow/sample.md',
      [
        '---',
        'name: sample',
        'description: Use when checking hooks and mcpServers in a plugin.',
        'tools: [Read]',
        ...metadata,
        '---',
        'Describe permissionMode: default in the report.',
        '',
      ].join('\n')
    );
    return runValidator(root);
  }

  for (const model of ['sonnet', 'inherit']) {
    it.each([
      ['permissionMode', 'default'],
      ['hooks', '{}'],
      ['mcpServers', '[]'],
    ])('rejects the %s key for model ' + model, (key, value) => {
      const { status, stderr } = check(
        `model: ${model}`,
        'effort: medium',
        `${key}: ${value}`
      );
      expect(status).toBe(1);
      expect(stderr).toContain('sample.md: RULE 26');
      expect(stderr).toContain(key);
    });
  }

  it('checks quoted keys and null values even without a model', () => {
    const { status, stderr } = check(
      '"permissionMode": null',
      'hooks:',
      'mcpServers: {}'
    );
    expect(status).toBe(1);
    for (const key of ['permissionMode', 'hooks', 'mcpServers']) {
      expect(stderr).toContain(`RULE 26 — Claude Code ignores ${key}`);
    }
  });

  it('rejects an ignored field merged into an inheriting agent', () => {
    const { status, stderr } = check(
      'model: inherit',
      'defaults: &defaults {hooks: {}}',
      '<<: *defaults'
    );
    expect(status).toBe(1);
    expect(stderr).toContain('RULE 26 — Claude Code ignores hooks');
  });

  it('checks each source of a top-level merge', () => {
    const { status, stderr } = check(
      'model: sonnet',
      'effort: medium',
      'defaults: &defaults {permissionMode: default}',
      '<<: [*defaults, {mcpServers: []}]'
    );
    expect(status).toBe(1);
    expect(stderr).toContain('RULE 26 — Claude Code ignores permissionMode');
    expect(stderr).toContain('RULE 26 — Claude Code ignores mcpServers');
  });

  it('leaves a quoted literal key and nested merges alone', () => {
    const { status, stderr } = check(
      'defaults: &defaults {hooks: {}}',
      '"<<": *defaults',
      'metadata: {<<: *defaults}'
    );
    expect(status).toBe(0);
    expect(stderr).not.toContain('RULE 26');
  });

  it('ignores names in prose, comments, and nested data', () => {
    const { status, stderr } = check(
      'model: sonnet',
      'effort: medium',
      '# permissionMode: default',
      'metadata: {hooks: {}, mcpServers: []}'
    );
    expect(status).toBe(0);
    expect(stderr).not.toContain('RULE 26');
  });
});
