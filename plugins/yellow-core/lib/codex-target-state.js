#!/usr/bin/env node
'use strict';

/**
 * codex-target-state.js — say whether the files are still the ones Codex read.
 *
 * Usage: node codex-target-state.js <token>
 *
 * `/flow:work` runs this right before it applies a `codex-executor` proposal.
 * <token> is the report's `Target state`. It is compared with a fresh one from
 * yellow-codex's own `scripts/codex-propose.sh state`: the copy beside this
 * plugin in a source tree, else the active install in the same marketplace.
 * The path is never taken from the report, which is agent output.
 *
 * Prints one line and exits 0: `target unchanged`, `target changed`, or
 * `target unreadable: <reason>`. Only the first one allows an edit.
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const { activeVersion } = require('./run-github-stack-runtime');

const PLUGIN = 'yellow-codex';
const TOKEN = /^(unborn|[0-9a-f]{40,64})(:[0-9a-f]{40,64}){1,2}$/;

function locateScript(pluginRoot) {
  const cache = path.join(pluginRoot, '..', '..', PLUGIN);
  const active = activeVersion(cache, PLUGIN);
  return [
    path.join(pluginRoot, '..', PLUGIN),
    active && path.join(cache, active),
  ]
    .filter(Boolean)
    .map((dir) => path.join(dir, 'scripts', 'codex-propose.sh'))
    .find((file) => fs.existsSync(file));
}

function check(pluginRoot, token) {
  const unreadable = (reason) => `target unreadable: ${reason}`;
  if (!TOKEN.test(token || ''))
    return unreadable('the report has no valid target state.');
  const script = locateScript(pluginRoot);
  if (!script)
    return unreadable(`no active ${PLUGIN} install has codex-propose.sh.`);
  const run = spawnSync('bash', [script, 'state'], { encoding: 'utf8' });
  const current = (run.stdout || '').trim();
  if (run.status !== 0 || !TOKEN.test(current)) {
    const [line] = (run.stderr || '').trim().split('\n');
    return unreadable(line || 'codex-propose.sh state failed.');
  }
  return current === token ? 'target unchanged' : 'target changed';
}

if (require.main === module)
  console.log(check(path.resolve(__dirname, '..'), process.argv[2]));

module.exports = { check };
