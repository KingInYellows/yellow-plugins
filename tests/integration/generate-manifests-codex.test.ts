/**
 * Codex-target generator behavior suite (R43 partial: codex-generator-tests).
 *
 * Complements tests/integration/generate-manifests.test.ts (which covers
 * the Claude-target byte-identity/determinism suite unchanged since shell
 * 01) with the Codex-specific scenarios R43 calls out: enablement
 * filtering, four-way version drift, empty-state marketplace, path
 * portability, symlink/path-escape rejection, and the hook-authority rule
 * (R20). Every scenario runs against a minimal, self-contained temp
 * fixture (not the full 17-plugin repo fixture) so each test controls its
 * own `targets.codex` shape precisely.
 */

import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, it, expect, afterAll } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Ajv = require('ajv');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const addFormats = require('ajv-formats');

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { generateManifests } = require('../../scripts/generate-manifests.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { loadCatalog, loadPluginSources } = require('../../scripts/lib/generate/catalog-reader.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { sweepCandidateProblem } = require('../../scripts/lib/plugin-paths.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { validateArtifacts, runExposureLint, buildCommandNameRegistry } = require('../../scripts/validate-codex.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { computeCodexTwoWayDrift, computeCodexMarketplaceIssues } = require('../../scripts/validate-versions.js');

const fixtureRoots: string[] = [];
afterAll(() => {
  for (const root of fixtureRoots) {
    rmSync(root, { recursive: true, force: true });
  }
});

interface PluginFixtureOpts {
  name: string;
  version?: string;
  codexEnabled?: boolean;
  includeHooks?: boolean;
  skillAllowlist?: string[];
  componentPathsSkills?: string;
  hooks?: Record<string, unknown>;
  skills?: Record<string, { name: string; description: string; extraFrontmatter?: Record<string, unknown> }>;
}

function writeJson(path: string, data: unknown): void {
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/** Minimal, self-contained fixture — NOT the full 17-plugin repo fixture. */
function makeCodexFixtureRoot(plugins: PluginFixtureOpts[]): string {
  const root = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-'));
  fixtureRoots.push(root);

  mkdirSync(join(root, 'catalog', 'plugins'), { recursive: true });
  writeJson(join(root, 'catalog', 'catalog.json'), {
    name: 'yellow-plugins',
    description: 'Fixture catalog',
    owner: { name: 'Fixture Owner' },
    metadata: { description: 'Fixture', version: '1.0.0' },
    pluginOrder: plugins.map((p) => p.name),
    targets: {
      claude: { marketplaceSchema: 'https://anthropic.com/claude-code/marketplace.schema.json' },
      codex: {
        displayName: 'Yellow Plugins',
        category: 'Developer Tools',
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
      },
    },
  });

  for (const p of plugins) {
    const version = p.version ?? '1.0.0';
    const codexTarget: Record<string, unknown> = { enabled: Boolean(p.codexEnabled) };
    if (p.codexEnabled) {
      codexTarget.interface = { displayName: p.name, category: 'Developer Tools' };
      if (p.includeHooks !== undefined) {
        codexTarget.includeHooks = p.includeHooks;
      }
      if (p.skillAllowlist) {
        codexTarget.skillAllowlist = p.skillAllowlist;
      }
      // Decoupled from skillAllowlist so a fixture can set componentPaths.skills
      // without an allowlist (regression coverage for the "skills path with no
      // allowlisted skills" gap below).
      if (p.skillAllowlist || p.componentPathsSkills !== undefined) {
        codexTarget.componentPaths = { skills: p.componentPathsSkills ?? './codex/skills' };
      }
    }
    writeJson(join(root, 'catalog', 'plugins', `${p.name}.json`), {
      $schema: 'https://json.schemastore.org/claude-code-plugin-manifest.json',
      description: `Fixture plugin ${p.name}.`,
      author: { name: 'Fixture Owner' },
      homepage: 'https://example.com',
      repository: 'https://example.com/repo',
      license: 'MIT',
      keywords: ['fixture'],
      ...(p.hooks ? { hooks: p.hooks } : {}),
      marketplace: { category: 'development', source: `./plugins/${p.name}` },
      targets: { claude: true, codex: codexTarget },
    });

    mkdirSync(join(root, 'plugins', p.name), { recursive: true });
    writeJson(join(root, 'plugins', p.name, 'package.json'), { name: p.name, version });

    if (p.skills) {
      for (const [skillDir, skill] of Object.entries(p.skills)) {
        mkdirSync(join(root, 'plugins', p.name, 'skills', skillDir), { recursive: true });
        const frontmatter = { name: skill.name, description: skill.description, ...skill.extraFrontmatter };
        const fmLines = Object.entries(frontmatter)
          .map(([k, v]) => `${k}: ${typeof v === 'string' ? JSON.stringify(v) : v}`)
          .join('\n');
        writeFileSync(
          join(root, 'plugins', p.name, 'skills', skillDir, 'SKILL.md'),
          `---\n${fmLines}\n---\n\nBody content for ${skill.name}.\n`,
          'utf8'
        );
      }
    }
  }

  return root;
}

describe('Codex enablement filtering', () => {
  it('a codex.enabled:true plugin gets Codex artifacts; a false one does not', () => {
    const root = makeCodexFixtureRoot([
      { name: 'enabled-plugin', codexEnabled: true },
      { name: 'disabled-plugin', codexEnabled: false },
    ]);
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('ok');
    expect(result.written).toContain('plugins/enabled-plugin/.codex-plugin/plugin.json');
    expect(result.written).not.toContain('plugins/disabled-plugin/.codex-plugin/plugin.json');

    const codexMarketplace = JSON.parse(readFileSync(join(root, '.agents', 'plugins', 'marketplace.json'), 'utf8'));
    expect(codexMarketplace.plugins.map((p: { name: string }) => p.name)).toEqual(['enabled-plugin']);
  });
});

describe('Codex command migration opt-out', () => {
  it('emits an empty command allowlist while preserving Claude command discovery', () => {
    const root = makeCodexFixtureRoot([
      {
        name: 'skill-only-plugin',
        codexEnabled: true,
        skillAllowlist: ['reference'],
        skills: { reference: { name: 'reference', description: 'Reference skill' } },
      },
    ]);
    const sourcePath = join(root, 'catalog', 'plugins', 'skill-only-plugin.json');
    const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
    source.targets.codex.enabled = false;
    writeJson(sourcePath, source);
    const commandPath = join(root, 'plugins', 'skill-only-plugin', 'commands', 'legacy.md');
    mkdirSync(join(root, 'plugins', 'skill-only-plugin', 'commands'));
    const command = '---\ndescription: Claude command\n---\nUse the Skill tool.\n';
    writeFileSync(commandPath, command);
    expect(generateManifests({ mode: 'apply', rootDir: root }).status).toBe('ok');
    const claudePath = join(root, 'plugins', 'skill-only-plugin', '.claude-plugin', 'plugin.json');
    const claudeBefore = readFileSync(claudePath, 'utf8');

    source.targets.codex.enabled = true;
    writeJson(sourcePath, source);
    expect(generateManifests({ mode: 'apply', rootDir: root }).status).toBe('ok');
    const manifest = JSON.parse(
      readFileSync(join(root, 'plugins', 'skill-only-plugin', '.codex-plugin', 'plugin.json'), 'utf8')
    );
    expect(manifest.commands).toEqual([]);
    expect(manifest.skills).toBe('./codex/skills');
    expect(readFileSync(claudePath, 'utf8')).toBe(claudeBefore);
    expect(JSON.parse(claudeBefore)).not.toHaveProperty('commands');
    expect(readFileSync(commandPath, 'utf8')).toBe(command);
  });

  it('emits the opt-out even when the Codex skill allowlist is empty', () => {
    const root = makeCodexFixtureRoot([{ name: 'empty-plugin', codexEnabled: true }]);
    expect(generateManifests({ mode: 'apply', rootDir: root }).status).toBe('ok');
    const manifest = JSON.parse(
      readFileSync(join(root, 'plugins', 'empty-plugin', '.codex-plugin', 'plugin.json'), 'utf8')
    );
    expect(manifest.commands).toEqual([]);
    expect(manifest).not.toHaveProperty('skills');
  });
});

describe('empty-state marketplace', () => {
  it('emits plugins: [] when no plugin is Codex-enabled, and is byte-identical on regeneration', () => {
    const root = makeCodexFixtureRoot([{ name: 'claude-only-plugin', codexEnabled: false }]);
    const first = generateManifests({ mode: 'apply', rootDir: root });
    expect(first.status).toBe('ok');
    const marketplacePath = join(root, '.agents', 'plugins', 'marketplace.json');
    const data = JSON.parse(readFileSync(marketplacePath, 'utf8'));
    expect(data.plugins).toEqual([]);

    const second = generateManifests({ mode: 'apply', rootDir: root });
    expect(second.status).toBe('ok');
    expect(second.written).toEqual([]); // byte-identical, nothing rewritten
  });
});

describe('path portability — plugin/skill names', () => {
  it('rejects a skill name containing spaces, backslashes, or Windows-drive syntax', () => {
    const root = makeCodexFixtureRoot([
      {
        name: 'exotic-plugin',
        codexEnabled: true,
        skillAllowlist: ['bad name with spaces', 'C:\\bad\\backslash', '..\\wsl\\escape'],
      },
      { name: 'untouched-plugin', codexEnabled: false },
    ]);
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('allowlist'))).toBe(true);
    expect(result.results['exotic-plugin']).toBe('error');
    expect(result.results['untouched-plugin']).toBe('ok');
  });
});

describe('symlink and path-escape rejection (mirrors catalog-reader.js)', () => {
  it('rejects a symlinked skill SKILL.md', () => {
    const root = makeCodexFixtureRoot([
      { name: 'symlink-plugin', codexEnabled: true, skillAllowlist: ['linked-skill'] },
    ]);
    // Create a real skill elsewhere, then symlink it into the allowlisted slot.
    mkdirSync(join(root, 'plugins', 'symlink-plugin', 'skills', 'real-skill'), { recursive: true });
    writeFileSync(
      join(root, 'plugins', 'symlink-plugin', 'skills', 'real-skill', 'SKILL.md'),
      '---\nname: real-skill\ndescription: "target"\n---\n\nBody.\n',
      'utf8'
    );
    mkdirSync(join(root, 'plugins', 'symlink-plugin', 'skills', 'linked-skill'), { recursive: true });
    symlinkSync(
      join(root, 'plugins', 'symlink-plugin', 'skills', 'real-skill', 'SKILL.md'),
      join(root, 'plugins', 'symlink-plugin', 'skills', 'linked-skill', 'SKILL.md')
    );

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('symlinked skill files are not allowed'))).toBe(true);
    expect(result.results['symlink-plugin']).toBe('error');
  });

  it('rejects a path-escaping skill name in the allowlist', () => {
    const root = makeCodexFixtureRoot([
      { name: 'escape-plugin', codexEnabled: true, skillAllowlist: ['../../../etc/passwd'] },
    ]);
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('allowlist'))).toBe(true);
  });

  it('rejects a symlinked skill directory', () => {
    const root = makeCodexFixtureRoot([
      { name: 'symlinked-dir-plugin', codexEnabled: true, skillAllowlist: ['linked-skill-dir'] },
    ]);
    // Real skill content lives outside the allowlisted plugin's skills/ tree;
    // the allowlisted <skillName> slot is itself a symlink to it.
    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    writeFileSync(
      join(external, 'SKILL.md'),
      '---\nname: real-skill\ndescription: "target"\n---\n\nBody.\n',
      'utf8'
    );
    mkdirSync(join(root, 'plugins', 'symlinked-dir-plugin', 'skills'), { recursive: true });
    symlinkSync(external, join(root, 'plugins', 'symlinked-dir-plugin', 'skills', 'linked-skill-dir'));

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('symlinked skill directories') && e.includes('linked-skill-dir'))).toBe(true);
  });

  it('rejects a symlinked skills/ ancestor directory (not just the skillName leaf)', () => {
    // Fresh evidence (round 3): lstat(skillDir) alone only rejects skillDir
    // itself being a symlink. When plugins/<name>/skills is the symlink,
    // the OS resolves that ancestor while walking the path to skillDir, so
    // skillDir's own lstat sees a perfectly ordinary directory on the far
    // side of the symlink. Live repro: symlink `skills/` itself (not a
    // skillName subdirectory) to an external directory containing a real
    // allowlisted skill.
    const root = makeCodexFixtureRoot([
      { name: 'symlinked-ancestor-plugin', codexEnabled: true, skillAllowlist: ['real-skill'] },
    ]);
    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    mkdirSync(join(external, 'real-skill'), { recursive: true });
    writeFileSync(
      join(external, 'real-skill', 'SKILL.md'),
      '---\nname: real-skill\ndescription: "target"\n---\n\nBody.\n',
      'utf8'
    );
    // plugins/symlinked-ancestor-plugin/skills is the symlink — its child
    // real-skill/ directory is an ordinary directory on the external side.
    symlinkSync(external, join(root, 'plugins', 'symlinked-ancestor-plugin', 'skills'));

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('symlinked skill directories') && e.includes('real-skill'))).toBe(true);
  });

  it('rejects an in-plugin symlinked skill directory (allowlisted name aliasing a non-allowlisted one)', () => {
    // Fresh evidence: the realpath containment check only rejects
    // skillDirReal values OUTSIDE pluginRootReal, so an allowlisted
    // skillName that is itself a symlink to a DIFFERENT, non-allowlisted
    // directory INSIDE the same plugin root (e.g. skills/allowed ->
    // skills/private) resolves to a path that still starts with
    // pluginRootReal + sep, bypassing the allowlist guarantee entirely for
    // in-plugin symlink indirection. Live repro: symlink an allowlisted
    // skill directory at a non-allowlisted sibling directory, both under
    // the same plugin's skills/.
    const root = makeCodexFixtureRoot([
      { name: 'in-plugin-symlink-plugin', codexEnabled: true, skillAllowlist: ['allowed'] },
    ]);
    mkdirSync(join(root, 'plugins', 'in-plugin-symlink-plugin', 'skills', 'private'), { recursive: true });
    writeFileSync(
      join(root, 'plugins', 'in-plugin-symlink-plugin', 'skills', 'private', 'SKILL.md'),
      '---\nname: private\ndescription: "target"\n---\n\nBody.\n',
      'utf8'
    );
    symlinkSync(
      join(root, 'plugins', 'in-plugin-symlink-plugin', 'skills', 'private'),
      join(root, 'plugins', 'in-plugin-symlink-plugin', 'skills', 'allowed')
    );

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(
      result.errors.some((e: string) => e.includes('symlinked skill directories') && e.includes('allowed'))
    ).toBe(true);
  });

  it('rejects a symlinked skills/ ancestor that redirects INSIDE the same plugin root', () => {
    // Fresh evidence (round 4): the realpath containment check only rejected
    // skillDirReal values OUTSIDE pluginRootReal. When plugins/<name>/skills
    // itself is a symlink to a DIFFERENT directory still inside the same
    // plugin root (e.g. skills -> other-content), the resolved skillDir
    // still starts with pluginRootReal + sep, so the old containment check
    // passed it through — unlike the earlier "symlinked skills/ ancestor"
    // test (external target) and "in-plugin symlinked skill directory" test
    // (skillName leaf itself symlinked), neither of which cover an ancestor
    // symlink redirecting to another in-plugin directory. Live repro:
    // symlink plugins/<name>/skills to a sibling plugins/<name>/other-content
    // directory containing an allowlisted-named skill with different content.
    const root = makeCodexFixtureRoot([
      { name: 'in-plugin-ancestor-plugin', codexEnabled: true, skillAllowlist: ['allowed'] },
    ]);
    mkdirSync(join(root, 'plugins', 'in-plugin-ancestor-plugin', 'other-content', 'allowed'), { recursive: true });
    writeFileSync(
      join(root, 'plugins', 'in-plugin-ancestor-plugin', 'other-content', 'allowed', 'SKILL.md'),
      '---\nname: allowed\ndescription: "smuggled"\n---\n\nBody.\n',
      'utf8'
    );
    symlinkSync(
      join(root, 'plugins', 'in-plugin-ancestor-plugin', 'other-content'),
      join(root, 'plugins', 'in-plugin-ancestor-plugin', 'skills')
    );

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(
      result.errors.some((e: string) => e.includes('symlinked skill directories') && e.includes('allowed'))
    ).toBe(true);
  });
});

describe('skill frontmatter "name" vs. allowlisted directory name mismatch', () => {
  it('rejects a SKILL.md whose frontmatter "name" disagrees with its allowlisted directory name', () => {
    // The allowlist and the stale-artifact sweep both reason about the
    // directory name only — a catalog typo or rename in SKILL.md's
    // frontmatter "name" would otherwise expose the wrong skill name under
    // Codex while both layers still believe "foo" was copied.
    const root = makeCodexFixtureRoot([
      {
        name: 'name-mismatch-plugin',
        codexEnabled: true,
        skillAllowlist: ['foo'],
        skills: { foo: { name: 'bar', description: 'Mismatched name.' } },
      },
    ]);
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(
      result.errors.some(
        (e: string) => e.includes('frontmatter "name"') && e.includes('"bar"') && e.includes('"foo"')
      )
    ).toBe(true);
  });
});

describe('componentPaths.skills emptiness validation', () => {
  it('rejects a whitespace-only componentPaths.skills value (not just fully empty)', () => {
    // A whitespace-only string like "   " is truthy, so a bare `.length > 0`
    // check lets it through, silently reproducing the same
    // unreachable-skills failure mode a fully empty string causes:
    // buildCodexSkillTree still writes the copied skills somewhere, but the
    // declared componentPaths.skills value is unusable as a real path.
    const root = makeCodexFixtureRoot([
      {
        name: 'whitespace-skills-plugin',
        codexEnabled: true,
        skillAllowlist: ['real-skill'],
        componentPathsSkills: '   ',
      },
    ]);
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(
      result.errors.some((e: string) => e.includes('componentPaths.skills') && e.includes('non-empty string'))
    ).toBe(true);
  });
});

describe('manifest "skills" field omitted without allowlisted skills', () => {
  it('omits manifest.skills when componentPaths.skills is set but skillAllowlist is missing', () => {
    // buildCodexSkillTree() only copies skills from a non-empty
    // skillAllowlist; a componentPaths.skills value with no allowlist would
    // otherwise make buildCodexPluginManifest() point Codex at a skills
    // directory that is never written.
    const root = makeCodexFixtureRoot([
      { name: 'no-allowlist-plugin', codexEnabled: true, componentPathsSkills: './codex/skills' },
    ]);
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('ok');
    const manifest = JSON.parse(
      readFileSync(join(root, 'plugins', 'no-allowlist-plugin', '.codex-plugin', 'plugin.json'), 'utf8')
    );
    expect(manifest.skills).toBeUndefined();
  });
});

describe('stale-artifact sweep symlink containment (mirrors buildCodexSkillTree)', () => {
  it('rejects a symlinked componentPaths.skills ancestor instead of sweeping through it', () => {
    // The stale-artifact sweep's assertWithinRoot() check is purely lexical
    // (string-prefix comparison) — it never touches the filesystem, so a
    // componentPaths.skills value that resolves cleanly on paper can still
    // escape the plugin directory if an ancestor path component (e.g. the
    // default './codex' directory itself) is actually a symlink on disk.
    // Live repro: symlink plugins/<name>/codex to an external directory
    // that has its own skills/<name>/SKILL.md underneath it, then confirm
    // the sweep neither enumerates nor deletes anything under it.
    const root = makeCodexFixtureRoot([{ name: 'sweep-symlink-plugin', codexEnabled: false }]);
    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    mkdirSync(join(external, 'skills', 'evil-skill'), { recursive: true });
    const markerPath = join(external, 'skills', 'evil-skill', 'SKILL.md');
    writeFileSync(markerPath, '---\nname: evil-skill\ndescription: "target"\n---\n\nBody.\n', 'utf8');
    symlinkSync(external, join(root, 'plugins', 'sweep-symlink-plugin', 'codex'));

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(
      result.errors.some((e: string) => e.includes('componentPaths.skills') && e.includes('symlink'))
    ).toBe(true);
    expect(result.results['sweep-symlink-plugin']).toBe('error');
    // The file outside the plugin directory must survive untouched.
    expect(readFileSync(markerPath, 'utf8')).toContain('evil-skill');
  });
});

describe('stale-artifact sweep source-skills overlap rejection', () => {
  it("rejects componentPaths.skills equal to the plugin's own source skills/ directory", () => {
    // Staying within the plugin's own directory (the containment check
    // above) is not enough on its own: componentPaths.skills set to the
    // Claude-side source "skills/" dir itself is also "within the plugin",
    // but would make the stale sweep enumerate every real
    // plugins/<name>/skills/<skill>/SKILL.md as a stale generated artifact
    // and delete it. The sweep runs unconditionally (not gated on
    // codex.enabled), so this must be rejected regardless of enablement.
    const root = makeCodexFixtureRoot([
      {
        name: 'source-overlap-plugin',
        codexEnabled: true,
        skillAllowlist: ['allowed-skill'],
        componentPathsSkills: 'skills',
        skills: { 'allowed-skill': { name: 'allowed-skill', description: 'Allowed.' } },
      },
    ]);
    const result = generateManifests({ mode: 'check', rootDir: root });
    expect(result.status).toBe('error');
    expect(
      result.errors.some((e: string) => e.includes('componentPaths.skills') && e.includes('source'))
    ).toBe(true);
    expect(result.results['source-overlap-plugin']).toBe('error');
  });
});

describe('stale-artifact sweep source-skills overlap rejection via symlink indirection', () => {
  it('rejects componentPaths.skills reached through a symlink that resolves to the source skills/ directory', () => {
    // The lexical overlap check above only compares the unresolved
    // componentPaths.skills string against the source "skills/" path — it
    // is blind to a symlink indirection where the resolved (real) skills
    // directory equals the source skills/ dir even though the two strings
    // never match lexically (e.g. "codex/skills" symlinked to "skills").
    // The sweep runs unconditionally (not gated on codex.enabled), so a
    // real plugins/<name>/skills/<skill>/SKILL.md must survive untouched.
    const root = makeCodexFixtureRoot([
      {
        name: 'symlink-overlap-plugin',
        codexEnabled: false,
        skills: { 'real-skill': { name: 'real-skill', description: 'Real.' } },
      },
    ]);
    const sourceSkillsDir = join(root, 'plugins', 'symlink-overlap-plugin', 'skills');
    const markerPath = join(sourceSkillsDir, 'real-skill', 'SKILL.md');
    mkdirSync(join(root, 'plugins', 'symlink-overlap-plugin', 'codex'), { recursive: true });
    symlinkSync(sourceSkillsDir, join(root, 'plugins', 'symlink-overlap-plugin', 'codex', 'skills'));

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(
      result.errors.some((e: string) => e.includes('componentPaths.skills') && e.includes('symlink'))
    ).toBe(true);
    expect(result.results['symlink-overlap-plugin']).toBe('error');
    // The real source skill file must survive untouched — not deleted as a
    // stale generated artifact through the symlink.
    expect(readFileSync(markerPath, 'utf8')).toContain('real-skill');
  });
});

describe('stale-artifact sweep symlink-alias rejection', () => {
  it('flags a symlinked skill entry as stale even when it resolves to a still-expected skill directory', () => {
    // Fresh evidence after the earlier symlink stale-sweep fix: that branch
    // recorded the symlink target's real SKILL.md, not the symlink entry
    // itself. If codex/skills/old is a symlink to an allowlisted directory
    // like codex/skills/current, expectedPaths contains the real
    // current/SKILL.md, so the resolved candidate matched it and the sweep
    // silently skipped "old" — leaving the removed alias in the
    // manifest-declared skills tree while --check reported clean.
    const root = makeCodexFixtureRoot([
      {
        name: 'symlink-alias-plugin',
        codexEnabled: true,
        skillAllowlist: ['current'],
        skills: { current: { name: 'current', description: 'Current skill.' } },
      },
    ]);
    const first = generateManifests({ mode: 'apply', rootDir: root });
    expect(first.status).toBe('ok');

    const skillsDir = join(root, 'plugins', 'symlink-alias-plugin', 'codex', 'skills');
    const currentSkillMd = join(skillsDir, 'current', 'SKILL.md');
    const originalBytes = readFileSync(currentSkillMd, 'utf8');
    // Simulate a leftover alias from a prior generation: a symlink whose
    // target is a directory that IS still expected.
    symlinkSync(join(skillsDir, 'current'), join(skillsDir, 'old'));

    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('ok');
    expect(
      checked.diffs.some(
        (d: { path: string; state: string }) =>
          d.path === 'plugins/symlink-alias-plugin/codex/skills/old' && d.state === 'stale'
      )
    ).toBe(true);

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('ok');
    expect(applied.written).toContain('plugins/symlink-alias-plugin/codex/skills/old');
    expect(existsSync(join(skillsDir, 'old'))).toBe(false);
    // The real, still-expected skill directory must survive untouched —
    // removal must delete only the symlink alias, never reach through it.
    expect(readFileSync(currentSkillMd, 'utf8')).toBe(originalBytes);
  });
});

describe('generator hook-authority rule (R20)', () => {
  it('a reference-only hooks/hooks.json mirror on disk is never treated as authoritative for either target', () => {
    const inlineHooks = {
      SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh', timeout: 3 }] }],
    };
    const root = makeCodexFixtureRoot([
      { name: 'hook-plugin', codexEnabled: true, hooks: inlineHooks },
    ]);
    // Decoy: a hooks/hooks.json file sitting on disk with DIFFERENT content
    // than the inline `hooks` field (the retired "reference-only mirror"
    // pattern — validate-plugin.js RULE 7 now rejects it in real plugins,
    // but the generator must still never read one). If either emitter ever
    // reads it, the generated output would reflect this decoy content
    // instead of `source.hooks`. The sweep reports it as a 'forbidden' diff
    // and leaves it in place (see the next test); apply still writes every
    // other legitimate target correctly, but overall status is 'error'
    // (the forbidden file itself is never touched).
    mkdirSync(join(root, 'plugins', 'hook-plugin', 'hooks'), { recursive: true });
    writeJson(join(root, 'plugins', 'hook-plugin', 'hooks', 'hooks.json'), {
      SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash DECOY-NEVER-READ.sh', timeout: 99 }] }],
    });

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.results['hook-plugin']).toBe('error');

    const claudeManifest = JSON.parse(
      readFileSync(join(root, 'plugins', 'hook-plugin', '.claude-plugin', 'plugin.json'), 'utf8')
    );
    expect(claudeManifest.hooks).toEqual(inlineHooks);
    expect(JSON.stringify(claudeManifest)).not.toContain('DECOY-NEVER-READ');

    const codexHooks = JSON.parse(
      readFileSync(join(root, 'plugins', 'hook-plugin', 'hooks', 'codex-hooks.json'), 'utf8')
    );
    // codex-hooks.json carries a commandWindows field (same value as
    // command) that source.hooks itself does not — see the commandWindows
    // describe block below for a focused test of that transform.
    expect(codexHooks).toEqual({
      hooks: {
        SessionStart: [
          {
            matcher: '*',
            hooks: [
              {
                type: 'command',
                command: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh',
                commandWindows: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh',
                timeout: 3,
              },
            ],
          },
        ],
      },
    });
    expect(JSON.stringify(codexHooks)).not.toContain('DECOY-NEVER-READ');

    const codexManifest = JSON.parse(
      readFileSync(join(root, 'plugins', 'hook-plugin', '.codex-plugin', 'plugin.json'), 'utf8')
    );
    expect(codexManifest.hooks).toBe('./hooks/codex-hooks.json');
  });

  it.each([
    ['Codex-enabled', true],
    ['Codex-disabled', false],
  ])('reports a hand-written hooks/hooks.json as forbidden in --check and leaves it untouched on apply (%s plugin)', (_label, codexEnabled) => {
    // Claude Code auto-loads plugins/<name>/hooks/hooks.json as a second
    // hook source next to the inline plugin.json block. The generator never
    // emits it, so validate-plugin.js RULE 7 rejects its presence — and the
    // sweep here gives `generate-manifests --check` the same signal (a
    // 'forbidden' diff forces status:'error', failing --check like any
    // other error), so a reintroduced file fails validate:generated too,
    // not only validate:plugins. Apply must NOT delete it: the generator
    // has no catalog source to regenerate a hand-written file from — it
    // still writes every other legitimate target, but also returns
    // status:'error' so an unattended in-process caller (sync-manifests.js
    // during `apply:changesets`) cannot mistake the run for a clean one.
    // The sweep loop runs for every plugin regardless of Codex enablement,
    // so both variants are pinned.
    const inlineHooks = {
      SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh', timeout: 3 }] }],
    };
    const root = makeCodexFixtureRoot([
      { name: 'hook-plugin', codexEnabled, hooks: inlineHooks },
    ]);
    const first = generateManifests({ mode: 'apply', rootDir: root });
    expect(first.status).toBe('ok');

    const hooksJson = join(root, 'plugins', 'hook-plugin', 'hooks', 'hooks.json');
    mkdirSync(join(root, 'plugins', 'hook-plugin', 'hooks'), { recursive: true });
    writeJson(hooksJson, { hooks: inlineHooks });

    const forbiddenDiff = (r: { diffs: { path: string; state: string }[] }) =>
      r.diffs.some((d) => d.path === 'plugins/hook-plugin/hooks/hooks.json' && d.state === 'forbidden');

    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('error');
    expect(forbiddenDiff(checked)).toBe(true);
    // The forbidden file must be attributed to its own plugin, not just
    // reflected in the global status — otherwise API consumers see a
    // contradictory 'ok' entry for a plugin the run just named broken, and
    // main()'s per-plugin error line / ::error annotation (both gated on
    // 'error') silently omit it.
    expect(checked.results['hook-plugin']).toBe('error');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(forbiddenDiff(applied)).toBe(true);
    expect(applied.results['hook-plugin']).toBe('error');
    expect(applied.written).not.toContain('plugins/hook-plugin/hooks/hooks.json');
    expect(existsSync(hooksJson)).toBe(true);
    if (codexEnabled) {
      // The forbidden hooks.json sits in the same hooks/ directory as the
      // generated codex-hooks.json sibling — the sweep must fail loudly on
      // the forbidden file without collaterally deleting the generated one.
      expect(existsSync(join(root, 'plugins', 'hook-plugin', 'hooks', 'codex-hooks.json'))).toBe(true);
    }
  });

  it("does not flag a mod's modules-only hooks/hooks.json (the RULE 7 carve-out)", () => {
    // A Claude Code mod can declare its hooks module only in
    // hooks/hooks.json, as a lone `modules` key (scripts/lib/mod-hooks.js);
    // validate-plugin RULE 7 and this sweep share that one classifier.
    const root = makeCodexFixtureRoot([{ name: 'mod-plugin', codexEnabled: false }]);
    const hooksDir = join(root, 'plugins', 'mod-plugin', 'hooks');
    mkdirSync(hooksDir, { recursive: true });
    writeFileSync(join(hooksDir, 'register.ts'), 'export const register = () => {}\n', 'utf8');
    writeJson(join(hooksDir, 'hooks.json'), { modules: ['./register.ts'] });

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('ok');
    expect(applied.diffs.some((d: { state: string }) => d.state === 'forbidden')).toBe(false);
    expect(existsSync(join(hooksDir, 'hooks.json'))).toBe(true);

    // The same file with a command-hook key beside `modules` is forbidden.
    writeJson(join(hooksDir, 'hooks.json'), { modules: ['./register.ts'], hooks: {} });
    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('error');
    expect(checked.results['mod-plugin']).toBe('error');
  });

  it('flags plugins/<name>/hooks/hooks.json even when that directory is not yet in catalog.pluginOrder', () => {
    // Mirrors adding a new plugin directory under plugins/ before its
    // catalog/plugins/<name>.json entry exists. The per-plugin sweep above
    // only walks catalog.pluginOrder, so without a repository-wide pass an
    // uncatalogued directory's hooks/hooks.json would never be checked —
    // `pnpm validate:generated` could report success while the forbidden
    // file sits there undetected.
    const root = makeCodexFixtureRoot([{ name: 'catalogued-plugin', codexEnabled: false }]);
    const orphanHooksDir = join(root, 'plugins', 'orphan-plugin', 'hooks');
    mkdirSync(orphanHooksDir, { recursive: true });
    writeJson(join(orphanHooksDir, 'hooks.json'), {
      SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash NEVER-CATALOGUED.sh', timeout: 5 }] }],
    });

    const orphanForbiddenDiff = (r: { diffs: { path: string; state: string }[] }) =>
      r.diffs.some((d) => d.path === 'plugins/orphan-plugin/hooks/hooks.json' && d.state === 'forbidden');

    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('error');
    expect(orphanForbiddenDiff(checked)).toBe(true);
    // No catalog entry exists to attribute the error to via result.results
    // (that map is keyed by catalog plugin name only) — the directory name
    // still surfaces in the error text via diff.path, so main() names it
    // in the generic error list even without a dedicated per-plugin line.
    expect(checked.results['orphan-plugin']).toBeUndefined();
    expect(
      checked.errors.some((e: string) => e.includes('plugins/orphan-plugin/hooks/hooks.json'))
    ).toBe(true);

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(orphanForbiddenDiff(applied)).toBe(true);
    expect(applied.written).not.toContain('plugins/orphan-plugin/hooks/hooks.json');
    expect(existsSync(join(orphanHooksDir, 'hooks.json'))).toBe(true);
  });
});

describe('commandWindows emission (Windows command override)', () => {
  it('adds commandWindows immediately after command on every hook definition, matching the (possibly entrypoint-rewritten) command', () => {
    // Node entrypoints are platform-uniform (see entrypoint-claude.js's
    // header comment) — commandWindows is always the same string as the
    // final "command" value, never a distinct Windows-specific invocation,
    // for every hook this repo currently ships. A command referencing the
    // Claude-only entrypoint-claude.js is rewritten to entrypoint-codex.js
    // before commandWindows is derived (Codex-pilot shell 04, Step 13) — so
    // commandWindows must match the REWRITTEN command, not the catalog's
    // original literal value.
    const inlineHooks = {
      PreToolUse: [
        {
          matcher: 'Bash',
          hooks: [{ type: 'command', command: 'node ${CLAUDE_PLUGIN_ROOT}/hooks/scripts/entrypoint-claude.js --hook check-git-push', timeout: 1 }],
        },
      ],
      PostToolUse: [
        {
          matcher: 'Bash',
          hooks: [{ type: 'command', command: 'node ${CLAUDE_PLUGIN_ROOT}/hooks/scripts/entrypoint-claude.js --hook check-commit-message', timeout: 1 }],
        },
      ],
    };
    const root = makeCodexFixtureRoot([{ name: 'windows-hook-plugin', codexEnabled: true, hooks: inlineHooks }]);

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('ok');

    const codexHooks = JSON.parse(readFileSync(join(root, 'plugins', 'windows-hook-plugin', 'hooks', 'codex-hooks.json'), 'utf8'));
    const rewrittenPreToolUseCommand = inlineHooks.PreToolUse[0].hooks[0].command.replace('entrypoint-claude.js', 'entrypoint-codex.js');
    const rewrittenPostToolUseCommand = inlineHooks.PostToolUse[0].hooks[0].command.replace('entrypoint-claude.js', 'entrypoint-codex.js');
    expect(codexHooks.hooks.PreToolUse[0].hooks[0].command).toBe(rewrittenPreToolUseCommand);
    expect(codexHooks.hooks.PreToolUse[0].hooks[0].commandWindows).toBe(rewrittenPreToolUseCommand);
    expect(codexHooks.hooks.PostToolUse[0].hooks[0].command).toBe(rewrittenPostToolUseCommand);
    expect(codexHooks.hooks.PostToolUse[0].hooks[0].commandWindows).toBe(rewrittenPostToolUseCommand);
    // Key order: commandWindows sits immediately after command.
    expect(Object.keys(codexHooks.hooks.PreToolUse[0].hooks[0])).toEqual(['type', 'command', 'commandWindows', 'timeout']);

    // Determinism: regenerating (a second apply run) produces byte-identical
    // output — required for Codex's hash-keyed hook trust to stay stable.
    const firstBytes = readFileSync(join(root, 'plugins', 'windows-hook-plugin', 'hooks', 'codex-hooks.json'), 'utf8');
    const second = generateManifests({ mode: 'apply', rootDir: root });
    expect(second.status).toBe('ok');
    const secondBytes = readFileSync(join(root, 'plugins', 'windows-hook-plugin', 'hooks', 'codex-hooks.json'), 'utf8');
    expect(secondBytes).toBe(firstBytes);
  });
});

describe('targets.codex.includeHooks opt-out (R22)', () => {
  it('omits hooks/codex-hooks.json and the manifest "hooks" field when includeHooks is false', () => {
    // R22: a plugin can need Codex enablement (skills) while its Claude-side
    // hooks (e.g. background-compounding SessionStart/Stop) must stay out of
    // its Codex exposure entirely. Without this opt-out, R20's unconditional
    // carryover would silently include them the moment codex.enabled flips.
    const inlineHooks = {
      SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh', timeout: 3 }] }],
    };
    const root = makeCodexFixtureRoot([
      { name: 'no-hooks-plugin', codexEnabled: true, includeHooks: false, hooks: inlineHooks },
    ]);

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('ok');
    expect(result.written).not.toContain('plugins/no-hooks-plugin/hooks/codex-hooks.json');
    expect(existsSync(join(root, 'plugins', 'no-hooks-plugin', 'hooks', 'codex-hooks.json'))).toBe(false);

    // The Claude manifest is unaffected — its own hooks stay intact.
    const claudeManifest = JSON.parse(
      readFileSync(join(root, 'plugins', 'no-hooks-plugin', '.claude-plugin', 'plugin.json'), 'utf8')
    );
    expect(claudeManifest.hooks).toEqual(inlineHooks);

    const codexManifest = JSON.parse(
      readFileSync(join(root, 'plugins', 'no-hooks-plugin', '.codex-plugin', 'plugin.json'), 'utf8')
    );
    expect(codexManifest.hooks).toBeUndefined();
  });

  it('rejects a non-boolean includeHooks instead of silently falling through to the default carryover behavior', () => {
    // buildCodexHookConfig() only skips carryover on a strict `=== false`
    // check, so a typo'd string value ("false") would otherwise pass
    // through undetected and carry hooks over anyway.
    const root = makeCodexFixtureRoot([{ name: 'bad-includehooks-plugin', codexEnabled: true }]);
    const catalogPath = join(root, 'catalog', 'plugins', 'bad-includehooks-plugin.json');
    const catalogSource = JSON.parse(readFileSync(catalogPath, 'utf8'));
    catalogSource.targets.codex.includeHooks = 'false';
    writeJson(catalogPath, catalogSource);

    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('includeHooks') && e.includes('boolean'))).toBe(true);
  });
});

describe('a two-skill allowlist with an interface and includeHooks:false (the yellow-jules shape)', () => {
  const SKILLS = {
    'one-skill': { name: 'one-skill', description: 'First host-neutral reference skill.' },
    'two-skill': { name: 'two-skill', description: 'Second host-neutral reference skill.' },
    'claude-only': { name: 'claude-only', description: 'Stays out of the Codex tree.' },
  };

  function generate(): string {
    const root = makeCodexFixtureRoot([
      {
        name: 'pair-plugin',
        codexEnabled: true,
        includeHooks: false,
        skillAllowlist: ['one-skill', 'two-skill'],
        skills: SKILLS,
        hooks: {
          SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh', timeout: 3 }] }],
        },
      },
    ]);
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('ok');
    return root;
  }

  it('emits exactly the two allowlisted skills, the interface, and no hooks', () => {
    const root = generate();
    const manifest = JSON.parse(
      readFileSync(join(root, 'plugins', 'pair-plugin', '.codex-plugin', 'plugin.json'), 'utf8')
    );
    expect(manifest.interface).toMatchObject({ displayName: 'pair-plugin', category: 'Developer Tools' });
    expect(manifest.skills).toBe('./codex/skills');
    expect(manifest.hooks).toBeUndefined();

    for (const name of ['one-skill', 'two-skill']) {
      expect(existsSync(join(root, 'plugins', 'pair-plugin', 'codex', 'skills', name, 'SKILL.md'))).toBe(true);
    }
    expect(existsSync(join(root, 'plugins', 'pair-plugin', 'codex', 'skills', 'claude-only'))).toBe(false);
    expect(existsSync(join(root, 'plugins', 'pair-plugin', 'hooks', 'codex-hooks.json'))).toBe(false);
  });

  it('normalizes the exposed frontmatter to name plus a single-line description', () => {
    const root = generate();
    const text = readFileSync(
      join(root, 'plugins', 'pair-plugin', 'codex', 'skills', 'one-skill', 'SKILL.md'),
      'utf8'
    );
    const frontmatter = text.split('---')[1] ?? '';
    const keys = frontmatter
      .split('\n')
      .filter((line) => /^[a-z-]+:/.test(line))
      .map((line) => line.split(':')[0]);
    expect(keys).toEqual(['name', 'description']);
  });

  it('lists the plugin in the Codex marketplace and passes artifact validation and the exposure lint', () => {
    const root = generate();
    const marketplace = JSON.parse(readFileSync(join(root, '.agents', 'plugins', 'marketplace.json'), 'utf8'));
    expect(marketplace.plugins.map((p: { name: string }) => p.name)).toEqual(['pair-plugin']);

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    expect(runExposureLint({ rootDir: root, catalog, sources })).toEqual([]);
    const ajv = new Ajv({ strict: true, allErrors: true, verbose: true, allowUnionTypes: true });
    addFormats(ajv);
    const schemasDir = join(__dirname, '..', '..', 'schemas');
    expect(validateArtifacts({ rootDir: root, catalog, sources, ajv, schemasDir })).toEqual([]);
  });

  it('is byte-identical on regeneration', () => {
    const root = generate();
    const again = generateManifests({ mode: 'apply', rootDir: root });
    expect(again.status).toBe('ok');
    expect(again.written).toEqual([]);
  });
});

describe('validateArtifacts — declared-but-missing hooks file (P2)', () => {
  it('flags a manifest "hooks" pointer whose target file is missing from disk, instead of silently passing', () => {
    const inlineHooks = {
      SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh', timeout: 3 }] }],
    };
    const root = makeCodexFixtureRoot([{ name: 'missing-hooks-plugin', codexEnabled: true, hooks: inlineHooks }]);
    const generated = generateManifests({ mode: 'apply', rootDir: root });
    expect(generated.status).toBe('ok');

    // Simulate a partial/corrupted generation: the manifest still declares
    // the hooks pointer, but the generated file it points at is gone.
    rmSync(join(root, 'plugins', 'missing-hooks-plugin', 'hooks', 'codex-hooks.json'));

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const ajv = new Ajv({ strict: true, allErrors: true, verbose: true, allowUnionTypes: true });
    addFormats(ajv);
    const schemasDir = join(__dirname, '..', '..', 'schemas');

    const errors = validateArtifacts({ rootDir: root, catalog, sources, ajv, schemasDir });
    expect(
      errors.some(
        (e: string) => e.includes('plugins/missing-hooks-plugin/hooks/codex-hooks.json') && e.includes('not found')
      )
    ).toBe(true);
  });
});

describe('four-way version drift (Claude plugin, Codex plugin, catalog track, marketplace snapshot)', () => {
  // The Claude-plugin leg and the catalog-track leg already have dedicated
  // coverage (this file's sibling generate-manifests.test.ts's byte-identity
  // suite, and validate-catalog-track.test.ts's computeTrackViolations
  // suite, both from shell 01) — this block covers the two NEW legs Step 11
  // added: the Codex plugin two-way check and the Codex marketplace
  // snapshot check, both pure/exported from scripts/validate-versions.js.
  it('Codex plugin leg: flags a version mismatch between package.json and .codex-plugin/plugin.json', () => {
    expect(computeCodexTwoWayDrift('1.2.0', '1.1.0')).toContain('expected 1.2.0');
    expect(computeCodexTwoWayDrift('1.2.0', '1.2.0')).toBeNull();
  });

  it('Codex marketplace snapshot leg: flags membership, order, and path drift independently', () => {
    const missing = computeCodexMarketplaceIssues(['a', 'b'], [{ name: 'a', source: { path: './plugins/a' } }]);
    expect(missing.some((i: string) => i.includes('"b"') && i.includes('no entry'))).toBe(true);

    const wrongOrder = computeCodexMarketplaceIssues(
      ['a', 'b'],
      [
        { name: 'b', source: { path: './plugins/b' } },
        { name: 'a', source: { path: './plugins/a' } },
      ]
    );
    expect(wrongOrder.some((i: string) => i.includes('does not match catalog canonical order'))).toBe(true);

    const wrongPath = computeCodexMarketplaceIssues(['a'], [{ name: 'a', source: { path: './plugins/wrong' } }]);
    expect(wrongPath.some((i: string) => i.includes('source.path'))).toBe(true);
  });
});

describe('reference sidecars (references/*.md)', () => {
  function makeRefFixture(refFiles: Record<string, string>) {
    const root = makeCodexFixtureRoot([
      {
        name: 'ref-plugin',
        codexEnabled: true,
        skillAllowlist: ['with-refs'],
        skills: { 'with-refs': { name: 'with-refs', description: 'Skill with references.' } },
      },
    ]);
    const refDir = join(root, 'plugins', 'ref-plugin', 'skills', 'with-refs', 'references');
    mkdirSync(refDir, { recursive: true });
    for (const [file, content] of Object.entries(refFiles)) {
      writeFileSync(join(refDir, file), content, 'utf8');
    }
    return { root, refDir };
  }

  it('copies flat references/*.md into the generated skill tree, byte-identical', () => {
    const { root } = makeRefFixture({ 'extra.md': '# Extra reference\n\nDetails here.\n' });
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('ok');
    const generated = join(root, 'plugins', 'ref-plugin', 'codex', 'skills', 'with-refs', 'references', 'extra.md');
    expect(existsSync(generated)).toBe(true);
    expect(readFileSync(generated, 'utf8')).toBe('# Extra reference\n\nDetails here.\n');

    // Regeneration is drift-free: the copied reference matches its target.
    const second = generateManifests({ mode: 'check', rootDir: root });
    expect(second.status).toBe('ok');
    expect(second.diffs).toEqual([]);
  });

  it('sweeps a generated reference whose source file was removed', () => {
    const { root, refDir } = makeRefFixture({
      'keep.md': 'Keep me.\n',
      'remove.md': 'Remove me.\n',
    });
    const first = generateManifests({ mode: 'apply', rootDir: root });
    expect(first.status).toBe('ok');
    const generatedRefDir = join(root, 'plugins', 'ref-plugin', 'codex', 'skills', 'with-refs', 'references');
    expect(existsSync(join(generatedRefDir, 'remove.md'))).toBe(true);

    rmSync(join(refDir, 'remove.md'));
    const second = generateManifests({ mode: 'apply', rootDir: root });
    expect(second.status).toBe('ok');
    expect(existsSync(join(generatedRefDir, 'remove.md'))).toBe(false);
    expect(existsSync(join(generatedRefDir, 'keep.md'))).toBe(true);
  });

  it('still hard-errors on a non-references sidecar entry', () => {
    const { root } = makeRefFixture({ 'extra.md': 'Fine.\n' });
    writeFileSync(
      join(root, 'plugins', 'ref-plugin', 'skills', 'with-refs', 'schema.yaml'),
      'key: value\n',
      'utf8'
    );
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('sidecar') && e.includes('schema.yaml'))).toBe(true);
  });

  it('rejects a nested directory inside references/', () => {
    const { root, refDir } = makeRefFixture({ 'extra.md': 'Fine.\n' });
    mkdirSync(join(refDir, 'nested'), { recursive: true });
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('references/nested'))).toBe(true);
  });

  it('rejects a non-.md reference file', () => {
    const { root, refDir } = makeRefFixture({ 'extra.md': 'Fine.\n' });
    writeFileSync(join(refDir, 'data.json'), '{}\n', 'utf8');
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('references/data.json'))).toBe(true);
  });

  it('rejects a symlinked reference file', () => {
    const { root, refDir } = makeRefFixture({});
    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    writeFileSync(join(external, 'real.md'), 'External content.\n', 'utf8');
    symlinkSync(join(external, 'real.md'), join(refDir, 'linked.md'));
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('references/linked.md'))).toBe(true);
  });

  it('rejects a symlinked references/ directory itself', () => {
    const root = makeCodexFixtureRoot([
      {
        name: 'ref-plugin',
        codexEnabled: true,
        skillAllowlist: ['with-refs'],
        skills: { 'with-refs': { name: 'with-refs', description: 'Skill with references.' } },
      },
    ]);
    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    writeFileSync(join(external, 'real.md'), 'External content.\n', 'utf8');
    symlinkSync(external, join(root, 'plugins', 'ref-plugin', 'skills', 'with-refs', 'references'));
    const result = generateManifests({ mode: 'apply', rootDir: root });
    expect(result.status).toBe('error');
    expect(result.errors.some((e: string) => e.includes('references') && e.includes('symlink'))).toBe(true);
  });

  it('exposure lint fails on ${CLAUDE_PLUGIN_ROOT} inside a generated reference file', () => {
    const { root } = makeRefFixture({
      'env-ref.md': 'Read ${CLAUDE_PLUGIN_ROOT}/scripts/foo.sh for details.\n',
    });
    const generated = generateManifests({ mode: 'apply', rootDir: root });
    expect(generated.status).toBe('ok');

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const errors = runExposureLint({ rootDir: root, catalog, sources });
    expect(
      errors.some(
        (e: string) =>
          e.includes('codex/skills/with-refs/references/env-ref.md') && e.includes('CLAUDE_PLUGIN_ROOT')
      )
    ).toBe(true);
  });
});

describe('exposure lint symlink defense (mirrors generator posture)', () => {
  it('rejects a symlinked references/ directory in the generated tree instead of following it', () => {
    const root = makeCodexFixtureRoot([
      {
        name: 'ref-plugin',
        codexEnabled: true,
        skillAllowlist: ['with-refs'],
        skills: { 'with-refs': { name: 'with-refs', description: 'Skill with references.' } },
      },
    ]);
    const generated = generateManifests({ mode: 'apply', rootDir: root });
    expect(generated.status).toBe('ok');

    // Plant a symlinked references/ dir in the GENERATED tree pointing at
    // external content the lint must not traverse into.
    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    writeFileSync(join(external, 'outside.md'), 'External ${CLAUDE_PLUGIN_ROOT} content.\n', 'utf8');
    symlinkSync(
      external,
      join(root, 'plugins', 'ref-plugin', 'codex', 'skills', 'with-refs', 'references')
    );

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const errors = runExposureLint({ rootDir: root, catalog, sources });
    expect(errors.some((e: string) => e.includes('symlinked references directories'))).toBe(true);
    // The external file must NOT have been linted (no traversal through the symlink).
    expect(errors.some((e: string) => e.includes('outside.md'))).toBe(false);
  });

  it('rejects a symlinked individual reference file inside a real generated references/ dir', () => {
    const root = makeCodexFixtureRoot([
      {
        name: 'ref-plugin',
        codexEnabled: true,
        skillAllowlist: ['with-refs'],
        skills: { 'with-refs': { name: 'with-refs', description: 'Skill with references.' } },
      },
    ]);
    const sourceRefDir = join(root, 'plugins', 'ref-plugin', 'skills', 'with-refs', 'references');
    mkdirSync(sourceRefDir, { recursive: true });
    writeFileSync(join(sourceRefDir, 'real.md'), 'Real reference.\n', 'utf8');
    const generated = generateManifests({ mode: 'apply', rootDir: root });
    expect(generated.status).toBe('ok');

    // Plant a symlinked entry alongside the legitimately generated file, in
    // the GENERATED references/ dir, pointing at external content the lint
    // must not traverse into.
    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    writeFileSync(join(external, 'outside.md'), 'External ${CLAUDE_PLUGIN_ROOT} content.\n', 'utf8');
    const generatedRefDir = join(root, 'plugins', 'ref-plugin', 'codex', 'skills', 'with-refs', 'references');
    symlinkSync(join(external, 'outside.md'), join(generatedRefDir, 'linked.md'));

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const errors = runExposureLint({ rootDir: root, catalog, sources });
    expect(
      errors.some((e: string) => e.includes('references/linked.md') && e.includes('symlinked reference files'))
    ).toBe(true);
    // The external file must NOT have been linted (no traversal through the symlink).
    expect(errors.some((e: string) => e.includes('CLAUDE_PLUGIN_ROOT'))).toBe(false);
  });

  it('rejects nested dirs and non-.md files planted in a generated references/ dir', () => {
    const root = makeCodexFixtureRoot([
      {
        name: 'ref-plugin',
        codexEnabled: true,
        skillAllowlist: ['with-refs'],
        skills: { 'with-refs': { name: 'with-refs', description: 'Skill with references.' } },
      },
    ]);
    const srcRefDir = join(root, 'plugins', 'ref-plugin', 'skills', 'with-refs', 'references');
    mkdirSync(srcRefDir, { recursive: true });
    writeFileSync(join(srcRefDir, 'real.md'), 'Real content.\n', 'utf8');
    const generated = generateManifests({ mode: 'apply', rootDir: root });
    expect(generated.status).toBe('ok');

    // Hand-plant unsupported entries in the GENERATED references/ dir.
    const genRefDir = join(root, 'plugins', 'ref-plugin', 'codex', 'skills', 'with-refs', 'references');
    mkdirSync(join(genRefDir, 'nested'), { recursive: true });
    writeFileSync(join(genRefDir, 'data.json'), '{}\n', 'utf8');

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const errors = runExposureLint({ rootDir: root, catalog, sources });
    expect(errors.some((e: string) => e.includes('references/nested') && e.includes('only flat, regular'))).toBe(true);
    expect(errors.some((e: string) => e.includes('references/data.json') && e.includes('only flat, regular'))).toBe(true);
  });

  it('rejects a symlinked SKILL.md in the generated tree', () => {
    const root = makeCodexFixtureRoot([
      {
        name: 'plain-plugin',
        codexEnabled: true,
        skillAllowlist: ['plain-skill'],
        skills: { 'plain-skill': { name: 'plain-skill', description: 'A plain skill.' } },
      },
    ]);
    const generated = generateManifests({ mode: 'apply', rootDir: root });
    expect(generated.status).toBe('ok');

    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    writeFileSync(
      join(external, 'SKILL.md'),
      '---\nname: plain-skill\ndescription: "target"\n---\n\nBody.\n',
      'utf8'
    );
    const generatedSkillFile = join(root, 'plugins', 'plain-plugin', 'codex', 'skills', 'plain-skill', 'SKILL.md');
    rmSync(generatedSkillFile);
    symlinkSync(join(external, 'SKILL.md'), generatedSkillFile);

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const errors = runExposureLint({ rootDir: root, catalog, sources });
    expect(errors.some((e: string) => e.includes('symlinked SKILL.md is not allowed'))).toBe(true);
  });

  it('rejects a symlinked skill directory in the generated tree instead of silently skipping it', () => {
    expectSymlinkedGeneratedSkillDirRejected();
  });
});

function makeSymlinkedGeneratedSkillDirFixture(): {
  root: string;
  generatedSkillDir: string;
} {
  const root = makeCodexFixtureRoot([
    {
      name: 'plain-plugin',
      codexEnabled: true,
      skillAllowlist: ['plain-skill'],
      skills: {
        'plain-skill': { name: 'plain-skill', description: 'A plain skill.' },
      },
    },
  ]);
  expect(generateManifests({ mode: 'apply', rootDir: root }).status).toBe('ok');
  const external = mkdtempSync(
    join(tmpdir(), 'yellow-generate-codex-external-')
  );
  fixtureRoots.push(external);
  writeFileSync(
    join(external, 'SKILL.md'),
    '---\nname: plain-skill\ndescription: "target"\n---\n\nExternal ${CLAUDE_PLUGIN_ROOT} content.\n',
    'utf8'
  );
  const generatedSkillDir = join(
    root,
    'plugins',
    'plain-plugin',
    'codex',
    'skills',
    'plain-skill'
  );
  rmSync(generatedSkillDir, { recursive: true });
  symlinkSync(external, generatedSkillDir);
  return { root, generatedSkillDir };
}

function expectSymlinkedGeneratedSkillDirRejected(): void {
  const { root } = makeSymlinkedGeneratedSkillDirFixture();
  const catalog = loadCatalog(join(root, 'catalog')).data;
  const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder)
    .sources;
  const errors = runExposureLint({ rootDir: root, catalog, sources });
  expect(
    errors.some(
      (e: string) =>
        e.includes('skills/plain-skill') &&
        e.includes('symlinked skill directories are not allowed')
    )
  ).toBe(true);
  expect(errors.some((e: string) => e.includes('CLAUDE_PLUGIN_ROOT'))).toBe(
    false
  );
  expect(
    errors.some((e: string) => e.includes('missing generated skill file'))
  ).toBe(false);
}

describe('regeneration against a POLLUTED generated tree (stale-sweep branches)', () => {
  // Unlike the exposure-lint suite above, these re-run generateManifests()
  // itself after tampering with the GENERATED output tree, exercising the
  // stale-sweep error/sweep branches in scripts/generate-manifests.js.
  function makeGeneratedRefFixture() {
    const root = makeCodexFixtureRoot([
      {
        name: 'ref-plugin',
        codexEnabled: true,
        skillAllowlist: ['with-refs'],
        skills: { 'with-refs': { name: 'with-refs', description: 'Skill with references.' } },
      },
    ]);
    const srcRefDir = join(root, 'plugins', 'ref-plugin', 'skills', 'with-refs', 'references');
    mkdirSync(srcRefDir, { recursive: true });
    writeFileSync(join(srcRefDir, 'extra.md'), '# Extra\n', 'utf8');
    const first = generateManifests({ mode: 'apply', rootDir: root });
    expect(first.status).toBe('ok');
    const genRefDir = join(root, 'plugins', 'ref-plugin', 'codex', 'skills', 'with-refs', 'references');
    expect(existsSync(join(genRefDir, 'extra.md'))).toBe(true);
    return { root, genRefDir };
  }

  it('errors (does not delete through) when the generated references/ dir was replaced with a symlink', () => {
    const { root, genRefDir } = makeGeneratedRefFixture();
    const external = mkdtempSync(join(tmpdir(), 'yellow-generate-codex-external-'));
    fixtureRoots.push(external);
    writeFileSync(join(external, 'victim.md'), 'Must survive.\n', 'utf8');
    rmSync(genRefDir, { recursive: true, force: true });
    symlinkSync(external, genRefDir);

    const second = generateManifests({ mode: 'apply', rootDir: root });
    expect(second.status).toBe('error');
    expect(
      second.errors.some((e: string) => e.includes('symlinked references directory'))
    ).toBe(true);
    // Nothing behind the symlink was swept.
    expect(existsSync(join(external, 'victim.md'))).toBe(true);
  });

  it('sweeps a plain FILE named references in the generated tree and restores the real directory', () => {
    const { root, genRefDir } = makeGeneratedRefFixture();
    rmSync(genRefDir, { recursive: true, force: true });
    writeFileSync(genRefDir, 'stale plain file\n', 'utf8');

    const second = generateManifests({ mode: 'apply', rootDir: root });
    expect(second.status).toBe('ok');
    expect(lstatSync(genRefDir).isDirectory()).toBe(true);
    expect(readFileSync(join(genRefDir, 'extra.md'), 'utf8')).toBe('# Extra\n');
  });

  it('treats a stale plain file two or more levels above a candidate as "nothing to inspect", not as an error (ENOTDIR in the ancestor walk)', () => {
    // sweepCandidateProblem's realpath branch already folds ENOTDIR into
    // "not there yet"; the ancestor walk must agree, or a plain file two
    // levels up turns the self-healing sweep into `cannot inspect`.
    const { root } = makeGeneratedRefFixture();
    const pluginRoot = join(root, 'plugins', 'ref-plugin');
    const stale = join(pluginRoot, 'codex', 'stale-file');
    writeFileSync(stale, 'stale plain file\n', 'utf8');
    const candidate = join(stale, 'sub', 'deep.md');
    expect(sweepCandidateProblem(candidate, pluginRoot, realpathSync(pluginRoot), root)).toBeNull();
  });

  it('check mode reports a plain FILE named references as drift without mutating or hard-erroring (ENOTDIR read path)', () => {
    // Unlike apply mode (which unlinks the stale file before the content
    // pass), check mode leaves the plain file in place, so the content
    // pass's readFileSync hits ENOTDIR on paths behind it — the branch CI's
    // --check invocations actually exercise on a polluted tree.
    const { root, genRefDir } = makeGeneratedRefFixture();
    rmSync(genRefDir, { recursive: true, force: true });
    writeFileSync(genRefDir, 'stale plain file\n', 'utf8');

    const second = generateManifests({ mode: 'check', rootDir: root });
    expect(second.status).toBe('ok');
    expect(
      second.diffs.some(
        (d: { path: string; state: string }) =>
          d.state === 'stale' && d.path.endsWith('references')
      )
    ).toBe(true);
    expect(
      second.diffs.some(
        (d: { path: string; state: string }) =>
          d.state === 'missing' && d.path.endsWith('extra.md')
      )
    ).toBe(true);
    // Check mode must not mutate: the stale plain file is still there.
    expect(lstatSync(genRefDir).isFile()).toBe(true);
    expect(readFileSync(genRefDir, 'utf8')).toBe('stale plain file\n');
  });

  it('errors on a foreign non-file entry (nested directory) inside the generated references/ dir', () => {
    const { root, genRefDir } = makeGeneratedRefFixture();
    mkdirSync(join(genRefDir, 'foreign-nested'), { recursive: true });

    const second = generateManifests({ mode: 'apply', rootDir: root });
    expect(second.status).toBe('error');
    expect(
      second.errors.some(
        (e: string) => e.includes('unexpected non-file entry') && e.includes('foreign-nested')
      )
    ).toBe(true);
  });
});

describe('validateArtifacts — non-object .codex-plugin/plugin.json (JSON.parse("null") guard)', () => {
  function validateWithManifestBody(body: string) {
    const root = makeCodexFixtureRoot([{ name: 'null-manifest-plugin', codexEnabled: true }]);
    const generated = generateManifests({ mode: 'apply', rootDir: root });
    expect(generated.status).toBe('ok');

    // Corrupt the generated manifest: valid JSON, wrong top-level shape.
    writeFileSync(
      join(root, 'plugins', 'null-manifest-plugin', '.codex-plugin', 'plugin.json'),
      body,
      'utf8'
    );

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const ajv = new Ajv({ strict: true, allErrors: true, verbose: true, allowUnionTypes: true });
    addFormats(ajv);
    const schemasDir = join(__dirname, '..', '..', 'schemas');
    return validateArtifacts({ rootDir: root, catalog, sources, ajv, schemasDir });
  }

  it('rejects a literal null manifest instead of throwing on the .hooks dereference', () => {
    const errors = validateWithManifestBody('null\n');
    expect(
      errors.some(
        (e: string) =>
          e.includes('plugins/null-manifest-plugin/.codex-plugin/plugin.json') &&
          e.includes('must be a JSON object')
      )
    ).toBe(true);
  });

  it('rejects an array manifest', () => {
    const errors = validateWithManifestBody('[]\n');
    expect(
      errors.some(
        (e: string) =>
          e.includes('plugins/null-manifest-plugin/.codex-plugin/plugin.json') &&
          e.includes('must be a JSON object')
      )
    ).toBe(true);
  });
});

describe('exposure lint registry-gated sibling-path detection (true-positive path)', () => {
  it('flags a real sibling-plugin path reference but never the plugin referencing itself', () => {
    const root = makeCodexFixtureRoot([
      {
        name: 'talkative-plugin',
        codexEnabled: true,
        skillAllowlist: ['chatty'],
        skills: { chatty: { name: 'chatty', description: 'Skill referencing plugin paths.' } },
      },
      { name: 'sibling-plugin', codexEnabled: false },
    ]);
    // Rewrite the SOURCE skill body to reference the sibling by both the
    // plugins/-prefixed and relative-escape forms, plus a SELF path that
    // must be excluded by the pluginName self-skip.
    writeFileSync(
      join(root, 'plugins', 'talkative-plugin', 'skills', 'chatty', 'SKILL.md'),
      '---\nname: chatty\ndescription: "Skill referencing plugin paths."\n---\n\n' +
        'Background lives in plugins/sibling-plugin/agents/reviewer.md and\n' +
        'also at ../sibling-plugin/README.md. This skill itself lives at\n' +
        'plugins/talkative-plugin/skills/chatty.\n',
      'utf8'
    );
    const generated = generateManifests({ mode: 'apply', rootDir: root });
    expect(generated.status).toBe('ok');

    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const errors = runExposureLint({ rootDir: root, catalog, sources });

    const siblingFindings = errors.filter((e: string) => e.includes('[sibling-plugin-path]'));
    expect(siblingFindings.length).toBe(1);
    // Assert on the "(found: ...)" match set, not the whole error string —
    // the error's file-path prefix legitimately contains the plugin's own
    // name.
    const matchSet = siblingFindings[0].split('(found:')[1];
    expect(matchSet).toContain('plugins/sibling-plugin');
    expect(matchSet).toContain('../sibling-plugin');
    // Self-exclusion: the plugin's own path must not appear in the match set.
    expect(matchSet).not.toContain('talkative-plugin');
  });
});

describe('exposure lint slash-command registry includes user-invocable skills', () => {
  function lintWithSiblingSkill(extraFrontmatter: string): string[] {
    const root = makeCodexFixtureRoot([
      {
        name: 'talkative-plugin',
        codexEnabled: true,
        skillAllowlist: ['chatty'],
        skills: { chatty: { name: 'chatty', description: 'Skill naming a slash command.' } },
      },
      { name: 'sibling-plugin', codexEnabled: false },
    ]);
    writeFileSync(
      join(root, 'plugins', 'talkative-plugin', 'skills', 'chatty', 'SKILL.md'),
      '---\nname: chatty\ndescription: "Skill naming a slash command."\n---\n\nThen run `/sibling-sync` or `/sibling-plugin:sibling-sync`.\n',
      'utf8'
    );
    // sibling-plugin ships no commands/ directory: its entry point is a skill.
    mkdirSync(join(root, 'plugins', 'sibling-plugin', 'skills', 'sibling-sync'), { recursive: true });
    writeFileSync(
      join(root, 'plugins', 'sibling-plugin', 'skills', 'sibling-sync', 'SKILL.md'),
      `---\nname: sibling-sync\ndescription: fixture\n${extraFrontmatter}---\n\nBody.\n`,
      'utf8'
    );
    expect(generateManifests({ mode: 'apply', rootDir: root }).status).toBe('ok');
    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    return runExposureLint({ rootDir: root, catalog, sources }).filter((e: string) =>
      e.includes('[slash-command-syntax]')
    );
  }

  it.each([
    ['sets user-invocable: true', 'user-invocable: true\n'],
    ['omits the key', ''],
  ])('flags a slash reference to a skill that %s', (_label, extra) => {
    const findings = lintWithSiblingSkill(extra);
    expect(findings.length).toBe(1);
    expect(findings[0]).toContain('/sibling-sync');
    expect(findings[0]).toContain('/sibling-plugin:sibling-sync');
  });

  it.each([
    ['false', 'user-invocable: false\n'],
    ['a quoted false', "user-invocable: 'false'\n"],
  ])('does not flag the name of a skill that sets user-invocable to %s', (_label, extra) => {
    expect(lintWithSiblingSkill(extra)).toEqual([]);
  });
});

describe('exposure lint slash-command registry retains declared and path-derived aliases', () => {
  function setupAliasFixture(chattyBody: string, setupSibling: (pluginDir: string) => void) {
    const root = makeCodexFixtureRoot([
      {
        name: 'talkative-plugin',
        codexEnabled: true,
        skillAllowlist: ['chatty'],
        skills: { chatty: { name: 'chatty', description: 'Skill naming a slash command.' } },
      },
      { name: 'sibling-plugin', codexEnabled: false },
    ]);
    writeFileSync(
      join(root, 'plugins', 'talkative-plugin', 'skills', 'chatty', 'SKILL.md'),
      `---\nname: chatty\ndescription: "Skill naming a slash command."\n---\n\n${chattyBody}\n`,
      'utf8'
    );
    setupSibling(join(root, 'plugins', 'sibling-plugin'));
    expect(generateManifests({ mode: 'apply', rootDir: root }).status).toBe('ok');
    const catalog = loadCatalog(join(root, 'catalog')).data;
    const sources = loadPluginSources(join(root, 'catalog'), catalog.pluginOrder).sources;
    const registry = buildCommandNameRegistry(root, catalog.pluginOrder);
    const findings = runExposureLint({ rootDir: root, catalog, sources }).filter((e: string) =>
      e.includes('[slash-command-syntax]')
    );
    return { registry, findings };
  }

  function extractMatchedRefs(finding: string): string[] {
    const raw = finding.split('(found: ')[1] ?? '';
    return raw.replace(/\)$/, '').split(', ').filter(Boolean);
  }

  function aliasSkill(body: string, frontmatter: string) {
    return setupAliasFixture(body, (siblingDir) => {
      const dir = join(siblingDir, 'skills', 'dir-alias');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'SKILL.md'), `---\n${frontmatter}\n---\n\nBody.\n`);
    });
  }

  it('recognizes qualified names after opening punctuation and YAML comments', () => {
    const { findings } = aliasSkill(
      'Use (/sibling-plugin:declared-alias) or [/sibling-plugin:dir-alias].',
      '"name": declared-alias # compat\n"user-invocable": true'
    );
    expect(findings).toHaveLength(1);
    expect(extractMatchedRefs(findings[0])).toEqual([
      '/sibling-plugin:declared-alias',
      '/sibling-plugin:dir-alias',
    ]);
  });

  it.each(['"user-invocable": false', "'user-invocable': 'False' # private"])(
    'excludes both aliases for %s',
    (visibility) => {
      const { registry, findings } = aliasSkill(
        '/sibling-plugin:declared-alias /dir-alias',
        `name: declared-alias # compat\n${visibility}`
      );
      expect(registry.has('declared-alias')).toBe(false);
      expect(registry.has('sibling-plugin:dir-alias')).toBe(false);
      expect(findings).toEqual([]);
    }
  );

  it('keeps sentence punctuation outside the matched reference', () => {
    const { findings } = aliasSkill(
      'Run /declared-alias: then /sibling-plugin:dir-alias. Use (/dir-alias)',
      'name: declared-alias'
    );
    expect(extractMatchedRefs(findings[0])).toEqual([
      '/declared-alias',
      '/sibling-plugin:dir-alias',
      '/dir-alias',
    ]);
  });

  it('stops link destination whitespace at a blank line', () => {
    const { findings } = aliasSkill('[docs](\n\n/dir-alias', 'name: declared-alias');
    expect(extractMatchedRefs(findings[0])).toEqual(['/dir-alias']);
  });

  it.each([
    '\\[docs]( /dir-alias)',
    '[docs]( /dir-alias',
    '[docs](/guide "try /dir-alias")',
  ])('keeps command prose visible in %s', (input) => {
    const { findings } = aliasSkill(input, 'name: declared-alias');
    expect(extractMatchedRefs(findings[0])).toEqual(['/dir-alias']);
  });

  it('checks adjacent invocations after a balanced URL destination', () => {
    const { findings } = aliasSkill(
      '[docs](https://example.org/topic(v2))(/dir-alias)[more](https://example.org/topic(/declared-alias))',
      'name: declared-alias'
    );
    expect(extractMatchedRefs(findings[0])).toEqual(['/dir-alias']);
  });

  it('ignores URLs, filesystem paths and unregistered references', () => {
    const { findings } = aliasSkill(
      [
        '(https://example.org/sibling-plugin:declared-alias)',
        '<https://example.org/topic)/more(/dir-alias)>',
        '[docs](https://example.org/topic(/dir-alias))',
        '[docs](/dir-alias/reference.md)',
        '[docs](/dir-alias)',
        '[docs](/guide(/dir-alias))',
        '<ftp://example.org/topic(/dir-alias)>',
        '[docs]( /dir-alias)',
        '[docs](\n  /sibling-plugin:declared-alias "title")',
        '[docs](/sibling-plugin:declared-alias)',
        '[guide](/dir-alias.md)',
        '[guide](/sibling-plugin:declared-alias.txt)',
        '[/sibling-plugin:dir-alias/README.md]',
        'src/sibling-plugin:dir-alias (/sibling-plugin:unknown)',
      ].join(' '),
      'name: declared-alias'
    );
    expect(findings).toEqual([]);
  });

  it('retains only the path alias when frontmatter cannot be parsed', () => {
    const { registry } = aliasSkill('Plain prose.', 'name: declared-alias\nbad: [');
    expect(registry.has('declared-alias')).toBe(false);
    expect(registry.has('sibling-plugin:dir-alias')).toBe(true);
  });

  it('keeps the existing visibility fallback when malformed YAML disables a skill', () => {
    const { registry, findings } = aliasSkill(
      '/dir-alias /sibling-plugin:dir-alias',
      'name: declared-alias\nuser-invocable: false # internal\nbad: ['
    );
    expect(registry.has('dir-alias')).toBe(false);
    expect(registry.has('sibling-plugin:dir-alias')).toBe(false);
    expect(findings).toEqual([]);
  });

  it('catches both bare and qualified path-derived aliases when a skill name differs from its directory', () => {
    const { registry, findings } = setupAliasFixture(
      'Then run `/declared-alias`, `/sibling-plugin:declared-alias`, `/dir-alias`, or `/sibling-plugin:dir-alias`.',
      (siblingDir) => {
        mkdirSync(join(siblingDir, 'skills', 'dir-alias'), { recursive: true });
        writeFileSync(
          join(siblingDir, 'skills', 'dir-alias', 'SKILL.md'),
          '---\nname: declared-alias\ndescription: fixture\nuser-invocable: true\n---\n\nBody.\n',
          'utf8'
        );
      }
    );

    const expectedTokens = [
      'declared-alias',
      'sibling-plugin:declared-alias',
      'dir-alias',
      'sibling-plugin:dir-alias',
    ];
    for (const token of expectedTokens) {
      expect(registry.has(token)).toBe(true);
    }
    expect(findings.length).toBe(1);
    expect(extractMatchedRefs(findings[0]).sort()).toEqual(
      expectedTokens.map((t) => `/${t}`).sort()
    );
  });

  it('catches path-derived refs even when the exposed skill omits the declared skill name', () => {
    const { findings } = setupAliasFixture(
      'Then run `/dir-alias` or `/sibling-plugin:dir-alias`.',
      (siblingDir) => {
        mkdirSync(join(siblingDir, 'skills', 'dir-alias'), { recursive: true });
        writeFileSync(
          join(siblingDir, 'skills', 'dir-alias', 'SKILL.md'),
          '---\nname: declared-alias\ndescription: fixture\n---\n\nBody.\n',
          'utf8'
        );
      }
    );

    expect(findings.length).toBe(1);
    expect(extractMatchedRefs(findings[0]).sort()).toEqual([
      '/dir-alias',
      '/sibling-plugin:dir-alias',
    ]);
  });

  it('excludes both declared and directory aliases when a mismatched skill sets user-invocable: false', () => {
    const { registry, findings } = setupAliasFixture(
      'Then run `/declared-alias`, `/sibling-plugin:declared-alias`, `/dir-alias`, or `/sibling-plugin:dir-alias`.',
      (siblingDir) => {
        mkdirSync(join(siblingDir, 'skills', 'dir-alias'), { recursive: true });
        writeFileSync(
          join(siblingDir, 'skills', 'dir-alias', 'SKILL.md'),
          '---\nname: declared-alias\ndescription: fixture\nuser-invocable: false\n---\n\nBody.\n',
          'utf8'
        );
      }
    );

    expect(registry.has('declared-alias')).toBe(false);
    expect(registry.has('dir-alias')).toBe(false);
    expect(findings).toEqual([]);
  });

  it('strips inline YAML comments from declared skill and command names before checking aliases', () => {
    const { registry, findings } = setupAliasFixture(
      'Run `/declared-alias`, `/sibling-plugin:declared-alias`, `/custom-cmd`, or `/sibling-plugin:custom-cmd`.',
      (siblingDir) => {
        mkdirSync(join(siblingDir, 'skills', 'dir-alias'), { recursive: true });
        writeFileSync(
          join(siblingDir, 'skills', 'dir-alias', 'SKILL.md'),
          '---\nname: declared-alias # compatibility name\ndescription: fixture\nuser-invocable: true\n---\n\nBody.\n',
          'utf8'
        );
        mkdirSync(join(siblingDir, 'commands', 'sub'), { recursive: true });
        writeFileSync(
          join(siblingDir, 'commands', 'sub', 'cmd.md'),
          '---\nname: custom-cmd # inline comment\ndescription: fixture\n---\n\nBody.\n',
          'utf8'
        );
      }
    );

    for (const token of [
      'declared-alias',
      'sibling-plugin:declared-alias',
      'custom-cmd',
      'sibling-plugin:custom-cmd',
    ]) {
      expect(registry.has(token)).toBe(true);
    }
    expect(findings.length).toBe(1);
    expect(extractMatchedRefs(findings[0]).sort()).toEqual([
      '/custom-cmd',
      '/declared-alias',
      '/sibling-plugin:custom-cmd',
      '/sibling-plugin:declared-alias',
    ]);
  });

  it('catches both declared and path-derived forms (bare and qualified) for a nested command with a mismatched name', () => {
    const { registry, findings } = setupAliasFixture(
      'Then run `/custom-cmd`, `/sibling-plugin:custom-cmd`, `/sub:cmd`, or `/sibling-plugin:sub:cmd`.',
      (siblingDir) => {
        mkdirSync(join(siblingDir, 'commands', 'sub'), { recursive: true });
        writeFileSync(
          join(siblingDir, 'commands', 'sub', 'cmd.md'),
          '---\nname: custom-cmd\ndescription: fixture\n---\n\nBody.\n',
          'utf8'
        );
      }
    );

    const expectedTokens = [
      'custom-cmd',
      'sibling-plugin:custom-cmd',
      'sub:cmd',
      'sibling-plugin:sub:cmd',
    ];
    for (const token of expectedTokens) {
      expect(registry.has(token)).toBe(true);
    }
    expect(findings.length).toBe(1);
    expect(extractMatchedRefs(findings[0]).sort()).toEqual(
      expectedTokens.map((t) => `/${t}`).sort()
    );
  });

  it('infers nested path-derived forms and skips blank declared names for commands', () => {
    const { registry, findings } = setupAliasFixture(
      'Then run `/sub:cmd` or `/sibling-plugin:sub:cmd`.',
      (siblingDir) => {
        mkdirSync(join(siblingDir, 'commands', 'sub'), { recursive: true });
        writeFileSync(
          join(siblingDir, 'commands', 'sub', 'cmd.md'),
          '---\nname: ""\ndescription: fixture\n---\n\nBody.\n',
          'utf8'
        );
      }
    );

    expect(registry.has('sub:cmd')).toBe(true);
    expect(registry.has('sibling-plugin:sub:cmd')).toBe(true);
    expect(registry.has('sibling-plugin:')).toBe(false);
    expect(findings.length).toBe(1);
    expect(extractMatchedRefs(findings[0]).sort()).toEqual([
      '/sibling-plugin:sub:cmd',
      '/sub:cmd',
    ]);
  });
});

describe('stale sweep symlink hardening (dangling hooks/hooks.json, symlinked hooks/ directory)', () => {
  it('reports a DANGLING hooks/hooks.json symlink as forbidden and never unlinks it', () => {
    // existsSync follows the link and reports "absent", so the pre-2026-09-17
    // sweep silently passed a plugin whose hooks/hooks.json is a dangling
    // symlink — yet the directory entry is still there for Claude Code to
    // auto-load and comes back to life as soon as its target is created.
    const inlineHooks = {
      SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh', timeout: 3 }] }],
    };
    const root = makeCodexFixtureRoot([{ name: 'hook-plugin', codexEnabled: true, hooks: inlineHooks }]);
    expect(generateManifests({ mode: 'apply', rootDir: root }).status).toBe('ok');

    const hooksJson = join(root, 'plugins', 'hook-plugin', 'hooks', 'hooks.json');
    symlinkSync(join(root, 'nowhere.json'), hooksJson, 'file');
    expect(existsSync(hooksJson)).toBe(false); // dangling: existsSync lies
    expect(lstatSync(hooksJson).isSymbolicLink()).toBe(true);

    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('error');
    expect(checked.diffs.some((d: { path: string; state: string }) => d.path === 'plugins/hook-plugin/hooks/hooks.json' && d.state === 'forbidden')).toBe(true);
    expect(checked.results['hook-plugin']).toBe('error');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(applied.written).not.toContain('plugins/hook-plugin/hooks/hooks.json');
    expect(lstatSync(hooksJson).isSymbolicLink()).toBe(true); // refused, not followed or removed
  });

  it('refuses to sweep a stale codex-hooks.json that lives behind a symlinked hooks/ directory', () => {
    // hooks/ -> an external directory holding a codex-hooks.json the plugin
    // no longer declares. Lexical assertWithinRoot passes (the candidate
    // path is plugins/<name>/hooks/codex-hooks.json on paper); unlinking it
    // would delete a file outside the generator-owned tree, through the
    // symlink. Both --check and apply must error, and the external file
    // must survive apply.
    const root = makeCodexFixtureRoot([{ name: 'linked-hooks-plugin', codexEnabled: true }]);
    const external = join(root, 'external-hooks');
    mkdirSync(external, { recursive: true });
    const externalArtifact = join(external, 'codex-hooks.json');
    writeJson(externalArtifact, { hooks: {} });
    symlinkSync(external, join(root, 'plugins', 'linked-hooks-plugin', 'hooks'), 'dir');

    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('error');
    expect(checked.errors.some((e: string) => e.includes('refusing to sweep') && e.includes('hooks is a symlink'))).toBe(true);
    expect(checked.results['linked-hooks-plugin']).toBe('error');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(existsSync(externalArtifact)).toBe(true);
    expect(applied.written).not.toContain('plugins/linked-hooks-plugin/hooks/codex-hooks.json');
  });

  it('still sweeps a genuine stale codex-hooks.json in a real hooks/ directory (no false positive)', () => {
    const root = makeCodexFixtureRoot([{ name: 'plain-plugin', codexEnabled: true }]);
    const staleArtifact = join(root, 'plugins', 'plain-plugin', 'hooks', 'codex-hooks.json');
    mkdirSync(join(root, 'plugins', 'plain-plugin', 'hooks'), { recursive: true });
    writeJson(staleArtifact, { hooks: {} });

    // Drift (including 'stale') is reported through diffs; only errors and
    // forbidden files flip status, so a clean stale sweep stays 'ok' here.
    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('ok');
    expect(checked.diffs.some((d: { path: string; state: string }) => d.path === 'plugins/plain-plugin/hooks/codex-hooks.json' && d.state === 'stale')).toBe(true);
    expect(checked.errors.some((e: string) => e.includes('refusing to sweep'))).toBe(false);

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('ok');
    expect(existsSync(staleArtifact)).toBe(false);
  });

  it('refuses a plugin whose root plugins/<name> is itself a symlink (review P2)', () => {
    // findSymlinkedAncestor walks strictly below the root and realpath
    // resolves through it, so without an explicit root lstat the sweep and
    // every generated-file write would land in the link target.
    const root = makeCodexFixtureRoot([{ name: 'linked-root-plugin', codexEnabled: true }]);
    const real = join(root, 'plugins', 'linked-root-plugin');
    const moved = join(root, 'outside-target');
    renameSync(real, moved);
    symlinkSync(moved, real, 'dir');

    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('error');
    expect(checked.errors.some((e: string) => e.includes('plugins/linked-root-plugin is a symlink'))).toBe(true);
    expect(checked.results['linked-root-plugin']).toBe('error');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(applied.written).toEqual([]);
    expect(existsSync(join(moved, '.codex-plugin', 'plugin.json'))).toBe(false);
  });

  it('treats a hooks/hooks.json behind a symlink-loop ANCESTOR as present (lexistsSync counts ELOOP as present) and errors instead of crashing', () => {
    // `hooks` is itself a directory symlink cycle, so lstat on
    // hooks/hooks.json raises ELOOP while resolving the ancestor. lstat on
    // a looping leaf would simply succeed, which is why the loop is placed
    // above the file.
    const root = makeCodexFixtureRoot([{ name: 'loop-plugin', codexEnabled: true }]);
    const pluginRoot = join(root, 'plugins', 'loop-plugin');
    symlinkSync(join(pluginRoot, 'loop-b'), join(pluginRoot, 'loop-a'), 'dir');
    symlinkSync(join(pluginRoot, 'loop-a'), join(pluginRoot, 'loop-b'), 'dir');
    symlinkSync(join(pluginRoot, 'loop-a'), join(pluginRoot, 'hooks'), 'dir');
    expect(() => lstatSync(join(pluginRoot, 'hooks', 'hooks.json'))).toThrow(/ELOOP/);

    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('error');
    expect(checked.diffs.some((d: { path: string; state: string }) => d.path === 'plugins/loop-plugin/hooks/hooks.json' && d.state === 'forbidden')).toBe(true);
    expect(() => generateManifests({ mode: 'apply', rootDir: root })).not.toThrow();
  });

  it('refuses to WRITE a generated file through a symlinked hooks/ directory (review P2: content writes get the sweep policy)', () => {
    // hooks are declared, so hooks/codex-hooks.json is an expected write
    // target rather than a stale candidate; without the write-side check
    // mkdirSync + atomicWrite would create the file in the link target.
    const inlineHooks = {
      SessionStart: [{ matcher: '*', hooks: [{ type: 'command', command: 'bash ${CLAUDE_PLUGIN_ROOT}/real.sh', timeout: 3 }] }],
    };
    const root = makeCodexFixtureRoot([{ name: 'write-through-plugin', codexEnabled: true, hooks: inlineHooks }]);
    const external = join(root, 'shared-hooks');
    mkdirSync(external, { recursive: true });
    symlinkSync(external, join(root, 'plugins', 'write-through-plugin', 'hooks'), 'dir');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(applied.errors.some((e: string) => e.includes('refusing to write plugins/write-through-plugin/hooks/codex-hooks.json') && e.includes('hooks is a symlink'))).toBe(true);
    expect(applied.results['write-through-plugin']).toBe('error');
    expect(existsSync(join(external, 'codex-hooks.json'))).toBe(false);
    expect(applied.written).toEqual([]);
  });

  it('refuses a symlinked plugin root on the Claude-target write path too (review P1)', () => {
    // A Codex-DISABLED plugin only reaches the Claude manifest loop, which
    // used to lack the root guard.
    const root = makeCodexFixtureRoot([{ name: 'claude-only-linked', codexEnabled: false }]);
    const real = join(root, 'plugins', 'claude-only-linked');
    const moved = join(root, 'elsewhere');
    renameSync(real, moved);
    symlinkSync(moved, real, 'dir');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(applied.errors.some((e: string) => e.includes('plugins/claude-only-linked is a symlink'))).toBe(true);
    expect(applied.results['claude-only-linked']).toBe('error');
    expect(existsSync(join(moved, '.claude-plugin', 'plugin.json'))).toBe(false);
  });

  it('sweeps a dangling stale symlink at a generated-artifact path (unlink removes the link only)', () => {
    const root = makeCodexFixtureRoot([{ name: 'dangling-plugin', codexEnabled: true }]);
    const staleLink = join(root, 'plugins', 'dangling-plugin', 'hooks', 'codex-hooks.json');
    mkdirSync(join(root, 'plugins', 'dangling-plugin', 'hooks'), { recursive: true });
    symlinkSync(join(root, 'gone.json'), staleLink, 'file');

    const checked = generateManifests({ mode: 'check', rootDir: root });
    expect(checked.status).toBe('ok');
    expect(checked.diffs.some((d: { path: string; state: string }) => d.path === 'plugins/dangling-plugin/hooks/codex-hooks.json' && d.state === 'stale')).toBe(true);

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('ok');
    expect(() => lstatSync(staleLink)).toThrow();
  });

  it('never writes through a planted `<target>.tmp` symlink (atomicWrite creates the tmp with O_EXCL)', () => {
    const root = makeCodexFixtureRoot([{ name: 'tmp-planted', codexEnabled: true }]);
    const external = join(root, 'captured.json');
    const manifest = join(root, 'plugins', 'tmp-planted', '.codex-plugin', 'plugin.json');
    mkdirSync(join(root, 'plugins', 'tmp-planted', '.codex-plugin'), { recursive: true });
    symlinkSync(external, manifest + '.tmp', 'file');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('ok');
    expect(existsSync(external)).toBe(false);
    expect(lstatSync(manifest).isSymbolicLink()).toBe(false);
    expect(() => lstatSync(manifest + '.tmp')).toThrow();
    expect(JSON.parse(readFileSync(manifest, 'utf8')).name).toBe('tmp-planted');
  });

  it('refuses to WRITE a root-level marketplace through a symlinked `.agents/plugins` (review P1: root-level targets get the on-disk policy too)', () => {
    const root = makeCodexFixtureRoot([{ name: 'root-linked', codexEnabled: true }]);
    const external = join(root, 'elsewhere-marketplace');
    mkdirSync(external, { recursive: true });
    mkdirSync(join(root, '.agents'), { recursive: true });
    symlinkSync(external, join(root, '.agents', 'plugins'), 'dir');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(applied.errors.some((e: string) => e.includes('refusing to write .agents/plugins/marketplace.json') && e.includes('.agents/plugins is a symlink'))).toBe(true);
    expect(existsSync(join(external, 'marketplace.json'))).toBe(false);
    expect(applied.written).toEqual([]);
  });

  it('refuses to WRITE .claude-plugin/marketplace.json through a symlinked `.claude-plugin` (root-level, Claude target)', () => {
    const root = makeCodexFixtureRoot([{ name: 'claude-root-linked', codexEnabled: false }]);
    const external = join(root, 'elsewhere-claude');
    mkdirSync(external, { recursive: true });
    rmSync(join(root, '.claude-plugin'), { recursive: true, force: true });
    symlinkSync(external, join(root, '.claude-plugin'), 'dir');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(applied.errors.some((e: string) => e.includes('refusing to write .claude-plugin/marketplace.json') && e.includes('.claude-plugin is a symlink'))).toBe(true);
    expect(existsSync(join(external, 'marketplace.json'))).toBe(false);
    expect(applied.written).toEqual([]);
  });

  it('refuses everything when plugins/ itself is a symlink (review P2: no per-plugin container ever lstat\'s it)', () => {
    const root = makeCodexFixtureRoot([{ name: 'p1', codexEnabled: true }, { name: 'p2', codexEnabled: false }]);
    const moved = join(root, 'outside-plugins');
    renameSync(join(root, 'plugins'), moved);
    symlinkSync(moved, join(root, 'plugins'), 'dir');
    writeFileSync(join(moved, 'p1', '.cursor-plugin-stale'), 'x', 'utf8');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(applied.errors.some((e: string) => e.includes('plugins is a symlink'))).toBe(true);
    expect(applied.results.p1).toBe('error');
    expect(applied.results.p2).toBe('error');
    expect(applied.written).toEqual([]);
    expect(existsSync(join(moved, 'p1', '.codex-plugin', 'plugin.json'))).toBe(false);
    expect(existsSync(join(moved, 'p1', '.claude-plugin', 'plugin.json'))).toBe(false);
  });

  it('reports a leftover `<target>.tmp` DIRECTORY as a labeled write error instead of a raw EISDIR', () => {
    const root = makeCodexFixtureRoot([{ name: 'tmp-dir', codexEnabled: true }]);
    const manifest = join(root, 'plugins', 'tmp-dir', '.codex-plugin', 'plugin.json');
    mkdirSync(manifest + '.tmp', { recursive: true });

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('error');
    expect(applied.errors.some((e: string) => e.includes('[atomicWrite]') && e.includes('already exists and could not be replaced'))).toBe(true);
    expect(existsSync(manifest)).toBe(false);
  });

  it('replaces a leftover regular `<target>.tmp` from an interrupted run', () => {
    const root = makeCodexFixtureRoot([{ name: 'tmp-leftover', codexEnabled: true }]);
    const manifest = join(root, 'plugins', 'tmp-leftover', '.codex-plugin', 'plugin.json');
    mkdirSync(join(root, 'plugins', 'tmp-leftover', '.codex-plugin'), { recursive: true });
    writeFileSync(manifest + '.tmp', '{ half-written', 'utf8');

    const applied = generateManifests({ mode: 'apply', rootDir: root });
    expect(applied.status).toBe('ok');
    expect(JSON.parse(readFileSync(manifest, 'utf8')).name).toBe('tmp-leftover');
    expect(() => lstatSync(manifest + '.tmp')).toThrow();
  });
});

describe('invocation policy generated drift', () => {
  it('detects changed policy bytes and sweeps a removed policy resource', () => {
    const root = makeCodexFixtureRoot([{ name: 'alpha', codexEnabled: true,
      skillAllowlist: ['safe'], skills: { safe: { name: 'safe', description: 'Safe' } } }]);
    const agents = join(root, 'plugins/alpha/skills/safe/agents');
    mkdirSync(agents);
    writeFileSync(join(agents, 'openai.yaml'), 'policy:\n  allow_implicit_invocation: false\n');
    expect(generateManifests({ rootDir: root, mode: 'apply' }).status).toBe('ok');
    const generated = join(root, 'plugins/alpha/codex/skills/safe/agents/openai.yaml');
    writeFileSync(generated, 'policy:\n  allow_implicit_invocation: true\n');
    expect(generateManifests({ rootDir: root, mode: 'check' }).diffs.length).toBeGreaterThan(0);
    expect(generateManifests({ rootDir: root, mode: 'apply' }).status).toBe('ok');
    rmSync(agents, { recursive: true });
    expect(generateManifests({ rootDir: root, mode: 'check' }).diffs.length).toBeGreaterThan(0);
    expect(generateManifests({ rootDir: root, mode: 'apply' }).status).toBe('ok');
    expect(existsSync(generated)).toBe(false);
  });
});
