#!/usr/bin/env node
'use strict';

// Operator check for an already settled choice. Never infer the intended
// branch, trunk, tip or Linear line from the checkout being checked.
const { spawnSync } = require('child_process');

const { validatePlanPath } = require('./flow-work-resume');
const {
  blank,
  crossesBlock,
  hiddenByExample,
} = require('./flow-work-submit-markdown');

const LIMIT = 1024 * 1024;
const USAGE = { status: 'ERROR', reason: 'usage' };
const stop = (reason) => ({ status: 'STOP', reason });

// Check full refs with Git too. In particular, never expand a shorthand
// like @{-1} as the identity of the branch the operator approved.
function literalBranch(name) {
  return Boolean(name) && !/^(?:-|refs\/|HEAD$|@$)|\s/.test(name);
}

function parseLinearLine([branch, mode, ...ids]) {
  if (!literalBranch(branch)) return null;
  if (mode === 'none' && ids.length === 0) return { branch, line: null };
  if (ids.length !== 1 || !/^[A-Z]{2,7}-[0-9]{1,6}$/.test(ids[0])) return null;
  if (mode === 'part-of') return { branch, line: `Part of ${ids[0]}` };
  if (mode === 'closes') return { branch, line: `Closes ${ids[0]}` };
  return null;
}

// Only two forms can be approved. Reject other link, relation or suppression
// directives next to an issue key, even in wrapped prose or a trailer.
// https://linear.app/docs/github#magic-words
const linkWords = [
  'close|closes|closed|closing|fix|fixes|fixed|fixing',
  'resolve|resolves|resolved|resolving|complete|completes|completed|completing',
  'implement|implements|implemented|implementing|linear issue',
  'ref|refs|references|part of|contributes to|toward|towards',
  'related to|relates to|ignore|skip',
]
  .join('|')
  .replaceAll(' ', '\\s+');
const verb = `\\b(?:${linkWords})`;
const issue = /[a-z][a-z0-9_]*-(?:\d|NEW\b)/.source;
const issueUrl = /https?:\/\/linear\.app\/[^/\s]+\/issue\//.source + issue;
const DIRECTIVE = new RegExp(
  verb + /[\s:][\s:[(]*/.source + `(?:${issue}|${issueUrl})`,
  'i'
);
const TARGET = new RegExp(issueUrl, 'i');
// Escape sequences contribute to a reference ID. Use the same label
// grammar on both sides, including a literal escaped bracket.
const LABEL = /\[((?:\\[^\r\n]|[^[\]\\])+)\]/.source;
const DEFINITION = new RegExp(
  /^[ \t]*(?:(?:[+-]|\d{1,9}[.)])[ \t]+)*/.source +
    LABEL +
    /:[ \t]*(?:\n[ \t]*)?/.source +
    issueUrl,
  'gim'
);
const REFERENCE = new RegExp(verb + /[\s:][\s:(]*\[/.source, 'gi');

// A full reference can have nested brackets in its link text. Pair them
// once so repeated linking words never rescan the same long suffix.
function bracketPairs(text) {
  const ends = new Map();
  const stack = [];
  for (const token of text.matchAll(/\\.|[[\]]/g)) {
    if (token[0] === '[') stack.push(token.index);
    else if (token[0] === ']' && stack.length)
      ends.set(stack.pop(), token.index);
  }
  return ends;
}

function referenceLabel(text, ends, open) {
  const end = ends.get(open);
  if (end === undefined || text[end + 1] === '(') return '';
  // Only a valid explicit label overrides the displayed text. A blank
  // label, nested bracket or paragraph break leaves a possible shortcut.
  const label = new RegExp(LABEL, 'y');
  label.lastIndex = end + 1;
  const explicit = label.exec(text)?.[1];
  if (explicit && /[^ \t\n]/.test(explicit) && !/\n[ \t]*\n/.test(explicit))
    return explicit;
  label.lastIndex = open;
  return label.exec(text)?.[1] || '';
}

// Look up the label instead of expanding a repeated reference into its URL.
function referencesIssue(text) {
  const labels = new Set();
  // Fold both forms of sharp S together with SS and normalize wrapped labels.
  const normalize = (s) =>
    s.trim().toLowerCase().toUpperCase().replace(/\s+/g, ' ');
  for (const [, label] of text.matchAll(DEFINITION))
    labels.add(normalize(label));
  if (!labels.size) return false;
  const ends = bracketPairs(text);
  for (const intro of text.matchAll(REFERENCE)) {
    const open = intro.index + intro[0].length - 1;
    if (labels.has(normalize(referenceLabel(text, ends, open)))) return true;
  }
  return false;
}

const INTRO = new RegExp(verb + /[\s:]/.source, 'i');

function targetsIssue(text) {
  if (DIRECTIVE.test(text) || referencesIssue(text)) return true;
  // An inline link label can itself contain balanced brackets. Refuse a
  // Linear URL after a linking word in that paragraph, regardless of label.
  return (
    TARGET.test(text) &&
    text.split(/\n[ \t]*\n/).some((paragraph) => {
      const start = paragraph.search(INTRO);
      return start >= 0 && TARGET.test(paragraph.slice(start));
    })
  );
}

function stripTags(text, space) {
  return text.replace(
    /<\/?[a-z][a-z0-9-]*(?:\s(?:[^<>"']|"[^"<]*"|'[^'<]*')*)?\/?>/gi,
    (tag) => {
      const target = tag.match(TARGET);
      return target ? ' ' + target[0] + ' ' : space;
    }
  );
}

// Only a complete inline link overrides a shortcut reference. Inspect the
// original text before stripping markup that may be part of the destination.
function bareDestination(text, start) {
  const token = /\\[()\\]|[^\p{Cc} ()\\]+|[()\\]/uy;
  token.lastIndex = start;
  let depth = 0;
  let part;
  while ((part = token.exec(text))) {
    if (part[0] === ')' && !depth) return start;
    if (part[0] === ')') depth--;
    if (part[0] === '(' && ++depth > 32) return -1;
    start = token.lastIndex;
  }
  return depth ? -1 : start;
}

function inlineLink(text, start) {
  const space = /[ \t]*\n?[ \t]*/y;
  space.lastIndex = start;
  space.test(text);
  let end = space.lastIndex;
  if (text[end] === '<') {
    const angle = /<(?:[^<>\\\n]|\\[^\n])*>/y;
    angle.lastIndex = end;
    if (!angle.test(text)) return false;
    end = angle.lastIndex;
  } else end = bareDestination(text, end);
  if (end < 0) return false;
  // A title needs whitespace after the destination and a matching closer.
  const close =
    /(?:[ \t\n]+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?[ \t\n]*\)/sy;
  close.lastIndex = end;
  return close.test(text) && !crossesBlock(text, start, close.lastIndex);
}

// A block can end a paragraph in the middle of a title or label. Check
// before stripping '>', '*' and tags that can mark the start of that block.
function preserveShortcuts(text) {
  const label = new RegExp(LABEL, 'y');
  return text.replace(/\](?=[[(])/g, (mark, at) => {
    if (text[at + 1] === '(') return inlineLink(text, at + 2) ? mark : '] ';
    label.lastIndex = at + 1;
    return label.test(text) && crossesBlock(text, at + 1, label.lastIndex)
      ? '] '
      : mark;
  });
}

function hasDirective(text) {
  if (text.includes(']:')) text = preserveShortcuts(text);
  // Formatting can surround individual words, a line break or a key. Only
  // normalize for rejection. An approved line still has to match verbatim.
  const plain = stripTags(text, ' ').replace(
    /[*`~<>]|(?<![a-z0-9])_|_(?![a-z0-9])/gi,
    ' '
  );
  if (targetsIssue(plain)) return true;
  const joined = stripTags(text, '')
    .replace(/[*`~_]/g, '')
    .replace(/[<>]/g, ' ');
  return joined !== plain && targetsIssue(joined);
}

function supportedTrailer(line) {
  // smart-submit may append the steps to an existing attribution block.
  if (/^(?:Co-authored-by|Signed-off-by): \S/i.test(line)) return true;
  const match = /^Flow-Work-Step: (.+)#[1-9][0-9]{0,5}$/.exec(line);
  return match && validatePlanPath(match[1], process.cwd());
}

// Displaced resume lines disappear from Git's trailer parser even when
// there is another, valid paragraph at the end. Check the first one.
function withoutTrailers(lines) {
  const first = lines.findIndex((line) =>
    /^\s*(?:Flow-Work-Step\s*[^\w\s]|(?:Co-authored-by|Signed-off-by):)/i.test(
      line
    )
  );
  if (first < 0) return lines;
  if (first < 2 || !blank(lines[first - 1])) return null;
  if (!lines.slice(first).every(supportedTrailer)) return null;
  return lines.slice(0, first);
}

// A misplaced or differently formatted directive cannot serve as evidence
// for either a link or an explicit omission. Do not print it.
function matchesDecision(lines, trailers, expected) {
  const before = expected === null ? lines : lines.slice(0, -1);
  if (
    expected !== null &&
    (lines.length < 3 ||
      !blank(lines[1]) ||
      lines.at(-1) !== expected ||
      hiddenByExample(before))
  )
    return false;
  // A directive in an attribution may use a reference defined in the body.
  return !hasDirective(before.concat(trailers).join('\n'));
}

function matchesMessage(message, expected) {
  const text = message.replace(/\r\n/g, '\n');
  if (/[\0\r]/.test(text)) return false;
  // Git can ignore every trailer after a cut line. Its comment prefix is
  // configurable, so refuse the scissors marker with any prefix.
  if (text.includes('------------------------ >8 ------------------------'))
    return false;
  const lines = text.split('\n');
  if (!lines[0].trim()) return false;
  while (blank(lines.at(-1))) lines.pop();
  const body = withoutTrailers(lines);
  if (!body) return false;
  while (blank(body.at(-1))) body.pop();
  return matchesDecision(body, lines.slice(body.length), expected);
}

function git(...args) {
  // Preserve Git's own protected config lookup (including safe.directory).
  // Read raw local objects without replacements or fetching missing objects.
  const result = spawnSync('git', args, {
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      HOME: process.env.HOME,
      USERPROFILE: process.env.USERPROFILE,
      XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
      GIT_CONFIG_SYSTEM: process.env.GIT_CONFIG_SYSTEM,
      GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM,
      GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
      GIT_CEILING_DIRECTORIES: process.env.GIT_CEILING_DIRECTORIES,
      GIT_DISCOVERY_ACROSS_FILESYSTEM:
        process.env.GIT_DISCOVERY_ACROSS_FILESYSTEM,
      GIT_NO_REPLACE_OBJECTS: '1',
      GIT_NO_LAZY_FETCH: '1',
      GIT_ALLOW_PROTOCOL: '',
      GIT_TERMINAL_PROMPT: '0',
      GIT_OPTIONAL_LOCKS: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: LIMIT,
  });
  if (result.error || result.stderr.length) throw new Error('git read failed');
  if (
    result.status === 1 &&
    ['check-ref-format', 'symbolic-ref'].includes(args[0])
  )
    return null;
  if (result.status !== 0) throw new Error('git read failed');
  return result.stdout;
}

function checkoutProblem({ branch, tip, trunk }) {
  // An unborn branch can still resolve HEAD^{commit} via a tag named HEAD.
  const ref = `refs/heads/${branch}`;
  if (
    !git('show-ref', '--verify', '--hash', ref).equals(Buffer.from(`${tip}\n`))
  )
    return 'tip-changed';
  // Follow symbolic aliases to the branch a commit would actually update.
  if (!git('symbolic-ref', '-q', 'HEAD')?.equals(Buffer.from(`${ref}\n`)))
    return 'branch-changed';
  // The reverse alias also matters. Updating the feature branch would
  // advance a symbolic local trunk that resolves to it.
  const alias = git('symbolic-ref', '-q', `refs/heads/${trunk}`);
  if (alias?.toString().toLowerCase() === ref.toLowerCase() + '\n')
    return 'trunk';
  // A provider using ordinary Git reads may see a different message at
  // this same tip. Check before and after reading the draft or object.
  // Git reads the object ID at the start of the last component, even
  // with a suffix, uppercase hex or a nested replacement namespace.
  const replacements = git(
    'for-each-ref',
    '--format=%(refname)',
    'refs/replace'
  )
    .toString()
    .toLowerCase()
    .split('\n');
  if (
    replacements.some((name) => name.startsWith(tip, name.lastIndexOf('/') + 1))
  )
    return 'replaced-tip';
  return null;
}

async function draft(tip) {
  if (process.stdin.isTTY) throw new Error('expected a draft on stdin');
  if (git('cat-file', '-t', tip).toString() !== 'commit\n')
    throw new Error('expected a commit');
  let size = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > LIMIT) throw new Error('draft too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function committed(tip) {
  const raw = git('cat-file', 'commit', tip);
  const separator = raw.indexOf('\n\n');
  if (separator < 0) throw new Error('missing commit body');
  // Even an ASCII byte sequence can be recoded by Git when the commit
  // declares a different encoding. Only check the agreed UTF-8 form.
  const headers = raw.subarray(0, separator).toString('latin1').split('\n');
  for (const header of headers) {
    if (header.startsWith('encoding ') && !/^encoding utf-?8$/i.test(header))
      throw new Error('unsupported commit encoding');
  }
  return raw.subarray(separator + 2);
}

function parseArgs([mode, tipFlag, tip, trunkFlag, trunk, flag, ...choice]) {
  const decision = parseLinearLine(choice);
  if (
    !['draft', 'committed'].includes(mode) ||
    tipFlag !== '--tip' ||
    !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(tip) ||
    trunkFlag !== '--trunk' ||
    !literalBranch(trunk) ||
    flag !== '--linear-line' ||
    !decision
  )
    return null;
  return { mode, tip, trunk, ...decision };
}

// Do not silently compare a sanitized checkout to one chosen by a
// launcher's runtime config. An empty parameter list adds no overrides.
function gitOverride() {
  const { GIT_CONFIG_COUNT, GIT_CONFIG_PARAMETERS } = process.env;
  if (GIT_CONFIG_PARAMETERS || (GIT_CONFIG_COUNT && GIT_CONFIG_COUNT !== '0'))
    return true;
  return [
    'GIT_DIR',
    'GIT_COMMON_DIR',
    'GIT_WORK_TREE',
    'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    'GIT_NAMESPACE',
    'GIT_REPLACE_REF_BASE',
  ].some((key) => process.env[key] !== undefined);
}

function checkCheckout(branch, trunk) {
  if (gitOverride()) return stop('git-environment');
  for (const name of [branch, trunk])
    if (git('check-ref-format', `refs/heads/${name}`) === null) return USAGE;
  // Loose ref names can alias each other on case-insensitive filesystems.
  if (branch.toLowerCase() === trunk.toLowerCase()) return stop('trunk');
  if (git('rev-parse', '--is-inside-work-tree').toString() !== 'true\n')
    return stop('no-worktree');
  return null;
}

async function check(argv) {
  const args = parseArgs(argv);
  if (!args) return USAGE;
  const { mode, tip, trunk, branch, line } = args;
  try {
    const refusal = checkCheckout(branch, trunk);
    if (refusal) return refusal;
    const problem = checkoutProblem(args);
    if (problem) return stop(problem);
    const bytes = mode === 'draft' ? await draft(tip) : committed(tip);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!matchesMessage(text, line)) return stop('linear-line');
    const changed = checkoutProblem(args);
    return changed ? stop(changed) : { status: 'OK' };
  } catch {
    return stop('unreadable');
  }
}

if (require.main === module) {
  check(process.argv.slice(2)).then((result) => {
    console.log(JSON.stringify(result));
    process.exitCode = { OK: 0, STOP: 1, ERROR: 2 }[result.status];
  });
}

module.exports = { parseLinearLine, matchesMessage };
