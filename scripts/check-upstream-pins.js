#!/usr/bin/env node
/**
 * check-upstream-pins.js
 *
 * Scans for pinned external npm packages in three places — plugin.json
 * mcpServers args (npx -y <pkg>@<version>), plugins/<name>/package.json exact
 * deps, and plugins/<name>/scripts/*.sh wrapper scripts (npx -y <pkg>@<version>) —
 * and compares each pin against the `latest` tag on the npm registry. Prints a
 * drift report; exits 0 if no drift exceeds the threshold, exits 1 otherwise.
 *
 * Usage:
 *   node scripts/check-upstream-pins.js                   # advisory (all drift reported, exit 0 unless --strict)
 *   node scripts/check-upstream-pins.js --strict          # exit 1 on any drift
 *   node scripts/check-upstream-pins.js --threshold 1000  # exit 1 only when weighted drift score >= 1000
 *   node scripts/check-upstream-pins.js --verbose         # print npm error messages on lookup failure
 *
 * --threshold N is compared against the WEIGHTED drift score from
 * driftScore() below: major * 1000000 + minor * 1000 + patch. So a single
 * minor-version bump scores 1000, a single major-version bump scores
 * 1000000, and a 5-patch bump scores 5. Pick the threshold accordingly.
 *
 * The git-SHA-pinned entries (uvx --from git+...@<sha>) are listed but not
 * drift-checked, since resolving latest for a git repo requires extra API
 * calls and is out of scope for a quick check.
 */

'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Allowlist for npm package names: scope + name chars per npm-name-validator,
// length capped at the registry's documented 214-char limit. The /i flag was
// dropped intentionally — npm registry rejects uppercase package names, so
// the regex must match registry reality. With /i, an uppercase pin would
// silently fall through to getNpmLatest and surface as "npm lookup failed"
// instead of being correctly identified as invalid input.
const NPM_NAME_OK = /^(?:@[a-z0-9][a-z0-9._~-]{0,213}\/)?[a-z0-9][a-z0-9._~-]{0,213}$/;

const ROOT = process.env.CHECK_UPSTREAM_PINS_ROOT
  ? path.resolve(process.env.CHECK_UPSTREAM_PINS_ROOT)
  : path.resolve(__dirname, '..');
const PLUGINS_DIR = path.join(ROOT, 'plugins');

function parseArgs(argv) {
  const args = { strict: false, threshold: null, verbose: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--strict') args.strict = true;
    else if (a === '--verbose') args.verbose = true;
    else if (a === '--threshold') {
      // Validate the next arg exists, is not a flag, and parses to a finite
      // number. Without this guard, `--threshold` as the final argv entry
      // silently set `threshold = NaN`, and `maxDrift >= NaN` is always
      // false — the threshold flag became a no-op instead of an error.
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        console.error('check-upstream-pins: --threshold requires a numeric argument');
        process.exit(1);
      }
      const v = parseInt(next, 10);
      if (Number.isNaN(v)) {
        console.error(`check-upstream-pins: --threshold must be numeric (got "${next}")`);
        process.exit(1);
      }
      args.threshold = v;
      i++;
    }
  }
  return args;
}

function listPlugins() {
  return fs
    .readdirSync(PLUGINS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^[a-zA-Z0-9_-]+$/.test(d.name))
    .map((d) => d.name);
}

// Extract pinned npm packages from an args array like ["-y", "@scope/pkg@1.2.3"].
function extractNpmPins(args) {
  const pins = [];
  if (!Array.isArray(args)) return pins;
  for (const arg of args) {
    if (typeof arg !== 'string') continue;
    // Match @scope/pkg@1.2.3 or pkg@1.2.3 at start of arg (not tools= arg)
    const m = arg.match(/^(@?[a-z0-9][a-z0-9._~/-]+)@(\d+\.\d+\.\d+[A-Za-z0-9.+-]*)$/);
    if (m) pins.push({ name: m[1], version: m[2] });
  }
  return pins;
}

// Extract git-SHA pins from uvx --from git+https://...@<sha>.
function extractGitPins(args) {
  const pins = [];
  if (!Array.isArray(args)) return pins;
  for (const arg of args) {
    if (typeof arg !== 'string') continue;
    const m = arg.match(/^git\+([^@]+)@([0-9a-f]{7,40})$/);
    if (m) pins.push({ url: m[1], sha: m[2] });
  }
  return pins;
}

// Extract pinned npm packages from a shell wrapper's `npx -y <pkg>@<version>`
// invocation. Several plugins (e.g. yellow-research) launch their MCP server via
// a scripts/*.sh wrapper named in the mcpServers `command` field, so the pin lives in
// shell source rather than in mcpServers.args or package.json. Conservative: only
// matches an npx invocation carrying an explicit pkg@semver, so it will not pick
// up unrelated @-strings. Optional surrounding quotes are handled.
//
// The match is line-anchored (`m` flag) and skips lines whose first non-space
// char is `#` (commented-out invocations would otherwise report false drift),
// and the span between `npx` and the package excludes shell command separators
// (`;`, `&`, `|`) so a chained command like `npx tool && node x @a/b@1.2.3` does
// not mis-attribute the second command's pin to npx.
function extractNpmPinsFromShell(content) {
  const pins = [];
  if (typeof content !== 'string') return pins;
  const re = /^(?!\s*#)[^\n]*?\bnpx\b[^;\n&|]*?["']?(@?[a-z0-9][a-z0-9._~/-]+)@(\d+\.\d+\.\d+[A-Za-z0-9.+-]*)["']?/gm;
  let m;
  while ((m = re.exec(content)) !== null) {
    pins.push({ name: m[1], version: m[2] });
  }
  return pins;
}

function walkMcpServers(pluginJson, fn) {
  const servers = pluginJson?.mcpServers;
  if (!servers || typeof servers !== 'object') return;
  for (const [name, server] of Object.entries(servers)) {
    fn(name, server);
  }
}

function getNpmLatest(pkg, verbose = false) {
  // Reject names that do not match the npm allowlist — prevents the name
  // becoming a shell-injection vector if a plugin.json or package.json is
  // ever crafted maliciously. execFileSync below avoids shell parsing, but
  // belt-and-suspenders is cheap here.
  if (typeof pkg !== 'string' || !NPM_NAME_OK.test(pkg)) return null;
  try {
    // Capture stderr (third slot 'pipe', not 'ignore') so a failing lookup's
    // error text reaches the catch below. `--silent` is deliberately omitted:
    // it suppresses npm's E404/network error output entirely (verified
    // against npm 11 — silent yields empty stderr), which would defeat the
    // --verbose failure-surfacing. `npm view <pkg> version` prints only the
    // version to stdout regardless of loglevel, so the success path stays
    // clean.
    const out = execFileSync('npm', ['view', pkg, 'version'], {
      encoding: 'utf8',
      timeout: 10000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    return out || null;
  } catch (e) {
    // Under --verbose, surface the underlying failure (network error,
    // npm-not-installed, registry 404) so CI logs explain why "npm lookup
    // failed" appeared. Prefer e.stderr (the real npm error, e.g. "code
    // E404") over the generic "Command failed" carried in e.message. Without
    // --verbose, stay quiet to match the historical caller expectation that
    // null means "no drift info".
    if (verbose) {
      const msg =
        e && e.stderr
          ? String(e.stderr).trim()
          : e && e.message
            ? e.message
            : String(e);
      console.error(`check-upstream-pins: npm view "${pkg}" failed: ${msg}`);
    }
    return null;
  }
}

// Lexicographic semver drift score: compares major, minor, patch independently.
// Returns positive when latest is newer, negative when pinned is ahead, 0 when equal.
// Each component is weighted separately so large patch numbers (e.g. 165) do not
// overflow into the minor component weight.
function driftScore(pinned, latest) {
  const parse = (v) => v.split('.').map((s) => parseInt(s, 10) || 0);
  const [pM, pm, pp] = parse(pinned);
  const [lM, lm, lp] = parse(latest);
  if (lM !== pM) return (lM - pM) * 1000000;
  if (lm !== pm) return (lm - pm) * 1000;
  return lp - pp;
}

function main() {
  const args = parseArgs(process.argv);
  const plugins = listPlugins();
  const report = { npm: [], git: [] };

  for (const plugin of plugins) {
    const manifestPath = path.join(PLUGINS_DIR, plugin, '.claude-plugin', 'plugin.json');
    if (!fs.existsSync(manifestPath)) continue;

    let json;
    try {
      json = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (e) {
      console.error(`[check-upstream-pins] SKIP: cannot parse ${manifestPath}: ${e.message}`);
      continue;
    }

    walkMcpServers(json, (serverName, server) => {
      const npmPins = extractNpmPins(server.args);
      const gitPins = extractGitPins(server.args);
      for (const p of npmPins) {
        report.npm.push({ plugin, serverName, ...p });
      }
      for (const p of gitPins) {
        report.git.push({ plugin, serverName, ...p });
      }
    });

    // Also scan plugins/<name>/package.json dependencies — the wrapper-based
    // install pattern (yellow-morph 1.1.0+) pins versions here instead of in
    // mcpServers.args. Only consider exact pins (no ^ or ~), mirroring the
    // "pin exact" policy.
    const pkgPath = path.join(PLUGINS_DIR, plugin, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        for (const [name, rawVersion] of Object.entries(deps)) {
          if (typeof rawVersion !== 'string') continue;
          // Skip ^X.Y.Z / ~X.Y.Z / workspace: / file: / git+ — we want exact only
          if (!/^\d+\.\d+\.\d+[A-Za-z0-9.+-]*$/.test(rawVersion)) continue;
          if (!NPM_NAME_OK.test(name)) continue;
          report.npm.push({ plugin, serverName: '(package.json)', name, version: rawVersion });
        }
      } catch {
        // Tolerate unparseable package.json — surface as a skipped note.
        console.error(`[check-upstream-pins] NOTE: cannot parse ${pkgPath}`);
      }
    }

    // Also scan plugins/<name>/scripts/*.sh wrapper scripts. Some plugins launch
    // their MCP server through a shell wrapper (mcpServers `command` points at
    // scripts/<name>.sh), so the `npx -y <pkg>@<version>` pin is in shell source,
    // not in mcpServers.args or package.json.
    const wrapperDir = path.join(PLUGINS_DIR, plugin, 'scripts');
    if (fs.existsSync(wrapperDir)) {
      let shFiles = [];
      try {
        shFiles = fs.readdirSync(wrapperDir).filter((f) => f.endsWith('.sh'));
      } catch {
        shFiles = [];
      }
      for (const file of shFiles) {
        let content;
        try {
          content = fs.readFileSync(path.join(wrapperDir, file), 'utf8');
        } catch {
          continue;
        }
        for (const p of extractNpmPinsFromShell(content)) {
          if (!NPM_NAME_OK.test(p.name)) continue;
          report.npm.push({ plugin, serverName: `scripts/${file}`, ...p });
        }
      }
    }
  }

  console.log('=== Upstream pin drift report ===\n');

  let driftCount = 0;
  let maxDrift = 0;
  console.log('-- npm pins --');
  for (const pin of report.npm) {
    const latest = getNpmLatest(pin.name, args.verbose);
    if (!latest) {
      console.log(`  ${pin.plugin} / ${pin.serverName} :: ${pin.name}@${pin.version} -> (npm lookup failed)`);
      continue;
    }
    const drift = driftScore(pin.version, latest);
    const marker = drift > 0 ? 'DRIFT' : 'current';
    console.log(`  ${pin.plugin} / ${pin.serverName} :: ${pin.name}@${pin.version} -> latest ${latest} [${marker}${drift ? ` +${drift}` : ''}]`);
    if (drift > 0) {
      driftCount++;
      if (drift > maxDrift) maxDrift = drift;
    }
  }

  if (report.git.length) {
    console.log('\n-- git SHA pins (not drift-checked) --');
    for (const pin of report.git) {
      console.log(`  ${pin.plugin} / ${pin.serverName} :: ${pin.url}@${pin.sha}`);
    }
  }

  console.log(`\nTotal npm pins: ${report.npm.length}, drift entries: ${driftCount}, max drift score: ${maxDrift}`);

  let exitCode = 0;
  if (args.strict && driftCount > 0) exitCode = 1;
  else if (args.threshold !== null && maxDrift >= args.threshold) exitCode = 1;

  process.exit(exitCode);
}

main();
