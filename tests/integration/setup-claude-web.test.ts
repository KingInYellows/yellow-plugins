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

  const choices = [
    ['subscription', 'claude_code_oauth_token', 'CLAUDE_MANUAL_OAUTH_TOKEN'],
    ['api', 'anthropic_api_key', 'CLAUDE_MANUAL_API_KEY'],
  ];

  it.each(choices)(
    'only saves the reviewed %s example, once, outside workflow discovery',
    (mode) => {
      const preview = fence(`preview ${mode}`);
      const shown = run(preview);
      expect(existsSync(example)).toBe(false);
      expect(run(preview.replace('preview', 'write'))).toContain('Wrote');
      expect(readFileSync(example, 'utf8')).toBe(shown);
      expect(readdirSync(workflows)).toEqual([]);
      expect(run(fence('audit'))).toContain(
        'claude_workflow: existing_example'
      );
      expect(run(fence('preview api').replace('preview', 'write'))).toContain(
        'existing_example'
      );
      expect(readFileSync(example, 'utf8')).toBe(shown);
    }
  );

  it.each(choices)(
    'requires explicit activation and dispatch for %s',
    (mode) => {
      const workflow = parse(run(fence(`preview ${mode}`)));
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
    }
  );

  it.each(choices)(
    'matches the repository checkout and Claude Action pins for %s',
    (mode) => {
      const installed = readFileSync(
        resolve(__dirname, '../../.github/workflows/claude.yml'),
        'utf8'
      );
      const pins = parse(installed).jobs.claude.steps.map(
        (step: { uses?: string }) => step.uses
      );
      const [, checkout, , action] = parse(run(fence(`preview ${mode}`))).jobs
        .summary.steps;
      expect(pins).toContain(checkout.uses);
      expect(pins).toContain(action.uses);
    }
  );

  it.each(choices)(
    'requires the selected %s credential before checkout',
    (mode, input, secret) => {
      const job = parse(run(fence(`preview ${mode}`))).jobs.summary;
      expect(job.env.HAS_AUTH).toBe('${{ secrets.' + secret + " != '' }}");
      const [auth, checkout, readme, action] = job.steps;
      expect(job.steps).toHaveLength(5);
      expect(auth.if).toBe("env.HAS_AUTH != 'true'");
      const missing = spawnSync('bash', ['-c', auth.run], { encoding: 'utf8' });
      expect(missing.status).toBe(1);
      expect(missing.stdout).toContain('::error::Missing ' + secret);
      expect(checkout.with).toEqual({
        'persist-credentials': false,
        'sparse-checkout': '/README.md',
        'sparse-checkout-cone-mode': false,
      });
      expect(checkout.uses).toMatch(/^actions\/checkout@[a-f0-9]{40}$/);
      expect(readme.id).toBe('readme');
      expect(action.uses).toMatch(
        /^anthropics\/claude-code-action@[a-f0-9]{40}$/
      );
      expect(action.if).toBe(
        "env.HAS_AUTH == 'true' && steps.readme.outputs.content != ''"
      );
      expect(action.with).toEqual({
        github_token: '${{ github.token }}',
        [input]: '${{ secrets.' + secret + ' }}',
        display_report: 'false',
        show_full_output: 'false',
        prompt: expect.stringContaining('${{ steps.readme.outputs.content }}'),
        claude_args: expect.stringContaining(
          '--max-turns 4 --max-budget-usd 1'
        ),
      });
    }
  );

  it.each(choices)(
    'disables model tools and publishes a fixed %s verdict',
    (mode) => {
      const [, , , action, publish] = parse(run(fence(`preview ${mode}`))).jobs
        .summary.steps;
      expect(action.with.claude_args).toContain(
        '--setting-sources user --tools= --strict-mcp-config --disallowedTools "mcp__*"'
      );
      const schema = JSON.parse(
        action.with.claude_args.split("--json-schema '")[1].slice(0, -1)
      );
      expect(schema.properties.coverage.enum).toEqual([
        'complete',
        'incomplete',
      ]);
      expect(schema.additionalProperties).toBe(false);
      expect(schema.required).toEqual(['coverage']);
      expect(action.id).toBe('review');
      expect(publish.if).toBe("steps.readme.outputs.content != ''");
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
      const label = 'Installation and usage documented';
      expect(publish.env.VERDICT).toContain(label);
      expect(report(label).status).toBe(0);
      expect(readFileSync(summaryPath, 'utf8')).toContain(label);
    }
  );
});

describe('/setup:claude-web README input', () => {
  function prepareReadme() {
    const step = parse(run(fence('preview api'))).jobs.summary.steps[2];
    expect(step.run).not.toContain('${{');
    return spawnSync('bash', ['-c', step.run], {
      cwd: repo,
      env: {
        PATH: process.env.PATH,
        GITHUB_STEP_SUMMARY: join(root, 'summary'),
        GITHUB_OUTPUT: join(root, 'output'),
      },
      timeout: 5000,
      encoding: 'utf8',
    });
  }

  it('passes only the bounded regular README as one JSON string', () => {
    const text =
      '# Guide\n"quoted"\ncontent=fake\n${{ github.token }}\n'.padEnd(
        16384,
        'x'
      );
    writeFileSync(join(repo, 'README.md'), text);
    writeFileSync(join(repo, 'other.md'), 'unrelated data');
    expect(prepareReadme().status).toBe(0);
    expect(readFileSync(join(root, 'output'), 'utf8')).toBe(
      `content=${JSON.stringify(text)}\n`
    );
    expect(existsSync(join(root, 'summary'))).toBe(false);
  });

  it('reports a missing README locally without supplying model input', () => {
    expect(prepareReadme().status).toBe(0);
    expect(existsSync(join(root, 'output'))).toBe(false);
    expect(readFileSync(join(root, 'summary'), 'utf8')).toContain(
      'README.md missing'
    );
  });

  it.each(['directory', 'symlink', 'oversize', 'binary', 'invalid utf8'])(
    'rejects a README that is %s before the Action',
    (kind) => {
      const path = join(repo, 'README.md');
      if (kind === 'directory') mkdirSync(path);
      if (kind === 'symlink') {
        writeFileSync(join(root, 'outside'), 'outside');
        symlinkSync(join(root, 'outside'), path);
      }
      if (kind === 'oversize') writeFileSync(path, 'x'.repeat(16385));
      if (kind === 'binary') writeFileSync(path, 'test\0');
      if (kind === 'invalid utf8') writeFileSync(path, Buffer.from([0xff]));
      expect(prepareReadme().status).toBe(1);
      expect(existsSync(join(root, 'output'))).toBe(false);
      expect(existsSync(join(root, 'summary'))).toBe(false);
    }
  );
});

describe('/setup:claude-web existing files and directories', () => {
  it('keeps exclusive creation in the audited directory if .github is replaced', () => {
    const swap = `
import importlib.util, os, sys
spec = importlib.util.spec_from_file_location("workflow", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
audit = module.audit

def replace_after_audit(*args):
    state = audit(*args)
    os.rename(".github", ".saved")
    os.symlink("..", ".github")
    return state

module.audit = replace_after_audit
module.main(["write", "api"])
`;
    execFileSync(
      'python3',
      ['-I', '-B', '-c', swap, join(plugin, 'lib/claude-web-workflow.py')],
      { cwd: repo }
    );
    expect(existsSync(join(root, 'claude.yml.example'))).toBe(false);
    expect(existsSync(join(repo, '.saved/claude.yml.example'))).toBe(true);
  });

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

  it.each(['linked directory', 'linked file', 'non-file'])(
    'skips an unsafe workflow path (%s)',
    (kind) => {
      const path = join(workflows, 'review.yml');
      if (kind === 'linked directory') {
        rmSync(workflows, { recursive: true });
        symlinkSync(root, workflows);
      }
      if (kind === 'linked file') {
        writeFileSync(join(root, 'outside'), 'name: unrelated');
        symlinkSync(join(root, 'outside'), path);
      }
      if (kind === 'non-file') mkdirSync(path);
      expect(run(fence('audit'))).toContain('claude_workflow: unsafe');
      expect(run(fence('preview api').replace('preview', 'write'))).toContain(
        'unsafe'
      );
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
