#!/usr/bin/env node
'use strict';

// Inventory for the per-plugin sweep. A hit requests editorial review.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { scanFences } = require('../../lib/markdown-fences');

const RULES = [
  ['emphasis', /\b(?:MUST(?: NOT)?|NEVER|ALWAYS|DO NOT|CRITICAL)\b/],
  ['exhortation', /\bbe (?:thorough|conservative)\b/i],
  ['delegation', /\balways (?:delegate|spawn a subagent)\b/i],
  [
    'self-check',
    /\b(?:double[- ]check|verify|recheck) your (?:own )?(?:work|answer|response)\b/i,
  ],
];

function inspect(text) {
  const lines = text.split(/\r?\n/);
  const start = lines[0] === '---' ? lines.indexOf('---', 1) + 1 : 0;
  const body = lines.slice(start);
  const fences = new Map(scanFences(body).map((f) => [f.openIndex, f]));
  const findings = [];
  let comment = false;
  for (let i = 0; i < body.length; i++) {
    const fence = fences.get(i);
    if (fence) {
      i = fence.endIndex - (fence.endReason === 'closer' ? 0 : 1);
      continue;
    }
    let prose = body[i].replace(/<!--.*?-->/g, '');
    if (comment) {
      const end = prose.indexOf('-->');
      if (end === -1) continue;
      prose = prose.slice(end + 3);
      comment = false;
    }
    if (prose.includes('<!--')) {
      prose = prose.slice(0, prose.indexOf('<!--'));
      comment = true;
    }
    if (/^\s*>/.test(prose)) continue;
    prose = prose.replace(/(`+)[^`]*?\1|"[^"]*"|“[^”]*”/g, '');
    for (const [rule, pattern] of RULES) {
      if (pattern.test(prose)) findings.push({ line: i + start + 1, rule });
    }
  }
  return findings;
}

function inventory(root) {
  const paths = execFileSync(
    'git',
    [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '-z',
      '--',
      ':(glob)plugins/*/commands/**/*.md',
      ':(glob)plugins/*/agents/**/*.md',
      ':(glob)plugins/*/skills/*/SKILL.md',
      ':(glob)plugins/*/skills/*/references/**/*.md',
      ':(glob)plugins/*/references/**/*.md',
    ],
    { cwd: root, encoding: 'utf8' }
  )
    .split('\0')
    .filter(Boolean);
  const rows = [];
  for (const file of paths) {
    if (file.startsWith('plugins/yellow-jules/')) continue;
    const absolute = path.join(root, file);
    if (!fs.lstatSync(absolute, { throwIfNoEntry: false })?.isFile()) continue;
    const findings = inspect(fs.readFileSync(absolute, 'utf8'));
    rows.push({ file, findings });
  }
  return rows;
}

if (require.main === module) {
  const result = inventory(path.resolve(__dirname, '../../..'));
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}
module.exports = { inspect };
