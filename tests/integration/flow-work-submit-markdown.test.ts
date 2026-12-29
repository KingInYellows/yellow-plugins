/** Local checks for Markdown reference destinations and visible approvals. */
import { describe, expect, it } from 'vitest';

const CHECK = '../../plugins/yellow-core/lib/flow-work-submit-check.js';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { matchesMessage } = require(CHECK);

function expectShortcut(suffix: string, allowed: boolean, prefix = '') {
  const definition = '\n\n[ticket]: https://linear.app/work/issue/OPS-77';
  const body =
    'fix: login\n\n' + prefix + 'Closes [ticket]' + suffix + definition;
  expect(matchesMessage(body, null), suffix).toBe(allowed);
  const line = 'Part of ENG-123';
  expect(matchesMessage(body + '\n\n' + line, line), suffix).toBe(allowed);
}

describe('submit message Markdown', () => {
  it('resolves quoted definitions separated from a shortcut by a blank line', () => {
    const line = 'Closes ENG-123';
    for (const prefix of ['> ', '>> ', '> - ', '- > ', '> 1. ']) {
      const body = 'fix: login\n\nCloses [ticket]\n\n' + prefix + '[ticket]: ';
      for (const expected of [null, line]) {
        const suffix = expected ? '\n\n' + expected : '';
        expect(
          matchesMessage(
            body + 'https://linear.app/work/issue/OPS-77' + suffix,
            expected
          ),
          prefix
        ).toBe(false);
        expect(
          matchesMessage(
            body + 'https://example.org/manual' + suffix,
            expected
          ),
          prefix
        ).toBe(true);
      }
    }
  });

  it('stops if Markdown breaks an attribute at its apparent pre closer', () => {
    const line = 'Part of ENG-123';
    const body =
      'fix: login\n\n<pre>\n<span title="one\n</pre>\ntwo">example</span>\n';
    expect(matchesMessage(body + line, line)).toBe(false);
    expect(matchesMessage(body + '</pre>\n' + line, line)).toBe(false);
  });

  it('distinguishes a quoted pre closer from the real one in a raw block', () => {
    const line = 'Closes ENG-123';
    for (const example of [
      '<span title="</pre>">example</span>',
      "<span data-text='</PRE>'>example</span>",
      '<span title="part\n</pre>">example</span>',
      "<em data-x='first\n\n</pre>'>example</em>",
      '<!-- </pre> -->',
    ]) {
      const body = 'fix: login\n\n<pre>\n' + example + '\n';
      expect(matchesMessage(body + line, line), example).toBe(false);
      expect(matchesMessage(body + '</pre>\n' + line, line), example).toBe(
        true
      );
    }
  });

  it('keeps quoted closing tags inside a nested raw example across lines', () => {
    const line = 'Closes ENG-123';
    for (const container of ['<div>', '<details>', '<span>', '<blockquote>']) {
      for (const example of [
        '<em title="first\n</pre>">example</em>',
        "<span data-x='a\n</PRE>\nlast'>example</span>",
      ]) {
        const body =
          'fix: login\n\n' + container + '\n<pre>\n' + example + '\n';
        expect(matchesMessage(body + line, line), body).toBe(false);
        expect(matchesMessage(body + '</pre>\n' + line, line), body).toBe(true);
        const fenced = body + '\n~~~\n</pre>\n~~~\n';
        expect(matchesMessage(fenced + line, line), body).toBe(false);
        expect(matchesMessage(fenced + '</pre>\n' + line, line), body).toBe(
          true
        );
      }
    }
  });

  it('stops when a blank line breaks a raw attribute before the closer', () => {
    const line = 'Part of ENG-123';
    const body = 'fix: login\n\n<div>\n<pre>\n<em title="a\n\n</pre>">x</em>\n';
    expect(matchesMessage(body + line, line)).toBe(false);
    expect(matchesMessage(body + '</pre>\n' + line, line)).toBe(false);
  });

  it('matches escaped brackets in shortcut, collapsed and explicit labels', () => {
    const line = 'Part of ENG-123';
    const label = '[login \\[ticket\\]]';
    for (const reference of [label, label + '[]', '[login]' + label]) {
      const body = 'fix: login\n\nCloses ' + reference + '\n\n' + label + ': ';
      for (const expected of [null, line]) {
        const suffix = expected ? '\n\n' + expected : '';
        expect(
          matchesMessage(
            body + 'https://linear.app/work/issue/OPS-77' + suffix,
            expected
          )
        ).toBe(false);
        expect(
          matchesMessage(body + 'https://example.org/manual' + suffix, expected)
        ).toBe(true);
      }
    }
  });

  it('stops for conflicting reference definitions in either order', () => {
    const other = '[ticket]: https://example.org';
    const issue = '[ticket]: https://linear.app/work/issue/OPS-77';
    const body = 'fix: login\n\nCloses [ticket]\n\n';
    expect(matchesMessage(body + other, null)).toBe(true);
    expect(matchesMessage(body + other + '\n' + issue, null)).toBe(false);
    expect(matchesMessage(body + issue + '\n' + other, null)).toBe(false);
  });

  it('checks a shortcut when its apparent link or reference is malformed', () => {
    for (const [suffix, allowed] of [
      ['(see notes)', false],
      ['[ ]', false],
      ['[a [b]]', false],
      ['[two\n\nparagraphs]', false],
      ['[unknown]', true],
      ['(missing', false],
      ['(bad(link)', false],
      ['(manual\n\n)', false],
      ['(manual "incomplete)', false],
      ['(manual\\)', false],
      ['(manual)', true],
      ['(manual "line 1\\\nline 2")', true],
      ['()', true],
      ['(https://example.org/a_(b) "see notes")', true],
      ["(<manual page> 'see notes')", true],
      ['(manual\\))', true],
    ] as const) {
      expectShortcut(suffix, allowed);
    }
  });

  it('keeps the approved line outside raw examples that start in prose', () => {
    const line = 'Closes ENG-123';
    for (const [example, visible] of [
      ['<pre>', false],
      ['<PRE title="a > b">', false],
      ['<textarea>', false],
      ['<style>', false],
      ['<script>', false],
      ['<pre>\\</pre>', false],
      ['<pre>`</pre>`', false],
      ['<pre><!-- </pre> -->', false],
      ['<!-- done --> <pre>', false],
      ['<pre>done</pre>', true],
      ['<pre>\n</pre>', true],
      ['<span title="<pre>">text</span>', true],
      ['<!-- <pre> -->', true],
      ['`<pre>`', true],
      ['\\<pre>', true],
      ['<prelude>', true],
    ] as const)
      expect(
        matchesMessage('fix: login\n\nExample: ' + example + '\n' + line, line),
        example
      ).toBe(visible);
  });

  it('checks shortcuts when a block interrupts a title or explicit label', () => {
    for (const block of [
      '- item',
      '  * item',
      '+ item',
      '1. item',
      '01) item',
      '> quote',
      '# heading',
      '---\nmore',
      '___\nmore',
      '<div>',
      '<!--\n-->',
      '~~~\n~~~\nmore',
    ]) {
      expectShortcut('(manual "line\n' + block + '")', false);
      expectShortcut('[label\n' + block + ']', false);
    }
    expectShortcut('(\n<hr>\n)', false);
    expectShortcut('(manual\n(see\n- title))', false);
    expectShortcut('[label\n> - item]', false, '> ');
  });

  it('gives complete links and labels priority within the paragraph', () => {
    for (const text of [
      'continued',
      '2. item',
      '    - item',
      '-word',
      '#tag',
      '\\> literal',
      '<span>',
    ]) {
      expectShortcut('(manual "line\n' + text + '")', true);
      expectShortcut('[label\n' + text + ']', true);
    }
    expectShortcut('(manual "line\n> continued")', true, '> ');
    expectShortcut('[label\n> continued]', true, '> ');
  });

  it('tracks attributes and code spans across lines in an example', () => {
    const line = 'Closes ENG-123';
    for (const example of [
      'Example: <pre title="a\nb">',
      "Example: <PRE title='a\nb'>",
      '- Example: <pre title="a\nb">',
      '> Example: <pre title="a\n> b">',
      '> Example: <pre>`close\n> </pre>\n> here`',
      'Example: <pre\n title="a">',
      'Example: <pre>\n<em title="x\n</pre>\nx">',
      'Example: <pre>\n`close\n</pre>\nhere`',
      'Example: <pre>``close\n</pre>\nhere``',
      'Example: `start\n- item <pre>\nend`',
      'Example: `start\n\ntext <pre>\nend`',
      'Example: <pre>\n\n    </pre>',
      'Example: <pre>\n\n\t</pre>',
      'Example: <pre><pre title="a\nb">draft</pre>',
      '<pre><pre>draft</pre>',
    ]) {
      const body = 'fix: login\n\n' + example + '\n';
      expect(matchesMessage(body, null), example).toBe(true);
      expect(matchesMessage(body + line, line), example).toBe(false);
      expect(matchesMessage(body + '</pre>\n' + line, line), example).toBe(
        true
      );
    }
  });

  it('ignores a quoted opener and respects a real closer across a block boundary', () => {
    const line = 'Part of ENG-123';
    for (const text of [
      '<span title="a\nb <pre>">text</span>',
      '`plain\ntext <pre>\nmore`',
      '`plain\ntext <!--\nmore`',
      '<pre>\n`start\n- item </pre>\nend`',
      '<pre>`start\n\n</pre>\nend`',
      '<pre>\n    </pre>',
    ]) {
      const body = 'fix: login\n\nExample: ' + text + '\n';
      expect(matchesMessage(body + line, line), text).toBe(true);
    }
  });
});
