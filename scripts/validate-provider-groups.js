#!/usr/bin/env node

/**
 * validate-provider-groups.js — gates the catalog-only `capabilityProvider`
 * field that marks a plugin as one interchangeable implementation of a
 * capability group: `stacked-pr` (gt-workflow/graphite, github-workflow/
 * github) and `remote-agent` (yellow-cursor/cursor, yellow-devin/devin,
 * yellow-jules/jules). See plans/complete/stacked-pr-provider-abstraction.md.
 *
 * Checks (each failure carries an ERROR-PROVIDER-* code; see
 * packages/domain/src/validation/errorCatalog.ts):
 *   - provider IDs are unique within a group (-001)
 *   - every plugin carrying `capabilityProvider` is a real, Claude-enabled
 *     marketplace plugin — present in catalog.json pluginOrder AND in the
 *     generated .claude-plugin/marketplace.json (-002)
 *   - no provider metadata reaches a generated artifact: not the per-plugin
 *     Claude manifest, not the Codex manifest, not any marketplace entry
 *     (-003)
 *   - every group has at least two distinct members (-004)
 *   - the setup:all provider-group section matches the catalog exactly, and
 *     declares each group mutually exclusive (-005)
 *   - the shipped router's replica of the provider table
 *     (plugins/yellow-core/lib/stack-provider-state.js) matches the catalog
 *     (-006)
 *   - every provider-declaring plugin has its generated manifests present:
 *     the Claude manifest always, the Codex manifest only when the catalog
 *     source enables the Codex target (-007)
 *   - every catalog member of a group appears at each registered consumer
 *     site for that group — the marker-delimited slices of the commands that
 *     enumerate providers by hand (-008). Each site carries separate
 *     obligations (CONFLICT override list, READY_<ID> → provider mapping,
 *     READY states, executable tooling probe); a token elsewhere in the slice
 *     or in a comment does not satisfy them. A consumer that silently lacks a
 *     provider would either refuse it or route it nowhere; adding a
 *     provider must land with every consumer's handling (R25).
 *   - the local agent declared in the remote-agent router's
 *     `// local-agent:start` block (yellow-agy) is a real marketplace plugin
 *     (-002), stays out of every capability group (-006), and is handled at
 *     each consumer site: READY_AGY → provider = `agy` in /linear:delegate,
 *     READY_AGY among setup:all's acceptable states, and an executable
 *     `agy_cli_resolved` probe (-008). A router with no such block declares
 *     no local agent and skips these checks.
 *
 * SCOPE BOUNDARY — read this before assuming the gate covers more than it
 * does. Everything here is STATIC: declaration shape, uniqueness,
 * referential integrity, non-emission, and documentation agreement. The
 * RUNTIME rule the architecture actually turns on — "both providers may be
 * installed, but exactly one may be enabled" — is not expressible in a
 * catalog file and is NOT checked here. It is owned by
 * plugins/yellow-core/lib/stack-provider-state.js (the CONFLICT and
 * MANAGED_CONFLICT states) and pinned by its fixture tests in
 * tests/integration/stack-provider-state.test.ts. A green run of this
 * script says nothing about runtime provider state.
 *
 * Env overrides (for integration-test fixtures):
 *   VALIDATE_PROVIDER_GROUPS_ROOT — project root to validate
 *
 * Exit codes: 0 = all checks pass; 1 = any check failed or an input file
 * could not be read.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const {
  isCodexEnabled: isCodexEnabledSource,
} = require('./lib/generate/emit-codex');

const ROOT = path.resolve(
  process.env.VALIDATE_PROVIDER_GROUPS_ROOT || path.join(__dirname, '..')
);

// Error codes assembled via concatenation, NOT literals: the catalog in
// packages/domain/src/validation/errorCatalog.ts is the single source of
// truth, but that package is ESM and this script is CJS, so the codes are
// re-assembled here. scripts/lint-error-codes.js (CODE_PATTERN
// /ERROR-[A-Z]+-\d+/g) fails CI on literal catalog codes in scripts/ —
// split-string assembly is the documented bridge. Any change to the catalog
// entries requires a paired edit here.
const PROVIDER = 'ERROR-' + 'PROVIDER';
const PROVIDER_DUPLICATE_ID = PROVIDER + '-001';
const PROVIDER_UNKNOWN_PLUGIN = PROVIDER + '-002';
const PROVIDER_METADATA_LEAKED = PROVIDER + '-003';
const PROVIDER_GROUP_UNDERPOPULATED = PROVIDER + '-004';
const PROVIDER_SETUP_SECTION_DRIFT = PROVIDER + '-005';
const PROVIDER_ROUTER_TABLE_DRIFT = PROVIDER + '-006';
const PROVIDER_ARTIFACT_MISSING = PROVIDER + '-007';
const PROVIDER_CONSUMER_SITE_DRIFT = PROVIDER + '-008';

const SETUP_DASHBOARD = path.join(
  'plugins',
  'yellow-core',
  'lib',
  'setup-all-dashboard.sh'
);
const SETUP_ALL_RELATIVE = path.join(
  'plugins',
  'yellow-core',
  'commands',
  'setup',
  'all.md'
);

// The shipped routers' replicas of the catalog's provider tables. An
// installed plugin cannot read this repo's catalog/ at runtime, so each
// table has to be duplicated into its owning plugin — and a replica without
// a lint is drift waiting to happen (the RULE 13/16 precedent in
// validate-agent-authoring.js). One router file per capability group this
// repo currently ships; a group with no router file here simply isn't
// cross-checked (nothing today declares a group without also shipping a
// router for it).
const ROUTER_TABLES = [
  {
    group: 'stacked-pr',
    path: path.join('plugins', 'yellow-core', 'lib', 'stack-provider-state.js'),
  },
  {
    group: 'remote-agent',
    path: path.join(
      'plugins',
      'yellow-core',
      'lib',
      'remote-agent-provider-state.js'
    ),
  },
];
// Consumer sites that enumerate a group's providers by hand. Each entry is
// a marker-delimited slice (`<!-- <marker>:start -->` in prose, or
// `# <marker>:start` inside a shell block). Every catalog member of `group`
// must satisfy each of the site's `obligations`; an obligation's `check`
// returns the list of things missing for one member (empty = satisfied). A
// token merely appearing somewhere in the slice does not satisfy an
// obligation: each one inspects the specific structure that carries it. A
// missing file or marker pair is itself drift.

// Providers whose tooling has no CLI-resolution probe in the setup:all tooling
// block (yellow-devin's tooling is its DEVIN_* credential rows elsewhere).
const NO_CLI_PROBE_PROVIDERS = new Set(['devin']);

/** Slice text with shell comment lines removed (executable code only). */
function stripShellComments(text) {
  return text
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');
}

/** The `- ` bullet whose first line contains `needle`, up to the next top-level bullet. */
function findBullet(slice, needle) {
  const lines = slice.split('\n');
  const startIndex = lines.findIndex(
    (line) => line.startsWith('- ') && line.includes(needle)
  );
  if (startIndex === -1) return null;
  let endIndex = startIndex + 1;
  while (endIndex < lines.length && !lines[endIndex].startsWith('- ')) {
    endIndex += 1;
  }
  return lines.slice(startIndex, endIndex).join('\n');
}

const CONSUMER_SITES = [
  {
    group: 'remote-agent',
    path: path.join(
      'plugins',
      'yellow-linear',
      'commands',
      'linear',
      'delegate.md'
    ),
    marker: 'linear-delegate-providers',
    obligations: [
      {
        describe:
          'the CONFLICT override accepted --provider values (first parenthetical of the CONFLICT bullet)',
        check: (slice, member) => {
          const bullet = findBullet(slice, '`CONFLICT`');
          const list = bullet && bullet.match(/\(([^)]*)\)/);
          return list && list[1].includes(`\`${member.id}\``)
            ? []
            : [`\`${member.id}\` in the CONFLICT override list`];
        },
      },
      {
        describe: 'the READY_<ID> → provider mapping',
        check: (slice, member) => {
          const ready = `READY_${member.id.toUpperCase()}`;
          const bullet = findBullet(slice, `\`${ready}\``);
          return bullet && bullet.includes(`provider = \`${member.id}\``)
            ? []
            : [`${ready} → provider = \`${member.id}\``];
        },
      },
    ],
  },
  {
    group: 'remote-agent',
    path: SETUP_ALL_RELATIVE,
    marker: 'setup-all-remote-agent-states',
    obligations: [
      {
        describe: 'the acceptable READY_<ID> states',
        check: (slice, member) => {
          const ready = `READY_${member.id.toUpperCase()}`;
          return slice.includes(ready) ? [] : [ready];
        },
      },
    ],
  },
  {
    group: 'remote-agent',
    path: SETUP_DASHBOARD,
    marker: 'setup-all-remote-agent-tooling',
    obligations: [
      {
        describe:
          'the executable provider tooling probe (comments do not count)',
        check: (slice, member) => {
          if (NO_CLI_PROBE_PROVIDERS.has(member.id)) return [];
          const token = `${member.id}_cli_resolved`;
          return stripShellComments(slice).includes(token)
            ? []
            : [`${token} (in executable code, not comments)`];
        },
      },
    ],
  },
];

// The local-agent role (yellow-agy): declared in the remote-agent router, not
// in the catalog, because a one-member capability group is not a choice.
const LOCAL_AGENT_ROUTER = path.join(
  'plugins',
  'yellow-core',
  'lib',
  'remote-agent-provider-state.js'
);
const LOCAL_AGENT_START = '// local-agent:start';
const LOCAL_AGENT_END = '// local-agent:end';
const LOCAL_AGENT_ENTRY_RE =
  /^const LOCAL_AGENT = Object\.freeze\(\{ id: '([a-z0-9-]+)', plugin: '([a-z0-9-]+)' \}\);$/m;
const LOCAL_AGENT_SITES = [
  {
    path: path.join(
      'plugins',
      'yellow-linear',
      'commands',
      'linear',
      'delegate.md'
    ),
    marker: 'linear-delegate-providers',
    describe: 'the READY_<ID> → provider mapping',
    check: (slice, agent) => {
      const ready = `READY_${agent.id.toUpperCase()}`;
      const bullet = findBullet(slice, `\`${ready}\``);
      return bullet && bullet.includes(`provider = \`${agent.id}\``)
        ? []
        : [`${ready} → provider = \`${agent.id}\``];
    },
  },
  {
    path: SETUP_ALL_RELATIVE,
    marker: 'setup-all-remote-agent-states',
    describe: 'the acceptable READY_<ID> states',
    check: (slice, agent) => {
      const ready = `READY_${agent.id.toUpperCase()}`;
      return slice.includes(ready) ? [] : [ready];
    },
  },
  {
    path: SETUP_DASHBOARD,
    marker: 'setup-all-remote-agent-tooling',
    describe: 'the executable provider tooling probe (comments do not count)',
    check: (slice, agent) => {
      const token = `${agent.id}_cli_resolved`;
      return stripShellComments(slice).includes(token)
        ? []
        : [`${token} (in executable code, not comments)`];
    },
  },
];

const ROUTER_TABLE_START = '// provider-table:start';
const ROUTER_TABLE_END = '// provider-table:end';
const ROUTER_GROUP_RE = /^const PROVIDER_GROUP = '([a-z0-9-]+)';$/m;
const ROUTER_ENTRY_RE = /\{ id: '([a-z0-9-]+)', plugin: '([a-z0-9-]+)' \}/g;

// A group with a single member is not a choice: setup:all would claim
// "exactly one of these may be enabled" about a set of one, and /stack:select
// would offer a switch with no destination. Two is the floor.
const MIN_GROUP_MEMBERS = 2;

// `- `<group>` (mutually exclusive: exactly one enabled)` — the phrase is
// part of the pattern deliberately: a group heading that drops the mutual-
// exclusion clause stops matching and is reported as drift rather than
// silently documenting a group as if both members could run.
const GROUP_HEADING_RE =
  /^- `([a-z0-9-]+)` \(mutually exclusive: exactly one enabled\)$/gm;
const GROUP_MEMBER_RE = /^ {2}- `([a-z0-9-]+)` → `([a-z0-9-]+)`$/gm;

// catalog.pluginOrder entries are interpolated into a filesystem path below
// (loadCatalogProviders). Anchored kebab-case only — no leading hyphen, no
// path separators, no traversal segments — before that path is built.
const PLUGIN_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readText(filePath) {
  // Normalize CRLF once so every $-anchored line regex downstream stays
  // correct if a file picks up Windows line endings (documented WSL2 hazard
  // — see CLAUDE.md "Cross-platform file portability").
  return fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
}

function fail(message) {
  console.error(`[validate-provider-groups] ${message}`);
  process.exit(1);
}

function exitWithErrors(errors) {
  console.error('[validate-provider-groups] Provider-group validation failed:');
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

/**
 * Load the catalog sources and index every declared provider by group.
 *
 * Returns { groups, declaringPlugins } where `groups` is a Map of
 * group -> Array<{ plugin, id }> in pluginOrder order.
 */
function loadCatalogProviders() {
  const catalogPath = path.join(ROOT, 'catalog', 'catalog.json');
  let catalog;
  try {
    catalog = readJson(catalogPath);
  } catch (error) {
    fail(`Failed to read ${catalogPath}: ${error.message}`);
  }
  if (!Array.isArray(catalog.pluginOrder)) {
    fail(`${catalogPath} has no \`pluginOrder\` array`);
  }

  // Map, not a plain object: group names come from parsed JSON and a plain
  // object literal keyed with "__proto__" would hit the inherited accessor
  // instead of creating an own property (the Object.create(null) precedent
  // in validate-setup-all.js / generate-manifests.js).
  const groups = new Map();
  const declaringPlugins = [];

  for (const name of catalog.pluginOrder) {
    // Reject traversal, absolute paths, leading hyphens, and unsafe
    // characters before `name` is interpolated into a filesystem path — a
    // crafted pluginOrder entry could otherwise make this standalone
    // validator read outside catalog/plugins.
    if (typeof name !== 'string' || !PLUGIN_NAME_RE.test(name)) {
      fail(
        `${catalogPath} has an invalid pluginOrder entry: ${JSON.stringify(name)}`
      );
    }
    const sourcePath = path.join(ROOT, 'catalog', 'plugins', `${name}.json`);
    let source;
    try {
      source = readJson(sourcePath);
    } catch (error) {
      fail(`Failed to read ${sourcePath}: ${error.message}`);
    }
    const provider = source.capabilityProvider;
    if (provider === undefined) {
      continue;
    }
    // Shape is already enforced by schemas/catalog-plugin.schema.json (AJV,
    // the `generated` CI arm) and by validateCapabilityProvider() in
    // scripts/generate-manifests.js. Re-checking the two fields we
    // dereference keeps this script standalone-runnable against a fixture
    // tree that skipped those gates, instead of throwing a TypeError.
    if (
      provider === null ||
      typeof provider !== 'object' ||
      Array.isArray(provider) ||
      typeof provider.group !== 'string' ||
      typeof provider.id !== 'string' ||
      provider.group.trim().length === 0 ||
      provider.id.trim().length === 0
    ) {
      fail(
        `catalog/plugins/${name}.json: "capabilityProvider" must be an object with non-empty string "group" and "id"`
      );
    }
    declaringPlugins.push(name);
    if (!groups.has(provider.group)) {
      groups.set(provider.group, []);
    }
    groups.get(provider.group).push({ plugin: name, id: provider.id });
  }

  return { groups, declaringPlugins, pluginOrder: catalog.pluginOrder };
}

function validateUniqueIds(groups, errors) {
  for (const [group, members] of groups) {
    const seenIds = new Map();
    for (const member of members) {
      if (seenIds.has(member.id)) {
        errors.push(
          `${PROVIDER_DUPLICATE_ID}: group "${group}" declares provider id "${member.id}" twice (${seenIds.get(member.id)} and ${member.plugin})`
        );
        continue;
      }
      seenIds.set(member.id, member.plugin);
    }
    // A plugin declaring two entries in the same group is impossible today
    // (capabilityProvider is a single object), but the reverse — the same
    // plugin name appearing twice via a duplicated pluginOrder entry — is
    // caught here rather than producing a group that looks over-populated.
    const seenPlugins = new Set();
    for (const member of members) {
      if (seenPlugins.has(member.plugin)) {
        errors.push(
          `${PROVIDER_DUPLICATE_ID}: group "${group}" lists plugin "${member.plugin}" more than once`
        );
      }
      seenPlugins.add(member.plugin);
    }
  }
}

function validateGroupSize(groups, errors) {
  for (const [group, members] of groups) {
    const distinct = new Set(members.map((member) => member.plugin));
    if (distinct.size < MIN_GROUP_MEMBERS) {
      errors.push(
        `${PROVIDER_GROUP_UNDERPOPULATED}: group "${group}" has ${distinct.size} member(s); a capability group needs at least ${MIN_GROUP_MEMBERS} alternatives to be a choice (members: ${[...distinct].join(', ') || 'none'})`
      );
    }
  }
}

function validateReferencedPlugins(groups, marketplaceNames, errors) {
  for (const [group, members] of groups) {
    for (const member of members) {
      if (!marketplaceNames.has(member.plugin)) {
        errors.push(
          `${PROVIDER_UNKNOWN_PLUGIN}: group "${group}" provider "${member.id}" names plugin "${member.plugin}", which is not a Claude-enabled marketplace plugin (absent from .claude-plugin/marketplace.json)`
        );
      }
      const pluginDir = path.join(ROOT, 'plugins', member.plugin);
      if (!fs.existsSync(pluginDir)) {
        errors.push(
          `${PROVIDER_UNKNOWN_PLUGIN}: group "${group}" provider "${member.id}" names plugin "${member.plugin}", which has no plugins/${member.plugin}/ directory`
        );
      }
    }
  }
}

/**
 * Whether a plugin's catalog source opts into the Codex target. Re-reads
 * catalog/plugins/<name>.json directly rather than threading a field through
 * loadCatalogProviders()'s return shape — this check only needs a single
 * boolean, and declaringPlugins is a plain name array shared with other
 * validators in this file. The enablement predicate itself is imported from
 * emit-codex.js (the generator, and the authority on what actually gets
 * emitted) rather than re-implemented here, so validation and generation
 * cannot disagree on what counts as "enabled".
 */
function isCodexEnabled(name) {
  const sourcePath = path.join(ROOT, 'catalog', 'plugins', `${name}.json`);
  let source;
  try {
    source = readJson(sourcePath);
  } catch (error) {
    fail(`Failed to read ${sourcePath}: ${error.message}`);
  }
  return isCodexEnabledSource(source);
}

/**
 * Non-emission gate. `capabilityProvider` is catalog-only by construction —
 * both emit-claude.js and emit-codex.js build their output from explicit key
 * lists rather than spreading the source object — but "by construction" is
 * exactly the kind of property a later `{...source}` refactor silently
 * breaks. Scan the generated artifacts for the key and for each declared
 * group/id pair so the guarantee is checked, not assumed.
 */
function validateNonEmission(groups, declaringPlugins, errors) {
  const targets = [];
  const marketplacePath = path.join(ROOT, '.claude-plugin', 'marketplace.json');
  if (fs.existsSync(marketplacePath)) {
    targets.push(marketplacePath);
  }
  const codexMarketplacePath = path.join(
    ROOT,
    '.agents',
    'plugins',
    'marketplace.json'
  );
  if (fs.existsSync(codexMarketplacePath)) {
    targets.push(codexMarketplacePath);
  }
  for (const name of declaringPlugins) {
    // The Claude manifest is required, not optional: validateReferencedPlugins
    // already confirmed every declaring plugin is a real Claude-enabled
    // marketplace plugin, so a missing generated .claude-plugin/plugin.json
    // here means the generation step is stale/broken, not that this plugin
    // opted out of Claude. Silently skipping it would narrow the non-emission
    // scan below and let leaked provider metadata slip through undetected —
    // a fail-open in a CI gate. Fail loudly instead.
    const claudeManifest = path.join(
      ROOT,
      'plugins',
      name,
      '.claude-plugin',
      'plugin.json'
    );
    if (fs.existsSync(claudeManifest)) {
      targets.push(claudeManifest);
    } else {
      errors.push(
        `${PROVIDER_ARTIFACT_MISSING}: expected generated Claude manifest plugins/${name}/.claude-plugin/plugin.json is missing for provider-declaring plugin "${name}" — regenerate with \`pnpm generate:manifests\` before this non-emission scan can be trusted`
      );
    }

    // The Codex manifest is genuinely optional: a plugin can be Claude-only
    // (targets.codex.enabled === false in its catalog source), in which case
    // .codex-plugin/plugin.json is never generated and its absence is
    // correct, not a gap. Only require it when the catalog source says Codex
    // is enabled for this plugin.
    const codexManifest = path.join(
      ROOT,
      'plugins',
      name,
      '.codex-plugin',
      'plugin.json'
    );
    if (fs.existsSync(codexManifest)) {
      targets.push(codexManifest);
    } else if (isCodexEnabled(name)) {
      errors.push(
        `${PROVIDER_ARTIFACT_MISSING}: expected generated Codex manifest plugins/${name}/.codex-plugin/plugin.json is missing for provider-declaring plugin "${name}" (targets.codex.enabled is true in catalog/plugins/${name}.json) — regenerate with \`pnpm generate:manifests\` before this non-emission scan can be trusted`
      );
    }
  }

  // Key-name scan alone would miss a leak that renamed the key while
  // carrying the values through (e.g. "provider": {"group":...}); value
  // scan alone would miss an emitted-but-empty key. Check both.
  const values = new Set();
  for (const [group, members] of groups) {
    values.add(group);
    for (const member of members) {
      values.add(member.id);
    }
  }

  for (const target of targets) {
    let parsed;
    let raw;
    try {
      raw = readText(target);
      parsed = JSON.parse(raw);
    } catch (error) {
      fail(
        `Failed to read generated artifact ${path.relative(ROOT, target)}: ${error.message}`
      );
    }
    const rel = path.relative(ROOT, target);
    if (findKeyDeep(parsed, 'capabilityProvider')) {
      errors.push(
        `${PROVIDER_METADATA_LEAKED}: generated artifact ${rel} contains a "capabilityProvider" key — provider metadata is catalog-only and must never be emitted`
      );
    }
    // Value scan is scoped to a `"group"`/`"id"` sibling pair so a plugin
    // that legitimately mentions "graphite" in a description or keyword
    // (gt-workflow does, several times) is not a false positive.
    const leaked = findProviderShaped(parsed, values);
    if (leaked.length > 0) {
      errors.push(
        `${PROVIDER_METADATA_LEAKED}: generated artifact ${rel} contains provider-shaped metadata (${leaked.join(', ')}) — provider metadata is catalog-only and must never be emitted`
      );
    }
  }
}

function findKeyDeep(value, key) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((entry) => findKeyDeep(entry, key));
  }
  if (Object.prototype.hasOwnProperty.call(value, key)) {
    return true;
  }
  return Object.values(value).some((entry) => findKeyDeep(entry, key));
}

function findProviderShaped(value, knownValues, found = []) {
  if (value === null || typeof value !== 'object') {
    return found;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      findProviderShaped(entry, knownValues, found);
    }
    return found;
  }
  if (
    typeof value.group === 'string' &&
    typeof value.id === 'string' &&
    knownValues.has(value.group) &&
    knownValues.has(value.id)
  ) {
    found.push(`{group: "${value.group}", id: "${value.id}"}`);
  }
  for (const entry of Object.values(value)) {
    findProviderShaped(entry, knownValues, found);
  }
  return found;
}

/**
 * The setup:all provider-group section is the user-facing statement of the
 * mutual-exclusion rule ("both may be installed, exactly one enabled"), and
 * it is what keeps /setup:all from asking a user to configure two providers.
 * Cross-check it against the catalog by name in BOTH directions.
 */
function validateSetupAllSection(groups, errors) {
  const setupAllPath = path.join(ROOT, SETUP_ALL_RELATIVE);
  let setupAll;
  try {
    setupAll = readText(setupAllPath);
  } catch (error) {
    fail(`Failed to read ${SETUP_ALL_RELATIVE}: ${error.message}`);
  }

  const start = '<!-- setup-all-provider-groups:start -->';
  const end = '<!-- setup-all-provider-groups:end -->';
  const startIndex = setupAll.indexOf(start);
  const endIndex =
    startIndex === -1 ? -1 : setupAll.indexOf(end, startIndex + start.length);
  if (startIndex === -1 || endIndex === -1) {
    errors.push(
      `${PROVIDER_SETUP_SECTION_DRIFT}: missing provider-group markers (${start} / ${end}) in ${SETUP_ALL_RELATIVE}`
    );
    return;
  }
  const section = setupAll.slice(startIndex + start.length, endIndex);

  // Documented groups, parsed in document order. Members belong to the most
  // recent heading; an indented member line before any heading is drift.
  const documented = new Map();
  const headings = [...section.matchAll(GROUP_HEADING_RE)].map((match) => ({
    group: match[1],
    index: match.index,
  }));
  for (const heading of headings) {
    if (documented.has(heading.group)) {
      errors.push(
        `${PROVIDER_SETUP_SECTION_DRIFT}: group "${heading.group}" is documented twice in ${SETUP_ALL_RELATIVE}`
      );
      continue;
    }
    documented.set(heading.group, []);
  }

  // Any top-level bullet shaped like a provider-group heading (a backtick id
  // right after "- `") but not exactly matching GROUP_HEADING_RE is drift by
  // itself. Without this check it goes unnoticed whenever the section also
  // contains one heading that matches exactly and the malformed heading has
  // no member lines under it: the group-set and member-drift checks below
  // only see the valid heading, so a second/third heading with missing or
  // malformed mutual-exclusion wording passes validation silently.
  const HEADING_SHAPED_RE = /^- `([a-z0-9-]+)`.*$/gm;
  const validHeadingStarts = new Set(headings.map((heading) => heading.index));
  for (const match of section.matchAll(HEADING_SHAPED_RE)) {
    if (!validHeadingStarts.has(match.index)) {
      errors.push(
        `${PROVIDER_SETUP_SECTION_DRIFT}: heading-shaped line \`${match[0]}\` in ${SETUP_ALL_RELATIVE} does not match the required "(mutually exclusive: exactly one enabled)" wording`
      );
    }
  }
  for (const match of section.matchAll(GROUP_MEMBER_RE)) {
    const owning = [...headings]
      .filter((heading) => heading.index < match.index)
      .pop();
    if (!owning) {
      errors.push(
        `${PROVIDER_SETUP_SECTION_DRIFT}: member line \`${match[1]}\` → \`${match[2]}\` appears before any group heading in ${SETUP_ALL_RELATIVE}`
      );
      continue;
    }
    const bucket = documented.get(owning.group);
    if (bucket) {
      bucket.push({ plugin: match[1], id: match[2] });
    }
  }

  const catalogGroupNames = [...groups.keys()].sort();
  const documentedGroupNames = [...documented.keys()].sort();
  if (catalogGroupNames.join('|') !== documentedGroupNames.join('|')) {
    errors.push(
      `${PROVIDER_SETUP_SECTION_DRIFT}: provider groups documented in ${SETUP_ALL_RELATIVE} do not match the catalog: documented=[${documentedGroupNames.join(', ')}] catalog=[${catalogGroupNames.join(', ')}]`
    );
  }

  for (const [group, members] of groups) {
    const documentedMembers = documented.get(group);
    if (!documentedMembers) {
      continue; // already reported by the group-set comparison above
    }
    const expected = members
      .map((member) => `${member.plugin}=${member.id}`)
      .sort()
      .join(', ');
    const actual = documentedMembers
      .map((member) => `${member.plugin}=${member.id}`)
      .sort()
      .join(', ');
    if (expected !== actual) {
      errors.push(
        `${PROVIDER_SETUP_SECTION_DRIFT}: group "${group}" members drift in ${SETUP_ALL_RELATIVE}: documented=[${actual}] catalog=[${expected}]`
      );
    }
  }
}

/**
 * Cross-check one shipped router file's provider table against the catalog.
 *
 * Without this, a router like `plugins/yellow-core/lib/stack-provider-state.js`
 * could keep routing to a provider the catalog no longer declares (or miss
 * one it does) and every static gate in the repo would stay green — the
 * runtime would simply never see the new provider.
 *
 * Only runs for a `{group, path}` entry whose `group` the catalog actually
 * declares — a router table configured for a group with zero catalog
 * declarations (e.g. `remote-agent` before its plugins land
 * `capabilityProvider`) is silently skipped rather than reported as
 * "router file missing", so this check never regresses for a group that
 * simply hasn't been catalog-declared yet in a given fixture or repo state.
 */
function validateOneRouterTable(entry, groups, errors) {
  const routerPath = path.join(ROOT, entry.path);
  let router;
  try {
    router = readText(routerPath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      errors.push(
        `${PROVIDER_ROUTER_TABLE_DRIFT}: expected router table ${entry.path} (for catalog group "${entry.group}") is missing from disk`
      );
      return;
    }
    fail(`Failed to read ${entry.path}: ${error.message}`);
  }

  const groupMatch = router.match(ROUTER_GROUP_RE);
  if (!groupMatch) {
    errors.push(
      `${PROVIDER_ROUTER_TABLE_DRIFT}: ${entry.path} has no parseable \`const PROVIDER_GROUP = '<group>';\` declaration`
    );
    return;
  }
  const routerGroup = groupMatch[1];

  const start = router.indexOf(ROUTER_TABLE_START);
  const end =
    start === -1
      ? -1
      : router.indexOf(ROUTER_TABLE_END, start + ROUTER_TABLE_START.length);
  if (start === -1 || end === -1) {
    errors.push(
      `${PROVIDER_ROUTER_TABLE_DRIFT}: ${entry.path} is missing the ${ROUTER_TABLE_START} / ${ROUTER_TABLE_END} markers the catalog cross-check parses`
    );
    return;
  }
  const block = router.slice(start + ROUTER_TABLE_START.length, end);
  const routerMembers = [...block.matchAll(ROUTER_ENTRY_RE)].map((match) => ({
    id: match[1],
    plugin: match[2],
  }));

  const catalogMembers = groups.get(routerGroup);
  if (!catalogMembers) {
    errors.push(
      `${PROVIDER_ROUTER_TABLE_DRIFT}: ${entry.path} routes group "${routerGroup}", which no catalog plugin declares (catalog groups: ${[...groups.keys()].join(', ') || 'none'})`
    );
    return;
  }

  const expected = catalogMembers
    .map((member) => `${member.plugin}=${member.id}`)
    .sort()
    .join(', ');
  const actual = routerMembers
    .map((member) => `${member.plugin}=${member.id}`)
    .sort()
    .join(', ');
  if (expected !== actual) {
    errors.push(
      `${PROVIDER_ROUTER_TABLE_DRIFT}: ${entry.path} provider table drifts from the catalog's "${routerGroup}" group: router=[${actual}] catalog=[${expected}]`
    );
  }
}

/** Text strictly between one `<marker>:start` / `<marker>:end` line pair, or an error string. */
function markerSlice(text, marker) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const isMarker = (line, edge) => {
    const trimmed = line.trim();
    return (
      trimmed === `<!-- ${marker}:${edge} -->` ||
      trimmed === `# ${marker}:${edge}`
    );
  };
  const starts = [];
  const ends = [];
  lines.forEach((line, index) => {
    if (isMarker(line, 'start')) starts.push(index);
    if (isMarker(line, 'end')) ends.push(index);
  });
  if (starts.length !== 1 || ends.length !== 1 || ends[0] <= starts[0]) {
    return {
      error: `expected exactly one ${marker}:start / ${marker}:end marker pair (found ${starts.length} start, ${ends.length} end)`,
    };
  }
  return { slice: lines.slice(starts[0] + 1, ends[0]).join('\n') };
}

function validateConsumerSites(groups, errors) {
  const cache = new Map();
  for (const site of CONSUMER_SITES) {
    const members = groups.get(site.group);
    if (!members) {
      continue;
    }
    if (!cache.has(site.path)) {
      try {
        cache.set(site.path, readText(path.join(ROOT, site.path)));
      } catch (error) {
        cache.set(site.path, null);
        if (error.code !== 'ENOENT') {
          fail(`Failed to read ${site.path}: ${error.message}`);
        }
      }
    }
    const text = cache.get(site.path);
    if (text === null) {
      errors.push(
        `${PROVIDER_CONSUMER_SITE_DRIFT}: consumer site ${site.path} (group "${site.group}") is missing from disk`
      );
      continue;
    }
    const result = markerSlice(text, site.marker);
    if (result.error !== undefined) {
      errors.push(
        `${PROVIDER_CONSUMER_SITE_DRIFT}: ${site.path}: ${result.error}`
      );
      continue;
    }
    for (const member of members) {
      for (const obligation of site.obligations) {
        const missing = obligation.check(result.slice, member);
        if (missing.length > 0) {
          errors.push(
            `${PROVIDER_CONSUMER_SITE_DRIFT}: provider "${member.id}" (${member.plugin}) is missing from ${obligation.describe} in ${site.path} [${site.marker}]: ${missing.join(', ')}`
          );
        }
      }
    }
  }
}

/**
 * The local agent's declaration, or null when the router declares none (or
 * is absent: validateRouterTable reports a missing router).
 */
function readLocalAgent(errors) {
  let router;
  try {
    router = readText(path.join(ROOT, LOCAL_AGENT_ROUTER));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    fail(`Failed to read ${LOCAL_AGENT_ROUTER}: ${error.message}`);
  }
  const start = router.indexOf(LOCAL_AGENT_START);
  const end = start === -1 ? -1 : router.indexOf(LOCAL_AGENT_END, start);
  if (start === -1 && router.indexOf(LOCAL_AGENT_END) === -1) return null;
  const block = start === -1 || end === -1 ? null : router.slice(start, end);
  const match = block && block.match(LOCAL_AGENT_ENTRY_RE);
  if (!match) {
    errors.push(
      `${PROVIDER_ROUTER_TABLE_DRIFT}: ${LOCAL_AGENT_ROUTER} has a ${LOCAL_AGENT_START} / ${LOCAL_AGENT_END} block without exactly one parseable \`const LOCAL_AGENT = Object.freeze({ id: '<id>', plugin: '<plugin>' });\` line`
    );
    return null;
  }
  return { id: match[1], plugin: match[2] };
}

function validateLocalAgent(groups, marketplaceNames, errors) {
  const agent = readLocalAgent(errors);
  if (agent === null) return;
  if (!marketplaceNames.has(agent.plugin)) {
    errors.push(
      `${PROVIDER_UNKNOWN_PLUGIN}: local agent "${agent.id}" names plugin "${agent.plugin}", which is not in the generated marketplace`
    );
  }
  for (const [group, members] of groups) {
    if (members.some((member) => member.plugin === agent.plugin)) {
      errors.push(
        `${PROVIDER_ROUTER_TABLE_DRIFT}: local agent ${agent.plugin} also declares capabilityProvider group "${group}"; the local agent sits outside every capability group`
      );
    }
  }
  const cache = new Map();
  for (const site of LOCAL_AGENT_SITES) {
    if (!cache.has(site.path)) {
      try {
        cache.set(site.path, readText(path.join(ROOT, site.path)));
      } catch (error) {
        if (error.code !== 'ENOENT') {
          fail(`Failed to read ${site.path}: ${error.message}`);
        }
        cache.set(site.path, null);
      }
    }
    const text = cache.get(site.path);
    if (text === null) {
      errors.push(
        `${PROVIDER_CONSUMER_SITE_DRIFT}: consumer site ${site.path} (local agent "${agent.id}") is missing from disk`
      );
      continue;
    }
    const result = markerSlice(text, site.marker);
    if (result.error !== undefined) {
      errors.push(
        `${PROVIDER_CONSUMER_SITE_DRIFT}: ${site.path}: ${result.error}`
      );
      continue;
    }
    const missing = site.check(result.slice, agent);
    if (missing.length > 0) {
      errors.push(
        `${PROVIDER_CONSUMER_SITE_DRIFT}: local agent "${agent.id}" (${agent.plugin}) is missing from ${site.describe} in ${site.path} [${site.marker}]: ${missing.join(', ')}`
      );
    }
  }
}

function validateRouterTable(groups, errors) {
  for (const entry of ROUTER_TABLES) {
    if (!groups.has(entry.group)) {
      continue;
    }
    validateOneRouterTable(entry, groups, errors);
  }
}

function main() {
  const { groups, declaringPlugins } = loadCatalogProviders();

  const marketplacePath = path.join(ROOT, '.claude-plugin', 'marketplace.json');
  let marketplaceNames = new Set();
  try {
    const marketplace = readJson(marketplacePath);
    if (!Array.isArray(marketplace.plugins)) {
      fail(`${marketplacePath} has no \`plugins\` array`);
    }
    marketplaceNames = new Set(
      marketplace.plugins.map((plugin) => plugin.name)
    );
  } catch (error) {
    fail(`Failed to read ${marketplacePath}: ${error.message}`);
  }

  const errors = [];
  validateUniqueIds(groups, errors);
  validateGroupSize(groups, errors);
  validateReferencedPlugins(groups, marketplaceNames, errors);
  validateNonEmission(groups, declaringPlugins, errors);
  validateSetupAllSection(groups, errors);
  validateRouterTable(groups, errors);
  validateConsumerSites(groups, errors);
  validateLocalAgent(groups, marketplaceNames, errors);

  if (errors.length > 0) {
    exitWithErrors(errors);
  }

  if (groups.size === 0) {
    console.log('[validate-provider-groups] OK: no capability groups declared');
    return;
  }
  const summary = [...groups]
    .map(
      ([group, members]) =>
        `${group} (${members.map((member) => member.id).join(', ')})`
    )
    .join('; ');
  const agent = readLocalAgent([]);
  console.log(
    `[validate-provider-groups] OK: ${groups.size} capability group(s) verified — ${summary}${agent ? `; local agent: ${agent.id}` : ''}`
  );
}

main();
