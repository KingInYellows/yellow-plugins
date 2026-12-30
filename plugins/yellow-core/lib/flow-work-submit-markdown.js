'use strict';

// Markdown boundaries for the manual submit check. An approved line
// must remain visible outside comments, examples and literal code.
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

function destinationEnd(text, start) {
  const space = /[ \t]*\n?[ \t]*/y;
  space.lastIndex = start;
  space.test(text);
  let end = space.lastIndex;
  if (text[end] === '<') {
    const angle = /<(?:[^<>\\\n]|\\[^\n])*>/y;
    angle.lastIndex = end;
    if (!angle.test(text)) return 0;
    end = angle.lastIndex;
  } else end = bareDestination(text, end);
  return Math.max(0, end);
}

function inlineLinkEnd(text, start) {
  const end = destinationEnd(text, start);
  if (!end) return 0;
  // A title needs whitespace after the destination and a matching closer.
  const close =
    /(?:[ \t\n]+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?[ \t\n]*\)/sy;
  close.lastIndex = end;
  return close.test(text) && !crossesBlock(text, start, close.lastIndex)
    ? close.lastIndex
    : 0;
}

const referenceKey = (label) =>
  label
    .trim()
    .toLowerCase()
    .toUpperCase()
    .replace(/[ \t\n]+/g, ' ');

// Only definitions at the beginning of a paragraph disappear from the
// rendered body. A lookalike in ordinary prose can contain real tags.
function afterDefinitions(text, definitions) {
  // Quoted and list-item definitions are also visible outside the container.
  const label =
    /(?: {0,3}(?:>[ \t]?|(?:[-+*]|\d{1,9}[.)])[ \t]))* {0,3}\[((?:\\.|[^[\]\\])+)\]:/y;
  const tail =
    /(?:[ \t\n]+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?[ \t]*(?:\n|$)/sy;
  let start = 0;
  let match;
  while ((match = label.exec(text)) && match[1].trim()) {
    const end = destinationEnd(text, label.lastIndex);
    if (match[1].length > 999) break;
    if (end <= label.lastIndex || /\s/.test(text[end - 1])) break;
    tail.lastIndex = end;
    if (!tail.test(text)) break;
    definitions.add(referenceKey(match[1]));
    start = label.lastIndex = tail.lastIndex;
  }
  return start;
}

// A resolved full, collapsed or shortcut link prevents an outer link.
// An unresolved explicit label must not fall back to the first label.
function referenceEnd(text, start, after, definitions) {
  if (!definitions.size) return 0;
  const explicit = /\[((?:\\.|[^[\]\\]){0,999})\]/y;
  explicit.lastIndex = after;
  const match = explicit.exec(text);
  if (!match?.[1] && after - start > 1000) return 0;
  const label = match?.[1] || text.slice(start, after - 1);
  if (!definitions.has(referenceKey(label))) return 0;
  return match ? explicit.lastIndex : after;
}

function linkEnd(text, start, after, definitions) {
  if (text[after] === '(') {
    const end = inlineLinkEnd(text, after + 1);
    if (end) return end;
  }
  return referenceEnd(text, start, after, definitions);
}

// Link text renders inline HTML. Image descriptions and link titles become
// attributes instead. Defer applying tags until the matching ] is known.
function scanBracket(text, tokens, value, links) {
  if (value !== ']') {
    links.open.push({
      image: value === '![',
      offset: links.tags.length,
      start: tokens.lastIndex,
    });
    return;
  }
  const open = links.open.pop();
  if (!open) return;
  if (!open.image && open.start < links.lastLink) return;
  const end = linkEnd(text, open.start, tokens.lastIndex, links.definitions);
  if (!end) return;
  if (open.image) links.tags.length = open.offset;
  else links.lastLink = end;
  tokens.lastIndex = end;
}

function skipMarkup(text, tokens, opener, ends) {
  const end = opener === '<?' ? '?>' : '>';
  if (tokens.lastIndex <= ends[end]) {
    tokens.lastIndex = text.indexOf(end, tokens.lastIndex) + end.length;
  }
}

function scanInline(text, tokens, token, last, links) {
  // Brackets inside autolinks, declarations and processing instructions
  // cannot form a shortcut reference. Inline GFM declarations require
  // an uppercase name followed by whitespace.
  if (token[1]) return;
  if (token[2]) {
    skipMarkup(text, tokens, token[2], links.ends);
    return;
  }
  const [value] = token;
  if (value[0] === '`' && last.get(value.length) > token.index) {
    tokens.lastIndex = afterCodeSpan(text, tokens.lastIndex, value.length);
  } else if (value[0] === '<') {
    // Only valid HTML can hide bracket syntax in an attribute. Resume
    // after a literal '<' so links in malformed markup remain visible.
    const tag = /^<(\/?)[a-z][a-z0-9-]*/i.exec(value);
    if (tagOnly(value.replace(/\n/g, ' '), tag)) links.tags.push(value);
    else tokens.lastIndex = token.index + 1;
  } else if (['[', '![', ']'].includes(value)) {
    scanBracket(text, tokens, value, links);
  }
}

// Skip only closed inline spans. An unmatched run is literal text.
// A closer inside a span cannot be escaped. Raw HTML scans comments only.
function scanCommentsAndExamples(text, state) {
  const tokens = state
    ? /\\[\\`<]|`+|\\[![\]]|!?\[|\]|<!--|(<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^<>\s]*>)|(<\?|<![A-Z]+(?=[ \t\n]))|<\/?[A-Za-z](?:[^<>"']|"[^"]*"|'[^']*')*(?:>|$)/g
    : /<!--/g;
  const links = {
    // Avoid scanning the tail for each unmatched opener.
    ends: { '?>': text.lastIndexOf('?>'), '>': text.lastIndexOf('>') },
    open: [],
    tags: [],
    lastLink: 0,
    definitions: state?.definitions,
  };
  tokens.lastIndex = state ? afterDefinitions(text, state.definitions) : 0;
  const last = lastCodeRuns(text);
  let token;
  while ((token = tokens.exec(text))) {
    const [value] = token;
    if (value === '<!--') {
      const close = text.indexOf('-->', tokens.lastIndex);
      if (close === -1) break;
      tokens.lastIndex = close + 3;
    } else {
      scanInline(text, tokens, token, last, links);
    }
  }
  for (const tag of links.tags) exampleTag(state.nested, tag);
  return token ? '-->' : '';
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

function inlineCommentEnd(text, state) {
  // Unlike raw blocks, prose resumes immediately after an inline comment.
  // Keep its case so an uppercase declaration stays distinguishable.
  if (state.html === 'inline') {
    const at = text.indexOf('-->');
    if (at === -1) return 'inline';
    text = text.slice(at + 3);
  }
  return scanCommentsAndExamples(text, state) ? 'inline' : '';
}

function nextHtmlEnd(state, line) {
  const end = state.html;
  const text = line.toLowerCase();
  const close = end || htmlTerminator(text);
  if (!close || close === 'inline') return inlineCommentEnd(line, state);
  // The first </pre> ends the Markdown block. In the rendered HTML it
  // can leave an outer example open, so account for every nested tag.
  if (close === '</pre>') nestedExample(state, text);
  const at = text.indexOf(close);
  if (at === -1) return close;
  const rest = text.slice(at + close.length);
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
  if (!acceptsMarkdown(html)) return html === '</pre>' ? 'tag' : '';
  if (htmlTerminator(line.toLowerCase()) === '</pre>') return 'pre';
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

// Both <pre> and <code> can contain other examples. Track <code> here
// because it can enclose the directive without interrupting Markdown.
// The caller has already isolated tags from quoted attributes and comments.
function exampleTag(stack, token) {
  const tag = token.toLowerCase().replace(/^<\/code[ \t\n]+>$/, '</code>');
  const end = stack.at(-1);
  if (end === tag) stack.pop();
  else if (!end || end === '</pre>' || end === '</code>') {
    const close = /^<code(?:[ \t\n].*|\/?)>$/s.test(tag)
      ? '</code>'
      : htmlTerminator(tag);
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
    if (unfinished) state.brokenAttribute = true;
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

// Matching quote markers belong to the container, even if the spacing
// changes. A deeper quote starts a new block. A lazy continuation has
// no marker to strip.
const quoteMarker = (line) => /^(?: {0,3}>[ \t]?)+/.exec(line)?.[0] || '';
const quoteDepth = (marker) => marker.replace(/[^>]/g, '').length;

function continuation(line, depth) {
  if (!depth) return line;
  const marker = quoteMarker(line);
  return quoteDepth(marker) === depth ? line.slice(marker.length) : line;
}

function interruptsParagraph(line, depth) {
  line = continuation(line, depth);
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
  const depth = quoteDepth(quoteMarker(text.slice(first, start)));
  return part
    .split('\n')
    .slice(1)
    .some((line) => interruptsParagraph(line, depth));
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

const itemColumn = (state, depth = 0) => state.levels[depth]?.at(-1) || 0;

// Inside a literal block, strip the enclosing markers only. Its
// contents cannot start another list or change the active column.
function literalLine(line, state, depth) {
  let rest = expandIndent(line);
  for (let i = 0; ; i++) {
    const column = itemColumn(state, i);
    if (!rest.startsWith(' '.repeat(column))) return null;
    rest = rest.slice(column);
    if (i === depth) return rest;
    const marker = /^ {0,3}> ?/.exec(rest);
    if (!marker) return null;
    rest = rest.slice(marker[0].length);
  }
}

// A generic block ends at a blank line or when its list or quote ends.
// Read tags together so a wrapped attribute cannot release a nested
// example. Check for comment closure on each raw line.
function readContainer(state, lines, start, depth, body) {
  let end = start;
  const parts = [];
  while (end < lines.length) {
    const line = end === start ? body : literalLine(lines[end], state, depth);
    if (line === null || blank(line)) break;
    if (scanCommentsAndExamples(line)) return null;
    parts.push(line);
    end++;
  }
  nestedExample(state, parts.join('\n'));
  state.raw = '';
  state.html = '';
  state.paragraph = false;
  return end;
}

// Leaving the item ends its fence. Reprocess the outdented line in
// its own container, since it can itself open a new example.
function readFence(state, first, start) {
  const line = literalLine(first, state, state.fenceDepth);
  if (line === null && (state.fenceDepth || !blank(first))) {
    state.fence = '';
    return start;
  }
  state.fence = nextFence(state.fence, line || '', '');
  return start + 1;
}

// A raw block or fence may start on the list marker's own line.
// Lines in an existing literal block bypass the container walk.
function blockOpening(state, lines, start, depth) {
  if (state.prepared === start)
    return { body: state.content, quoteDepth: state.depth };
  return { body: continuation(lines[start], depth), quoteDepth: depth };
}

function opensFence(state, opening) {
  state.fence = nextFence('', opening.body, state.html);
  if (state.fence) {
    state.fenceDepth = opening.quoteDepth;
    state.raw = '';
    state.html = '';
    state.paragraph = false;
    return true;
  }
  return false;
}

// A nested example can outlive its surrounding block. Never close it
// with a literal tag from a fence after the block's last line.
function readExample(state, lines, start) {
  const first = lines[start];
  if (state.fence) return readFence(state, first, start);
  const depth = quoteDepth(quoteMarker(first));
  const opening = blockOpening(state, lines, start, depth);
  state.raw = rawBlock(state.raw, state.html, opening.body, state.paragraph);
  if (state.raw === 'pre') return readPre(state, lines, start, opening);
  if (state.raw === 'block')
    return readContainer(state, lines, start, opening.quoteDepth, opening.body);

  if (opensFence(state, opening)) return start + 1;
  return readParagraph(state, lines, start, depth);
}

function readParagraph(state, lines, start, depth) {
  const end = paragraphEnd(lines, start, state, depth);
  const text = paragraphText(lines, start, end, depth);
  // An inline code element can outlive a paragraph, but Markdown still
  // quotes comment markers in the next one.
  const outer = state.nested[0];
  if (
    (state.raw || (outer && outer !== '</code>')) &&
    scanCommentsAndExamples(text)
  )
    return null;
  readExampleText(state, text);
  return end;
}

// Read a raw pre block through the first literal closing tag, including
// blank lines. Strip only the enclosing list and quote markers. Wrapped
// attributes must reach the HTML scanner together.
function readPre(state, lines, start, opening) {
  const parts = [opening.body];
  let end = start + 1;
  while (end < lines.length && !/<\/pre>/i.test(parts.at(-1))) {
    const line = literalLine(lines[end], state, opening.quoteDepth);
    if (line === null) break;
    parts.push(line);
    end++;
  }
  const text = parts.join('\n');
  if (scanCommentsAndExamples(text)) return null;
  readExampleText(state, text);
  // Leaving the container ends the Markdown block. Any unclosed HTML
  // example still lives in the nested tag stack.
  if (state.html === '</pre>') {
    state.html = '';
    state.raw = '';
  }
  return end;
}

// An outdented quote belongs to a different item, even at the same
// quote depth. Plain text can still continue the paragraph lazily.
function startsNewBlock(line, depth, column, state) {
  if (itemColumn(state) !== column && quoteMarker(line)) return true;
  return interruptsParagraph(line, depth);
}

// Tags, quoted attributes and code spans can cross soft line breaks.
// Fences and raw containers have already been handled separately.
function paragraphEnd(lines, start, state, depth) {
  let end = start + 1;
  if (!acceptsMarkdown(state.html)) return end;
  if (blockLine(lines[start], state.paragraph)) return end;
  const column = itemColumn(state);
  while (end < lines.length) {
    prepareLine(lines, end, state, depth);
    if (startsNewBlock(lines[end], depth, column, state)) break;
    end++;
  }
  return end;
}

// Parse labels and destinations from the same continuation text used
// to decide where this paragraph stops. Keep the original input intact.
function paragraphText(lines, start, end, depth) {
  if (end === start + 1) return lines[start];
  const parts = lines.slice(start, end);
  if (depth) {
    for (let i = 1; i < parts.length; i++)
      parts[i] = continuation(parts[i], depth);
  }
  return parts.join('\n');
}

// Markdown tab stops are absolute, including inside a list or quote.
// Expand only the possible container prefix, leaving link text intact.
function expandIndent(line) {
  if (!line.includes('\t')) return line;
  const prefix = /^[-+*.)>0-9 \t]*/.exec(line)[0];
  let expanded = '';
  for (const ch of prefix)
    expanded += ch === '\t' ? ' '.repeat(4 - (expanded.length % 4)) : ch;
  return expanded + line.slice(prefix.length);
}

function mayStartItem(content, continuing, sibling) {
  return !continuing || sibling || interruptsParagraph(content, 0);
}

// List content columns survive blank lines. Four spaces can be a nested
// item's definition, while four more spaces are still literal code.
function listContent(line, columns, continuing) {
  if (blank(line)) return ['', line];
  const indent = /^ */.exec(line)[0].length;
  // A sibling may have any number. A new ordered list cannot interrupt
  // prose unless it starts at one, so leave other markers in the text.
  const sibling = columns.at(-1) > indent;
  while (columns.at(-1) > indent) columns.pop();
  const base = columns.at(-1) || 0;
  const content = line.slice(base);
  // Each marker in "- - Item" starts its own list. Preserve both
  // columns so a later outdent can return to the enclosing item.
  const item = / {0,3}(?:[-+*]|\d{1,9}[.)])(?: {1,4}(?! )| )/y;
  if (
    inParagraph(content, false) &&
    mayStartItem(content, continuing, sibling)
  ) {
    while (item.test(content)) columns.push(base + item.lastIndex);
  }
  const width = (columns.at(-1) || 0) - base;
  return [content.slice(0, width), content.slice(width)];
}

// A quote can contain a list and vice versa. Walk alternating markers
// while keeping each quote's indentation separate from its parent.
function containerContent(line, state, paragraphDepth) {
  const { levels } = state;
  let rest = expandIndent(line);
  let prefix = '';
  for (let depth = 0; ; depth++) {
    const columns = (levels[depth] ??= []);
    const [items, inner] = listContent(rest, columns, depth === paragraphDepth);
    const quote = /^ {0,3}> ?/.exec(inner);
    if (items || !quote) levels.length = depth + 1;
    prefix += items;
    if (!quote) {
      state.content = inner;
      state.depth = depth;
      return blank(inner) ? '' : prefix + inner;
    }
    prefix += quote[0];
    rest = inner.slice(quote[0].length);
  }
}

const inLiteralBlock = (state) => state.fence || state.raw || state.html;

// Indented code can show a closing tag after a blank line.
function indentedCode(line, state) {
  return (
    !inLiteralBlock(state) &&
    (!state.paragraph || state.content !== line) &&
    state.content.startsWith('    ')
  );
}

function hiddenByExample(lines) {
  const definitions = new Set();
  // Definitions may follow their uses. Reuse the block walk to exclude
  // lookalikes in fences, raw blocks and indented code.
  if (lines.some((line) => line.includes(']:'))) scanBlocks(lines, definitions);
  return scanBlocks(lines, definitions);
}

// Measure indentation before deciding whether a line continues the
// paragraph. A new item seen in lookahead becomes the next block's
// first line, so never consume its list markers twice.
function prepareLine(lines, index, state, paragraphDepth = -1) {
  if (state.prepared === index || inLiteralBlock(state)) return;
  lines[index] = containerContent(lines[index], state, paragraphDepth);
  state.prepared = index;
}

function scanBlocks(input, definitions) {
  const lines = input.slice();
  const state = {
    levels: [],
    prepared: -1,
    definitions,
    fence: '',
    html: '',
    nested: [],
    raw: '',
    paragraph: false,
    brokenAttribute: false,
  };
  for (let start = 0; start < lines.length; ) {
    prepareLine(lines, start, state);
    if (indentedCode(lines[start], state)) {
      start++;
      continue;
    }
    start = readExample(state, lines, start);
    if (start === null || state.brokenAttribute) return true;
  }
  return insideExample(state);
}

function insideExample(state) {
  // The approved line starts at column zero, outside every list and
  // quote. Only a top-level fence can still contain it.
  const fenced = state.fence && !state.fenceDepth && !itemColumn(state);
  return Boolean(fenced || state.html || state.nested.length);
}

module.exports = { blank, crossesBlock, hiddenByExample, inlineLinkEnd };
