#!/usr/bin/env node
'use strict';

// Inventory for the per-plugin sweep. A hit requests editorial review.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { parsers } = require('prettier/plugins/markdown');

const { maskCode } = require('../../lib/doc-claims');
const { scanFences } = require('../../lib/markdown-fences');

const RULES = [
  ['emphasis', /\b(?:MUST(?:\s+NOT)?|NEVER|ALWAYS|DO\s+NOT|CRITICAL)\b/],
  ['exhortation', /\bbe\s+(?:thorough|conservative)\b/i],
  ['delegation', /\balways\s+(?:delegate|spawn\s+a\s+subagent)\b/i],
  [
    'self-check',
    /\b(?:double[-\s]+check|verify|recheck)\s+your\s+(?:own\s+)?(?:work|answer|response)\b/i,
  ],
];

// Keep offsets intact for the Markdown parser and the prose-only view.
function maskFences(lines, fences) {
  const body = [...lines];
  for (const fence of fences) {
    const end =
      fence.endReason === 'closer' ? fence.endIndex + 1 : fence.endIndex;
    for (let i = fence.openIndex; i < end; i++)
      body[i] = ' '.repeat(body[i].length);
  }
  return body;
}

function visibleProse(lines, fences = scanFences(lines)) {
  return maskCode(maskFences(lines, fences), { fences: false });
}

function withoutComments(lines) {
  const body = [...lines];
  let visible = visibleProse(body);
  let comment = false;
  for (let i = 0; i < body.length; i++) {
    // A quoted comment belongs to its blockquote. Leave the quote's contents
    // for the block parser, which can see where its container ends.
    if (!comment && /^\s*>/.test(body[i])) continue;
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
  return body;
}

// Match source offsets within one rendered paragraph, heading or table cell.
// Apostrophes within words do not open or close a quoted example.
const QUOTES =
  /"[^"]*"|“[^”]*”|(?<![\p{L}\p{N}])'(?:[^']|(?<=[\p{L}\p{N}])'(?=[\p{L}\p{N}]))*'(?![\p{L}\p{N}])|‘[^’]*’/gu;

async function inspect(text) {
  const lines = text.split(/\r?\n/);
  const delimiter = (line) => /^---[ \t]*$/.test(line);
  const start = delimiter(lines[0])
    ? lines.findIndex((line, i) => i > 0 && delimiter(line)) + 1
    : 0;
  const raw = lines.slice(start);
  const uncommented = withoutComments(raw);
  const fences = scanFences(uncommented);
  // Preserve inline code and HTML in input to the block parser. Blanking a
  // leading span before parsing can turn its paragraph into indented code.
  // The shared fence scanner supplies container boundaries for both views.
  const tree = await parsers.markdown.parse(
    maskFences(raw, fences).join('\n'),
    {}
  );
  const source = visibleProse(uncommented, fences).join('\n');
  const findings = [];
  function scan(node) {
    if (node.type === 'blockquote') return;
    if (['paragraph', 'heading', 'tableCell', 'html'].includes(node.type)) {
      const { start: from, end } = node.position;
      const prose = source
        .slice(from.offset, end.offset)
        .replace(QUOTES, (s) => s.replace(/[^\n]/g, ' '));
      const seen = new Set();
      for (const [rule, pattern] of RULES) {
        const matches = prose.matchAll(
          new RegExp(pattern.source, pattern.flags + 'g')
        );
        for (const hit of matches) {
          const line =
            start +
            from.line +
            prose.slice(0, hit.index).split('\n').length -
            1;
          const key = line + '/' + rule;
          if (!seen.has(key)) findings.push({ line, rule });
          seen.add(key);
        }
      }
    } else {
      for (const child of node.children || []) scan(child);
    }
  }
  scan(tree);
  return findings.sort((a, b) => a.line - b.line);
}

function readSource(file) {
  let fd;
  try {
    if (!fs.constants.O_NOFOLLOW && !fs.lstatSync(file).isFile()) return null;
    fd = fs.openSync(
      file,
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
    );
    return fs.fstatSync(fd).isFile() ? fs.readFileSync(fd, 'utf8') : null;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) return null;
    throw error;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

async function inventory(root) {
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
    const source = readSource(absolute);
    if (source === null) continue;
    const findings = await inspect(source);
    rows.push({ file, findings });
  }
  return rows;
}

if (require.main === module) {
  inventory(path.resolve(__dirname, '../../..'))
    .then((result) =>
      process.stdout.write(JSON.stringify(result, null, 2) + '\n')
    )
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
module.exports = { inspect, inventory };
