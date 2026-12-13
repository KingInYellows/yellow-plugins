#!/usr/bin/env node
'use strict';

// Inventory for the per-plugin sweep. A hit requests editorial review.
const { execFileSync } = require('node:child_process');
const { hash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { parsers } = require('prettier/plugins/markdown');
const { isMap, parseDocument } = require('yaml');

const { scanFences } = require('../../lib/markdown-fences');

const RULES = [
  [
    'emphasis',
    /\b(?:MUST(?:\s+NOT)?|NEVER|ALWAYS|(?:DO|[Dd]o)\s+NOT|CRITICAL)\b/,
  ],
  ['exhortation', /\bbe\s+(?:thorough|conservative)\b/i],
  ['delegation', /\balways\s+(?:delegate|spawn\s+a\s+subagent)\b/i],
  [
    'self-check',
    /\b(?:double[-\s]+check|verify|recheck)\s+your\s+(?:own\s+)?(?:work|answer|response)\b/i,
  ],
];

// Match source offsets within one rendered paragraph, heading or table cell.
// Preserve an inline code boundary until possessives like `git`'s are
// disambiguated. Its contents never participate in matching.
const QUOTES =
  /"[^"]*"|“[^”]*”|(?<![\p{L}\p{N}\uFFFC])'(?:[^']|(?<=[\p{L}\p{N}\uFFFC])'(?=[\p{L}\p{N}]))*'(?![\p{L}\p{N}])|‘(?:[^’]|(?<=[\p{L}\p{N}\uFFFC])’(?=[\p{L}\p{N}]))*’(?![\p{L}\p{N}])/gu;

function hasClosingFence({ start, end, indent }, lines, marker) {
  if (end.line <= start.line) return false;
  const continuation = indent?.at(-1) ?? 1;
  if (start.column > 1 && continuation === 1) return false;
  const closer = lines[end.line - 1].slice(continuation - 1).trim();
  return (
    closer.startsWith(marker) && [...closer].every((ch) => ch === marker[0])
  );
}

// The Markdown parser handles examples, including indentation and tabs. It
// permits a lazy continuation even inside an unclosed list or quote fence.
// Repair only those container boundaries, preserving all other block syntax.
function markFences(node, lines, scan, quoteDepth = 0) {
  if (node.type === 'code') {
    const { start, end } = node.position;
    const opener = lines[start.line - 1].slice(start.column - 1);
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(opener)?.[1];
    if (marker) {
      // A literal greater-than sign inside a list fence is code. Scanning
      // it as a blockquote can split an already closed parser node.
      if (hasClosingFence(node.position, lines, marker)) return;
      scan[start.line - 1] = lines[start.line - 1];
      for (let i = start.line; i < end.line; i++) {
        // Only the surrounding blockquotes own a prefix. A further '>'
        // is code, and its leading spaces still count toward list indent.
        let depth = 0;
        scan[i] = lines[i].replace(/>/g, () =>
          depth++ < quoteDepth ? '>' : 'x'
        );
      }
    }
  }
  const childDepth = node.type === 'blockquote' ? quoteDepth + 1 : quoteDepth;
  for (const child of node.children || [])
    markFences(child, lines, scan, childDepth);
}

async function parseBody(lines) {
  const tree = await parsers.markdown.parse(lines.join('\n'), {});
  // Keep list prefixes, but don't let literals in HTML comments or indented
  // examples look like an open fence to the line scanner.
  const scan = lines.map((line) => line.replace(/[`~]/g, 'x'));
  markFences(tree, lines, scan);
  const fences = scanFences(scan).filter(
    (fence) => fence.endReason === 'container'
  );
  if (fences.length === 0) return tree;
  const body = [...lines];
  for (const { openIndex, endIndex, listColumn } of fences) {
    body[openIndex] = body[openIndex].slice(0, listColumn);
    body.fill('', openIndex + 1, endIndex);
  }
  return parsers.markdown.parse(body.join('\n'), {});
}

function frontmatterLength(lines) {
  const delimiter = (line) => /^---[ \t]*$/.test(line);
  if (!delimiter(lines[0])) return 0;
  const end = lines.findIndex((line, i) => i > 0 && delimiter(line));
  if (end === -1) return 0;
  const doc = parseDocument(lines.slice(1, end).join('\n'));
  // A reference can begin with thematic rules around a colon-led sentence.
  // Valid YAML alone does not identify a prompt's metadata.
  if (doc.errors.length || !isMap(doc.contents)) return 0;
  return doc.contents.has('name') || doc.contents.has('description')
    ? end + 1
    : 0;
}

function appendTextWithLines(out, value, startLine) {
  let line = startLine;
  // RegExp match indices count UTF-16 code units, including surrogate pairs.
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    out.chars.push(ch);
    out.lines.push(line);
    if (ch === '\n') line += 1;
  }
}

const INLINE_LEAF_TEXT = { inlineCode: '\uFFFC', break: '\n' };

// Markdown can return <pre> as one HTML block, but <code> inside a
// paragraph as separate opening and closing nodes with normal text inside.
// Match pairs after joining those nodes. Preserve UTF-16 and line offsets.
// Consume whole tags so a quoted attribute can contain '>' or a tag name.
const HTML_TAG =
  /<(\/?)([a-z][a-z0-9:-]*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
const LITERAL_ELEMENTS = new Set(['pre', 'code', 'kbd', 'samp']);

function maskExample(value) {
  return value.replace(/[^\n]/g, ' ');
}

function literalRanges(text) {
  const stack = [];
  const ranges = [];
  for (const match of text.matchAll(HTML_TAG)) {
    const name = match[2].toLowerCase();
    if (!LITERAL_ELEMENTS.has(name)) continue;
    if (!match[1]) {
      stack.push({ name, start: match.index, previous: ranges.length });
    } else if (stack.at(-1)?.name === name) {
      const open = stack.pop();
      // A matched outer pair supersedes its children. An unclosed tag
      // never hides subsequent prose or invalidates earlier pairs.
      ranges.length = open.previous;
      ranges.push([open.start, match.index + match[0].length]);
    }
  }
  return ranges;
}

function maskHtmlExamples(prose) {
  const text = prose.replace(/<!--[\s\S]*?-->/g, maskExample);
  let start = 0;
  let masked = '';
  for (const [from, to] of literalRanges(text)) {
    masked += text.slice(start, from) + maskExample(text.slice(from, to));
    start = to;
  }
  // Only visible prose in non-literal elements contributes findings.
  return (masked + text.slice(start)).replace(HTML_TAG, maskExample);
}

function nodeStartLine(node) {
  return node.position ? node.position.start.line : 1;
}

function leafText(node) {
  if (node.type === 'text') return node.value || '';
  if (node.type === 'html') {
    const value = node.value || '';
    return /^<\/?(?:pre|code|kbd|samp)(?:\s|>)/i.test(value) ? value : ' ';
  }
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
    appendTextWithLines(out, node.value || '', node.position.start.line);
    return { text: out.chars.join(''), lines: out.lines };
  }
  collectInlineVisible(node, out);
  return { text: out.chars.join(''), lines: out.lines };
}

function matchProseRules(prose, lines, startOffset, findings) {
  const masked = maskHtmlExamples(prose)
    .replace(QUOTES, maskExample)
    .replaceAll('\uFFFC', ' ');
  for (const [rule, pattern] of RULES) {
    const re = new RegExp(pattern.source, pattern.flags + 'g');
    for (const hit of masked.matchAll(re)) {
      const line = startOffset + (lines[hit.index] || 1);
      const key = `${line}/${rule}`;
      findings.set(key, { line, rule });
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
  const start = frontmatterLength(lines);
  const raw = lines.slice(start);
  // Prettier otherwise reinterprets two ordinary rules as frontmatter.
  if (/^---[ \t]*$/.test(raw[0])) raw[0] = '***';
  const tree = await parseBody(raw);
  const findings = new Map();
  scanTree(tree, start, findings);
  return [...findings.values()].sort((a, b) => a.line - b.line);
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

function readFdChecked(realRoot, target) {
  // Reject special files before opening, including on hosts without O_NOFOLLOW.
  if (!fs.lstatSync(target).isFile() || !isInsideRoot(realRoot, target)) {
    return null;
  }
  const flags =
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;
  const fd = fs.openSync(target, flags);
  try {
    if (!fs.fstatSync(fd).isFile()) return null;
    return isInsideRoot(realRoot, target) ? fs.readFileSync(fd) : null;
  } finally {
    fs.closeSync(fd);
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

function reportSkipped(file) {
  console.warn(
    'Skipped unavailable or non-regular source:',
    JSON.stringify(file)
  );
}

async function inventory(
  root,
  onSkip = reportSkipped,
  { fingerprint = false } = {}
) {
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
      ':(glob)plugins/*/skills/*/**/*.md',
      ':(glob)plugins/*/references/**/*.md',
    ],
    { cwd: realRoot, encoding: 'utf8' }
  )
    .split('\0')
    .filter(Boolean);
  const deleted = new Set(
    execFileSync('git', ['ls-files', '--deleted', '-z', '--', 'plugins'], {
      cwd: realRoot,
      encoding: 'utf8',
    }).split('\0')
  );
  const rows = [];
  // Git lists the same path for each unmerged index stage.
  for (const file of new Set(paths)) {
    if (file.startsWith('plugins/yellow-jules/')) continue;
    if (deleted.has(file)) {
      // Git also reports deletions below a replaced or linked directory.
      try {
        if (!hasRealAncestors(realRoot, file.split('/'))) onSkip(file);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      continue;
    }
    const source = readSource(realRoot, file);
    if (source === null) {
      onSkip(file);
      continue;
    }
    const text = source.toString('utf8');
    const findings = await inspect(text);
    const row = { file, findings };
    // Lint exceptions bind to the bytes we just parsed, without a second read.
    if (fingerprint) {
      row.sha256 = hash('sha256', source);
      const lines = text.split(/\r?\n/);
      for (const hit of findings) {
        hit.lineSha256 = hash('sha256', lines[hit.line - 1]);
      }
    }
    rows.push(row);
  }
  return rows;
}

async function main(root) {
  let skipped = false;
  const result = await inventory(root, (file) => {
    skipped = true;
    reportSkipped(file);
  });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return skipped ? 1 : 0;
}

if (require.main === module) {
  main(path.resolve(__dirname, '../../..'))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
module.exports = { inspect, inventory, main, readSource };
