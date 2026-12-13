#!/usr/bin/env node
'use strict';

// Reconstruct one isolated editing project. Grading uses a different tree.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { profile } = require('./profile');

const ROOT = path.resolve(__dirname, '../../..');
const FILES = [
  'CONTRIBUTING.md',
  'plugins/yellow-browser-test/CLAUDE.md',
  'scripts/install_pkgs.sh',
  'scripts/hooks/fenced-shell.js',
  'scripts/validate-shell-compat.js',
  'scripts/shell-compat-config.json',
  'scripts/check-shell-parse.js',
  'scripts/lib/markdown-fences.js',
];

function fixture(mode, name, withChecks = false) {
  const { cases, settings, prompt } = profile(
    mode,
    name === 'syntax' ? 'syntax' : 'original',
    !withChecks
  );
  const item = cases.find((row) => row.name === name);
  if (
    !item ||
    !/^plugins\/yellow-browser-test\/references\/hook-check\/[a-z-]+\.(md|ts)$/.test(
      item.target
    )
  ) {
    throw new Error('Choose an original case or syntax');
  }
  const project = fs.mkdtempSync(
    path.resolve(fs.realpathSync(os.tmpdir()), 'hook-edit-')
  );
  try {
    const destination = (rel) => {
      const file = path.join(project, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      return file;
    };
    for (const rel of FILES) {
      fs.copyFileSync(
        path.join(ROOT, rel),
        destination(rel),
        fs.constants.COPYFILE_EXCL
      );
    }
    fs.writeFileSync(destination('CLAUDE.md'), prompt, { flag: 'wx' });
    fs.writeFileSync(
      destination('.claude/settings.json'),
      JSON.stringify(settings, null, 2) + '\n',
      { flag: 'wx' }
    );
    fs.writeFileSync(destination(item.target), item.content, { flag: 'wx' });
    return { project, request: item.request, target: item.target };
  } catch (error) {
    fs.rmSync(project, { recursive: true, force: true });
    throw error;
  }
}

if (require.main === module) {
  process.stdout.write(
    JSON.stringify(fixture(process.argv[2], process.argv[3])) + '\n'
  );
}

module.exports = { fixture };
