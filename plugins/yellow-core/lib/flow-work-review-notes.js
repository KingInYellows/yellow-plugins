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

const { START, END, scanNotes } = require('./flow-work-review-markdown');

const BLANK_START = /^(?:[ \t]*[\r\n])+|^[ \t]+$/;
const BLANK_END = /(?:[\r\n][ \t]*)+$|^\s+$/;

function run(bin, args) {
  const result = spawnSync(bin, args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw new Error(`${bin} could not be started.`);
  return result;
}

function markedNotes(notes) {
  if (!notes) return '';
  const { needsBlankLine } = scanNotes(notes, 'notes.md');
  return `${START}\n## Review notes\n\n${notes}${needsBlankLine ? '\n' : ''}\n${END}`;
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
        'unmarked "Review notes" section left untouched. Rename the heading or use the exact marker lines in the yellow-core README under "Earlier review notes".'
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

function matchesPrUrl(value, pr) {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const { host, pathname } = new URL(value);
  const match = /^\/[\w-]+\/[\w.-]+\/pull\/([1-9]\d*)$/.exec(pathname);
  return value === `https://${host}${pathname}` && match?.[1] === pr;
}

function readPr(pr) {
  const view = run('gh', [
    'pr',
    'view',
    pr,
    '--json',
    'id,url,number,state,isCrossRepository,body,headRefName,headRefOid',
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
    !matchesPrUrl(data.url, pr) ||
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
  // diff reads LF-delimited lines. Only normalize its display copies.
  [before, after].forEach((text, i) =>
    fs.writeFileSync(files[i], text.replace(/\r\n?/g, '\n'))
  );
  const diff = run('diff', ['-u', '--', ...files]);
  if (diff.status !== 0 && diff.status !== 1)
    throw new Error('the change could not be shown.');
  const output =
    diff.status === 0
      ? 'Only line endings changed. The marked notes will use LF.'
      : diff.stdout;
  // Indented, so that no quoted line can pass for the end marker.
  const lines = output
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
      .replace(/\r\n?/g, '\n')
      .trim();
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('notes.md could not be read.');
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
  const { id, url, isCrossRepository, body, headRefName, headRefOid } =
    readPr(pr);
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
      url,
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
    now.url !== prepared.url ||
    now.isCrossRepository !== prepared.isCrossRepository ||
    now.body !== prepared.body ||
    now.headRefName !== prepared.headRefName ||
    now.headRefOid !== prepared.headRefOid
  )
    throw new Error(`PR #${pr} changed after the preview.`);
  const next = path.join(dir, 'body.md');
  fs.writeFileSync(next, prepared.next);
  // A number alone would resolve the default repository again after the check.
  if (run('gh', ['pr', 'edit', now.url, '--body-file', next]).status !== 0)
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
