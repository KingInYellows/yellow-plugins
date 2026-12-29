'use strict';

// Recognize the exact lines that can own review notes, preserving the
// original string offsets for publication. This module does no I/O.

const START = '<!-- flow:work review notes: start -->';
const END = '<!-- flow:work review notes: end -->';

function columns(prefix, width = 0) {
  for (const ch of prefix) width += ch === '\t' ? 4 - (width % 4) : 1;
  return width;
}

const THEMATIC_BREAK = /^([*_-])(?:[ \t]*\1){2,}[ \t]*$/;

// An empty list item or a number other than 1 cannot interrupt prose.
function needsParagraphBreak(item, text) {
  return (
    item[0] === text || (/^\d/.test(item[1]) && parseInt(item[1], 10) !== 1)
  );
}

function listMarker(text, inParagraph, uncertainTable = false) {
  const item = /^([-+*]|\d{1,9}[.)])([ \t]+|$)/.exec(text);
  if (!item || (!inParagraph && !uncertainTable)) return item;
  if (!needsParagraphBreak(item, text)) return item;
  if (uncertainTable)
    throw new Error(
      'insert a blank line before the list after the possible table.'
    );
  return null;
}

// Inline tags and autolinks can continue a paragraph. Block tags can
// interrupt it. See https://github.github.com/gfm/#html-blocks.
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

const RAW_TAG = /^<(script|style|pre|textarea)(?:[ \t>]|$)/i;

function blockTag(text) {
  const tag = /^<\/?([a-z][a-z0-9]*)(?:[ \t]|\/?>|$)/i.exec(text);
  return tag && BLOCK_TAGS.has(tag[1].toLowerCase());
}

// A complete tag on its own line can start an HTML block outside a
// paragraph. Consume one attribute at a time, including quoted > signs.
function standaloneTag(text) {
  if (/^<\/[a-z][a-z0-9-]*[ \t]*>[ \t]*$/i.test(text)) return true;
  const tag = /^<[a-z][a-z0-9-]*/i.exec(text);
  if (!tag) return false;
  const attribute =
    /[ \t]+[a-z_:][a-z0-9_.:-]*(?:[ \t]*=[ \t]*(?:[^ \t"'=<>\x60]+|'[^']*'|"[^"]*"))?/iy;
  let offset = tag[0].length;
  attribute.lastIndex = offset;
  while (attribute.test(text)) offset = attribute.lastIndex;
  return /^[ \t]*\/?>[ \t]*$/.test(text.slice(offset));
}

function paragraphText(text) {
  if (!text || /^(?:#{1,6}(?:[ \t]|$)|>)/.test(text)) return false;
  // Use the same openers as htmlExample. A literal "<! note" still
  // belongs to the paragraph, so a following "2." cannot start a list.
  if (text.startsWith('<!--') || rawEnd(text)) return false;
  return !blockTag(text);
}

// On GitHub, 2. cannot interrupt a paragraph even when it contains
// only reference definitions. Keep that context until a block boundary.
// A following Setext heading can stand alone after definitions, so warn
// conservatively without trying to parse link destinations or titles.
const PROSE = { prose: true };
const POSSIBLE_REFERENCE = { prose: true, possibleReference: true };

function tableCells(text) {
  // Only spaces and tabs can pad a table delimiter. Trimming Unicode
  // whitespace here or inside a cell can turn prose into a table.
  return text.replace(/^[ \t]*\||\|[ \t]*$/g, '').split(/(?<!\\)\|/);
}

// A renderer can drop padding at just one outer pipe. Include that
// intermediate width as well as the raw and fully trimmed counts.
function matchesHeader(width, { columns = 1, trimmedColumns = 1 }) {
  return width >= trimmedColumns && width <= columns;
}

// Renderers disagree about pipe-less single columns, whitespace-only
// edge cells and vertical tabs or form feeds in a delimiter. Keep that
// uncertainty until it would change whether a list can interrupt prose.
function tableStart(text, previous) {
  const row = text.replace(/[\v\f]/g, ' ');
  if (!/^[ \t]*[|:-]/.test(row)) return null;
  const cells = tableCells(row);
  if (!matchesHeader(cells.length, previous)) return null;
  if (!cells.every((cell) => /^[ \t]*:?-+:?[ \t]*$/.test(cell))) return null;
  return {
    table: true,
    uncertain:
      !previous.columns ||
      previous.indented ||
      previous.columns !== previous.trimmedColumns ||
      row !== text,
  };
}

function paragraphContext(text, previous) {
  if (!paragraphText(text)) return null;
  if (previous?.table) return previous;
  if (previous?.prose) {
    const table = tableStart(text, previous);
    if (table) return table;
  }
  return paragraphLine(text, previous);
}

// Count only the line immediately above the delimiter. Four spaces can
// continue prose, but renderers disagree on using that line as a header.
function paragraphLine(text, previous, indented = false) {
  const reference = previous?.prose
    ? previous.possibleReference
    : text.startsWith('[');
  const start = reference ? POSSIBLE_REFERENCE : PROSE;
  if (!text.includes('|')) return start;
  return {
    ...start,
    indented,
    columns: tableCells(text).length,
    trimmedColumns: tableCells(text.trim()).length,
  };
}

// A paragraph can continue without repeating a quote marker or a list's
// indentation. A new block still ends that continuation.
function canContinue(indent, { previous, margins }) {
  return previous?.quotedProse || (previous?.prose && indent < margins.at(-1));
}

function lazyContinuation(text, indent, state) {
  if (!canContinue(indent, state)) return false;
  // On GitHub a dedented 2. can start a new list here. The stricter
  // interruption rule applies inside the same container.
  // A standalone tag such as <span> can also leave the list. Passing
  // the old paragraph to openExample would keep the wrong fence margin.
  return (
    paragraphText(text) &&
    !listMarker(text, false) &&
    !THEMATIC_BREAK.test(text) &&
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
    state.previous = state.previous?.prose
      ? paragraphLine(text, state.previous, true)
      : null;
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
    if (text[0] !== previous && THEMATIC_BREAK.test(text)) return '';
    const item = listMarker(
      text,
      continuation,
      !state.quoted && state.previous?.uncertain
    );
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

// These HTML blocks can contain blank lines and literal markers. A
// heading can start on the line immediately following the closer.
function rawEnd(text) {
  const tag = RAW_TAG.exec(text);
  if (tag) return '</' + tag[1].toLowerCase() + '>';
  if (text.startsWith('<?')) return '?>';
  // GitHub folds the case of CDATA but requires an uppercase letter
  // to start a declaration. A lowercase prefix can be literal prose.
  if (/^<!\[CDATA\[/i.test(text)) return ']]>';
  if (/^<![A-Z]/.test(text)) return '>';
  return null;
}

function closesHtmlBlock(text, end) {
  const line = text.toLowerCase();
  if (line.includes(end)) return true;
  // GitHub can resume Markdown after a different raw closing tag.
  // Treating the next marker as literal could pair the opening marker
  // with a later one and erase the text between them.
  if (end.startsWith('</') && /<\/(?:script|style|pre|textarea)>/.test(line))
    throw new Error(
      'match the raw HTML tags or put the example in a code fence.'
    );
  return false;
}

function htmlExample(text, margin, inParagraph) {
  const end = rawEnd(text);
  if (end) {
    if (closesHtmlBlock(text, end)) return null;
    return { margin, kind: 'HTML block', end };
  }
  if (blockTag(text) || (!inParagraph && standaloneTag(text)))
    return { margin, untilBlank: true };
  // Single-line marker comments must still reach the ownership check.
  if (text.startsWith('<!--') && !text.includes('-->'))
    return { margin, kind: 'HTML comment' };
  return null;
}

function openExample(text, margin, inParagraph = false) {
  if (text.startsWith('<')) return htmlExample(text, margin, inParagraph);
  // Markdown has already split the lines. U+2028 and U+2029 are info text.
  const mark = /^(`{3,}|~{3,})(.*)$/s.exec(text);
  if (!mark) return null;
  const [, ticks, info] = mark;
  // A backtick in the info string disqualifies a backtick opener.
  if (ticks[0] === '`' && info.includes('`')) return null;
  return { margin, kind: 'code fence', ticks };
}

function closesExample(text, indent, block, quoted) {
  if (block.end) return closesHtmlBlock(text, block.end);
  if (block.kind === 'HTML comment') {
    if (!quoted && indent === 0 && [START, END].includes(text))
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
    if (state.block?.untilBlank) state.block = null;
    state.previous = null;
    return null;
  }
  return { indent: columns(leading), text: line.slice(leading.length) };
}

// A block like <details> can contain plain heading and fence text
// through the next blank line, even after </details>. A marker inside
// it could belong to an example. Neither boundary is safe to infer.
function exampleContent(line, { indent, text }, state) {
  if (state.block.untilBlank) {
    if (!state.quoted && (line === START || line === END))
      throw new Error(
        'insert a blank line before the review notes marker after HTML.'
      );
    return null;
  }
  if (closesExample(text, indent, state.block, state.quoted))
    state.block = null;
  return null;
}

function lineContent(line, state) {
  const current = beginLine(line, state);
  if (!current) return null;
  const { indent, text } = current;
  if (state.block && indent >= state.block.margin)
    return exampleContent(line, current, state);
  // A dedent can leave both the list item and its example. Scan that
  // same line for a new opener, a heading or a marker.
  state.block = null;
  const within = indent >= state.margins.at(-1);
  const content = listContent(text, indent, state);
  if (content === null) return null;
  state.block = openExample(
    content,
    state.margins.at(-1),
    within && state.previous?.prose
  );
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
function visibleLine(line, state, start) {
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
  // A new list item resets the previous paragraph in lineContent.
  const previous = scope.previous;
  if (content !== null) scope.previous = paragraphContext(content, previous);
  rememberQuotedParagraph(parents, scope.previous);
  if (content !== null && scope === state)
    return { content, previous, margin: state.margins.at(-1) };
  // Pairing the open marker with a later end could swallow a human footer.
  if (line === END && start !== -1)
    throw new Error(
      'resolve the end marker inside the example before editing the review notes.'
    );
  return null;
}

function setextUnderline(line, margin) {
  const underline = /^([ \t]*)-+[ \t]*$/.exec(line);
  if (!underline) return false;
  const indent = columns(underline[1]) - margin;
  return indent >= 0 && indent <= 3;
}

// Only an exact marker pair can authorize an edit. These equivalent H2
// forms just identify older notes to leave alone. A Setext underline
// belongs to the whole paragraph, not just its last line.
function reviewHeading({ content, previous, margin }, lines, index) {
  if (/^##[ \t]+Review[ \t]+notes(?:[ \t]+#+)?[ \t]*$/i.test(content))
    return true;
  if (previous?.table || (previous?.prose && !previous.possibleReference))
    return false;
  let underline = index + 1;
  if (/^Review[ \t]*$/i.test(content)) {
    content += ' ' + lines[underline];
    underline++;
  }
  return (
    /^Review[ \t]+notes[ \t]*$/i.test(content) &&
    setextUnderline(lines[underline], margin)
  );
}

// Keep offsets in the original body even when it mixes CRLF, CR and LF.
function nextLineOffset(body, end) {
  return end + (body.startsWith('\r\n', end) ? 2 : 1);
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
  const lines = body.split(/\r\n?|\n/);
  for (const [index, line] of lines.entries()) {
    const visible = visibleLine(line, state, start);
    if (visible) {
      if (reviewHeading(visible, lines, index)) headings.push(at);
      else if (line === START) start = at;
      else if (line === END && start !== -1) {
        blocks.push([start, at + line.length]);
        start = -1;
      }
    }
    at = nextLineOffset(body, at + line.length);
  }
  // Only named examples require an explicit closer. The end of the body
  // also ends a blank-line-delimited HTML block.
  if (state.block?.kind)
    throw new Error(
      `close the unfinished ${state.block.kind} in ${source} first.`
    );
  const unmarked = headings.some(
    (pos) => !blocks.some(([from, to]) => from < pos && pos < to)
  );
  return { blocks, unmarked, needsBlankLine: Boolean(state.block?.untilBlank) };
}

module.exports = { START, END, scanNotes };
