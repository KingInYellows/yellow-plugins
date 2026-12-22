#!/usr/bin/env node
'use strict';

/**
 * review-report-only.js — say whether the installed yellow-review can review
 * without changing the tree (`/review:pr --report-only`, added in 3.14.0).
 *
 * `/flow:work` Phase 5 runs this before it calls `/review:pr`. An older
 * version may ignore the flag and apply fixes, so the answer comes from the
 * manifest of the install that is active, never from trying the flag and
 * never from the newest directory in the plugin cache: that can be an orphan.
 *
 * Every copy that could answer the call must support the flag: a yellow-review
 * beside this plugin in a source tree, and the active install in each
 * marketplace that installed_plugins.json names.
 *
 * Prints one JSON object and exits 0:
 *   {"status": "supported" | "unsupported" | "missing" | "unknown",
 *    "versions": ["4.2.0"], "minimum": "3.14.0"}
 * `unknown` means that support can't be proved. A disabled plugin still has an
 * install record, so `supported` doesn't promise that the command exists.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const { compareVersions } = require('./run-github-stack-runtime');

const PLUGIN = 'yellow-review';
const MINIMUM = '3.14.0';

/** The version in an install's manifest, or null when it can't be trusted. */
function manifestVersion(dir) {
  try {
    const file = path.join(dir, '.claude-plugin', 'plugin.json');
    const { name, version } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return name === PLUGIN && /^\d+\.\d+\.\d+$/.test(version) ? version : null;
  } catch {
    return null;
  }
}

const realpath = (file) => {
  try {
    return fs.realpathSync(file);
  } catch {
    return path.resolve(file);
  }
};

/**
 * The record that Claude Code uses in this directory, or null when every one
 * belongs to another project. The innermost project wins, then the scope.
 */
function activeRecord(entries) {
  const scopes = ['project', 'local'];
  const cwd = realpath(process.cwd());
  let best = null;
  let bestRank = [-1, -1];
  for (const entry of entries) {
    let depth = 0;
    if (entry.projectPath) {
      const project = realpath(entry.projectPath);
      const rel = path.relative(project, cwd);
      if (rel.split(path.sep)[0] === '..' || path.isAbsolute(rel)) continue;
      depth = 1 + project.length;
    }
    const rank = [depth, scopes.indexOf(entry.scope)];
    if (
      rank[0] > bestRank[0] ||
      (rank[0] === bestRank[0] && rank[1] > bestRank[1])
    )
      [best, bestRank] = [entry, rank];
  }
  return best;
}

/** Installs of yellow-review in installed_plugins.json, one list per marketplace. */
function recordedInstalls(configDir) {
  const file = path.join(configDir, 'plugins', 'installed_plugins.json');
  if (!fs.existsSync(file)) return [];
  const { plugins } = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Object.entries(plugins)
    .filter(([key]) => key.startsWith(`${PLUGIN}@`))
    .map(([, value]) => [value].flat());
}

function check(pluginRoot, configDir) {
  const versions = [];
  const source = path.join(pluginRoot, '..', PLUGIN);
  if (fs.existsSync(source)) versions.push(manifestVersion(source));
  let recorded = 0;
  try {
    for (const entries of recordedInstalls(configDir)) {
      recorded += 1;
      const active = activeRecord(entries);
      // The recorded path is used as it is: a directory marketplace runs from
      // its source folder, not from a version in the cache.
      if (active) versions.push(manifestVersion(active.installPath));
    }
  } catch {
    versions.push(null);
  }
  const known = versions.filter(Boolean);
  let status = 'supported';
  if (!versions.length) status = recorded ? 'unknown' : 'missing';
  else if (known.some((v) => compareVersions(v, MINIMUM) < 0))
    status = 'unsupported';
  else if (known.length < versions.length) status = 'unknown';
  return { status, versions: [...new Set(known)], minimum: MINIMUM };
}

if (require.main === module) {
  const configDir =
    process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  console.log(JSON.stringify(check(path.resolve(__dirname, '..'), configDir)));
}

module.exports = { check };
