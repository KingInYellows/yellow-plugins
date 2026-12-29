'use strict';

// Recognize the exact lines that can own review notes, preserving the
// original string offsets for publication. This module does no I/O.

const START = '<!-- flow:work review notes: start -->';
const END = '<!-- flow:work review notes: end -->';

function columns(prefix, width = 0) {
  for (const ch of prefix) width += ch === '\t' ? 4 - (width % 4) : 1;
  return width;
}

const thematicBreak = /^([*_-])(?:[ \t]*\1){2,}[ \t]*$/;

function listMarker(text, inParagraph) {
  const item = /^([-+*]|\d{1,9}[.)])([ \t]+|$)/.exec(text);
  if (!item || !inParagraph) return item;
  // An empty list item or a number other than 1 cannot interrupt prose.
  if (item[0] === text || (/^\d/.test(item[1]) && parseInt(item[1], 10) !== 1))
    return null;
  return item;
}

// Inline tags and autolinks can continue a paragraph. Block tags can
// interrupt it. Use the block tags in https://github.github.com/gfm/#html-blocks
// and https://spec.commonmark.org/0.31.2/#html-blocks (including search).
const blockTags = new Set(
  [
    'html head title base basefont link body frame frameset noframes iframe',
    'h1 h2 h3 h4 h5 h6 header main section article aside footer nav search address',
    'p hr div center blockquote figure figcaption details summary dialog',
    'li ol ul dl dt dd dir menu menuitem form fieldset legend optgroup option',
    'table caption colgroup col tbody thead tfoot tr td th param source track',
  ]
    .join(' ')
    .split(' ')
);

function paragraphText(text) {
  if (!text || /^(?:#{1,6}(?:[ \t]|$)|>|<[!?])/.test(text)) return false;
  if (/^<(?:script|style|pre|textarea)(?:[ \t>]|$)/i.test(text)) return false;
  const tag = /^<\/?([a-z][a-z0-9]*)(?:[ \t]|\/?>|$)/i.exec(text);
  return !tag || !blockTags.has(tag[1].toLowerCase());
}

// An ordered item can start at any number after a complete reference
// definition or table. Inside prose it must start at one. Keep only the
// context needed by the next line, without resolving a link or rendering it.
const prose = { prose: true };

// A link label can continue on the next line. Preserve the label limit,
// escaped brackets and the distinction between an empty and a missing
// destination. Invalid labels remain ordinary paragraph text.
function referenceLine(text, prefix = '') {
  const part = /^((?:\\.|[^\\[\]])*)(?:\]:[ \t]*(.*))?$/.exec(text);
  const invalid = prefix ? prose : undefined;
  if (!part) return invalid;
  const label = prefix + part[1];
  if (label.length > 999) return invalid;
  if (part[2] === undefined) return { prose: true, label: label + '\n' };
  if (!label.trim()) return invalid;
  return part[2]
    ? afterDestination(part[2])
    : { prose: true, destination: true };
}

// A reference title can span nonblank lines. Carry only the closing
// delimiter. An incomplete or malformed title is ordinary paragraph text.
function continueTitle(text, closing) {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (closing === ')' && text[i] === '(') return prose;
    else if (text[i] === closing)
      return /^[ \t]*$/.test(text.slice(i + 1)) ? null : prose;
  }
  return { prose: true, openTitle: closing };
}

const titleStart = /^["'(]/;

function startTitle(text) {
  return continueTitle(text.slice(1), text[0] === '(' ? ')' : text[0]);
}

// Only a bare destination needs balanced parentheses. Match the installed
// parser's nesting limit and ignore backslash-escaped delimiters.
function balancedDestination(url) {
  let depth = 0;
  for (let i = 0; i < url.length; i++) {
    if (url[i] === '\\') i++;
    else if (url[i] === '(') depth++;
    else if (url[i] === ')') depth--;
    if (depth < 0 || depth > 32) return false;
  }
  return depth === 0;
}

function afterDestination(text) {
  const match = /^(?:<(?:\\.|[^\\<>])*>|((?!<)[^ \t]+))(?:[ \t]+(.*))?$/.exec(
    text
  );
  if (!match || (match[1] && !balancedDestination(match[1]))) return prose;
  const title = match[2];
  if (!title) return { title: true };
  return titleStart.test(title) ? startTitle(title) : prose;
}

function tableCells(text) {
  return text
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/);
}

function inTable(text, { table, columns }) {
  if (table) return true;
  if (!columns) return false;
  const cells = tableCells(text);
  return (
    cells.length === columns &&
    cells.every((cell) => /^:?-+:?$/.test(cell.trim()))
  );
}

function firstLine(text) {
  if (text.startsWith('[')) {
    const reference = referenceLine(text.slice(1));
    if (reference !== undefined) return reference;
  }
  if (text.includes('|'))
    return { prose: true, columns: tableCells(text).length };
  return prose;
}

function paragraphContext(text, previous) {
  if (!paragraphText(text)) return null;
  if (!previous) return firstLine(text);
  if (inTable(text, previous)) return { table: true };
  return continueParagraph(text, previous, false);
}

function continueParagraph(text, previous, indented) {
  if (previous.label) return referenceLine(text, previous.label);
  if (previous.destination) return afterDestination(text);
  if (previous.openTitle) return continueTitle(text, previous.openTitle);
  if (previous.title && titleStart.test(text)) return startTitle(text);
  if (previous.prose) return prose;
  return indented ? null : firstLine(text);
}

// A paragraph can continue without repeating a quote marker or a list's
// indentation. A new block still ends that continuation.
function canContinue(indent, { previous, margins }) {
  return previous?.quotedProse || (previous?.prose && indent < margins.at(-1));
}

function lazyContinuation(text, indent, state) {
  if (!canContinue(indent, state)) return false;
  return (
    paragraphText(text) &&
    !listMarker(text, false) &&
    !thematicBreak.test(text) &&
    !openExample(text, indent)
  );
}

// Keep the content column of each open list item. A fence may start on
// a later line, after a blank, or after returning from a nested item.
function listContent(text, indent, state) {
  if (lazyContinuation(text, indent, state)) return null;
  const { margins } = state;
  const continuation = state.previous?.prose && indent >= margins.at(-1);
  while (indent < margins.at(-1)) margins.pop();
  // Four spaces can continue a reference or prose, or start indented
  // code. None can open a fence here.
  if (indent > margins.at(-1) + 3) {
    if (state.previous)
      state.previous = continueParagraph(text, state.previous, true);
    return null;
  }
  // A setext underline ends the paragraph. A following list may start
  // with any number even when there's no intervening blank line.
  if (continuation && /^(?:=+|-+)[ \t]*$/.test(text)) return '';
  return stripListMarkers(text, indent, state, continuation);
}

// Several nested items can begin on one line. A thematic break takes
// precedence at any depth. A run of identical bullets needs only one
// check because removing a matching bullet cannot turn it into a break.
function stripListMarkers(text, indent, state, continuation) {
  const { margins } = state;
  let previous;
  for (;;) {
    if (text[0] !== previous && thematicBreak.test(text)) return '';
    const item = listMarker(text, continuation);
    if (!item) return text;
    previous = item[1];
    continuation = false;
    state.previous = null;
    const end = indent + item[1].length;
    state.emptyItem = item[0] === text;
    const padding = state.emptyItem ? 1 : columns(item[2], end) - end;
    // Empty items and indented code use one column of list padding.
    if (padding > 4) {
      margins.push(end + 1);
      return '';
    }
    indent = end + padding;
    margins.push(indent);
    text = text.slice(item[0].length);
  }
}

function openExample(text, margin) {
  // Single-line marker comments must still reach the ownership check.
  if (text.startsWith('<!--') && !text.includes('-->'))
    return { margin, kind: 'HTML comment' };
  const mark = /^(`{3,}|~{3,})(.*)$/.exec(text);
  if (!mark) return null;
  const [, ticks, info] = mark;
  // A backtick in the info string disqualifies a backtick opener.
  if (ticks[0] === '`' && info.includes('`')) return null;
  return { margin, kind: 'code fence', ticks };
}

function closesExample(text, indent, block, quoted) {
  if (block.kind === 'HTML comment') {
    if (!quoted && indent === 0 && (text === START || text === END))
      throw new Error(
        'close the unfinished HTML comment before the review notes.'
      );
    return text.includes('-->');
  }
  const closer = /^(`{3,}|~{3,})[ \t]*$/.exec(text);
  return (
    indent <= block.margin + 3 && closer && closer[1].startsWith(block.ticks)
  );
}

function beginLine(line, state) {
  const leading = /^[ \t]*/.exec(line)[0];
  const blank = leading.length === line.length;
  // An empty item may start with just one blank line, the marker line
  // itself. A second blank leaves that item but keeps any outer list.
  if (blank && state.emptyItem) state.margins.pop();
  state.emptyItem = false;
  if (blank) {
    state.previous = null;
    return null;
  }
  return { indent: columns(leading), text: line.slice(leading.length) };
}

function lineContent(line, state) {
  const current = beginLine(line, state);
  if (!current) return null;
  const { indent, text } = current;
  if (state.block && indent >= state.block.margin) {
    if (closesExample(text, indent, state.block, state.quoted))
      state.block = null;
    return null;
  }
  // A dedent can leave both the list item and its example. Scan that
  // same line for a new opener, a heading or a marker.
  state.block = null;
  const content = listContent(text, indent, state);
  if (content === null) return null;
  state.block = openExample(content, state.margins.at(-1));
  if (!state.block) return content;
  state.previous = null;
  return null;
}

// Avoid walking the quote chain again for each continuation.
function rememberQuotedParagraph(parents, previous) {
  const quotedProse = previous?.prose || previous?.quotedProse;
  for (const parent of parents) parent.quotedProse = quotedProse;
}

// A quote keeps its own paragraph, list and fence state. A following
// unquoted list starts outside it, even after a lazy continuation.
function inExample(line, state) {
  let scope = state;
  let content = lineContent(line, scope);
  const parents = [];
  while (content?.startsWith('>')) {
    const quote = scope.previous?.quote ?? { margins: [0], quoted: true };
    scope.previous = { quote };
    parents.push(scope.previous);
    scope = quote;
    content = lineContent(content.replace(/^>[ \t]?/, ''), scope);
  }
  if (content !== null)
    scope.previous = paragraphContext(content, scope.previous);
  rememberQuotedParagraph(parents, scope.previous);
  return content === null || scope !== state;
}

// Only an exact marker pair can authorize an edit. These equivalent H2
// forms just identify older notes to leave alone. A Setext underline
// belongs to the whole paragraph, not just its last line.
function reviewHeading(line, next, previous) {
  if (/^ {0,3}##[ \t]+Review[ \t]+notes(?:[ \t]+#+)?[ \t]*$/.test(line))
    return true;
  return (
    !previous?.prose &&
    !previous?.table &&
    /^ {0,3}Review[ \t]+notes[ \t]*$/.test(line) &&
    /^ {0,3}-+[ \t]*\r?$/.test(next)
  );
}

/** Block ranges include both markers. */
function scanNotes(body, source) {
  const blocks = [];
  const headings = [];
  const state = {
    block: null,
    margins: [0],
    previous: null,
    emptyItem: false,
  };
  let start = -1;
  let at = 0;
  const lines = body.split('\n');
  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(/\r$/, '');
    const previous = state.previous;
    if (!inExample(line, state)) {
      if (reviewHeading(line, lines[index + 1], previous)) headings.push(at);
      else if (line === START) start = at;
      else if (line === END && start !== -1) {
        blocks.push([start, at + line.length]);
        start = -1;
      }
    }
    at += raw.length + 1;
  }
  if (state.block)
    throw new Error(
      `close the unfinished ${state.block.kind} in ${source} first.`
    );
  const unmarked = headings.some(
    (pos) => !blocks.some(([from, to]) => from < pos && pos < to)
  );
  return { blocks, unmarked };
}

module.exports = { START, END, scanNotes };
