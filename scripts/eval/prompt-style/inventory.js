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

// Match source offsets within one rendered paragraph, heading or table cell.
// Apostrophes within words do not open or close a quoted example.
const QUOTES =
  /"[^"]*"|“[^”]*”|(?<![\p{L}\p{N}])'(?:[^']|(?<=[\p{L}\p{N}])'(?=[\p{L}\p{N}]))*'(?![\p{L}\p{N}])|‘[^’]*’/gu;

function collectCodeRanges(node, out = []) {
  if (node.type === 'code' && node.position) {
    out.push([node.position.start.offset, node.position.end.offset]);
    return out;
  }
  for (const child of node.children || []) collectCodeRanges(child, out);
  return out;
}

function maskRanges(text, ranges) {
  if (!ranges.length) return text;
  const chars = text.split('');
  for (const [start, end] of ranges) {
    for (let i = start; i < end && i < chars.length; i++) {
      if (chars[i] !== '\n') chars[i] = ' ';
    }
  }
  return chars.join('');
}

// Keep list-item container prefixes intact on fence-opener lines so trailing
// paragraphs stay inside the item instead of reading as indented code.
function maskFences(lines, fences) {
  const body = [...lines];
  for (const fence of fences) {
    const end =
      fence.endReason === 'closer' ? fence.endIndex + 1 : fence.endIndex;
    for (let i = fence.openIndex; i < end; i++) {
      const keep = i === fence.openIndex ? fence.listColumn : 0;
      const prefix = keep > 0 ? body[i].slice(0, keep) : '';
      body[i] =
        prefix + ' '.repeat(Math.max(0, body[i].length - prefix.length));
    }
  }
  return body;
}

function visibleForComments(lines, codeRanges) {
  const masked = maskRanges(lines.join('\n'), codeRanges).split('\n');
  return maskCode(masked, { fences: false });
}

function stripLineComments(line, visibleLine, comment) {
  let out = line;
  let from = 0;
  let inComment = comment;
  while (from < out.length) {
    const start = inComment ? from : visibleLine.indexOf('<!--', from);
    if (start === -1) break;
    const close = out.indexOf('-->', inComment ? start : start + 4);
    const end = close === -1 ? out.length : close + 3;
    out = out.slice(0, start) + ' '.repeat(end - start) + out.slice(end);
    inComment = close === -1;
    if (inComment) break;
    from = end;
  }
  return { line: out, comment: inComment };
}

function withoutComments(lines, codeRanges) {
  const body = [...lines];
  let visible = visibleForComments(body, codeRanges);
  let comment = false;
  for (let i = 0; i < body.length; i++) {
    // A quoted comment belongs to its blockquote; leave it for the block parser.
    if (!comment && /^\s*>/.test(body[i])) continue;
    const prevComment = comment;
    const step = stripLineComments(body[i], visible[i], comment);
    body[i] = step.line;
    comment = step.comment;
    if (step.line !== lines[i] && !comment && !prevComment) {
      visible = visibleForComments(body, codeRanges);
    }
  }
  return body;
}

function appendTextWithLines(out, value, startLine) {
  let line = startLine;
  for (const ch of value) {
    out.chars.push(ch);
    out.lines.push(line);
    if (ch === '\n') line += 1;
  }
}

const INLINE_LEAF_TEXT = { inlineCode: ' ', html: ' ', break: '\n' };

function nodeStartLine(node) {
  return node.position ? node.position.start.line : 1;
}

function leafText(node) {
  if (node.type === 'text') return node.value || '';
  if (Object.hasOwn(INLINE_LEAF_TEXT, node.type)) {
    return INLINE_LEAF_TEXT[node.type];
  }
  return null;
}

function collectInlineVisible(node, out) {
  const text = leafText(node);
  if (text !== null) {
    appendTextWithLines(out, text, nodeStartLine(node));
    return;
  }
  const children = Array.isArray(node.children) ? node.children : [];
  for (const child of children) collectInlineVisible(child, out);
}

function extractNodeProse(node) {
  const out = { chars: [], lines: [] };
  if (node.type === 'html') {
    const cleaned = (node.value || '').replace(/<!--[\s\S]*?-->/g, (m) =>
      m.replace(/[^\n]/g, ' ')
    );
    appendTextWithLines(out, cleaned, node.position.start.line);
    return { text: out.chars.join(''), lines: out.lines };
  }
  collectInlineVisible(node, out);
  return { text: out.chars.join(''), lines: out.lines };
}

function matchProseRules(prose, lines, startOffset, findings) {
  const masked = prose.replace(QUOTES, (s) => s.replace(/[^\n]/g, ' '));
  const seen = new Set();
  for (const [rule, pattern] of RULES) {
    const re = new RegExp(pattern.source, pattern.flags + 'g');
    for (const hit of masked.matchAll(re)) {
      const line = startOffset + (lines[hit.index] || 1);
      const key = `${line}/${rule}`;
      if (!seen.has(key)) findings.push({ line, rule });
      seen.add(key);
    }
  }
}

function scanTree(node, startOffset, findings) {
  if (node.type === 'blockquote' || node.type === 'code') return;
  if (['paragraph', 'heading', 'tableCell', 'html'].includes(node.type)) {
    const { text, lines } = extractNodeProse(node);
    if (text) matchProseRules(text, lines, startOffset, findings);
    return;
  }
  for (const child of node.children || []) {
    scanTree(child, startOffset, findings);
  }
}

async function inspect(text) {
  const lines = text.split(/\r?\n/);
  const delimiter = (line) => /^---[ \t]*$/.test(line);
  const start = delimiter(lines[0])
    ? lines.findIndex((line, i) => i > 0 && delimiter(line)) + 1
    : 0;
  const raw = lines.slice(start);
  const rawTree = await parsers.markdown.parse(raw.join('\n'), {});
  const uncommented = withoutComments(raw, collectCodeRanges(rawTree));
  const fences = scanFences(uncommented);
  // Preserve inline code, formatting, and HTML before block parsing.
  // The shared fence scanner supplies container boundaries for blockquote fences.
  const tree = await parsers.markdown.parse(
    maskFences(raw, fences).join('\n'),
    {}
  );
  const findings = [];
  scanTree(tree, start, findings);
  return findings.sort((a, b) => a.line - b.line);
}

function hasRealAncestors(realRoot, parts) {
  let current = realRoot;
  for (let i = 0; i < parts.length - 1; i++) {
    current = path.join(current, parts[i]);
    const stat = fs.lstatSync(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
  }
  return true;
}

function isInsideRoot(realRoot, target) {
  const resolved = fs.realpathSync(target);
  if (resolved === realRoot) return true;
  return resolved.startsWith(realRoot + path.sep);
}

function openCheckoutFile(target) {
  const flags =
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;
  if (!fs.constants.O_NOFOLLOW && !fs.lstatSync(target).isFile()) return null;
  return fs.openSync(target, flags);
}

function closeQuietly(fd) {
  if (fd !== undefined) fs.closeSync(fd);
}

function readFdChecked(realRoot, target) {
  let fd;
  try {
    fd = openCheckoutFile(target);
    if (fd === null || !fs.fstatSync(fd).isFile()) return null;
    return isInsideRoot(realRoot, target) ? fs.readFileSync(fd, 'utf8') : null;
  } finally {
    closeQuietly(fd);
  }
}

function readSource(realRoot, relFile) {
  const parts = relFile.split('/').filter(Boolean);
  if (parts.includes('.') || parts.includes('..')) return null;
  try {
    if (!hasRealAncestors(realRoot, parts)) return null;
    return readFdChecked(realRoot, path.join(realRoot, ...parts));
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) return null;
    throw error;
  }
}

async function inventory(root) {
  const realRoot = fs.realpathSync(root);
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
    { cwd: realRoot, encoding: 'utf8' }
  )
    .split('\0')
    .filter(Boolean);
  const rows = [];
  for (const file of paths) {
    if (file.startsWith('plugins/yellow-jules/')) continue;
    const source = readSource(realRoot, file);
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
