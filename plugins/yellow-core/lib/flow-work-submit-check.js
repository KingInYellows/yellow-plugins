#!/usr/bin/env node
'use strict';

// Operator check for an already settled choice. Never infer the intended
// branch, trunk, tip or Linear line from the checkout being checked.
const { spawnSync } = require('child_process');

const { validatePlanPath } = require('./flow-work-resume');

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

const blank = (line) => /^[ \t]*$/.test(line);

// A fence can interrupt prose before inline markup is parsed. Only a
// block comment or other raw block suppresses the opener.
const acceptsMarkdown = (html) => html === '' || html === 'inline';

function nextFence(fence, line, html) {
  if (!acceptsMarkdown(html)) return fence;
  const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!mark) return fence;
  if (fence) return mark[1].startsWith(fence) && blank(mark[2]) ? '' : fence;
  return mark[1][0] === '~' || !mark[2].includes('`') ? mark[1] : '';
}

function htmlTerminator(text) {
  if (/^ {0,3}<!--/.test(text)) return '-->';
  const tag = /^ {0,3}<(pre|script|style|textarea)(?:[ \t\n>]|$)/.exec(text);
  if (tag) return `</${tag[1]}>`;
  if (/^ {0,3}<\?/.test(text)) return '?>';
  if (/^ {0,3}<!\[cdata\[/.test(text)) return ']]>';
  if (/^ {0,3}<![a-z]/.test(text)) return '>';
  return '';
}

// The last position for each width avoids rescanning the rest of a
// long line for every unmatched backtick opener.
function lastCodeRuns(text) {
  const last = new Map();
  for (const mark of text.matchAll(/`+/g)) last.set(mark[0].length, mark.index);
  return last;
}

// Skip only closed inline spans. An unmatched run is literal text.
// A closer inside a span cannot be escaped. Raw HTML scans comments only.
function scanCommentsAndExamples(text, state) {
  const tokens = state
    ? /\\[\\`<]|`+|<!--|<\/?[a-z](?:[^<>"']|"[^"]*"|'[^']*')*(?:>|$)/gi
    : /<!--/g;
  const last = lastCodeRuns(text);
  let token;
  while ((token = tokens.exec(text))) {
    const [value] = token;
    if (value === '<!--') {
      const close = text.indexOf('-->', tokens.lastIndex);
      if (close === -1) return '-->';
      tokens.lastIndex = close + 3;
    } else if (value[0] === '`' && last.get(value.length) > token.index) {
      tokens.lastIndex = afterCodeSpan(text, tokens.lastIndex, value.length);
    } else if (value[0] === '<') {
      exampleTag(state.nested, value);
    }
  }
  return '';
}

function afterCodeSpan(text, start, width) {
  const runs = /`+/g;
  runs.lastIndex = start;
  let mark;
  while ((mark = runs.exec(text))) {
    if (mark[0].length === width) return runs.lastIndex;
  }
  return start;
}

function nextHtmlEnd(state, line) {
  const end = state.html;
  const text = line.toLowerCase();
  const close = end || htmlTerminator(text);
  if (!close) return scanCommentsAndExamples(text, state) && 'inline';
  // A block's closing line is still raw until the newline. By contrast,
  // prose after an inline comment can contain another real code span.
  const marker = close === 'inline' ? '-->' : close;
  // The first </pre> ends the Markdown block. In the rendered HTML it
  // can leave an outer example open, so account for every nested tag.
  if (close === '</pre>') nestedExample(state, text);
  const at = text.indexOf(marker);
  if (at === -1) return close;
  const rest = text.slice(at + marker.length);
  if (close === 'inline')
    return scanCommentsAndExamples(rest, state) && 'inline';
  if (close !== '</pre>') nestedExample(state, rest);
  return scanCommentsAndExamples(rest);
}

// These GFM block tags can interrupt a paragraph. A complete generic
// tag can start a block after a blank line, but an inline tag may be
// followed by a real fence. https://github.github.com/gfm/#html-blocks
const BLOCK_TAGS = new Set(
  [
    'html head title base basefont link body frame frameset noframes iframe',
    'h1 h2 h3 h4 h5 h6 header main section article aside footer nav address',
    'p hr div center blockquote figure figcaption details summary dialog',
    'li ol ul dl dt dd dir menu menuitem form fieldset legend optgroup option',
    'table caption colgroup col tbody thead tfoot tr td th param source track',
  ]
    .join(' ')
    .split(' ')
);

// In a block of raw HTML, backticks cannot quote an opening comment.
// Require same-line comment closure there. A closing tag in a comment
// cannot prove where the block ends.
function rawBlock(previous, html, line, paragraph) {
  if (blank(line)) return '';
  if (previous === 'block') return previous;
  if (!acceptsMarkdown(html)) return html === '</pre>' ? 'tag' : '';
  return rawStart(line, paragraph) || previous;
}

// Consume complete attributes one at a time. A quoted '>' does not
// close the tag, and text after the tag makes it inline.
function tagOnly(line, tag) {
  const rest = line.slice(tag[0].length);
  if (tag[1]) return /^[ \t]*>[ \t]*$/.test(rest);
  const attribute =
    /[ \t]+[a-z_:][a-z0-9_.:-]*(?:[ \t]*=[ \t]*(?:[^ \t"'=<>\x60]+|'[^']*'|"[^"]*"))?/iy;
  let offset = 0;
  while (attribute.test(rest)) offset = attribute.lastIndex;
  return /^[ \t]*\/?>[ \t]*$/.test(rest.slice(offset));
}

function rawStart(line, paragraph) {
  const tag = /^ {0,3}<(\/?)([a-z][a-z0-9-]*)(?=[ \t]|\/?>|$)/i.exec(line);
  if (!tag) return '';
  if (BLOCK_TAGS.has(tag[2].toLowerCase())) return 'block';
  if (paragraph || htmlTerminator(line.toLowerCase())) return 'tag';
  return tagOnly(line, tag) ? 'block' : 'tag';
}

// A raw block suppresses Markdown fences, but a nested <pre> can still
// hide the directive, even across a blank line. Consume whole tags so a
// quoted attribute or a closed comment cannot open or close the example.
function exampleTag(stack, token) {
  const tag = token.toLowerCase();
  const end = stack.at(-1);
  if (end === tag) stack.pop();
  else if (!end || end === '</pre>') {
    const close = htmlTerminator(tag);
    if (close) stack.push(close);
  }
}

function nestedExample(state, line) {
  const tokens =
    /<!--.*?-->|<\/?[a-z](?:[^<>"']|"[^"]*"|'[^']*')*(?:>|$|("[^"]*|'[^']*)$)/gi;
  for (const [token, unfinished] of line.matchAll(tokens)) {
    if (token.startsWith('<!--')) continue;
    // A raw block can end mid-attribute. The next line renders as
    // Markdown and may never close the quote, hiding later directives.
    if (unfinished && /<\/pre>/i.test(unfinished)) state.brokenAttribute = true;
    exampleTag(state.nested, token);
  }
}

// A generic HTML tag can start a block immediately after another block,
// even without a blank line. It cannot interrupt an open paragraph.
function inParagraph(line, wasOpen) {
  if (blank(line) || /^ {0,3}#{1,6}(?:[ \t]|$)/.test(line)) return false;
  if (wasOpen && /^ {0,3}(?:=+|-+)[ \t]*$/.test(line)) return false;
  return !/^ {0,3}([*_-])(?:[ \t]*\1){2,}[ \t]*$/.test(line);
}

function blockLine(line, paragraph) {
  return (
    !inParagraph(line, paragraph) ||
    nextFence('', line, '') !== '' ||
    htmlTerminator(line.toLowerCase()) !== '' ||
    rawStart(line, paragraph) === 'block'
  );
}

// Repeating the same block quote marker continues the quoted paragraph.
const quoteMarker = (line) => /^(?: {0,3}>[ \t]?)+/.exec(line)?.[0] || '';

function interruptsParagraph(line, quote) {
  if (quote && line.startsWith(quote)) line = line.slice(quote.length);
  // Only nonempty items interrupt prose. An ordered list interrupting a
  // paragraph must start at 1, with at most nine digits including zeros.
  return (
    /^ {0,3}(?:>|(?:[-+*]|0{0,8}1[.)])[ \t]+[^ \t])/.test(line) ||
    blockLine(line, true)
  );
}

function crossesBlock(text, start, end) {
  const part = text.slice(start, end);
  if (!part.includes('\n')) return false;
  const first = text.lastIndexOf('\n', start - 1) + 1;
  const quote = quoteMarker(text.slice(first, start));
  return part
    .split('\n')
    .slice(1)
    .some((line) => interruptsParagraph(line, quote));
}

function readExampleText(state, line) {
  const block = htmlTerminator(line.toLowerCase());
  // A raw block, like a fence, can interrupt an unfinished inline comment.
  if (block && state.html === 'inline') state.html = '';
  state.paragraph =
    !block && acceptsMarkdown(state.html) && inParagraph(line, state.paragraph);
  state.html = nextHtmlEnd(state, line);
  if (/<\/pre>/i.test(line)) state.raw = '';
}

// A blank line ends a generic HTML block for Markdown. A nested <pre>
// can still be open in the rendered result. Never close it with literal
// text from a fence that opened after the block ended.
function readExampleLine(state, line) {
  if (state.fence) {
    state.fence = nextFence(state.fence, line, '');
    return true;
  }
  state.raw = rawBlock(state.raw, state.html, line, state.paragraph);
  if ((state.raw || state.nested.length) && scanCommentsAndExamples(line))
    return false;
  if (state.raw === 'block') {
    nestedExample(state, line);
  } else {
    state.fence = nextFence('', line, state.html);
    if (!state.fence) {
      readExampleText(state, line);
      return true;
    }
    state.raw = '';
  }
  state.html = '';
  state.paragraph = false;
  return true;
}

// The Markdown raw block stops on the first line containing </pre>.
// Inspect those lines together so a soft wrap cannot turn attribute
// text into a closing tag for the rendered example.
function rawPreEnd(lines, start) {
  for (let i = start; i < lines.length; i++) {
    if (/<\/pre>/i.test(lines[i])) return i + 1;
  }
  return lines.length;
}

// Tags, quoted attributes and code spans can cross soft line breaks.
// Fences and other raw blocks still advance a line at a time.
function paragraphEnd(lines, start, state) {
  let end = start + 1;
  if (state.fence || !acceptsMarkdown(state.html) || state.raw === 'block')
    return end;
  if (htmlTerminator(lines[start].toLowerCase()) === '</pre>')
    return rawPreEnd(lines, start);
  if (blockLine(lines[start], state.paragraph)) return end;
  const quote = quoteMarker(lines[start]);
  while (end < lines.length && !interruptsParagraph(lines[end], quote)) end++;
  return end;
}

// Indented code can show a closing tag after a blank line.
function indentedCode(line, state) {
  return (
    !state.paragraph &&
    !state.fence &&
    !state.raw &&
    !state.html &&
    /^(?: {4}| {0,3}\t)/.test(line)
  );
}

function hiddenByExample(lines) {
  const state = {
    fence: '',
    html: '',
    nested: [],
    raw: '',
    paragraph: false,
    brokenAttribute: false,
  };
  for (let start = 0; start < lines.length; ) {
    if (indentedCode(lines[start], state)) {
      start++;
      continue;
    }
    const end = paragraphEnd(lines, start, state);
    const text =
      end === start + 1 ? lines[start] : lines.slice(start, end).join('\n');
    if (!readExampleLine(state, text) || state.brokenAttribute) return true;
    start = end;
  }
  return Boolean(state.fence || state.html || state.nested.length);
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
