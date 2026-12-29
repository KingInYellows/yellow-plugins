/** Argument and message rules can be checked without creating a repository. */
import { resolve } from 'path';

import { describe, expect, it } from 'vitest';

const CHECK = resolve(
  __dirname,
  '../../plugins/yellow-core/lib/flow-work-submit-check.js'
);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { matchesMessage, parseLinearLine } = require(CHECK);
const BRANCH = 'feat/ENG-123-login';
const LINK = 'fix: allow login\n\nCloses ENG-123';
const PHRASES = [
  'close',
  'closes',
  'closed',
  'closing',
  'fix',
  'fixes',
  'fixed',
  'fixing',
  'resolve',
  'resolves',
  'resolved',
  'resolving',
  'complete',
  'completes',
  'completed',
  'completing',
  'implement',
  'implements',
  'implemented',
  'implementing',
  'linear issue',
  'ref',
  'refs',
  'references',
  'toward',
  'towards',
  'part of',
  'contributes to',
  'related to',
  'relates to',
  'skip',
  'ignore',
];
const STEPS =
  'Flow-Work-Step: plans/login.md#1\nFlow-Work-Step: plans/login.md#2';

describe('the submit option and message contract', () => {
  it('uses the same three modes and issue ID bounds for either provider', () => {
    expect(parseLinearLine([BRANCH, 'none'])).toEqual({
      branch: BRANCH,
      line: null,
    });
    expect(parseLinearLine([BRANCH, 'part-of', 'AB-1']).line).toBe(
      'Part of AB-1'
    );
    expect(parseLinearLine([BRANCH, 'closes', 'ABCDEFG-123456']).line).toBe(
      'Closes ABCDEFG-123456'
    );
    for (const bad of [
      'A-1',
      'ABCDEFGH-1',
      'AB-1234567',
      'AB-x',
      'ab-1',
      'AB-1-other',
      'AB-1\n',
    ]) {
      expect(parseLinearLine([BRANCH, 'part-of', bad])).toBeNull();
    }
    for (const branch of ['', 'HEAD', '@', '-feature', 'refs/heads/fix', 'a b'])
      expect(parseLinearLine([branch, 'none'])).toBeNull();
    for (const mode of ['part of', 'close', 'NONE'])
      expect(parseLinearLine([BRANCH, mode, 'AB-1'])).toBeNull();
  });

  it('requires exactly one whole body line in its final position', () => {
    const line = 'Closes ENG-123';
    for (const body of [
      '',
      line,
      `subject\n${line}`,
      'fix: a\n\nDiscuss Closes ENG-123',
      `${LINK} later`,
      `${LINK}\n\nmore text`,
      `${LINK}\n${STEPS}`,
      `${LINK}\n\nFlow-Work-Step: unrelated`,
      `${LINK}\n\nFlow-Work-Step: ../plan.md#1`,
      `${LINK}\n\n${STEPS}\nextra text`,
      `${LINK}\n\nCo-authored-by: A <a@example.invalid>\nCloses ENG-123`,
      `${LINK}\n\nSigned-off-by: A <a@example.invalid>\n\n${STEPS}`,
      `fix: a\n\n~~~\n${line}\n~~~`,
      `fix: a\n\n~~~\n${line}`,
    ])
      expect(matchesMessage(body, line), body).toBe(false);
    expect(
      matchesMessage(`fix: a\n\n~~~\nexample\n~~~\n\n${line}\n`, line)
    ).toBe(true);
    expect(matchesMessage(`${LINK}\n\n${STEPS}\n`, line)).toBe(true);
    expect(matchesMessage(`fix: a\n\nbody text\n${line}`, line)).toBe(true);
    expect(matchesMessage(`fix: a\nbody text\n\n${line}`, line)).toBe(false);
  });

  it('normalizes CRLF and refuses incomplete records or invalid step trailers', () => {
    const line = 'Closes ENG-123';
    expect(matchesMessage(LINK.replaceAll('\n', '\r\n'), line)).toBe(true);
    expect(matchesMessage(LINK + '\0', line)).toBe(false);
    expect(matchesMessage('fix: a\n\ntext\rmore\n' + line, line)).toBe(false);
    expect(matchesMessage('fix: a\n' + STEPS, null)).toBe(false);
    for (const step of [
      'flow-work-step: plans/login.md#1',
      'Flow-Work-Step: plans/login.md#0',
      'Flow-Work-Step: plans/login.md#1234567',
    ]) {
      expect(matchesMessage(LINK + '\n\n' + step, line), step).toBe(false);
    }
    const author = 'Co-authored-by: A <a@example.invalid>';
    expect(matchesMessage(LINK + '\n\n' + author + '\n' + STEPS, line)).toBe(
      true
    );
  });

  it('distinguishes a closing fence from a shorter marker or more code', () => {
    const line = 'Closes ENG-123';
    for (const [example, visible] of [
      ['```sh\nexample\n```', true],
      ['```sh\nexample\n````  ', true],
      ['~~~\nexample\n~~~\t', true],
      ['~~~\nexample\n~~~\u00a0', false],
      ['```\nexample\n```\u3000', false],
      ['```info`text', true],
      ['```\nexample', false],
      ['````\nexample\n```', false],
      ['```\nexample\n``` more', false],
      ['```\nexample\n~~~', false],
    ] as const)
      expect(
        matchesMessage(`fix: a\n\n${example}\n${line}`, line),
        example
      ).toBe(visible);
  });

  it('ignores comment openers in closed inline code only', () => {
    for (const [before, visible] of [
      ['Document the `<!--` delimiter.', true],
      ['Use ``one ` <!--`` or `<!--`.', true],
      ['A <!-- closed --> then `<!--`', true],
      ['<!-- closed --> then `<!--`', false],
      ['<!-- original\n--> then `<!--`', false],
      ['</div>\n`<!--`', false],
      ['<span/>\n`<!--`', false],
      ['<?xml?> `<!--`', false],
      ['Word `<!--` then <!-- real', false],
      ['An unmatched ` followed by <!--', false],
      ['An unmatched `` then <!--`', false],
      ['Escaped \\`<!--`', false],
      ['`sample` <!-- real `comment`', false],
      ['`<!--` <!-- closes\n--> then `<!--`', true],
    ] as const)
      expect(
        matchesMessage(
          'fix: a\n\n' + before + '\nCloses ENG-123',
          'Closes ENG-123'
        ),
        before
      ).toBe(visible);
  });

  it('allows fences to interrupt prose with an unfinished inline comment', () => {
    const line = 'Closes ENG-123';
    for (const fence of ['~~~', '```']) {
      for (const gap of ['\n', '\n\n', '\n \t\n']) {
        const before = 'fix: a\n\nprefix <!--' + gap + fence + 'md\n-->\n';
        expect(matchesMessage(before + line, line)).toBe(false);
        expect(matchesMessage(before + fence + '\n' + line, line)).toBe(true);
        const block = before.replace('prefix <!--', '<!--');
        expect(matchesMessage(block + line, line)).toBe(true);
        expect(matchesMessage(block + fence + '\n' + line, line)).toBe(false);
      }
    }
  });

  it('keeps the approved line outside examples nested in raw HTML', () => {
    const line = 'Closes ENG-123';
    for (const [before, visible] of [
      ['<div>\n<pre>', false],
      ['<div>\n  <PRE class="sample">\n\nexample', false],
      ['<div><pre>sample', false],
      ['<span>\n<div><pre>', false],
      ['  <span title=">">\n<b><PRE>', false],
      ['<span>\n<div><pre>done</pre></div>\n</span>', true],
      ['<span>\n~~~\n</span>\n', true],
      ['<span>inline</span>\n~~~', false],
      ['text\n<span>\n~~~', false],
      ['<pre>\n</pre>\n~~~', false],
      ['<details>\n<textarea>', false],
      ['<div>\n<pre>\n<!-- </pre> -->', false],
      ['<div>\n<pre>\n~~~\n</pre>\n</div>', true],
      ['<div><pre>sample</pre></div>', true],
      ['<div>\n<!-- <pre> -->\n</div>', true],
    ] as const)
      expect(
        matchesMessage('fix: login\n\n' + before + '\n' + line, line),
        before
      ).toBe(visible);
  });

  it('starts a raw tag block after a fence closes or a heading ends', () => {
    const line = 'Closes ENG-123';
    for (const prefix of [
      '~~~\nexample\n~~~',
      '```text\n````',
      'Heading\n===',
      '# Heading',
      '---',
      '<pre>sample</pre>',
    ]) {
      const body = 'fix: login\n\n' + prefix + '\n<span>\n~~~\n\n';
      expect(matchesMessage(body + line, line), prefix).toBe(true);
      expect(matchesMessage(body + '~~~\n' + line, line), prefix).toBe(false);
    }
  });

  it('allows raw examples to interrupt prose with an unfinished comment', () => {
    const line = 'Part of ENG-123';
    for (const tag of ['pre', 'script', 'style', 'textarea']) {
      const body = 'fix: login\n\ntext <!--\n<' + tag + '>\n-->\n';
      expect(matchesMessage(body + line, line), tag).toBe(false);
      expect(matchesMessage(body + '</' + tag + '>\n' + line, line), tag).toBe(
        true
      );
    }
  });

  it('keeps a nested example open when a fence quotes its closing tag', () => {
    const line = 'Part of ENG-123';
    const body = 'fix: a\n\n<div>\n<pre>\n\n~~~\n</pre>\n';
    expect(matchesMessage(body + line, line)).toBe(false);
    expect(matchesMessage(body + '~~~\n' + line, line)).toBe(false);
    expect(matchesMessage(body + '~~~\n</pre>\n\n' + line, line)).toBe(true);
    const example = 'fix: a\n\n<div>\n<pre>\n\n';
    for (const quoted of ['<!--\n</pre>\n-->', '\\</pre>', '`</pre>`']) {
      expect(matchesMessage(example + quoted + '\n' + line, line)).toBe(false);
    }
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
    const definition = '\n\n[ticket]: https://linear.app/work/issue/OPS-77';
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
      const body = 'fix: login\n\nCloses [ticket]' + suffix + definition;
      expect(matchesMessage(body, null), suffix).toBe(allowed);
      const line = 'Part of ENG-123';
      expect(matchesMessage(body + '\n\n' + line, line), suffix).toBe(allowed);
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

  it('requires the final directive outside HTML examples and comments', () => {
    for (const [before, visible] of [
      ['<!-- draft', false],
      ['<!-- closed --> <!-- draft', false],
      ['<!-- done --> <pre>', false],
      ['<pre>one</pre><pre>', false],
      ['<!-- done --> <pre>closed</pre>', true],
      ['<pre>one</pre> <!-- <pre> -->', true],
      ['<!-- draft\n~~~\n-->', true],
      ['<!-- draft\n<pre> -->', true],
      ['<pre>\n<!-- </pre>', false],
      ['<pre>\n<!-- example\n</pre>', false],
      ['<pre>\n<!-- example -->\n</pre>', true],
      ['<details>\n`<!--`\n</details>', false],
      ['<div class="info">`<!--`</div>', false],
      ['<div>\n~~~\n<!--\n~~~\n</div>', false],
      ['<div>\n~~~\n</div>\n', true],
      ['<DETAILS open>\n~~~\n</DETAILS>\n', true],
      ['<div>\n~~~\n</div>\n\n~~~', false],
      ['<span>inline</span>\n~~~', false],
      ['<details>\n\n`<!--`\n\n</details>', true],
      ['<pre>example</pre> <!-- draft', false],
      ['~~~\n<!-- draft\n~~~', true],
      ['<pre class="example">', false],
      ['<TEXTAREA>\ndraft', false],
      ['<script>\nexample\n</script>', true],
      ['<style>example</style>', true],
      ['<?xml', false],
      ['<?xml\n?>', true],
      ['<!DOCTYPE', false],
      ['<!DOCTYPE html>', true],
      ['<![CDATA[', false],
      ['<![CDATA[\nexample\n]]>', true],
    ] as const)
      expect(
        matchesMessage(
          'fix: a\n\n' + before + '\nCloses ENG-123',
          'Closes ENG-123'
        ),
        before
      ).toBe(visible);
  });

  it('refuses a Git scissors marker with either decision and any comment prefix', () => {
    for (const prefix of ['#', '!', '//']) {
      const cut =
        prefix + ' ------------------------ >8 ------------------------';
      const message = 'fix: example\n\n' + cut + '\n';
      expect(matchesMessage(message + '\n' + STEPS, null)).toBe(false);
      expect(matchesMessage(message + 'Closes ENG-123', 'Closes ENG-123')).toBe(
        false
      );
    }
  });

  it('checks every linking phrase, including wrapped directives', () => {
    for (const phrase of PHRASES) {
      for (const separator of [' ', '\n', '\r\n  ']) {
        const wrapped = phrase.toUpperCase().replace(' ', separator);
        for (const example of [
          wrapped + separator + 'OPS-77',
          wrapped + ' **' + separator + 'OPS-77**',
          '**' +
            wrapped.replace(separator, '**' + separator + '**') +
            '** [label](<https://linear.app/a/issue/OPS-77>)',
        ]) {
          const body = 'fix: login\n\nThis ' + example;
          expect(matchesMessage(body, null), body).toBe(false);
          for (const approved of ['Part of ENG-123', 'Closes ENG-123'])
            expect(
              matchesMessage(body + '\n\n' + approved, approved),
              body
            ).toBe(false);
        }
      }
    }
    expect(matchesMessage('fix: prefix ENG-123', null)).toBe(true);
    expect(matchesMessage('fix: references\nordinary prose', null)).toBe(true);
    expect(
      matchesMessage(
        'fix: login\n\nCloses [the case](https://example.org)',
        null
      )
    ).toBe(true);
  });

  it('checks formatted words, nested labels and list or quote references', () => {
    const url = 'https://linear.app/work/issue/ENG-123';
    for (const example of [
      'Clos**es** ENG-123',
      'Closes E*NG*-123',
      'Closes <mark>ENG-123</mark>',
      'Closes<br>ENG-123',
      'Cl<sup>os</sup>es EN<ins>G</ins>-123',
      `Closes [one [two]](${url})`,
      `Closes [the \\[login\\] bug](${url})`,
      `Closes <a title="a > b" href="${url}">ticket</a>`,
      `Closes [ticket info]\n\n[ticket\ninfo]: ${url}`,
      `Closes [ticket][STRASSE]\n\n[Straße]: ${url}`,
      `- Closes [ticket]\n\n- [ticket]: ${url}`,
      `> Closes [ticket]\n>\n> [ticket]: ${url}`,
    ]) {
      const body = 'feat: login\n\n' + example;
      expect(matchesMessage(body, null), example).toBe(false);
      expect(
        matchesMessage(body + '\n\nCloses AB-1', 'Closes AB-1'),
        example
      ).toBe(false);
    }
  });

  it('resolves the reference after balanced link text', () => {
    const definitions =
      '\n\n[ticket]: https://linear.app/work/issue/OPS-77\n[manual]: https://example.org';
    for (const text of [
      'the [login] bug',
      'a [b [c]] d',
      'escaped \\] bracket',
      'two\n[lines]',
    ]) {
      const start = 'feat: login\n\nCloses [' + text + ']';
      const body = start + '[TICKET]' + definitions;
      expect(matchesMessage(body, null), text).toBe(false);
      expect(
        matchesMessage(body + '\n\nCloses AB-1', 'Closes AB-1'),
        text
      ).toBe(false);
      expect(matchesMessage(start + '[manual]' + definitions, null), text).toBe(
        true
      );
      expect(
        matchesMessage(start + '(https://example.org)' + definitions, null),
        text
      ).toBe(true);
    }
  });

  it('checks references in parentheses against the same linking decision', () => {
    const definitions =
      '\n\n[ticket]: https://linear.app/a/issue/ENG-123\n[manual]: https://example.org';
    for (const reference of ['[ticket]', '[ticket][]', '[bug][TICKET]']) {
      const body = 'fix: login\n\nCloses (' + reference + ')' + definitions;
      expect(matchesMessage(body, null), reference).toBe(false);
      expect(matchesMessage(body + '\n\nCloses AB-1', 'Closes AB-1')).toBe(
        false
      );
    }
    const other = 'fix: login\n\nCloses ([ticket][manual])' + definitions;
    expect(matchesMessage(other, null)).toBe(true);
  });

  it('checks which reference a linking phrase actually uses', () => {
    const definitions =
      '[ticket]: <https://linear.app/a/issue/ENG-123>\n[manual]: https://example.org';
    for (const form of [
      '[ticket]',
      '[ticket][]',
      '[bug][TICKET]',
      '(ENG-123)',
      '<code>ENG-123</code>',
    ]) {
      expect(
        matchesMessage(`fix: login\n\nCloses ${form}\n\n${definitions}`, null),
        form
      ).toBe(false);
    }
    for (const form of [
      '[ticket][manual]',
      '[ticket](https://example.org)',
      '[manual]',
      'the login dialog',
    ]) {
      expect(
        matchesMessage(`fix: login\n\nCloses ${form}\n\n${definitions}`, null),
        form
      ).toBe(true);
    }
    expect(
      matchesMessage(
        `fix: login\n\n${definitions}\n\nSigned-off-by: Closes [ticket]`,
        null
      )
    ).toBe(false);
  });

  it('refuses suspect or conflicting directives even when no line was requested', () => {
    for (const suspect of [
      'Part of ENG-123',
      'closes eng-123',
      'Closes: ENG-123',
      'Closes ENG-1234',
      ' Closes ENG-123',
      'Closes ENG-123 ',
      'Closes ENG-123.',
      'Fixes ENG-123',
      'Resolves ENG-123',
      'Closed ENG-123',
      'This resolves ENG-234.',
      'also refs: ENG-45',
      'Contributes to [ENG-123](https://example.invalid)',
      'Fixes **ENG-123**',
      'Close `ENG-123`',
      '_Refs_ _ENG-123_',
      '**Part of** [ENG-123](https://example.invalid)',
      'Closes <https://linear.app/example/issue/ENG-123>',
      'Resolve http://linear.app/example/issue/ENG-123',
      'implements ENG-NEW',
      'See also Closes https://linear.app/example/issue/ENG-123/feature',
      'fix: ENG-123',
      'Co-authored-by: Fixes ENG-123 <a@example.invalid>',
    ]) {
      const body = `fix: x\n\n${suspect}`;
      expect(matchesMessage(body, null), suspect).toBe(false);
      expect(matchesMessage(body, 'Closes ENG-123'), suspect).toBe(false);
      expect(
        matchesMessage(`${body}\n\nCloses ENG-123`, 'Closes ENG-123'),
        suspect
      ).toBe(false);
    }
    expect(
      matchesMessage(
        'feat: ENG-123\n\nPart of the rollout concerns ENG-123.',
        null
      )
    ).toBe(true);
    expect(matchesMessage('fix: ENG-123', null)).toBe(false);
  });
});
