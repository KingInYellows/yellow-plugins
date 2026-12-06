#!/usr/bin/env node
'use strict';

// Inventory for the per-plugin sweep. A hit requests editorial review.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { maskCode } = require('../../lib/doc-claims');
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

// Keep offsets intact while reusing the validators' fence and code-span rules.
function visibleProse(lines) {
  const body = [...lines];
  for (const fence of scanFences(body)) {
    const end =
      fence.endReason === 'closer' ? fence.endIndex + 1 : fence.endIndex;
    for (let i = fence.openIndex; i < end; i++)
      body[i] = ' '.repeat(body[i].length);
  }
  return maskCode(body);
}

function withoutComments(lines) {
  const body = [...lines];
  let visible = visibleProse(body);
  let comment = false;
  for (let i = 0; i < body.length; i++) {
    let from = 0;
    while (from < body[i].length) {
      const start = comment ? from : visible[i].indexOf('<!--', from);
      if (start === -1) break;
      const close = body[i].indexOf('-->', comment ? start : start + 4);
      const end = close === -1 ? body[i].length : close + 3;
      body[i] =
        body[i].slice(0, start) + ' '.repeat(end - start) + body[i].slice(end);
      comment = close === -1;
      if (comment) break;
      // Markup inside this comment (e.g. an unmatched fence) cannot
      // affect the visibility of subsequent prose or HTML comments.
      visible = visibleProse(body);
      from = end;
    }
  }
  return visibleProse(body);
}

function inspect(text) {
  const lines = text.split(/\r?\n/);
  const start = lines[0] === '---' ? lines.indexOf('---', 1) + 1 : 0;
  const visible = withoutComments(lines.slice(start));
  const findings = [];
  for (let i = 0; i < visible.length; i++) {
    if (/^\s*>/.test(visible[i])) continue;
    const prose = visible[i].replace(/"[^"]*"|“[^”]*”/g, '');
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
