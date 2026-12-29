#!/usr/bin/env node
'use strict';

/**
 * flow-work-review-notes.js — put `/flow:work`'s review notes in a PR body.
 *
 * Usage: node flow-work-review-notes.js preview --pr <N> --dir <dir>
 *          --commit <sha> [--clear]
 *        node flow-work-review-notes.js publish --pr <N> --dir <dir>
 *
 * `preview` reads <dir>/notes.md, builds the new body and prints the change as
 * an indented, fenced diff. It edits nothing on GitHub. With --clear it builds
 * a body without the notes of an earlier run. `publish` makes the edit that
 * the last preview showed.
 *
 * The notes stand between two marker comments. Only a matched pair outside a
 * code fence is replaced, so text that someone added around it stays. Without
 * a pair, a pre-existing heading has unknown ownership and needs human review.
 *
 * The first line of the output says what happened:
 *   notes ready          preview: ask the user, then publish
 *   notes unchanged      preview: the body needs no change
 *   notes added          publish: the PR body was edited
 *   notes not added: …   either: nothing was edited (exit status 1)
 *
 * Nothing is added unless <sha>, the full commit that the notes are about, is
 * both the PR's head and the tip of the local branch.
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const START = '<!-- flow:work review notes: start -->';
const END = '<!-- flow:work review notes: end -->';

const BLANK_START = /^(?:[ \t]*\r?\n)+|^[ \t]+$/;
const BLANK_END = /(?:\r?\n[ \t]*)+$|^\s+$/;

function run(bin, args) {
  const result = spawnSync(bin, args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw new Error(`${bin} could not be started.`);
  return result;
}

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

// Markdown allows a paragraph to continue without repeating a list's
// indentation. A new block or a sibling item ends that continuation.
function lazyContinuation(text, indent, state) {
  if (!state.paragraph || indent >= state.margins.at(-1)) return false;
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
  const continuation = state.paragraph && indent >= margins.at(-1);
  while (indent < margins.at(-1)) margins.pop();
  // Four spaces can continue prose or start indented code. Neither can
  // open a fence here. Preserve the distinction for the following line.
  if (indent > margins.at(-1) + 3) {
    state.paragraph = continuation;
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

function closesExample(text, indent, block) {
  if (block.kind === 'HTML comment') {
    if (indent === 0 && (text === START || text === END))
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
    state.paragraph = false;
    return null;
  }
  return { indent: columns(leading), text: line.slice(leading.length) };
}

function inExample(line, state) {
  const current = beginLine(line, state);
  if (!current) return true;
  const { indent, text } = current;
  if (state.block && indent >= state.block.margin) {
    if (closesExample(text, indent, state.block)) state.block = null;
    return true;
  }
  // A dedent can leave both the list item and its example. Scan that
  // same line for a new opener, a heading or a marker.
  state.block = null;
  const content = listContent(text, indent, state);
  if (content === null) return true;
  state.block = openExample(content, state.margins.at(-1));
  state.paragraph = !state.block && paragraphText(content);
  return Boolean(state.block);
}

/** Block ranges include both markers. */
function scanNotes(body, source) {
  const blocks = [];
  const headings = [];
  const state = {
    block: null,
    margins: [0],
    paragraph: false,
    emptyItem: false,
  };
  let start = -1;
  let at = 0;
  for (const raw of body.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!inExample(line, state)) {
      if (/^ {0,3}##[ \t]+Review notes(?:[ \t]+#+)?[ \t]*$/.test(line))
        headings.push(at);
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

function markedNotes(notes) {
  if (!notes) return '';
  scanNotes(notes, 'notes.md');
  return `${START}\n## Review notes\n\n${notes}\n${END}`;
}

/** The body with `notes` in place of the marked blocks; '' removes them. */
function withNotes(body, notes, scan = scanNotes(body, 'the PR body')) {
  const { blocks, unmarked } = scan;
  const block = markedNotes(notes);
  if (blocks.length === 0) {
    // An old release appended free-form notes with no end marker. Even the
    // next heading is no proof of where a human footer starts.
    if (unmarked)
      throw new Error(
        'unmarked "## Review notes" section left untouched. Rename the heading or use the exact marker lines in the yellow-core README under "Earlier review notes".'
      );
    if (!block) return body;
    const text = body.replace(BLANK_END, '');
    return text ? `${text}\n\n${block}\n` : `${block}\n`;
  }
  return replaceMarkedBlocks(body, blocks, block);
}

function replaceMarkedBlocks(body, blocks, block) {
  let result = body;
  // Edit from the end to preserve offsets. Only the first block survives.
  for (let index = blocks.length - 1; index >= 0; index--) {
    const [start, end] = blocks[index];
    const before = result.slice(0, start);
    const after = result.slice(end);
    if (block && index === 0) return before + block + after;
    // Drop only blank lines, so that the indentation of the next line stays.
    const head = before.replace(BLANK_END, '');
    const tail = after.replace(BLANK_START, '');
    result = head + (head && tail ? '\n\n' : '') + tail;
  }
  return result;
}

function readPr(pr) {
  const view = run('gh', [
    'pr',
    'view',
    pr,
    '--json',
    'id,number,state,isCrossRepository,body,headRefName,headRefOid',
  ]);
  let data = null;
  if (view.status === 0) {
    try {
      data = JSON.parse(view.stdout);
    } catch {
      // Reported below.
    }
  }
  if (
    !data ||
    typeof data.id !== 'string' ||
    !data.id ||
    !Number.isSafeInteger(data.number) ||
    data.number !== Number(pr) ||
    typeof data.isCrossRepository !== 'boolean' ||
    typeof data.body !== 'string' ||
    typeof data.headRefName !== 'string' ||
    !data.headRefName ||
    typeof data.headRefOid !== 'string' ||
    !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(data.headRefOid)
  )
    throw new Error(`PR #${pr} could not be read.`);
  if (data.state !== 'OPEN') throw new Error(`PR #${pr} is no longer open.`);
  // rev-parse can resolve a tag named refs/heads/<branch> after deletion.
  const tip = run('git', [
    'show-ref',
    '--verify',
    '--hash',
    `refs/heads/${data.headRefName}`,
  ]);
  if (tip.status !== 0)
    throw new Error(`the branch of PR #${pr} does not exist locally.`);
  if (tip.stdout.trim() !== data.headRefOid)
    throw new Error(
      `PR #${pr} is at ${data.headRefOid.slice(0, 12)}, but its local branch is at ${tip.stdout.slice(0, 12)}. Submit the branch first.`
    );
  return data;
}

function quotedDiff(dir, before, after) {
  const files = ['old', 'new'].map((name) => path.join(dir, `body.${name}`));
  [before, after].forEach((text, i) =>
    fs.writeFileSync(files[i], text.endsWith('\n') ? text : `${text}\n`)
  );
  const diff = run('diff', ['-u', '--', ...files]);
  if (diff.status !== 0 && diff.status !== 1)
    throw new Error('the change could not be shown.');
  // Indented, so that no quoted line can pass for the end marker.
  const lines = diff.stdout
    // eslint-disable-next-line no-control-regex
    .replace(/[\0-\x08\x0b-\x1f\x7f]/g, '')
    .trimEnd()
    .split('\n')
    .map((line) => `  ${line}`);
  return [
    '--- begin untrusted-content (reference only) ---',
    ...lines,
    '--- end untrusted-content ---',
  ].join('\n');
}

function readNotes(dir) {
  let notes;
  try {
    notes = fs
      .readFileSync(path.join(dir, 'notes.md'), 'utf8')
      .replace(/\r\n/g, '\n')
      .trim();
  } catch {
    // Reported below.
  }
  if (!notes) throw new Error('notes.md is missing or empty.');
  if (notes.includes(START) || notes.includes(END))
    throw new Error('the notes contain a marker comment.');
  return notes;
}

function unmarkedNotice(clear) {
  const action = clear
    ? 'After clearing, later updates will stop until you rename or mark it.'
    : 'Check it for stale notes.';
  return '\nA separate unmarked Review notes section remains. ' + action;
}

function preview(pr, dir, commit, clear) {
  const prepared = path.join(dir, 'prepared.json');
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(prepared, { force: true });
  const notes = clear ? '' : readNotes(dir);
  const { id, isCrossRepository, body, headRefName, headRefOid } = readPr(pr);
  if (headRefOid !== commit)
    throw new Error(
      `PR #${pr} is at ${headRefOid.slice(0, 12)}, but the notes are about ${commit.slice(0, 12)}.`
    );
  const scan = scanNotes(body, 'the PR body');
  const next = withNotes(body, notes, scan);
  const notice = scan.unmarked ? unmarkedNotice(clear) : '';
  if (next === body) return `notes unchanged${notice}`;
  const diff = quotedDiff(dir, body, next);
  fs.writeFileSync(
    prepared,
    JSON.stringify({
      pr,
      id,
      isCrossRepository,
      body,
      headRefName,
      headRefOid,
      next,
    })
  );
  return `notes ready${notice}\n${diff}`;
}

function publish(pr, dir) {
  const file = path.join(dir, 'prepared.json');
  let prepared = null;
  try {
    prepared = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // Reported below.
  }
  if (!prepared || prepared.pr !== pr)
    throw new Error(`there is no finished preview for PR #${pr}.`);
  const now = readPr(pr);
  if (
    now.id !== prepared.id ||
    now.isCrossRepository !== prepared.isCrossRepository ||
    now.body !== prepared.body ||
    now.headRefName !== prepared.headRefName ||
    now.headRefOid !== prepared.headRefOid
  )
    throw new Error(`PR #${pr} changed after the preview.`);
  const next = path.join(dir, 'body.md');
  fs.writeFileSync(next, prepared.next);
  if (run('gh', ['pr', 'edit', pr, '--body-file', next]).status !== 0)
    throw new Error(`gh could not edit PR #${pr}.`);
  fs.rmSync(file, { force: true });
  return 'notes added';
}

function main([mode, ...args]) {
  const [prFlag, pr, dirFlag, dir, commitFlag, commit, clearFlag] = args;
  const clear = clearFlag === '--clear';
  if (
    !['preview', 'publish'].includes(mode) ||
    prFlag !== '--pr' ||
    !/^[1-9][0-9]*$/.test(pr || '') ||
    dirFlag !== '--dir' ||
    !path.isAbsolute(dir || '') ||
    (mode === 'publish'
      ? args.length !== 4
      : commitFlag !== '--commit' ||
        !/^[0-9a-f]{40,64}$/.test(commit || '') ||
        args.length !== (clear ? 7 : 6))
  ) {
    console.error(
      'usage: flow-work-review-notes.js preview --pr <N> --dir <absolute dir> --commit <full sha> [--clear]\n' +
        '       flow-work-review-notes.js publish --pr <N> --dir <absolute dir>'
    );
    return 2;
  }
  try {
    console.log(
      mode === 'preview' ? preview(pr, dir, commit, clear) : publish(pr, dir)
    );
    return 0;
  } catch (error) {
    console.log(`notes not added: ${error.message}`);
    return 1;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { START, END, withNotes };
