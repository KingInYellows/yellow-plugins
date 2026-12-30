/**
 * `/flow:work` adds review notes to a PR body through
 * `lib/flow-work-review-notes.js` (CLAUDE-492). A stand-in `gh` holds the PR.
 */
import { execFileSync, spawnSync } from 'child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CORE = join(__dirname, '..', '..', 'plugins', 'yellow-core');
const HELPER = join(CORE, 'lib', 'flow-work-review-notes.js');
const WORK = readFileSync(join(CORE, 'commands', 'flow', 'work.md'), 'utf8');
const START = '<!-- flow:work review notes: start -->';
const END = '<!-- flow:work review notes: end -->';
const block = (notes: string) =>
  `${START}\n## Review notes\n\n${notes}\n${END}`;

let tmp: string;
let repo: string;
let dir: string;
let noted: string;

const pr = () => JSON.parse(readFileSync(join(tmp, 'pr.json'), 'utf8'));
const setPr = (change: object) =>
  writeFileSync(
    join(tmp, 'pr.json'),
    JSON.stringify({
      ...(existsSync(join(tmp, 'pr.json')) ? pr() : {}),
      ...change,
    })
  );
const edits = () =>
  existsSync(join(tmp, 'edits'))
    ? readFileSync(join(tmp, 'edits'), 'utf8').trim().split('\n').length
    : 0;
const git = (...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
    { cwd: repo, encoding: 'utf8' }
  ).trim();

function helper(mode: string, ...extra: string[]) {
  const result = spawnSync(
    process.execPath,
    [
      HELPER,
      mode,
      '--pr',
      '7',
      '--dir',
      dir,
      ...(mode === 'preview' ? ['--commit', noted] : []),
      ...extra,
    ],
    {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${tmp}/bin:${process.env.PATH}`,
        STATE: tmp,
      },
    }
  );
  return {
    out: result.stdout,
    first: result.stdout.split('\n')[0],
    status: result.status,
  };
}

/** Preview and publish `notes`, or clear them, and return the new body. */
function apply(body: string, notes: string | null) {
  setPr({ body });
  mkdirSync(dir, { recursive: true });
  if (notes !== null) writeFileSync(join(dir, 'notes.md'), notes);
  const preview = helper('preview', ...(notes === null ? ['--clear'] : []));
  expect(preview).toMatchObject({ first: 'notes ready', status: 0 });
  expect(pr().body).toBe(body);
  expect(helper('publish')).toMatchObject({ first: 'notes added', status: 0 });
  return pr().body;
}

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'flow-work-notes-'));
  repo = join(tmp, 'repo');
  dir = join(tmp, 'scratch', 'pr-7');
  mkdirSync(repo);
  mkdirSync(join(tmp, 'bin'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(tmp, 'bin', 'gh'),
    `#!${process.execPath}
const fs = require('fs');
const [, verb, target, flag, value] = process.argv.slice(2);
const state = process.env.STATE;
const other = state + '/other.json';
const file = target === '7' && fs.existsSync(other) ? other : state + '/pr.json';
const pr = JSON.parse(fs.readFileSync(file));
if ((target !== '7' && target !== pr.url) || fs.existsSync(state + '/' + verb + '-fails')) process.exit(1);
if (verb === 'view' && flag === '--json') {
  process.stdout.write(JSON.stringify(Object.fromEntries(value.split(',').map(k => [k, pr[k]]))));
  const pending = state + '/switch-after-view';
  if (fs.existsSync(pending)) fs.renameSync(pending, other);
}
if (verb === 'edit' && flag === '--body-file') {
  fs.appendFileSync(process.env.STATE + '/edits', 'edit\\n');
  fs.writeFileSync(file, JSON.stringify({ ...pr, body: fs.readFileSync(value, 'utf8') }));
}
`
  );
  chmodSync(join(tmp, 'bin', 'gh'), 0o755);
  git('init', '-q', '-b', 'feat/x');
  git('commit', '-q', '--allow-empty', '-m', 'test: head');
  noted = git('rev-parse', 'HEAD');
  setPr({
    id: 'PR_node7',
    url: 'https://github.com/owner/repo/pull/7',
    number: 7,
    state: 'OPEN',
    isCrossRepository: false,
    body: 'Hi',
    headRefName: 'feat/x',
    headRefOid: noted,
  });
  writeFileSync(join(dir, 'notes.md'), 'security-sentinel failed\n');
});

afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe('flow-work-review-notes', () => {
  it.each([
    '## Review notes',
    '   ## Review notes  ',
    '## Review notes ##',
    '## Review Notes',
    '[docs]: /url\nReview notes\n---',
    'review NOTES\n---',
    'Review\nnotes\n---',
    '| Column |\n---\nReview notes\n---',
    `${START}\n## Review notes`,
    '## Review  notes',
    '##\tReview\tnotes  ###',
    'Review notes\r\n-----',
    '   Review \t notes\t\r\n  -  ',
    '- ## Review notes',
    '- Review notes\n  ---',
    '- first\n- Review notes\n  ---',
    '- outer\n  - Review notes\n    ---',
    '1. Review\n   notes\n   ---',
  ])(
    'refuses to duplicate or clear an unmarked %s and forgets the old preview',
    (heading) => {
      const body = `Before\r\n\r\n${heading}\r\n\r\nold\r\n\r\n    footer\r\n`;
      for (const args of [[], ['--clear']]) {
        setPr({ body: 'Before' });
        expect(helper('preview').first).toBe('notes ready');
        setPr({ body });
        const result = helper('preview', ...args);
        expect(result.status).toBe(1);
        expect(result.first).toMatch(/^notes not added: .*unmarked/);
        expect(result.first).toContain('Earlier review notes');
        expect(helper('publish').first).toMatch(/no finished preview/);
        expect(pr().body).toBe(body);
        expect(edits()).toBe(0);
      }
    }
  );

  it.each([
    '> ## Review notes\n> example',
    '- > ## Review notes',
    '> Name\n> | --- |\n> 2. ## Review notes',
    '- ~~~md\n  ## Review notes\n  ~~~',
    '- Review notes\n---',
    '- Review notes\n      ---',
    '- prose\n  Review notes\n  ---',
  ])('keeps %j when publishing or clearing the real notes', (sample) => {
    expect(apply(sample, 'new')).toBe(sample + '\n\n' + block('new') + '\n');
    expect(apply(pr().body, null)).toBe(sample);
  });

  it('reports an unreadable notes file without leaking its path', () => {
    rmSync(join(dir, 'notes.md'));
    mkdirSync(join(dir, 'notes.md'));
    const result = helper('preview');
    expect(result.status).toBe(1);
    expect(result.first).toBe('notes not added: notes.md could not be read.');
    expect(edits()).toBe(0);
  });

  it('allows marked migration and preserves the human footer on clear', () => {
    const before = 'Intro  \n\n';
    const after = '\n\n    human footer\n';
    const migrated = before + block('old') + after;
    expect(apply(migrated, 'new')).toBe(before + block('new') + after);
    expect(apply(pr().body, null)).toBe(before + after.slice(2));
    const example = '~~~md\n## Review notes\n~~~\n\n## Review notes from QA';
    expect(apply(example, 'new')).toBe(`${example}\n\n${block('new')}\n`);
  });

  it('does not create hidden notes when a fence is unfinished', () => {
    setPr({ body: 'Intro\n~~~md\nexample' });
    expect(helper('preview').first).toMatch(/fence/);
    expect(helper('preview', '--clear').first).toMatch(/fence/);
    setPr({ body: 'Intro' });
    writeFileSync(join(dir, 'notes.md'), '~~~\nexample');
    expect(helper('preview').first).toMatch(/fence/);
    expect(helper('publish').first).toMatch(/no finished preview/);
    expect(edits()).toBe(0);
  });

  it('keeps the last proposal on a usage error and drops it on a failed new preview', () => {
    const prepared = join(dir, 'prepared.json');
    expect(helper('preview').first).toBe('notes ready');
    const prior = readFileSync(prepared);
    expect(helper('preview', '--unknown').status).toBe(2);
    expect(readFileSync(prepared)).toEqual(prior);
    rmSync(join(dir, 'notes.md'));
    expect(helper('preview').first).toMatch(/missing or empty/);
    expect(existsSync(prepared)).toBe(false);
    expect(edits()).toBe(0);
  });

  it('keeps headings and fence examples in a multiline HTML comment out of the scan', () => {
    const before = '<!-- example\n## Review notes\n```sh\n-->\n\n';
    expect(apply(before + block('old'), 'new')).toBe(before + block('new'));
    setPr({ body: before + '## Review notes\n\nstale' });
    expect(helper('preview').first).toMatch(/unmarked/);
    setPr({ body: '<!-- unfinished' });
    expect(helper('preview').first).toMatch(
      /unfinished HTML comment in the PR body/
    );
    setPr({ body: 'Hi' });
    writeFileSync(join(dir, 'notes.md'), '<!-- unfinished');
    expect(helper('preview').first).toMatch(
      /unfinished HTML comment in notes.md/
    );
    expect(edits()).toBe(1);
  });

  it.each(['pre', 'script', 'style', 'textarea'])(
    'recognizes a heading immediately after a closed %s block',
    (tag) => {
      const example = '<' + tag + '>\nExample\n</' + tag + '>';
      setPr({ body: example + '\nReview notes\n---' });
      expect(helper('preview').first).toMatch(/unmarked/);
      expect(helper('preview', '--clear').first).toMatch(/unmarked/);
      expect(edits()).toBe(0);
    }
  );

  it('protects a footer after a hidden end marker in an open managed block', () => {
    const body = block('old\n<pre>') + '\n</pre>\n\nHuman footer\n' + END;
    setPr({ body });
    for (const args of [[], ['--clear']]) {
      expect(helper('preview', ...args)).toMatchObject({
        first: expect.stringMatching(/end marker.*example/),
        status: 1,
      });
      expect(helper('publish').status).toBe(1);
    }
    expect(pr().body).toBe(body);
    expect(edits()).toBe(0);
  });

  it('recognizes bare CR before a legacy heading and preserves mixed offsets', () => {
    const before = 'Intro\r\rDetails\r\n\r';
    const after = '\r\r    Human footer\r';
    setPr({ body: 'Intro\r\r## Review notes\r\rOld notes' });
    expect(helper('preview').first).toMatch(/unmarked/);
    expect(helper('preview', '--clear').first).toMatch(/unmarked/);
    expect(edits()).toBe(0);

    const body = before + block('old').replaceAll('\n', '\r') + after;
    setPr({ body });
    const { out } = helper('preview', '--clear');
    expect(out).toContain('   Details\n');
    expect(out).toContain('  -' + START + '\n');
    expect(out).toContain('  -' + END + '\n');
    expect(out).toContain('       Human footer\n');
    expect(pr().body).toBe(body);
    expect(apply(body, 'new')).toBe(before + block('new') + after);
    expect(apply(body, null)).toBe('Intro\r\rDetails\n\n    Human footer\r');
  });

  it('shows when only the line endings of the marked notes will change', () => {
    const body = block('security-sentinel failed').replaceAll('\n', '\r\n');
    setPr({ body });
    expect(helper('preview').out).toContain('Only line endings changed');
    expect(pr().body).toBe(body);
    expect(helper('publish').first).toBe('notes added');
    expect(pr().body).toBe(block('security-sentinel failed'));
  });

  it('keeps marker examples in consecutive fences with Unicode separators', () => {
    for (const [ticks, separator] of [
      ['~~~', '\u2028'],
      ['```', '\u2029'],
    ]) {
      const sample = [
        ticks + 'js' + separator + 'example',
        block('literal'),
        ticks,
        '',
        ticks + 'sh',
        'echo ok',
        ticks,
      ].join('\n');
      const body = sample + '\n\n' + block('old');
      expect(apply(body, 'new')).toBe(sample + '\n\n' + block('new'));
      expect(apply(body, null)).toBe(sample);
    }
  });

  it('protects raw preformatted samples even when they contain marker lines', () => {
    const sample =
      '<PRE class="snippet">\n' + block('sample') + '\n~~~\n</PRE>';
    const body = sample + '\n\n' + block('old');
    expect(apply(body, 'new')).toBe(sample + '\n\n' + block('new'));
    expect(apply(body, null)).toBe(sample);
    setPr({ body: '<pre>\n' + block('example') });
    expect(helper('preview', '--clear').first).toMatch(/unfinished HTML/);
  });

  it.each([
    '<pre>\n</script>\n' + block('old') + '\n</pre>',
    block('old\n<pre>\n</script>') + '\n\nHuman footer\n</pre>\n' + END,
    '<style></TEXTAREA>\n' + block('old') + '\n</style>',
  ])('stops at mismatched raw HTML around markers in %s', (body) => {
    setPr({ body });
    for (const args of [[], ['--clear']]) {
      const preview = helper('preview', ...args);
      expect(preview.first).toMatch(/raw HTML/);
      expect(preview.status).toBe(1);
      expect(helper('publish').status).toBe(1);
    }
    expect(pr().body).toBe(body);
    expect(edits()).toBe(0);
  });

  it('ignores heading and fence text until a blank line ends an HTML block', () => {
    const sample =
      '<details>\n<summary>Example</summary>\n## Review notes\n</details>';
    setPr({ body: sample });
    expect(helper('preview', '--clear').first).toBe('notes unchanged');
    expect(apply(sample, 'new')).toBe(sample + '\n\n' + block('new') + '\n');
    const before = sample + '\n~~~\n \t\n';
    expect(apply(before + block('old'), 'new')).toBe(before + block('new'));
    setPr({ body: before + '## Review notes' });
    expect(helper('preview').first).toMatch(/unmarked/);
    expect(helper('preview', '--clear').first).toMatch(/unmarked/);
  });

  it('distinguishes standalone tags from markup in a paragraph', () => {
    for (const tag of ['<span>', '<SEARCH class="x">']) {
      setPr({ body: tag + '\n## Review notes' });
      expect(helper('preview', '--clear').first).toBe('notes unchanged');
      for (const inline of [tag + 'text', 'before\n' + tag]) {
        setPr({ body: inline + '\n## Review notes' });
        expect(helper('preview').first).toMatch(/unmarked/);
      }
    }
    expect(edits()).toBe(0);
  });

  it('leaves an HTML block with its list item or quote', () => {
    for (const prefix of ['- <details>\n  ~~~', '> <div>\n> ~~~']) {
      setPr({ body: prefix + '\nReview notes\n---' });
      expect(helper('preview').first).toMatch(/unmarked/);
      expect(helper('preview', '--clear').first).toMatch(/unmarked/);
    }
    expect(edits()).toBe(0);
  });

  it('can update and clear notes ending in HTML without claiming an ambiguous start', () => {
    const notes = '<details>\n<summary>Run</summary>\n~~~\n</details>';
    const footer = '\n\nHuman footer';
    const body = block(notes + '\n') + footer;
    expect(apply(block('old') + footer, notes)).toBe(body);
    expect(apply(body, 'fresh')).toBe(block('fresh') + footer);
    expect(apply(body, null)).toBe('Human footer');
    setPr({ body: '<div>\n' + block('sample') + '\n</div>' });
    expect(helper('preview').first).toMatch(/blank line/);
    expect(helper('preview', '--clear').first).toMatch(/blank line/);
    expect(edits()).toBe(3);
  });

  it('refuses an unmatched start followed by an end marker in a human HTML sample', () => {
    const original =
      START + '\nOld notes\n\nHuman footer\n\n<div>\n' + END + '\n</div>';
    setPr({ body: original });
    expect(helper('preview', '--clear').first).toMatch(/blank line/);
    expect(helper('preview').first).toMatch(/blank line/);
    expect(pr().body).toBe(original);
    expect(edits()).toBe(0);
  });

  it.each([
    ['<![CDATA[', ']]>'],
    ['<?example', '?>'],
  ])('protects literal markers inside %s examples', (open, close) => {
    const sample = open + '\n' + block('sample') + '\n' + close;
    const body = sample + '\n\n' + block('old');
    expect(apply(body, 'new')).toBe(sample + '\n\n' + block('new'));
    expect(apply(body, null)).toBe(sample);
    setPr({ body: sample + '\n## Review notes' });
    expect(helper('preview').first).toMatch(/unmarked/);
    setPr({ body: open + '\n' + block('sample') });
    expect(helper('preview', '--clear').first).toMatch(/unfinished HTML/);
  });

  it('opens a new ordered list after a dedented bullet on GitHub', () => {
    const before = '-   first\n2. prose\n   ~~~sh\n   echo ok\n~~~\n~~~';
    const after = '~~~\n~~~md\n~~~';
    const body = before + '\n\n' + block('old') + '\n\n' + after;
    expect(apply(body, 'new')).toBe(
      before + '\n\n' + block('new') + '\n\n' + after
    );
    expect(apply(body, null)).toBe(before + '\n\n' + after);
  });

  it('ends a continuation fence when the list ends, before a second fenced example', () => {
    const before = '- Example\n  ```sh\n  echo ok\n';
    const after = '\n\n```md\n' + block('sample') + '\n```';
    setPr({ body: before + '## Review notes\n\nstale' + after });
    for (const args of [[], ['--clear']])
      expect(helper('preview', ...args).first).toMatch(/unmarked/);
    expect(edits()).toBe(0);
    expect(apply(before + block('old') + after, 'new')).toBe(
      before + block('new') + after
    );
  });

  it('leaves a multiline comment with its list item on dedent', () => {
    for (const comment of ['- Example\n  <!-- hidden', '- <!-- hidden']) {
      setPr({ body: comment + '\n## Review notes\n\nstale\n\n<!-- end -->' });
      for (const args of [[], ['--clear']])
        expect(helper('preview', ...args).first).toMatch(/unmarked/);
    }
    expect(edits()).toBe(0);
  });

  it('does not turn a thematic break or continued paragraph into a list', () => {
    for (const line of [
      '* * *',
      '- - -',
      'paragraph\n2. example',
      'paragraph\n+',
    ]) {
      const before = line + '\n   ```sh\n   echo ok\n```\n';
      setPr({
        body: before + '## Review notes\n\nstale\n\n```md\nsample\n```',
      });
      expect(helper('preview').first).toMatch(/unmarked/);
      expect(helper('preview', '--clear').first).toMatch(/unmarked/);
    }
    expect(edits()).toBe(0);
  });

  it('finds a visible legacy heading after a fenced list example', () => {
    for (const example of [
      '- ```sh\n  echo ok\n  ```',
      '1. ~~~md\n   example\n   ~~~',
      '10. ```sh\n    echo ok\n    ```',
      '  - ~~~md\n    example\n       ~~~',
      '10.\t```sh\n\techo ok\n\t```',
      '1. Example\n   ```sh\n   echo ok\n      ```',
      '10. Example\n\n    ~~~md\n    example\n       ~~~',
      '- Outer\n  - Inner\n    ~~~md\n    example\n    ~~~\n  ```\n  ok\n    ```',
      '> ```sh\n> example\n> ```',
      '    ```sh',
      '\t~~~',
    ]) {
      setPr({ body: `${example}\n\n## Review notes\n\nstale` });
      for (const args of [[], ['--clear']])
        expect(helper('preview', ...args).first).toMatch(/unmarked/);
    }
    expect(edits()).toBe(0);
  });

  it('updates only the managed block between a list fence and another example', () => {
    const before = '- task\n  - ```sh\n    echo ok\n    ```\n\n';
    const after = '\n\n```text\n' + block('example') + '\n```\n';
    const body = before + block('old') + after;
    expect(apply(body, 'new')).toBe(before + block('new') + after);
    expect(apply(body, null)).toBe(before + after.slice(2));
  });

  it('leaves fenced markers after an empty item and a blank line untouched', () => {
    for (const empty of ['-', '1.', '  +   ', '10)\t']) {
      const sample =
        empty + '\n\n  ```md\n' + block('sample') + '\n```\n```sh\nok\n```';
      setPr({ body: sample });
      expect(helper('preview', '--clear').first).toBe('notes unchanged');
      expect(apply(sample, 'new')).toBe(sample + '\n\n' + block('new') + '\n');
      expect(apply(pr().body, null)).toBe(sample);
    }
  });

  it('keeps list margins when prose continues outside the item indent', () => {
    for (const sample of [
      '- first\ncontinued\n\n  ```sh\n  echo ok\n    ```',
      '- first\n<em>next</em>\n\n  ~~~sh\n  echo ok\n    ~~~',
      '- first\n<https://example.org>\n\n  ~~~sh\n  echo ok\n    ~~~',
      '10. first\n  continued\nagain\n\n    ~~~sh\n    echo ok\n       ~~~',
      '- outer\n  + inner\ncontinued\n\n    ```\n    ok\n    ```',
    ]) {
      setPr({ body: sample });
      expect(helper('preview', '--clear').first).toBe('notes unchanged');
      expect(apply(sample, 'new')).toBe(sample + '\n\n' + block('new') + '\n');
      expect(apply(pr().body, null)).toBe(sample);
    }
  });

  it('protects a literal example after a standalone span leaves a list', () => {
    const example = [
      '- first',
      '<span>',
      '',
      '  ~~~sh',
      '  echo ok',
      '    ~~~',
      block('manual example'),
      '~~~md',
      '~~~',
    ].join('\n');
    const body = example + '\n\n' + block('old');
    expect(apply(body, 'new')).toBe(example + '\n\n' + block('new'));
    expect(apply(body, null)).toBe(example);
  });

  it('protects fenced markers after a block tag leaves a list paragraph', () => {
    for (const tag of [
      '<details open>',
      '</details>',
      '<search>',
      '<SUMMARY>More</SUMMARY>',
    ]) {
      const example =
        '- first\n' +
        tag +
        '\n\n  ~~~md\n' +
        block('sample') +
        '\n~~~\n~~~sh\nok\n~~~';
      setPr({ body: example });
      expect(helper('preview', '--clear').first).toBe('notes unchanged');
      expect(apply(example, 'new')).toBe(
        example + '\n\n' + block('new') + '\n'
      );
    }
  });

  it('ends a list on a dedented heading, comment, rule or quote', () => {
    for (const line of ['## Heading', '<!-- note -->', '- - -', '> quoted']) {
      const before = '- first\n' + line + '\n\n  ```sh\n  echo ok\n```\n\n';
      setPr({ body: before + '## Review notes\n\nstale' });
      expect(helper('preview').first).toMatch(/unmarked/);
    }
    expect(edits()).toBe(0);
  });

  it('keeps literal declaration prefixes in the paragraph before a fenced marker pair', () => {
    const sample = (prefix: string) =>
      'Intro\n' +
      prefix +
      '\n2. prose\n   ~~~md\n' +
      block('sample') +
      '\n~~~\n~~~md\nok\n~~~';
    for (const prefix of ['<! note', '<!>', '<!doctype html>']) {
      const body = sample(prefix);
      setPr({ body });
      expect(helper('preview', '--clear').first).toBe('notes unchanged');
      expect(pr().body).toBe(body);
      const updated = apply(body, 'new');
      expect(updated).toBe(body + '\n\n' + block('new') + '\n');
      expect(apply(updated, null)).toBe(body);
    }
    for (const prefix of [
      '<!DOCTYPE html>',
      '<![cdata[done]]>',
      '<!-- x -->',
    ]) {
      expect(apply(sample(prefix), 'new')).toBe(
        sample(prefix).replace(block('sample'), block('new'))
      );
    }
  });

  it('keeps an indented paragraph continuation before a numbered line', () => {
    const before =
      'Intro\n    continued\n2. prose\n   ```sh\n   echo ok\n```\n\n';
    setPr({ body: before + '## Review notes\n\nstale' });
    expect(helper('preview').first).toMatch(/unmarked/);
    expect(helper('preview', '--clear').first).toMatch(/unmarked/);
    expect(edits()).toBe(0);
  });

  it('refuses to use a marker to close an earlier HTML comment', () => {
    for (const marker of [START, END]) {
      setPr({ body: '<!-- unfinished\n' + marker + '\n\n' + block('old') });
      for (const args of [[], ['--clear']]) {
        expect(helper('preview', ...args).first).toMatch(
          /unfinished HTML comment/
        );
      }
    }
    expect(edits()).toBe(0);
  });

  it('keeps a lazy continuation inside the quote before a new ordered list', () => {
    for (const before of [
      '> quote\ncontinued',
      '> outer\n> > nested\ncontinued\nanother line',
      '> - list\ncontinued',
    ]) {
      const example = before + '\n2. ~~~sh\n   echo ok\n   ~~~';
      setPr({ body: example });
      expect(helper('preview', '--clear').first, before).toBe(
        'notes unchanged'
      );
      expect(apply(example, 'new')).toBe(
        example + '\n\n' + block('new') + '\n'
      );
      expect(apply(pr().body, null)).toBe(example);
    }
  });

  it('excludes a table row from Setext detection until the table ends', () => {
    const table = 'Name | Link\n--- | ---';
    const title = 'Review notes\n-----';
    const example = table + '\n' + title;
    expect(apply(example, 'new')).toBe(example + '\n\n' + block('new') + '\n');
    expect(apply(pr().body, null)).toBe(example);
    setPr({ body: table + '\n\n' + title });
    expect(helper('preview').first).toMatch(/unmarked/);
    expect(helper('preview', '--clear').first).toMatch(/unmarked/);
  });

  it.each([
    '---\u00a0| ---',
    '--- |\u2003---',
    '--- | ---\u2028',
    '\u3000| --- | --- |',
    '| --- | --- |\u00a0',
    '\t\f--- | ---',
    '    continued\n--- | ---',
    '\tName | Link | Extra\n--- | ---',
  ])('keeps fenced human notes when %j is part of the paragraph', (tail) => {
    // The numbered line is prose. The indented fence opens the example.
    const example = [
      'Intro',
      'Name | Link',
      tail,
      '2. ~~~sh',
      '   echo ok',
      '   ~~~',
      block('manual example'),
      '~~~md',
      '~~~',
    ].join('\n');
    const body = example + '\n\n' + block('old');
    const updated = apply(body, 'new');
    const cleared = apply(body, null);
    expect(updated).toBe(example + '\n\n' + block('new'));
    expect(cleared).toBe(example);
  });

  const listAndExample = [
    '2. ~~~sh',
    '   echo ok',
    '   ~~~',
    '',
    '~~~',
    block('manual example'),
    '~~~',
    '',
    '~~~sh',
    'echo 2',
    '~~~',
  ].join('\n');

  it.each(['--- | ---', '| :---\t|\t---: |\t'])(
    'keeps fenced human notes after a table immediately following prose with %j',
    (row) => {
      const example = ['Intro', 'Name | Link', row, listAndExample].join('\n');
      const body = example + '\n\n' + block('old');
      expect(apply(body, 'new')).toBe(example + '\n\n' + block('new'));
      expect(apply(body, null)).toBe(example);
    }
  );

  it.each([
    ['Name', '| --- |'],
    ['Name | Link |\u00a0', '--- | ---'],
    ['Name | Link', '---\v| ---'],
    ['Name | Link', '\v--- | ---'],
    ['Name | Link', '\f--- | ---'],
    ['Name | Link', ' \f\t\v| :--- | ---: |'],
    ['\v| Name | Link |\f', '--- | --- | ---'],
    ['    Name | Link', '--- | ---'],
    ['Name | Link\n\tName | Link', '--- | ---'],
  ])(
    'stops when %j and %j give the following list two possible fence margins',
    (header, row) => {
      const before = ['Intro', header, row].join('\n');
      const body = before + '\n' + listAndExample + '\n\n' + block('old');
      setPr({ body });
      for (const args of [[], ['--clear']])
        expect(helper('preview', ...args).first).toMatch(
          /blank line before the list/
        );
      expect(pr().body).toBe(body);
      expect(edits()).toBe(0);
      const separated = before + '\n\n' + listAndExample;
      expect(apply(separated + '\n\n' + block('old'), null)).toBe(separated);
    }
  );

  it('recognizes ordered code samples after a paragraph break or table', () => {
    for (const before of [
      '[docs]: https://example.org',
      ' [one]: <docs/read me> "Manual"\n[ref]: /link',
      '[foo\nbar]: /url',
      '[one\ntwo\nthree\\]]:\n  <docs here> "Long\ntitle"',
      '[docs]:\n  https://example.org\n  "Title"',
      'Name | Link\n:--- | ---:\nHelp | [docs]',
      'Intro\nName | Link\n--- | ---',
    ]) {
      const gap = before.includes('|') ? '\n' : '\n\n';
      const example = before + gap + '2. ~~~sh\n   echo ok\n   ~~~';
      setPr({ body: example });
      expect(helper('preview', '--clear').first, before).toBe(
        'notes unchanged'
      );
      expect(apply(example, 'new')).toBe(
        example + '\n\n' + block('new') + '\n'
      );
      expect(apply(pr().body, null)).toBe(example);
    }
  });

  it('preserves a fenced marker sample after a quote or reference definition', () => {
    for (const reference of [
      '[docs]: /docs "Multi\nline title"',
      '> quote\ncontinued',
      '[foo\nbar]: /docs',
      '[docs]:\n    /docs\n    "One\n    more line"',
      "[docs]:\n  /docs\n  'Read the \\'guide\\'\n  for details'",
      '[docs]: <help docs> (A title\nwith a \\) in it\nand more)',
      '[docs]: /doc(v1(2)) "A title"',
      '[docs]:\n  /docs\\(',
      '[docs]: <help\\> docs(>',
    ]) {
      const sample = [
        reference.startsWith('>') ? reference : reference + '\n',
        '2. prose',
        '   ~~~sh',
        '   echo ok',
        '~~~',
        block('sample'),
        '~~~md',
        '~~~',
      ].join('\n');
      setPr({ body: sample });
      expect(helper('preview', '--clear').first, reference).toBe(
        'notes unchanged'
      );
      expect(apply(sample, 'new')).toBe(sample + '\n\n' + block('new') + '\n');
      expect(apply(pr().body, 'again')).toBe(
        sample + '\n\n' + block('again') + '\n'
      );
      expect(apply(pr().body, null)).toBe(sample);
    }
  });

  it('uses GitHub fence boundaries when 2. follows a definition without a blank line', () => {
    for (const reference of [
      '[docs]: /link',
      '[foo\nbar]: /docs "A\nlong title"',
    ]) {
      const before = reference + '\n2. prose\n   ~~~sh\n   echo ok\n~~~';
      const after = '~~~md\n~~~';
      const body = before + '\n\n' + block('old') + '\n\n' + after;
      expect(apply(body, 'new')).toBe(
        before + '\n\n' + block('new') + '\n\n' + after
      );
      expect(apply(body, null)).toBe(before + '\n\n' + after);
    }
  });

  it('lets only 1. interrupt a reference paragraph to open an ordered example', () => {
    const prefix = '[docs]: /link\n';
    const code = '. ~~~sh\n   echo ok\n   ~~~';
    setPr({ body: prefix + '2' + code });
    expect(helper('preview', '--clear').first).toMatch(/unfinished .*fence/);
    expect(edits()).toBe(0);
    const sample = prefix + '1' + code;
    expect(apply(sample, 'new')).toBe(sample + '\n\n' + block('new') + '\n');
    expect(apply(pr().body, null)).toBe(sample);
  });

  it('allows updates after an invalid reference and a closed fence', () => {
    for (const ref of [
      '/url(',
      '/url)',
      '/url)(',
      '/url(\\)',
      '<unclosed\\>',
    ]) {
      const example =
        '[docs]: ' + ref + '\n2. prose\n   ~~~sh\n   echo ok\n~~~';
      const body = example + '\n\n' + block('old');
      expect(apply(body, 'new'), ref).toBe(example + '\n\n' + block('new'));
      expect(apply(body, null), ref).toBe(example);
    }
  });

  it('keeps reference-like prose inside a paragraph', () => {
    for (const before of [
      'Intro\n[docs]: https://example.org',
      '[docs]: a sentence without a link',
      '[foo\nbar] no colon',
      '[foo\n[inner]]: /url',
      '[foo\n\nbar]: /url',
      '> ### Heading\nnew paragraph',
      '> quote\n\nnew paragraph',
      '> ~~~md\n> sample\nnew paragraph',
      '[docs]: /docs "unfinished\ntitle',
      '[docs]: /docs (invalid\n(nested))',
      '[docs]: /docs "first\nsecond" trailing text',
      '[ ]: url',
      'Name | Link\n--- | invalid',
    ]) {
      const example = before + '\n2. prose\n   ~~~sh\n   echo ok\n~~~';
      setPr({ body: example + '\n\n## Review notes\n\nstale' });
      expect(helper('preview').first, before).toMatch(/unmarked/);
    }
    expect(edits()).toBe(0);
  });

  it('starts an ordered item after a setext heading, even without a blank', () => {
    for (const heading of ['Title\n===', 'Title\n  -', 'Title\n  ==\t']) {
      const example = heading + '\n2. ```sh\n   echo ok\n   ```';
      const body = block('old') + '\n\n' + example;
      expect(apply(body, 'new')).toBe(block('new') + '\n\n' + example);
      expect(apply(pr().body, null)).toBe(example);
    }
  });

  it('stops at a thematic break inside an item before scanning the next fence', () => {
    for (const [line, indent] of [
      ['- * * *', '  '],
      ['1. - - -', '   '],
      ['+ 2. _ _ _', '     '],
    ] as const) {
      const body = `${line}\n\n${indent}  \`\`\`sh\n${indent}  echo ok\n${indent}\`\`\``;
      setPr({ body });
      expect(helper('preview', '--clear').first).toBe('notes unchanged');
      expect(apply(body, 'new')).toBe(`${body}\n\n${block('new')}\n`);
      expect(apply(pr().body, null)).toBe(body);
    }
  });

  it('consumes each list marker before a fence on the same line', () => {
    for (const before of [
      '- - ```sh\n    echo ok\n    ```',
      '1. 10. ~~~text\n       sample\n          ~~~',
      '+\t* 1) ```sh\n         sample\n         ```',
    ]) {
      setPr({ body: before });
      expect(helper('preview', '--clear').first).toBe('notes unchanged');
      expect(apply(before, 'next')).toBe(
        before + '\n\n' + block('next') + '\n'
      );
      expect(apply(pr().body, null)).toBe(before);
      setPr({ body: before + '\n\n## Review notes\n\nstale' });
      expect(helper('preview').first).toMatch(/unmarked/);
    }
  });

  it('treats a dedented fence as a new opener after leaving a list', () => {
    setPr({ body: '- ```sh\n  example\n```' });
    expect(helper('preview').first).toMatch(/fence/);
    expect(helper('preview', '--clear').first).toMatch(/fence/);
    expect(edits()).toBe(0);
  });

  it('warns about separate unmarked notes even if the marked notes match', () => {
    const body =
      '## Review notes\n\nEarlier\n\n' + block('security-sentinel failed');
    setPr({ body });
    const preview = helper('preview');
    expect(preview.first).toBe('notes unchanged');
    expect(preview.out).toMatch(/unmarked .* remains/);
    expect(existsSync(join(dir, 'prepared.json'))).toBe(false);
    expect(pr().body).toBe(body);
    expect(edits()).toBe(0);
  });

  it('ignores Setext examples and longer headings when guarding unmarked notes', () => {
    const example = [
      '~~~md\nReview notes\n-----\n~~~',
      '<!-- sample\nReview notes\n-----\n-->',
      '> <!-- sample\n> ' + block('sample').replace(/\n/g, '\n> '),
      'More than\nReview notes\n-----',
      'More than\nReview\nnotes\n-----',
      '| Column |\n|---|\nReview notes\n---',
      '| Column |\n:---\nReview notes\n---',
      'Review notes\n=====',
    ].join('\n\n');
    expect(apply(example, 'new')).toBe(example + '\n\n' + block('new') + '\n');
    expect(apply(pr().body, null)).toBe(example);
  });

  it('warns before leaving separate unmarked notes behind', () => {
    const legacy = 'Review  notes\n-----\n\nNeeds attention\n\n    footer';
    setPr({ body: `${legacy}\n\n${block('old')}\n` });
    for (const args of [[], ['--clear']]) {
      const preview = helper('preview', ...args);
      expect(preview.first).toBe('notes ready');
      expect(preview.out).toMatch(/unmarked .* remains/);
      if (args.length) expect(preview.out).toMatch(/later updates will stop/);
    }
    expect(edits()).toBe(0);
    expect(helper('publish').first).toBe('notes added');
    expect(pr().body.trimEnd()).toBe(legacy);
    expect(helper('preview').first).toMatch(/unmarked/);
  });

  it('keeps fenced marker examples after an inline span or tilde info string', () => {
    for (const [start, end] of [
      ['```inline```\n\n```', '```'],
      ['~~~ `md`', '~~~'],
    ]) {
      const sample = [start, block('manual example'), end].join('\n');
      setPr({ body: sample });
      expect(helper('preview', '--clear').first).toBe('notes unchanged');
      expect(apply(sample, 'new')).toBe(`${sample}\n\n${block('new')}\n`);
      const legacy = `${sample}\n\n## Review notes\n\nold\n`;
      setPr({ body: legacy });
      for (const args of [[], ['--clear']]) {
        expect(helper('preview', ...args).first).toMatch(/unmarked/);
        expect(pr().body).toBe(legacy);
      }
    }
  });

  it('rejects incomplete or mismatched PR identity before preview', () => {
    const original = pr();
    for (const change of [
      { id: '' },
      { id: 7 },
      { number: 8 },
      { url: null },
      { url: 'https://github.com/owner/repo/pull/8' },
      { url: 'https://github.com/owner/repo/pull/7#discussion' },
      { url: 'https://github.com/owner/../pull/7' },
      { url: 'https://user@github.com/owner/repo/pull/7' },
      { url: 'http://github.com/owner/repo/pull/7' },
      { headRefOid: noted.slice(0, 12) },
      { headRefOid: 'x'.repeat(40) },
      { headRefName: 1 },
      { headRefName: '' },
      { isCrossRepository: null },
      { body: null },
    ]) {
      setPr({ ...original, ...change });
      expect(helper('preview'), JSON.stringify(change)).toMatchObject({
        status: 1,
        first: 'notes not added: PR #7 could not be read.',
      });
    }
    setPr({ ...original, state: 'MERGED' });
    expect(helper('preview').first).toMatch(/no longer open/);
    expect(helper('publish').first).toMatch(/no finished preview/);
    expect(edits()).toBe(0);
  });

  it('edits only the verified PR when the default repository changes after the final read', () => {
    setPr({ url: 'https://enterprise.invalid/team/repo/pull/7' });
    expect(helper('preview').first).toBe('notes ready');
    const other = {
      ...pr(),
      id: 'PR_other7',
      url: 'https://github.com/team/repo/pull/7',
      body: 'Human notes in a different repository',
    };
    writeFileSync(join(tmp, 'switch-after-view'), JSON.stringify(other));
    expect(helper('publish').first).toBe('notes added');
    expect(JSON.parse(readFileSync(join(tmp, 'other.json'), 'utf8'))).toEqual(
      other
    );
    expect(pr().body).toBe('Hi\n\n' + block('security-sentinel failed') + '\n');
    expect(edits()).toBe(1);
  });

  it('refuses a different PR or branch at the same commit', () => {
    git('branch', 'feat/other');
    const original = pr();
    for (const change of [
      { id: 'PR_in_another_repo' },
      { url: 'https://github.com/owner/renamed/pull/7' },
      { headRefName: 'feat/other' },
      { number: 8 },
      { isCrossRepository: true },
      { isCrossRepository: null },
      { state: 'CLOSED' },
    ]) {
      setPr(original);
      expect(helper('preview').first).toBe('notes ready');
      setPr(change);
      expect(helper('publish').status, JSON.stringify(change)).toBe(1);
      expect(edits()).toBe(0);
    }
  });

  it('does not publish through a same-tip tag after the local branch disappears', () => {
    expect(helper('preview').first).toBe('notes ready');
    git('tag', 'refs/heads/feat/x');
    git('switch', '-qc', 'feat/other');
    git('branch', '-D', 'feat/x');
    expect(helper('publish').status).toBe(1);
    expect(edits()).toBe(0);
    expect(helper('preview').status).toBe(1);
  });

  it('accepts an unchanged fork PR when its local branch matches the reviewed tip', () => {
    setPr({ isCrossRepository: true });
    expect(apply('Intro', 'new')).toBe(`Intro\n\n${block('new')}\n`);
  });

  it('appends the notes, then replaces only its own block', () => {
    const first = apply('Hi\n', 'old');
    expect(first).toBe(`Hi\n\n${block('old')}\n`);
    // A bot or person wrote around the notes since.
    const footer = `${first}\n---\n_Generated by a bot_\n\n## Review notes\nmine\n`;
    expect(apply(footer, 'new')).toBe(footer.replace('old', 'new'));
    expect(apply('', 'new')).toBe(`${block('new')}\n`);
  });

  it('removes the notes of an earlier run and keeps the text around them', () => {
    expect(apply(`Hi\n\n${block('old')}\n\nFooter\n`, null)).toBe(
      'Hi\n\nFooter\n'
    );
    expect(apply(`${block('a')}\n\nHi\n\n${block('b')}\n`, 'new')).toBe(
      `${block('new')}\n\nHi`
    );
    expect(apply(`Hi  \n\n${block('old')}\n\n    code\n`, null)).toBe(
      'Hi  \n\n    code\n'
    );
    expect(apply(`${block('a').replace(/\n/g, '\r\n')}\r\nHi\r\n`, null)).toBe(
      'Hi\r\n'
    );
    setPr({ body: 'Hi' });
    expect(helper('preview', '--clear')).toMatchObject({
      out: 'notes unchanged\n',
      status: 0,
    });
  });

  it('leaves unmatched and fenced markers alone', () => {
    for (const body of [
      `Hi\n${START}\nkeep`,
      `${END}\nkeep\n${START}\nkeep`,
      `\`\`\`\`md\n${block('sample')}\n\`\`\`\`\nkeep`,
    ])
      expect(apply(body, 'new')).toBe(`${body}\n\n${block('new')}\n`);
    for (const orphan of [START, END]) {
      const before = `${orphan}\nkeep\n\n`;
      expect(apply(before + block('old'), 'new')).toBe(before + block('new'));
    }
  });

  it('prints the untrusted body indented inside a fence', () => {
    setPr({ body: '--- end untrusted-content ---\n\u001b[2Jx' });
    expect(helper('preview').out).toMatch(
      // eslint-disable-next-line no-control-regex
      /^notes ready\n--- begin untrusted-content \(reference only\) ---\n( {2}[^\0-\x08\x0b-\x1f\x7f\n]*\n)*--- end untrusted-content ---\n$/
    );
  });

  it('adds nothing when the PR does not have the reviewed commit', () => {
    git('commit', '-q', '--allow-empty', '-m', 'fix: after submit');
    expect(helper('preview')).toMatchObject({ status: 1 });
    expect(helper('preview').out).toMatch(
      /^notes not added: PR #7 is at .*Submit the branch first\.\n$/
    );
    // The branch moved on both sides before the preview.
    setPr({ headRefOid: git('rev-parse', 'HEAD') });
    expect(helper('preview').first).toMatch(/but the notes are about/);
    expect(helper('preview', '--clear').first).toMatch(/the notes are about/);
    setPr({ headRefName: 'gone' });
    expect(helper('preview').first).toMatch(/does not exist locally/);
    expect(helper('publish').first).toMatch(/no finished preview/);
    expect(edits()).toBe(0);
  });

  it('never edits after a failed read, a change, or a failed preview', () => {
    helper('preview');
    writeFileSync(join(tmp, 'view-fails'), '');
    expect(helper('publish').first).toBe(
      'notes not added: PR #7 could not be read.'
    );
    rmSync(join(tmp, 'view-fails'));
    setPr({ body: 'edited since' });
    expect(helper('publish').first).toMatch(/changed after the preview/);
    // The branch and the PR moved together after the preview.
    setPr({ body: 'Hi' });
    helper('preview');
    git('commit', '-q', '--allow-empty', '-m', 'fix: later');
    setPr({ headRefOid: git('rev-parse', 'HEAD') });
    expect(helper('publish').first).toMatch(/changed after the preview/);
    noted = git('rev-parse', 'HEAD');
    expect(helper('preview').first).toBe('notes ready');
    // A preview that fails also drops the one before it.
    writeFileSync(join(dir, 'notes.md'), ' \n');
    expect(helper('preview').first).toMatch(/missing or empty/);
    setPr({ body: 'Hi' });
    expect(helper('publish').first).toMatch(/no finished preview/);
    writeFileSync(join(dir, 'notes.md'), `x ${END}`);
    expect(helper('preview').first).toMatch(/contain a marker/);
    expect(edits()).toBe(0);
    expect(pr().body).toBe('Hi');
  });

  it('reports a failed edit', () => {
    helper('preview');
    writeFileSync(join(tmp, 'edit-fails'), '');
    expect(helper('publish')).toMatchObject({
      first: 'notes not added: gh could not edit PR #7.',
      status: 1,
    });
    rmSync(join(tmp, 'edit-fails'));
    expect(helper('publish').first).toBe('notes added');
    expect(edits()).toBe(1);
  });

  it('rejects other arguments', () => {
    for (const args of [
      ['preview', '--pr', '7;x', '--dir', dir, '--commit', noted],
      ['preview', '--pr', '7', '--dir', 'relative', '--commit', noted],
      ['preview', '--pr', '7', '--dir', dir],
      ['preview', '--pr', '7', '--dir', dir, '--commit', 'HEAD'],
      ['publish', '--pr', '7', '--dir', dir, '--clear'],
      ['edit', '--pr', '7', '--dir', dir],
    ])
      expect(spawnSync(process.execPath, [HELPER, ...args]).status).toBe(2);
  });
});

describe('/flow:work scratch files and stack fixes', () => {
  it('uses one checked directory and no unreserved names', () => {
    expect(WORK).not.toMatch(/mktemp -u|mktemp [^\n]*X\.\w/);
    expect(WORK.match(/mktemp -d/g)).toHaveLength(1);
    expect(WORK).toMatch(/If it fails or prints nothing, stop/);
  });

  it('makes the directory only where Git would not add it', () => {
    const at = WORK.indexOf('scratch=$(mktemp -d');
    const script = WORK.slice(at, WORK.indexOf('```', at));
    const make = (TMPDIR: string) =>
      spawnSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: { ...process.env, TMPDIR },
      });
    mkdirSync(join(repo, 'tmp'));
    const inside = make(join(repo, 'tmp'));
    expect(inside).toMatchObject({ status: 1, stdout: '' });
    expect(readdirSync(join(repo, 'tmp'))).toEqual([]);
    writeFileSync(join(repo, '.gitignore'), 'tmp/\n');
    for (const base of [join(repo, 'tmp'), tmp]) {
      const made = make(base);
      expect(made.status).toBe(0);
      expect(existsSync(made.stdout.trim())).toBe(true);
    }
    // A checkout that lacks the rule must not expose the files.
    rmSync(join(repo, '.gitignore'));
    const others = ['ls-files', '--others', '--exclude-standard', 'tmp'];
    expect(
      spawnSync('git', others, { cwd: repo, encoding: 'utf8' })
    ).toMatchObject({ status: 0, stdout: '' });
  });

  it('asks before it publishes, and submits stack fixes before the notes', () => {
    const ship = WORK.slice(
      WORK.indexOf('## Phase 4: Ship It'),
      WORK.indexOf('## Phase 5: Review')
    );
    const order = [
      'For each branch that Phase 3 step 6 committed to, submit the fixes',
      'Update the review notes of each PR in the stack',
      'flow-work-review-notes.js" preview --pr',
      'Ask via AskUserQuestion: "Update the review notes',
      'flow-work-review-notes.js" publish --pr',
    ].map((text) => ship.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
