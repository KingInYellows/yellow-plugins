import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const { inspect, inventory } = createRequire(import.meta.url)(
  '../../scripts/eval/prompt-style/inventory'
);

describe('prompt style inventory', () => {
  it('masks raw HTML examples without hiding adjacent prose or shifting line numbers', async () => {
    const source = [
      '<PRE class="language-text"><code>',
      'Do NOT edit.',
      '',
      'NEVER displayed as an instruction.',
      '</code></PRE> You MUST confirm first.',
      '',
      'Inline <code>ALWAYS</code> and <kbd>NEVER</kbd>.',
      '',
      '<div>Be thorough. <samp>DO NOT</samp></div>',
      '',
      'Do NOT skip the final decision.',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 5, rule: 'emphasis' },
      { line: 9, rule: 'exhortation' },
      { line: 11, rule: 'emphasis' },
    ]);
  });

  it('keeps visible HTML instructions and ignores unquoted and multiline attributes', async () => {
    const source = [
      '<div class=CRITICAL>Check the current branch.',
      '<aside data-gate=ALWAYS',
      '  title="x > NEVER">Review the file.</aside>',
      '<kbd class=MUST>NEVER</kbd>',
      '<div class=ALWAYS>You MUST confirm before merging.</div>',
      '</div>',
      '',
      'Do NOT forget the handoff.',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 5, rule: 'emphasis' },
      { line: 8, rule: 'emphasis' },
    ]);
  });

  it('finds emphasized negatives in ordinary sentences and wrapped prose', async () => {
    expect(
      await inspect(
        [
          'Do NOT edit.',
          'We do',
          'NOT edit.',
          'DO NOT edit.',
          'Do not edit.',
          "Example: 'do NOT edit'.",
        ].join('\n')
      )
    ).toEqual([
      { line: 1, rule: 'emphasis' },
      { line: 2, rule: 'emphasis' },
      { line: 4, rule: 'emphasis' },
    ]);
  });

  it('keeps word-internal apostrophes inside smart-quoted examples', async () => {
    const source = [
      'Example: ‘NEVER assume it’s safe; ALWAYS ask’.',
      'Example: ‘Check `git`’s status.',
      'Do NOT assume it’s clean’.',
      'You MUST confirm it’s safe before merging.',
    ].join('\n');
    expect(await inspect(source)).toEqual([{ line: 4, rule: 'emphasis' }]);
  });

  it('masks nested literal tags through the outer closer and keeps adjacent instructions', async () => {
    const source = [
      'Keys: <kbd><kbd>Ctrl</kbd> + <kbd>ALWAYS</kbd> or NEVER</kbd>.',
      '👋 <KBD class="keys"><samp>CRITICAL</samp> and <kbd>MUST</kbd>',
      'NEVER</KBD> then verify your work.',
      'You MUST still ask.',
      '',
      'An unmatched <kbd> leaves live prose. Do NOT erase it.',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 3, rule: 'self-check' },
      { line: 4, rule: 'emphasis' },
      { line: 6, rule: 'emphasis' },
    ]);
  });

  it('writes readable JSON once per conflicted path and omits worktree deletions', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prompt-cli-'));
    const file = 'plugins/example/commands/one.md';
    const cli = fileURLToPath(
      new URL('../../scripts/eval/prompt-style/inventory.js', import.meta.url)
    );
    const run = () =>
      spawnSync(
        process.execPath,
        [
          '-e',
          'require(process.argv[1]).main(process.cwd()).then(code=>{ process.exitCode=code; })',
          cli,
        ],
        { cwd: root, encoding: 'utf8' }
      );
    try {
      execFileSync('git', ['init', '-q', root]);
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), 'Do NOT leave.');
      const blob = execFileSync('git', ['hash-object', '-w', file], {
        cwd: root,
        encoding: 'utf8',
      }).trim();
      const index = [1, 2, 3]
        .map((stage) => `100644 ${blob} ${stage}\t${file}\n`)
        .join('');
      execFileSync('git', ['update-index', '--index-info'], {
        cwd: root,
        input: index,
      });
      const ok = run();
      expect(ok.status).toBe(0);
      expect(ok.stderr).toBe('');
      expect(JSON.parse(ok.stdout)).toEqual([
        { file, findings: [{ line: 1, rule: 'emphasis' }] },
      ]);
      rmSync(join(root, file));
      const short = run();
      expect(short.status).toBe(0);
      expect(JSON.parse(short.stdout)).toEqual([]);
      expect(short.stderr).toBe('');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('counts each rule once per table row and includes heading prose', async () => {
    expect(
      await inspect(
        [
          '# NEVER skip this',
          '',
          '| MUST keep | ALWAYS review |',
          '| --- | --- |',
          '| Be thorough | MUST ask |',
          '| `NEVER` | "MUST" |',
        ].join('\n')
      )
    ).toEqual([
      { line: 1, rule: 'emphasis' },
      { line: 3, rule: 'emphasis' },
      { line: 5, rule: 'exhortation' },
      { line: 5, rule: 'emphasis' },
    ]);
  });

  it('keeps live instructions between code possessives and hides quoted examples', async () => {
    expect(await inspect("`git`'s output MUST match `gh`'s.")).toEqual([
      { line: 1, rule: 'emphasis' },
    ]);
    expect(await inspect("Example: '`git`'s output MUST match'.")).toEqual([]);
  });

  it('keeps literal comments and nested or multiline code spans out of the prose scan', async () => {
    const source = [
      'Use `<!--` for a literal comment opener.',
      'You MUST confirm a merge.',
      'A wrapped code span `hides',
      'NEVER as an example`.',
      'A double-delimited span ``literal `MUST` and NEVER``.',
      '<!--',
      '```sh',
      '-->',
      'You ALWAYS ask before removing data.',
      '<!-- NEVER publish this example -->',
      '> ~~~sh',
      '> <!--',
      'You MUST keep an outdented instruction.',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 2, rule: 'emphasis' },
      { line: 9, rule: 'emphasis' },
      { line: 13, rule: 'emphasis' },
    ]);
  });

  it('finds soft-wrapped prose and excludes metadata, lazy quotes and quoted examples', async () => {
    const source = [
      '---  ',
      'name: ALWAYS',
      '---\t',
      '> an example',
      'you MUST never do this',
      '',
      'The actual instruction says be',
      'thorough and verify your',
      'own work.',
      '',
      "Don't repeat 'ALWAYS",
      "do this' or “NEVER",
      'do that”.',
      '',
      'Always',
      '',
      'delegate',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 7, rule: 'exhortation' },
      { line: 8, rule: 'self-check' },
    ]);
  });

  it('includes untracked skill siblings and nested references only from source trees', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prompt-paths-'));
    try {
      execFileSync('git', ['init', '-q', root]);
      const sources = [
        'agents/workflow/a.md',
        'commands/x/task.md',
        'references/x/steps.md',
        'skills/y/SKILL.md',
        'skills/y/api-reference.md',
        'skills/y/references/sub/probe.md',
      ].map((file) => 'plugins/example/' + file);
      for (const file of [
        ...sources,
        'plugins/example/codex/skills/y/SKILL.md',
        'plugins/example/cursor/skills/y/SKILL.md',
        'plugins/yellow-jules/commands/jules/go.md',
        'plugins/example/README.md',
      ]) {
        const target = join(root, file);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, 'You MUST confirm first.');
      }
      const rows = await inventory(root);
      expect(rows.map((row: { file: string }) => row.file).sort()).toEqual(
        sources.sort()
      );
      for (const row of rows)
        expect(row.findings).toEqual([{ line: 1, rule: 'emphasis' }]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('scans through an indexed path disappearing and leaves symlink targets unread', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prompt-inventory-'));
    try {
      execFileSync('git', ['init', '-q', root]);
      const folder = join(root, 'plugins', 'example', 'commands');
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, 'gone.md'), 'MUST not appear.');
      writeFileSync(join(folder, 'directory.md'), 'MUST not appear.');
      writeFileSync(join(folder, 'pipe.md'), 'MUST not appear.');
      writeFileSync(join(folder, 'kept.md'), 'MUST appear.');
      symlinkSync('kept.md', join(folder, 'link.md'));
      const trackedSubdir = join(folder, 'nested');
      mkdirSync(trackedSubdir, { recursive: true });
      writeFileSync(
        join(trackedSubdir, 'cached.md'),
        'MUST not survive symlink.'
      );
      writeFileSync(join(trackedSubdir, 'missing.md'), 'MUST be skipped.');
      const externalDir = mkdtempSync(join(tmpdir(), 'prompt-inventory-ext-'));
      writeFileSync(join(externalDir, 'cached.md'), 'MUST not escape.');
      execFileSync('git', ['add', '.'], { cwd: root });
      rmSync(join(folder, 'gone.md'));
      rmSync(join(folder, 'directory.md'));
      rmSync(join(folder, 'pipe.md'));
      execFileSync('mkfifo', [join(folder, 'pipe.md')]);
      mkdirSync(join(folder, 'directory.md'));
      rmSync(trackedSubdir, { recursive: true, force: true });
      symlinkSync(externalDir, trackedSubdir);
      try {
        const skipped: string[] = [];
        expect(
          await inventory(root, (file: string) => skipped.push(file))
        ).toEqual([
          {
            file: 'plugins/example/commands/kept.md',
            findings: [{ line: 1, rule: 'emphasis' }],
          },
        ]);
        expect(skipped.sort()).toEqual(
          [
            'directory.md',
            'link.md',
            'nested/cached.md',
            'nested/missing.md',
            'pipe.md',
          ].map((name) => 'plugins/example/commands/' + name)
        );
      } finally {
        rmSync(externalDir, { recursive: true, force: true });
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('ignores indented comment openers, keeps prose after two-digit list fences, and matches formatted phrases', async () => {
    const source = [
      '    <!-- unclosed indented comment example',
      '',
      'You MUST still see prose after an indented comment opener.',
      '',
      '10. ```sh',
      '    echo NEVER',
      '    ```',
      '',
      '    You ALWAYS see prose after a two-digit list fence.',
      '',
      'Be **thorough** when checking `MUST` literals.',
      'Please **verify** your _own_ work and **DO** _NOT_ skip.',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 3, rule: 'emphasis' },
      { line: 9, rule: 'emphasis' },
      { line: 11, rule: 'exhortation' },
      { line: 12, rule: 'emphasis' },
      { line: 12, rule: 'self-check' },
    ]);
  });

  it('keeps prose following indented fence examples and quoted HTML comments', async () => {
    const source = [
      '    ```sh',
      '',
      'You MUST confirm first.',
      '',
      '> <!--',
      '',
      'You ALWAYS ask first.',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 3, rule: 'emphasis' },
      { line: 7, rule: 'emphasis' },
    ]);
  });

  it('preserves paragraph and list classification when hiding inline markup', async () => {
    const source = [
      '`NEVER` MUST be set.',
      '',
      '- `IF` DO NOT remove this option.',
      '  Use `MUST` as a literal.',
      '',
      '<!-- private --> You ALWAYS confirm first.',
      '',
      '    `foo` NEVER include this indented example.',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 1, rule: 'emphasis' },
      { line: 3, rule: 'emphasis' },
      { line: 6, rule: 'emphasis' },
    ]);
  });

  it('retains prose between thematic rules, even after real frontmatter', async () => {
    const body = '---\nYou MUST confirm first.\n---\n';
    expect(await inspect(body)).toEqual([{ line: 2, rule: 'emphasis' }]);
    expect(await inspect('---\nname: ALWAYS\n---\n' + body)).toEqual([
      { line: 5, rule: 'emphasis' },
    ]);
    const warning =
      '---\nCRITICAL: Confirm before changing shared state.\n\n---\n';
    expect(await inspect(warning)).toEqual([{ line: 2, rule: 'emphasis' }]);
    expect(await inspect('---\ndescription: NEVER\n---\n' + warning)).toEqual([
      { line: 5, rule: 'emphasis' },
    ]);
  });

  it('tracks regex offsets through surrogate pairs in a wrapped paragraph', async () => {
    expect(await inspect('👋👋👋👋👋 MUST\nconfirm before editing.')).toEqual([
      { line: 1, rule: 'emphasis' },
    ]);
  });

  it('preserves closed list fences containing literal quote markers', async () => {
    for (const marker of ['~~~', '```']) {
      const body = [
        '- ' + marker,
        '  > NEVER in code',
        '  ' + marker,
        '  You MUST confirm first.',
      ];
      expect(await inspect(body.join('\n'))).toEqual([
        { line: 4, rule: 'emphasis' },
      ]);
    }
  });

  it('keeps indented quote markers inside unclosed list fences until a real exit', async () => {
    for (const marker of ['~~~', '```']) {
      for (const prefix of ['', '> ', '> > ']) {
        const body = [
          '- ' + marker,
          '  > literal',
          '  # NEVER in a sample',
        ].map((line) => prefix + line);
        expect(await inspect(body.join('\n'))).toEqual([]);
        body.push('You MUST confirm first.');
        expect(await inspect(body.join('\n'))).toEqual([
          { line: 4, rule: 'emphasis' },
        ]);
      }
    }
  });

  it('distinguishes tab-indented examples and container boundaries', async () => {
    const source = [
      '\t```sh',
      '',
      'You MUST confirm first.',
      '',
      '10. ~~~',
      '    NEVER in a sample.',
      'You ALWAYS see the outdented instruction.',
      '',
      '~~~sh',
      'NEVER in an unclosed top-level example.',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 3, rule: 'emphasis' },
      { line: 7, rule: 'emphasis' },
    ]);
  });

  it('reports actionable prose with source line numbers and preserves approvals for human review', async () => {
    const source = [
      '---',
      'description: ALWAYS',
      '---',
      '> NEVER quoted',
      '```sh',
      '# ALWAYS',
      '```',
      'Use `MUST` as the literal output. “Be thorough” is quoted.',
      'You MUST ask before a merge.',
      'Always delegate each request.',
      'Double-check your answer.',
      'Be conservative.',
      '<!--',
      'NEVER shown',
      '-->',
    ].join('\n');
    expect(await inspect(source)).toEqual([
      { line: 9, rule: 'emphasis' },
      { line: 10, rule: 'delegation' },
      { line: 11, rule: 'self-check' },
      { line: 12, rule: 'exhortation' },
    ]);
  });
});
