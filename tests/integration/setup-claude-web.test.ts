// Exercise the command's actual audit and preview fences on a disposable repo.
// The fixture supplies the operator decisions. No model, Action or secrets.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const fences = require('../../scripts/lib/markdown-fences.js');

const plugin = resolve(__dirname, '../../plugins/yellow-core');
const source = readFileSync(
  join(plugin, 'commands/setup/claude-web.md'),
  'utf8'
);
const blocks: { lang: string; body: string }[] =
  fences.extractRawFencedBlocks(source);
function fence(ending: string): string {
  const matches = blocks.filter(
    (b) =>
      b.lang === 'bash' && b.body.includes(`claude-web-workflow.py" ${ending}`)
  );
  expect(matches).toHaveLength(1);
  return matches[0].body;
}

let root: string;
let repo: string;
let workflows: string;
let example: string;

function run(block: string): string {
  return execFileSync('bash', ['-c', block], {
    cwd: repo,
    env: { PATH: process.env.PATH, HOME: root, CLAUDE_PLUGIN_ROOT: plugin },
    encoding: 'utf8',
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'setup-claude-web-'));
  repo = join(root, 'test repo');
  workflows = join(repo, '.github/workflows');
  example = join(repo, '.github/claude.yml.example');
  mkdirSync(workflows, { recursive: true });
  run('git init -q');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('/setup:claude-web', () => {
  it('keeps bootstrap independent and defaults both approval prompts to Skip', () => {
    expect(run(fence('audit'))).toContain('claude_workflow: available');
    expect(existsSync(example)).toBe(false);
    expect(readdirSync(workflows)).toEqual([]);
    const step = source.split('### Step 7:')[1].split('### Step 8:')[0];
    expect(step).toContain(
      '`--github-actions`, proceed to Step 8 without prompting'
    );
    expect(step.match(/options: \["Skip"/g)).toHaveLength(2);
    expect(source.split('### Step 9:')[1]).not.toMatch(
      /ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN/
    );
  });

  it('rejects missing or unknown authentication choices without writing', () => {
    const block = fence('preview api');
    for (const choice of ['write', 'write auto', 'write api subscription']) {
      expect(() =>
        run(block.replace('preview api', choice) + ' 2>/dev/null')
      ).toThrow();
      expect(existsSync(example)).toBe(false);
    }
  });

  it.each([
    ['subscription', 'claude_code_oauth_token', 'CLAUDE_MANUAL_OAUTH_TOKEN'],
    ['api', 'anthropic_api_key', 'CLAUDE_MANUAL_API_KEY'],
  ])(
    'only saves the reviewed %s example, once, outside workflow discovery',
    (mode, input, secret) => {
      const preview = fence(`preview ${mode}`);
      const shown = run(preview);
      expect(existsSync(example)).toBe(false);
      expect(run(preview.replace('preview', 'write'))).toContain('Wrote');
      expect(readFileSync(example, 'utf8')).toBe(shown);
      expect(readdirSync(workflows)).toEqual([]);
      const workflow = parse(shown);
      expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
      expect(workflow.on.workflow_dispatch.inputs.approve).toMatchObject({
        type: 'boolean',
        default: false,
        required: true,
      });
      expect(workflow.permissions).toEqual({ contents: 'read' });
      const job = workflow.jobs.summary;
      expect(Object.keys(workflow.jobs)).toEqual(['summary']);
      expect(job.if).toBe(
        "inputs.approve && github.run_attempt == '1' && github.ref_protected && " +
          "github.ref == format('refs/heads/{0}', github.event.repository.default_branch) && " +
          "vars.CLAUDE_MANUAL_ENABLED == 'true' && vars.CLAUDE_MANUAL_RUNNER != ''"
      );
      expect(job['runs-on']).toBe('${{ vars.CLAUDE_MANUAL_RUNNER }}');
      expect(job.environment).toBe('claude-manual');
      expect(job['timeout-minutes']).toBe(10);
      expect(job.env.HAS_AUTH).toBe('${{ secrets.' + secret + " != '' }}");
      const [auth, checkout, action, publish] = job.steps;
      expect(job.steps).toHaveLength(4);
      expect(auth.if).toBe("env.HAS_AUTH != 'true'");
      const missing = spawnSync('bash', ['-c', auth.run], { encoding: 'utf8' });
      expect(missing.status).toBe(1);
      expect(missing.stdout).toContain('::error::Missing ' + secret);
      expect(checkout.with).toEqual({ 'persist-credentials': false });
      expect(checkout.uses).toMatch(/^actions\/checkout@[a-f0-9]{40}$/);
      expect(action.uses).toMatch(
        /^anthropics\/claude-code-action@[a-f0-9]{40}$/
      );
      expect(action.if).toBe("env.HAS_AUTH == 'true'");
      expect(action.with).toEqual({
        github_token: '${{ github.token }}',
        [input]: '${{ secrets.' + secret + ' }}',
        display_report: 'false',
        show_full_output: 'false',
        prompt: expect.stringContaining('Read only README.md'),
        claude_args: expect.stringContaining(
          '--max-turns 4 --max-budget-usd 1'
        ),
      });
      expect(action.with.claude_args).toContain(
        '--setting-sources user --tools Read'
      );
      const schema = JSON.parse(
        action.with.claude_args.split("--json-schema '")[1].slice(0, -1)
      );
      expect(schema.properties.coverage.enum).toEqual([
        'complete',
        'incomplete',
        'missing',
      ]);
      expect(schema.additionalProperties).toBe(false);
      expect(schema.required).toEqual(['coverage']);
      expect(action.id).toBe('review');
      expect(publish.env.VERDICT).toContain(
        'fromJSON(steps.review.outputs.structured_output).coverage'
      );
      expect(publish.run).not.toContain('${{');
      const summaryPath = join(root, 'summary');
      const report = (verdict: string) =>
        spawnSync('bash', ['-c', publish.run], {
          env: { VERDICT: verdict, GITHUB_STEP_SUMMARY: summaryPath },
          encoding: 'utf8',
        });
      expect(report('invalid').status).toBe(1);
      expect(existsSync(summaryPath)).toBe(false);
      expect(report('README.md missing').status).toBe(0);
      expect(readFileSync(summaryPath, 'utf8')).toContain('README.md missing');
      expect(run(fence('audit'))).toContain(
        'claude_workflow: existing_example'
      );
      expect(run(fence('preview api').replace('preview', 'write'))).toContain(
        'existing_example'
      );
      expect(readFileSync(example, 'utf8')).toBe(shown);
    }
  );

  it.each([
    ['claude.yml', 'name: unrelated', 'occupied'],
    ['claude.yaml', 'name: unrelated', 'occupied'],
    [
      'review.yaml',
      'uses: Anthropics/Claude-Code-Action@v1',
      'existing_action',
    ],
  ])(
    'preserves %s even if added between preview and consent',
    (name, original, status) => {
      const block = fence('preview subscription');
      expect(run(block)).toContain('workflow_dispatch');
      writeFileSync(join(workflows, name), original);
      expect(run(fence('audit'))).toContain(`claude_workflow: ${status}`);
      expect(run(block.replace('preview', 'write'))).toContain(status);
      expect(readFileSync(join(workflows, name), 'utf8')).toBe(original);
      expect(existsSync(example)).toBe(false);
    }
  );

  it('does not create a workflows directory or follow a linked .github', () => {
    rmSync(join(repo, '.github'), { recursive: true });
    const write = fence('preview api').replace('preview', 'write');
    expect(run(write)).toContain('no_workflows');
    expect(existsSync(workflows)).toBe(false);
    mkdirSync(join(root, 'workflows'));
    symlinkSync(root, join(repo, '.github'));
    expect(run(write)).toContain('unsafe');
    expect(existsSync(join(root, 'claude.yml.example'))).toBe(false);
  });
});
