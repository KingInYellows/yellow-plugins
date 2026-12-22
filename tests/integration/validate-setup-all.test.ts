/**
 * Integration tests for `scripts/validate-setup-all.js`.
 *
 * Mirrors the fixture-tmpdir pattern of
 * `tests/integration/validate-solutions.test.ts`: each test builds a
 * synthetic marketplace + setup:all command + library + references + plugins tree
 * under `os.tmpdir()` and points the script at it via the
 * `VALIDATE_SETUP_ALL_*` env overrides.
 *
 * The drift cases mirror real incidents: the orphaned ToolSearch probe left
 * by the yellow-chatprd removal (PR #580) and the yellow-council row missing
 * from the illustrative dashboard example (PR #328).
 */

import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { describe, it, expect, beforeEach, afterEach } from 'vitest';

const SCRIPT = resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'validate-setup-all.js'
);

interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

interface FixturePaths {
  root: string;
  marketplacePath: string;
  commandPath: string;
  dashboardPath: string;
  classificationPath: string;
  referencesPath: string;
  pluginsDir: string;
}

const DASHBOARD_BLOCK = `\`\`\`bash
(
  {
    IFS= read -r _setup_root || exit 1
    if IFS= read -r _setup_extra; then exit 1; fi
  } <<'YP_SETUP_bf02acac76a97d228f7868898460c602'
\${CLAUDE_PLUGIN_ROOT}
YP_SETUP_bf02acac76a97d228f7868898460c602
  case "$_setup_root" in [A-Za-z]:[\\\\/]*) case "$OSTYPE" in msys | cygwin) _setup_root=\${_setup_root//\\\\//} ;; *) printf 'Unsupported plugin path: %s\\n' "$_setup_root" >&2; exit 1 ;; esac ;; esac
  while [ "\${_setup_root%/}" != "$_setup_root" ]; do _setup_root=\${_setup_root%/}; done
  case "$_setup_root" in
    /* | [A-Za-z]:/*) ;;
    *) printf 'Unsupported plugin path: %s\\n' "$_setup_root" >&2; exit 1 ;;
  esac
  case "$_setup_root/" in */./* | */../*) exit 1 ;; esac
  _dashboard="$_setup_root/lib/setup-all-dashboard.sh"
  if [ -L "$_setup_root" ] || [ -L "$_setup_root/lib" ] || [ -L "$_dashboard" ] ||
     [ ! -f "$_dashboard" ] || [ ! -r "$_dashboard" ]; then
    printf 'Unavailable dashboard: %s\\n' "$_dashboard" >&2
    exit 1
  fi
  . "$_dashboard"
)
\`\`\``;
const CLASSIFICATION_READ =
  'Read `${CLAUDE_PLUGIN_ROOT}/references/setup-all/classification.md` and apply its rules.';

const DEFAULT_DASHBOARD = `# setup-all-dashboard-plugin-loop:start
for p in alpha beta; do
  echo "$p"
done
# setup-all-dashboard-plugin-loop:end
`;

const DEFAULT_CLASSIFICATION = `<!-- setup-all-classification:start -->
**alpha:**

- READY: yes

**beta:**

- READY: yes
<!-- setup-all-classification:end -->

<!-- setup-all-dashboard-example:start -->
\`\`\`text
  Plugin               Status          Detail
  -------------------  -----------     ------
  alpha                READY           fine
  beta                 NEEDS SETUP     thing missing
\`\`\`
<!-- setup-all-dashboard-example:end -->
`;

const DEFAULT_SETUP_ALL = `# Setup All fixture

${DASHBOARD_BLOCK}

<!-- setup-all-toolsearch-probes:start -->
Run two ToolSearch probes to capture current-session MCP visibility:

- \`alpha_tool\`
- \`beta_tool\`

Record whether these exact tools are present in the results:

- \`mcp__plugin_alpha_serverone__alpha_tool\`
- \`mcp__plugin_beta_servertwo__beta_tool\`
<!-- setup-all-toolsearch-probes:end -->

${CLASSIFICATION_READ}

<!-- setup-all-delegated-commands:start -->
1. \`alpha:setup\`
2. \`beta-setup\`
<!-- setup-all-delegated-commands:end -->

<!-- setup-all-plugin-command-map:start -->
- \`alpha\` → \`alpha:setup\`
- \`beta\` → \`beta-setup\`
<!-- setup-all-plugin-command-map:end -->
`;

const DEFAULT_REFERENCES = `# Reference fixture

\`\`\`bash
# setup-all-credential-status-plugins:start
for plugin in alpha; do
  echo "$plugin"
done
# setup-all-credential-status-plugins:end
\`\`\`
`;

function buildFixture(root: string): FixturePaths {
  const pluginsDir = join(root, 'plugins');
  const marketplacePath = join(root, 'marketplace.json');
  const commandPath = join(root, 'all.md');
  const dashboardPath = join(
    pluginsDir,
    'yellow-core',
    'lib',
    'setup-all-dashboard.sh'
  );
  const classificationPath = join(
    pluginsDir,
    'yellow-core',
    'references',
    'setup-all',
    'classification.md'
  );
  const referencesPath = join(root, 'references.md');

  writeFileSync(
    marketplacePath,
    JSON.stringify({ plugins: [{ name: 'alpha' }, { name: 'beta' }] }),
    'utf8'
  );
  mkdirSync(dirname(dashboardPath), { recursive: true });
  mkdirSync(dirname(classificationPath), { recursive: true });
  writeFileSync(dashboardPath, DEFAULT_DASHBOARD, 'utf8');
  writeFileSync(classificationPath, DEFAULT_CLASSIFICATION, 'utf8');
  writeFileSync(commandPath, DEFAULT_SETUP_ALL, 'utf8');
  writeFileSync(referencesPath, DEFAULT_REFERENCES, 'utf8');

  mkdirSync(join(pluginsDir, 'alpha', '.claude-plugin'), { recursive: true });
  writeFileSync(
    join(pluginsDir, 'alpha', '.claude-plugin', 'plugin.json'),
    JSON.stringify({ name: 'alpha' }),
    'utf8'
  );
  mkdirSync(join(pluginsDir, 'alpha', 'commands', 'alpha'), {
    recursive: true,
  });
  writeFileSync(
    join(pluginsDir, 'alpha', 'commands', 'alpha', 'setup.md'),
    '---\nname: alpha:setup\ndescription: fixture\n---\n\nBody.\n',
    'utf8'
  );
  mkdirSync(join(pluginsDir, 'alpha', 'hooks'), { recursive: true });
  writeFileSync(
    join(pluginsDir, 'alpha', 'hooks', 'write-credential-status.sh'),
    '#!/bin/sh\necho credential-status\n',
    'utf8'
  );

  mkdirSync(join(pluginsDir, 'beta', 'commands'), { recursive: true });
  writeFileSync(
    join(pluginsDir, 'beta', 'commands', 'beta-setup.md'),
    '---\nname: beta-setup\ndescription: fixture\n---\n\nBody.\n',
    'utf8'
  );

  return {
    root,
    marketplacePath,
    commandPath,
    dashboardPath,
    classificationPath,
    referencesPath,
    pluginsDir,
  };
}

function runValidator(fixture: FixturePaths): RunResult {
  const result = spawnSync('node', [SCRIPT], {
    env: {
      ...process.env,
      VALIDATE_SETUP_ALL_MARKETPLACE_PATH: fixture.marketplacePath,
      VALIDATE_SETUP_ALL_COMMAND_PATH: fixture.commandPath,
      VALIDATE_SETUP_ALL_REFERENCES_PATH: fixture.referencesPath,
      VALIDATE_SETUP_ALL_PLUGINS_DIR: fixture.pluginsDir,
    },
    encoding: 'utf8',
  });
  if (result.error) {
    // Spawn-level infra failure (e.g. ENOENT) — fail fast with the real
    // cause instead of a confusing empty-stderr assertion failure.
    throw result.error;
  }
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

// Codes assembled the same way the script does, so this file also contains
// no literal catalog codes.
const SETUP = 'ERROR-' + 'SETUP';

// String.prototype.replace silently no-ops on a missing target; a fixture
// mutation that stops matching after a template edit must fail loudly.
function mutate(source: string, find: string, replaceWith: string): string {
  if (!source.includes(find)) {
    throw new Error(`fixture mutation target not found: ${find}`);
  }
  return source.replace(find, replaceWith);
}

describe('validate-setup-all', () => {
  let root: string;
  let fixture: FixturePaths;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'yellow-vsa-'));
    fixture = buildFixture(root);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('passes on a consistent fixture', () => {
    const result = runValidator(fixture);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('OK: 2 marketplace plugins');
  });

  it.each([
    ['missing', ''],
    ['commented out', `<!--\n${DASHBOARD_BLOCK}\n-->`],
    ['duplicated', `${DASHBOARD_BLOCK}\n${DASHBOARD_BLOCK}`],
    ['unguarded', mutate(DASHBOARD_BLOCK, '/*)', '*)')],
    [
      're-expanded path',
      mutate(
        DASHBOARD_BLOCK,
        "<<'YP_SETUP_bf02acac76a97d228f7868898460c602'",
        '<<YP_SETUP_bf02acac76a97d228f7868898460c602'
      ),
    ],
    [
      'truncated path',
      mutate(
        DASHBOARD_BLOCK,
        'if IFS= read -r _setup_extra; then exit 1; fi',
        ':'
      ),
    ],
    [
      'shell fallback',
      mutate(
        DASHBOARD_BLOCK,
        '${CLAUDE_PLUGIN_ROOT}',
        '${CLAUDE_PLUGIN_ROOT:-}'
      ),
    ],
    [
      'without link guard',
      mutate(DASHBOARD_BLOCK, '-L "$_dashboard"', '-f "$_dashboard"'),
    ],
    ['unreachable', mutate(DASHBOARD_BLOCK, 'case ', 'exit 0\ncase ')],
    ['misdirected', mutate(DASHBOARD_BLOCK, '/lib/', '/scripts/')],
    ['quoted', DASHBOARD_BLOCK.replace(/^/gm, '> ')],
  ])('rejects a %s dashboard wrapper', (_name, block) => {
    writeFileSync(
      fixture.commandPath,
      mutate(DEFAULT_SETUP_ALL, DASHBOARD_BLOCK, block)
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `${SETUP}-001: expected one guarded setup-all-dashboard.sh`
    );
  });

  it.each([
    ['missing', ''],
    ['commented out', `<!--\n${CLASSIFICATION_READ}\n-->`],
    ['duplicated', `${CLASSIFICATION_READ}\n${CLASSIFICATION_READ}`],
    ['fenced', `~~~text\n${CLASSIFICATION_READ}\n~~~`],
    ['deferred', CLASSIFICATION_READ.replace('and apply its rules.', 'only after approval.')],
    ['optional', `Optionally ${CLASSIFICATION_READ}`],
    [
      'misdirected',
      mutate(CLASSIFICATION_READ, 'classification.md', 'other.md'),
    ],
  ])('rejects a %s classification instruction', (_name, read) => {
    writeFileSync(
      fixture.commandPath,
      mutate(DEFAULT_SETUP_ALL, CLASSIFICATION_READ, read)
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `${SETUP}-001: expected one classification.md Read`
    );
  });

  it.each([
    ['dashboardPath', DEFAULT_DASHBOARD],
    ['classificationPath', DEFAULT_CLASSIFICATION],
  ] as const)('checks the extracted %s', (key, content) => {
    const file = fixture[key];
    rmSync(file);
    const missing = runValidator(fixture);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('Failed to read required file');
    const decoy = join(root, 'decoy');
    writeFileSync(decoy, content);
    symlinkSync(decoy, file);
    const linked = runValidator(fixture);
    expect(linked.status).toBe(1);
    expect(linked.stderr).toContain('regular plugin-local file');
    rmSync(file);
    writeFileSync(file, content + content);
    const duplicate = runValidator(fixture);
    expect(duplicate.status).toBe(1);
    expect(duplicate.stderr).toContain(`${SETUP}-001`);
    writeFileSync(file, content);
    writeFileSync(fixture.commandPath, DEFAULT_SETUP_ALL + content);
    const mixed = runValidator(fixture);
    expect(mixed.status).toBe(1);
    expect(mixed.stderr).toContain(`${SETUP}-001: remove stale inline`);
  });

  it('fails with -001 when a marker section is missing', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        mutate(
          DEFAULT_SETUP_ALL,
          '<!-- setup-all-toolsearch-probes:start -->',
          ''
        ),
        '<!-- setup-all-toolsearch-probes:end -->',
        ''
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-001`);
    expect(result.stderr).toContain('ToolSearch probe markers');
  });

  it('fails with -002 when a plugin is missing from the dashboard loop', () => {
    writeFileSync(
      fixture.dashboardPath,
      mutate(
        DEFAULT_DASHBOARD,
        'for p in alpha beta; do',
        'for p in alpha; do'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-002`);
    expect(result.stderr).toContain('missing=[beta]');
  });

  it('fails with -003 when the map points a command at the wrong plugin', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        DEFAULT_SETUP_ALL,
        '- `beta` → `beta-setup`',
        '- `alpha` → `beta-setup`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-003`);
    expect(result.stderr).toContain('beta-setup maps to alpha');
  });

  it('fails with -003 when a delegated command has no command file', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        mutate(
          DEFAULT_SETUP_ALL,
          '2. `beta-setup`',
          '2. `beta-setup`\n3. `gamma:setup`'
        ),
        '- `beta` → `beta-setup`',
        '- `beta` → `beta-setup`\n- `gamma` → `gamma:setup`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-003`);
    expect(result.stderr).toContain('named <plugin>:<skill>: gamma:setup');
  });

  describe('a setup entry point shipped as a skill instead of a command file', () => {
    const NOT_FOUND =
      'not found as a command file or as a user-invocable skill';

    function writeSkill(relDir: string, body: string) {
      mkdirSync(join(fixture.pluginsDir, relDir), { recursive: true });
      writeFileSync(join(fixture.pluginsDir, relDir, 'SKILL.md'), body, 'utf8');
    }

    // Replaces beta's command file with skills/beta-setup/SKILL.md and points
    // the delegated list and the map at `delegatedName`.
    function replaceBetaCommandWithSkill(
      extraFrontmatter: string,
      { delegatedName = 'beta:beta-setup', body = 'Body.' } = {}
    ) {
      rmSync(join(fixture.pluginsDir, 'beta', 'commands'), {
        recursive: true,
        force: true,
      });
      writeSkill(
        join('beta', 'skills', 'beta-setup'),
        `---\nname: beta-setup\ndescription: fixture\n${extraFrontmatter}---\n\n${body}\n`
      );
      writeFileSync(
        fixture.commandPath,
        mutate(
          mutate(
            DEFAULT_SETUP_ALL,
            '2. `beta-setup`',
            `2. \`${delegatedName}\``
          ),
          '- `beta` → `beta-setup`',
          `- \`beta\` → \`${delegatedName}\``
        ),
        'utf8'
      );
    }

    it.each([
      ['sets user-invocable: true', 'user-invocable: true\n'],
      ['omits the key', ''],
    ])('passes when the skill %s', (_label, extra) => {
      replaceBetaCommandWithSkill(extra);
      expect(runValidator(fixture).status).toBe(0);
    });

    it('passes when only the skill body mentions user-invocable: false', () => {
      replaceBetaCommandWithSkill('', { body: 'user-invocable: false' });
      expect(runValidator(fixture).status).toBe(0);
    });

    it.each([
      ['false', 'user-invocable: false\n'],
      ['a quoted false', 'user-invocable: "false"\n'],
      ['a quoted key', '"user-invocable": false # internal\n'],
      ['false with a trailing comment', 'user-invocable: false  # internal\n'],
      ['false in a CRLF file', 'user-invocable: false\r\n'],
    ])('fails with -003 when the skill sets %s', (_label, extra) => {
      replaceBetaCommandWithSkill(extra);
      const result = runValidator(fixture);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        `${NOT_FOUND} named <plugin>:<skill>: beta:beta-setup`
      );
    });

    it('fails with -003 when the delegated entry names the skill without its plugin', () => {
      replaceBetaCommandWithSkill('', { delegatedName: 'beta-setup' });
      const result = runValidator(fixture);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        `${NOT_FOUND} named <plugin>:<skill>: beta-setup`
      );
    });

    it('does not resolve a generated codex copy of a skill', () => {
      replaceBetaCommandWithSkill('user-invocable: false\n');
      writeSkill(
        join('beta', 'codex', 'skills', 'beta-setup'),
        '---\nname: beta-setup\ndescription: fixture\n---\n\nBody.\n'
      );
      expect(runValidator(fixture).status).toBe(1);
    });

    it('accepts the same skill name in two plugins', () => {
      for (const plugin of ['alpha', 'beta']) {
        writeSkill(
          join(plugin, 'skills', 'shared-helper'),
          '---\nname: shared-helper\ndescription: fixture\n---\n\nBody.\n'
        );
      }
      const result = runValidator(fixture);
      expect(result.stderr).not.toContain('duplicate command names');
      expect(result.status).toBe(0);
    });
  });

  it('fails with -004 when dashboard and delegated order diverge', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        DEFAULT_SETUP_ALL,
        '1. `alpha:setup`\n2. `beta-setup`',
        '1. `beta-setup`\n2. `alpha:setup`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-004`);
  });

  it('fails with -005 on an orphaned probe query bullet (chatprd-removal class)', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        DEFAULT_SETUP_ALL,
        '- `alpha_tool`',
        '- `orphaned_tool`\n- `alpha_tool`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-005`);
    expect(result.stderr).toContain('stated=2 queries=3 recorded=2');
  });

  it('fails with -005 when a recorded tool references an unknown plugin', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        DEFAULT_SETUP_ALL,
        '- `mcp__plugin_beta_servertwo__beta_tool`',
        '- `mcp__plugin_gamma_servertwo__beta_tool`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-005`);
    expect(result.stderr).toContain('mcp__plugin_gamma_servertwo__beta_tool');
  });

  it('fails with -006 when the credential-status list drifts from hooks', () => {
    writeFileSync(
      fixture.referencesPath,
      mutate(
        DEFAULT_REFERENCES,
        'for plugin in alpha; do',
        'for plugin in alpha beta; do'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-006`);
    expect(result.stderr).toContain('extra=[beta]');
  });

  it('fails with -007 when the dashboard example omits a plugin (council-row class)', () => {
    writeFileSync(
      fixture.classificationPath,
      mutate(
        DEFAULT_CLASSIFICATION,
        '  beta                 NEEDS SETUP     thing missing\n',
        ''
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-007`);
    expect(result.stderr).toContain('missing=[beta]');
  });

  it('fails cleanly when the references file does not exist', () => {
    rmSync(fixture.referencesPath);
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Failed to read required file');
  });

  it('fails with -002 when a classification heading is missing', () => {
    writeFileSync(
      fixture.classificationPath,
      mutate(DEFAULT_CLASSIFICATION, '**beta:**\n\n- READY: yes\n', ''),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-002`);
    expect(result.stderr).toContain(
      'classification coverage drift: missing=[beta]'
    );
  });

  it('fails with -002 when a plugin is missing from the delegated set', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        mutate(
          DEFAULT_SETUP_ALL,
          '1. `alpha:setup`\n2. `beta-setup`',
          '1. `alpha:setup`'
        ),
        '- `alpha` → `alpha:setup`\n- `beta` → `beta-setup`',
        '- `alpha` → `alpha:setup`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'delegated setup coverage drift: missing=[beta]'
    );
  });

  it('fails with -003 when a delegated command has no map entry', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        DEFAULT_SETUP_ALL,
        '2. `beta-setup`',
        '2. `beta-setup`\n3. `gamma:setup`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-003`);
    expect(result.stderr).toContain(
      'missing from the plugin-command map: gamma:setup'
    );
  });

  it('fails with -003 when a map entry has no delegated command', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        DEFAULT_SETUP_ALL,
        '- `beta` → `beta-setup`',
        '- `beta` → `beta-setup`\n- `gamma` → `gamma:setup`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'plugin-command map entries missing from the delegated command list: gamma:setup'
    );
  });

  it('fails with -005 when the stated probe count is unparsable', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        DEFAULT_SETUP_ALL,
        'Run two ToolSearch probes',
        'Run the following ToolSearch probes'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('could not parse the stated probe count');
  });

  it('fails with -005 when classification references an unprobed tool', () => {
    writeFileSync(
      fixture.classificationPath,
      mutate(
        DEFAULT_CLASSIFICATION,
        '**alpha:**\n\n- READY: yes',
        '**alpha:**\n\n- READY: `mcp__plugin_alpha_serverone__other_tool` is visible'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'classification references a tool name missing from the Step 1.5 recorded probe list'
    );
  });

  it('fails with -006 when a credential-status hook is missing from the list', () => {
    writeFileSync(
      fixture.referencesPath,
      mutate(
        DEFAULT_REFERENCES,
        'for plugin in alpha; do',
        'for plugin in ; do'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-006`);
    expect(result.stderr).toContain('missing=[alpha]');
  });

  it('fails with -007 on a stale example row for a removed plugin', () => {
    writeFileSync(
      fixture.classificationPath,
      mutate(
        DEFAULT_CLASSIFICATION,
        '  beta                 NEEDS SETUP     thing missing',
        '  beta                 NEEDS SETUP     thing missing\n  gamma                READY           stale row'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-007`);
    expect(result.stderr).toContain('extra=[gamma]');
  });

  it('reports multiple drift classes in a single run', () => {
    writeFileSync(
      fixture.dashboardPath,
      mutate(DEFAULT_DASHBOARD, 'for p in alpha beta; do', 'for p in alpha; do')
    );
    writeFileSync(
      fixture.commandPath,
      mutate(
        DEFAULT_SETUP_ALL,
        '- `alpha_tool`',
        '- `orphaned_tool`\n- `alpha_tool`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SETUP}-002`);
    expect(result.stderr).toContain(`${SETUP}-005`);
  });

  it('passes when the command and its dependencies use CRLF line endings', () => {
    writeFileSync(
      fixture.dashboardPath,
      DEFAULT_DASHBOARD.replace(/\n/g, '\r\n')
    );
    writeFileSync(
      fixture.classificationPath,
      DEFAULT_CLASSIFICATION.replace(/\n/g, '\r\n')
    );
    writeFileSync(
      fixture.commandPath,
      DEFAULT_SETUP_ALL.replace(/\n/g, '\r\n'),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('parses CRLF frontmatter in command files', () => {
    writeFileSync(
      join(fixture.pluginsDir, 'beta', 'commands', 'beta-setup.md'),
      '---\nname: beta-setup\ndescription: fixture\n---\n\nBody.\n'.replace(
        /\n/g,
        '\r\n'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('ignores command files under node_modules', () => {
    const decoyDir = join(
      fixture.pluginsDir,
      'beta',
      'node_modules',
      'commands'
    );
    mkdirSync(decoyDir, { recursive: true });
    writeFileSync(
      join(decoyDir, 'decoy.md'),
      '---\nname: alpha:setup\ndescription: decoy\n---\n\nBody.\n',
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('fails cleanly when marketplace.json has no plugins array', () => {
    writeFileSync(fixture.marketplacePath, '{}', 'utf8');
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('no `plugins` array');
  });

  it('fails with -005 when a query bullet is renamed without changing the count', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(DEFAULT_SETUP_ALL, '- `alpha_tool`', '- `stale_tool`'),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'query bullet does not exactly match any recorded tool name suffix (tool or server__tool): stale_tool'
    );
  });

  it('fails with -005 when a duplicated query stands in for a missing one', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(DEFAULT_SETUP_ALL, '- `beta_tool`', '- `alpha_tool`'),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'duplicate query bullets in the Step 1.5 probe list: alpha_tool'
    );
    expect(result.stderr).toContain(
      'recorded tool has no corresponding query bullet: mcp__plugin_beta_servertwo__beta_tool'
    );
  });

  it('fails with -005 when a duplicated recorded line masks a missing tool', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(
        mutate(
          DEFAULT_SETUP_ALL,
          '- `mcp__plugin_beta_servertwo__beta_tool`',
          '- `mcp__plugin_alpha_serverone__alpha_tool`'
        ),
        '- `beta_tool`',
        '- `serverone__alpha_tool`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'duplicate recorded tool names in the Step 1.5 probe list: mcp__plugin_alpha_serverone__alpha_tool'
    );
  });

  it('fails with -005 when a query bullet is a truncated substring of a recorded tool', () => {
    writeFileSync(
      fixture.commandPath,
      mutate(DEFAULT_SETUP_ALL, '- `alpha_tool`', '- `tool`'),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'query bullet does not exactly match any recorded tool name suffix (tool or server__tool): tool'
    );
  });

  it('fails with -007 on a duplicated example row', () => {
    writeFileSync(
      fixture.classificationPath,
      mutate(
        DEFAULT_CLASSIFICATION,
        '  beta                 NEEDS SETUP     thing missing',
        '  beta                 NEEDS SETUP     thing missing\n  beta                 READY           duplicate row'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'duplicate rows in the illustrative dashboard example: beta'
    );
  });

  it('fails with -003 when a delegated entry is not a setup command', () => {
    writeFileSync(
      join(fixture.pluginsDir, 'beta', 'commands', 'beta-status.md'),
      '---\nname: beta-status\ndescription: fixture\n---\n\nBody.\n',
      'utf8'
    );
    writeFileSync(
      fixture.commandPath,
      mutate(
        mutate(DEFAULT_SETUP_ALL, '2. `beta-setup`', '2. `beta-status`'),
        '- `beta` → `beta-setup`',
        '- `beta` → `beta-status`'
      ),
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'delegated entries must be setup commands (name ending in "setup"): beta-status'
    );
  });

  it('fails with -003 when two plugins declare the same command name', () => {
    writeFileSync(
      join(fixture.pluginsDir, 'beta', 'commands', 'dup.md'),
      '---\nname: alpha:setup\ndescription: duplicate\n---\n\nBody.\n',
      'utf8'
    );
    const result = runValidator(fixture);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'duplicate command names across plugins: alpha:setup'
    );
  });
});
