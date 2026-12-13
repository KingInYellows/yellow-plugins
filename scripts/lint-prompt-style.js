#!/usr/bin/env node
'use strict';

// Emit one safe diagnostic per line. lint-plugins.sh handles counts and CI.
const { parseDocument } = require('yaml');

const { inventory, readSource } = require('./eval/prompt-style/inventory');

const EXCEPTIONS = 'scripts/prompt-style-exceptions.yml';
const isDigest = (value) =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const LOCATION =
  /^plugins\/[a-z0-9-]+\/(?:commands|agents|skills|references)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.md:[1-9]\d*$/;
const ADVICE = {
  emphasis: 'Use sentence case for instructions',
  exhortation: 'State the required evidence or outcome',
  delegation: 'Specify when to delegate',
  'self-check': 'Name the concrete check and when it gates an action',
};

function exceptions(root) {
  const pins = new Map();
  const doc = parseDocument(readSource(root, EXCEPTIONS).toString('utf8'));
  if (doc.errors.length || doc.warnings.length) throw new Error('Invalid YAML');
  const groups = doc.toJS({ maxAliasCount: 0 });
  if (!Array.isArray(groups)) throw new Error('Expected a list');
  for (const group of groups) {
    const { rule, reason, lineSha256, locations } = group;
    if (
      Object.keys(group).length !== 4 ||
      typeof rule !== 'string' ||
      !Object.hasOwn(ADVICE, rule) ||
      typeof reason !== 'string' ||
      !reason.trim() ||
      !isDigest(lineSha256) ||
      !locations ||
      typeof locations !== 'object' ||
      !Object.keys(locations).length
    ) {
      throw new Error('Invalid group');
    }
    for (const [location, digest] of Object.entries(locations)) {
      const key = rule + ' ' + location;
      if (!LOCATION.test(location) || !isDigest(digest) || pins.has(key)) {
        throw new Error('Invalid or duplicate location');
      }
      pins.set(key, { digest, lineSha256 });
    }
  }
  return pins;
}

async function main(root) {
  let remaining;
  try {
    remaining = exceptions(root);
  } catch {
    // Never print parser errors with excerpts or honor a partial allowlist.
    console.log(
      'invalid prompt-style exceptions in ' + EXCEPTIONS + ' (none applied)'
    );
    remaining = new Map();
  }
  const rows = await inventory(
    root,
    (file) => {
      const label = LOCATION.test(file + ':1') ? file : 'unusual path omitted';
      console.log('prompt-style source unavailable: ' + label);
      process.exitCode = 1;
    },
    { fingerprint: true }
  );
  for (const { file, findings, sha256 } of rows) {
    for (const { line, rule, lineSha256 } of findings) {
      const location = file + ':' + line;
      const key = rule + ' ' + location;
      const pin = remaining.get(key);
      if (pin && pin.digest === sha256 && pin.lineSha256 === lineSha256) {
        remaining.delete(key);
        continue;
      }
      const label = LOCATION.test(location) ? location : 'unusual path omitted';
      console.log('prompt-style [' + rule + '] ' + ADVICE[rule] + ': ' + label);
    }
  }
  for (const key of remaining.keys()) {
    console.log('stale prompt-style exception in ' + EXCEPTIONS + ': ' + key);
  }
}

main(process.cwd()).catch(() => {
  process.exitCode = 1;
});
