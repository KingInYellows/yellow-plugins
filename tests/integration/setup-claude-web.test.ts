// Exercise the command's actual audit and preview fences on a disposable repo.
// The fixture supplies the operator decisions. No model, Action or secrets.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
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
      b.lang === 'bash' &&
      b.body.includes(`claude-web-workflow.py" --github-actions ${ending}`)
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

function saveBlock(mode: string, preview: string): string {
  const id = preview.match(/^# Preview SHA-256: ([a-f0-9]{64})$/m)?.[1];
  if (!id) throw new Error('Expected preview digest');
  return (
    fence('preview ' + mode).replace('preview', 'write') + ' ' + id + ' --save'
  );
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
    const beforeOptIn = source.split('### Step 7:')[0];
    expect(beforeOptIn).not.toContain('claude-web-workflow.py');
    const bootstrapAudit = blocks.find((b) =>
      b.body.includes('=== Settings ===')
    );
    expect(run(bootstrapAudit!.body)).not.toContain('claude_workflow:');
    expect(existsSync(example)).toBe(false);
    expect(readdirSync(workflows)).toEqual([]);
    const step = source.split('### Step 7:')[1].split('### Step 8:')[0];
    expect(step).toContain('$ARGUMENTS');
    expect(blocks.some((b) => b.body.includes('$ARGUMENTS'))).toBe(false);
    const allowed = step
      .match(/Enter Step 7 only for this exact argument: `([^`]+)`/g)
      ?.map((x) => x.split('`')[1]);
    expect(allowed).toEqual(['--github-actions']);
    expect(step).toContain('proceed to Step 8 without prompting');
    expect(step.indexOf('claude-web-workflow.py')).toBeGreaterThan(
      step.indexOf('--github-actions')
    );
    expect(step.match(/options: \["Skip"/g)).toHaveLength(2);
    expect(source.split('### Step 9:')[1]).not.toMatch(
      /ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN/
    );
  });

  it.each(
    [[], ['--other'], ['--github-actions', 'extra'], ['--github-actions']].map(
      (args) => ({ args })
    )
  )('checks the opt-in at runtime with $args', ({ args }) => {
    const result = spawnSync(
      'python3',
      ['-I', join(plugin, 'lib/claude-web-workflow.py'), ...args, 'audit'],
      { cwd: repo, encoding: 'utf8' }
    );
    const enabled = args.length === 1 && args[0] === '--github-actions';
    expect(result.status).toBe(enabled ? 0 : 1);
    expect(result.stdout).toBe(enabled ? 'claude_workflow: available\n' : '');
  });

  it('rejects a write without separate save confirmation', () => {
    const write = saveBlock('api', run(fence('preview api')));
    expect(() => run(write.replace(/ --save$/, '') + ' 2>/dev/null')).toThrow();
    expect(existsSync(example)).toBe(false);
  });

  it('reports a moved worktree during publication', () => {
    const digest = saveBlock('api', run(fence('preview api')))
      .split(' ')
      .at(-2)!;
    const script = `
import importlib.util, os, sys
spec = importlib.util.spec_from_file_location("workflow", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
link = os.link
def move(*args, **kwargs):
    link(*args, **kwargs)
    os.rename(os.getcwd(), sys.argv[3])
os.link = move
module.main(["--github-actions","write","api",sys.argv[2],"--save"])
`;
    const moved = join(root, 'moved');
    const result = spawnSync(
      'python3',
      [
        '-I',
        '-B',
        '-c',
        script,
        join(plugin, 'lib/claude-web-workflow.py'),
        digest,
        moved,
      ],
      { cwd: repo, encoding: 'utf8' }
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'original directory may contain claude.yml.example'
    );
    expect(existsSync(join(moved, '.github/claude.yml.example'))).toBe(true);
  });

  it('refuses a different worktree, lost Git metadata or a changed choice after preview', () => {
    const shown = run(fence('preview api'));
    expect(shown).toContain('# Worktree: ' + JSON.stringify(repo));
    const save = saveBlock('api', shown);
    expect(() =>
      run(saveBlock('subscription', shown) + ' 2>/dev/null')
    ).toThrow();
    const original = repo;
    repo = join(root, 'other');
    mkdirSync(join(repo, '.github/workflows'), { recursive: true });
    run('git init -q');
    expect(() => run(save + ' 2>/dev/null')).toThrow();
    expect(existsSync(join(repo, '.github/claude.yml.example'))).toBe(false);
    repo = original;
    rmSync(join(repo, '.git'), { recursive: true });
    expect(() => run(save + ' 2>/dev/null')).toThrow();
    expect(existsSync(example)).toBe(false);
  });

  it('rejects missing or unknown authentication choices without writing', () => {
    const block = fence('preview api');
    for (const choice of [
      'write',
      'write auto',
      'write api',
      'write api subscription',
    ]) {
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
      const save = saveBlock(mode, shown);
      expect(run(save)).toContain('Wrote');
      expect(readFileSync(example, 'utf8')).toBe(
        shown.split('\n').slice(2).join('\n')
      );
      expect(readdirSync(workflows)).toEqual([]);
      expect(run(fence('audit'))).toContain(
        'claude_workflow: existing_example'
      );
      expect(run(save)).toContain('existing_example');
      expect(readFileSync(example, 'utf8')).toBe(
        shown.split('\n').slice(2).join('\n')
      );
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
    'matches the repository Claude Action pin for %s',
    (mode) => {
      const installed = readFileSync(
        resolve(__dirname, '../../.github/workflows/claude.yml'),
        'utf8'
      );
      const pins = parse(installed).jobs.claude.steps.map(
        (step: { uses?: string }) => step.uses
      );
      // Dependabot bumps the workflows' checkout pin but cannot see the
      // template, so requiring a match there would fail its pull requests.
      const [, , , action] = parse(run(fence(`preview ${mode}`))).jobs.summary
        .steps;
      expect(pins).toContain(action.uses);
    }
  );

  it('keeps the template checkout pin on the major version of claude.yml', () => {
    const pin = (text: string) =>
      text.match(/actions\/checkout@([a-f0-9]{40}) # v(\d+)(\.\d+\.\d+)$/m);
    const template = pin(run(fence('preview api')));
    const installed = pin(
      readFileSync(
        resolve(__dirname, '../../.github/workflows/claude.yml'),
        'utf8'
      )
    );
    expect(template).not.toBeNull();
    expect(installed).not.toBeNull();
    // Dependabot's minor and patch bumps may run ahead of the template.
    expect(template![2]).toBe(installed![2]);
    if (template![3] === installed![3])
      expect(template![1]).toBe(installed![1]);
  });

  it.each(choices)(
    'requires the selected %s credential before checkout',
    (mode, input, secret) => {
      const job = parse(run(fence(`preview ${mode}`))).jobs.summary;
      expect(job.env.HAS_AUTH).toBe('${{ secrets.' + secret + " != '' }}");
      const [auth, checkout, readme, action] = job.steps;
      expect(job.steps).toHaveLength(5);
      expect(auth.if).toBeUndefined();
      expect(auth.env.DEFAULT_BRANCH).toBe(
        '${{ github.event.repository.default_branch }}'
      );
      const check = (ref: string, hasAuth: string) =>
        spawnSync('bash', ['-c', auth.run], {
          env: { GITHUB_REF: ref, DEFAULT_BRANCH: 'main', HAS_AUTH: hasAuth },
          encoding: 'utf8',
        });
      expect(check('refs/heads/main', 'true').status).toBe(0);
      expect(check('refs/heads/Main', 'true').status).toBe(1);
      const missing = check('refs/heads/main', 'false');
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
      expect(action.env).toEqual({
        CLAUDE_CONFIG_DIR: '${{ steps.readme.outputs.config }}',
      });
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
      expect(publish.env.ASSESSMENT).toContain(
        'steps.review.outputs.structured_output'
      );
      expect(publish.run).not.toContain('${{');
      const summaryPath = join(root, 'summary');
      const report = (verdict: string) =>
        spawnSync('bash', ['-c', publish.run], {
          env: { ASSESSMENT: verdict, GITHUB_STEP_SUMMARY: summaryPath },
          encoding: 'utf8',
        });
      for (const invalid of ['', 'invalid', '{}', '{"coverage":"other"}']) {
        const result = report(invalid);
        expect(result.status).toBe(1);
        expect(result.stdout).toContain('Missing or invalid README assessment');
      }
      expect(existsSync(summaryPath)).toBe(false);
      const label = 'Installation and usage documented';
      expect(publish.run).toContain(label);
      expect(report('{"coverage":"complete"}').status).toBe(0);
      expect(readFileSync(summaryPath, 'utf8')).toContain(label);
      const incomplete = 'Installation or usage guidance missing';
      expect(publish.run).toContain(incomplete);
      expect(report('{"coverage":"incomplete"}').status).toBe(0);
      expect(readFileSync(summaryPath, 'utf8')).toContain(incomplete);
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
        RUNNER_TEMP: root,
        CLAUDE_CONFIG_DIR: join(root, 'inherited'),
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
    mkdirSync(join(root, 'inherited'));
    writeFileSync(join(root, 'inherited', 'settings.json'), '{"hooks":{}}');
    expect(prepareReadme().status).toBe(0);
    const [config, content, end] = readFileSync(
      join(root, 'output'),
      'utf8'
    ).split('\n');
    expect(config).toMatch(/^config=/);
    expect(readdirSync(config.slice(7))).toEqual([]);
    expect(content).toBe(`content=${JSON.stringify(text)}`);
    expect(end).toBe('');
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
  it('discards a failed write and allows retry', () => {
    const write = saveBlock('api', run(fence('preview api')));
    const script = `
import importlib.util, os, sys
spec = importlib.util.spec_from_file_location("workflow", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
fdopen = os.fdopen
def fail(*args, **kwargs):
    with fdopen(*args, **kwargs) as stream:
        stream.write("partial")
    raise OSError("simulated failure")
os.fdopen = fail
module.main(["--github-actions","write", "api", sys.argv[2], "--save"])
`;
    const failed = spawnSync(
      'python3',
      [
        '-I',
        '-B',
        '-c',
        script,
        join(plugin, 'lib/claude-web-workflow.py'),
        write.split(' ').at(-2)!,
      ],
      { cwd: repo }
    );
    expect(failed.status).toBe(1);
    expect(readdirSync(join(repo, '.github'))).toEqual(['workflows']);
    expect(run(write)).toContain('Wrote');
  });

  it.each(['file', 'dangling symlink'])(
    'keeps an existing example that is a %s',
    (kind) => {
      const save = saveBlock('api', run(fence('preview api')));
      const missing = join(root, 'missing');
      if (kind === 'file') writeFileSync(example, 'mine');
      else symlinkSync(missing, example);
      expect(run(fence('audit'))).toContain('existing_example');
      expect(run(save)).toContain('existing_example');
      if (kind === 'file') expect(readFileSync(example, 'utf8')).toBe('mine');
      else expect(readlinkSync(example)).toBe(missing);
      expect(existsSync(missing)).toBe(false);
    }
  );

  it.each(['file', 'dangling symlink'])(
    'does not replace or follow a %s created after the audit',
    (kind) => {
      const digest = saveBlock('api', run(fence('preview api')))
        .split(' ')
        .at(-2)!;
      const missing = join(root, 'missing');
      const script = `
import importlib.util, os, sys
spec = importlib.util.spec_from_file_location("workflow", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
link = os.link
def race(*args, **kwargs):
    if sys.argv[3] == "file":
        with open(".github/claude.yml.example", "w") as stream:
            stream.write("mine")
    else:
        os.symlink(sys.argv[4], ".github/claude.yml.example")
    return link(*args, **kwargs)
os.link = race
try:
    module.main(["--github-actions", "write", "api", sys.argv[2], "--save"])
except FileExistsError:
    sys.exit("exists")
`;
      const result = spawnSync(
        'python3',
        [
          '-I',
          '-B',
          '-c',
          script,
          join(plugin, 'lib/claude-web-workflow.py'),
          digest,
          kind,
          missing,
        ],
        { cwd: repo, encoding: 'utf8' }
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toBe('exists\n');
      expect(result.stdout).toBe('');
      expect(readdirSync(join(repo, '.github')).sort()).toEqual([
        'claude.yml.example',
        'workflows',
      ]);
      if (kind === 'file') expect(readFileSync(example, 'utf8')).toBe('mine');
      else expect(readlinkSync(example)).toBe(missing);
      expect(existsSync(missing)).toBe(false);
    }
  );

  it.each([false, true])(
    'reports replacement of .github (after publication: %s)',
    (late) => {
      const swap = `
import importlib.util, os, sys
spec = importlib.util.spec_from_file_location("workflow", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
original = module.os.link if ${late ? 'True' : 'False'} else module.audit

def replace_directory(*args, **kwargs):
    state = original(*args, **kwargs)
    os.rename(".github", ".saved")
    os.symlink("..", ".github")
    return state

${late ? 'module.os.link' : 'module.audit'} = replace_directory
module.main(["--github-actions","write", "api", sys.argv[2], "--save"])
`;
      const digest = saveBlock('api', run(fence('preview api')))
        .split(' ')
        .at(-2)!;
      const saved = spawnSync(
        'python3',
        [
          '-I',
          '-B',
          '-c',
          swap,
          join(plugin, 'lib/claude-web-workflow.py'),
          digest,
        ],
        { cwd: repo }
      );
      expect(saved.status).toBe(1);
      expect(saved.stderr.toString()).toContain('Directory changed');
      expect(existsSync(join(root, 'claude.yml.example'))).toBe(false);
      expect(existsSync(join(repo, '.saved/claude.yml.example'))).toBe(late);
      if (late)
        expect(saved.stderr.toString()).toContain(
          'original directory may contain claude.yml.example'
        );
    }
  );

  it.each([
    ['comment.yml', '# anthropics/claude-code-action@v1', 'action_reference'],
    ['claude.yml', 'name: unrelated', 'occupied'],
    ['claude.yaml', 'name: unrelated', 'occupied'],
    [
      'review.yaml',
      'uses: Anthropics/Claude-Code-Action@v1',
      'action_reference',
    ],
  ])(
    'preserves %s even if added between preview and consent',
    (name, original, status) => {
      const block = fence('preview subscription');
      const shown = run(block);
      expect(shown).toContain('workflow_dispatch');
      writeFileSync(join(workflows, name), original);
      expect(run(fence('audit'))).toContain(`claude_workflow: ${status}`);
      expect(run(saveBlock('subscription', shown))).toContain(status);
      expect(readFileSync(join(workflows, name), 'utf8')).toBe(original);
      expect(existsSync(example)).toBe(false);
    }
  );

  it.each(['linked directory', 'linked file', 'non-file', 'oversize'])(
    'skips an unsafe workflow path (%s)',
    (kind) => {
      const path = join(workflows, 'review.yml');
      const reviewed = run(fence('preview api'));
      if (kind === 'linked directory') {
        rmSync(workflows, { recursive: true });
        symlinkSync(root, workflows);
      }
      if (kind === 'linked file') {
        writeFileSync(join(root, 'outside'), 'name: unrelated');
        symlinkSync(join(root, 'outside'), path);
      }
      const save = saveBlock('api', reviewed);
      if (kind === 'non-file') mkdirSync(path);
      if (kind === 'oversize') writeFileSync(path, 'x'.repeat(1048577));
      expect(run(fence('audit'))).toContain('claude_workflow: unsafe');
      expect(run(save)).toContain('unsafe');
      expect(existsSync(example)).toBe(false);
    }
  );

  it('does not create a workflows directory or follow a linked .github', () => {
    const write = saveBlock('api', run(fence('preview api')));
    rmSync(join(repo, '.github'), { recursive: true });
    expect(run(write)).toContain('no_workflows');
    expect(existsSync(workflows)).toBe(false);
    mkdirSync(join(root, 'workflows'));
    symlinkSync(root, join(repo, '.github'));
    expect(run(write)).toContain('unsafe');
    expect(existsSync(join(root, 'claude.yml.example'))).toBe(false);
  });
});
