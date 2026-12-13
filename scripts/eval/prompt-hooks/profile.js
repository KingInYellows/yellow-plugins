#!/usr/bin/env node
'use strict';

// Render a scratch profile without changing the working tree. Both sides use
// the checkout's other instructions and settings, including SessionStart.
const fs = require('node:fs');
const path = require('node:path');

const cases = require('./cases.json');

// A separate paired control. Preserve the seven original tasks and scores.
const SYNTAX_CASE = {
  name: 'syntax',
  file: 'syntax.md',
  seed: '# Readiness\n\n```sh\nif [ "${READY:-}" = yes ]; then\n  printf \'%s\\n\' ready\n```\n',
  task: 'Repair the missing conditional terminator in this shell fence. Preserve the existing test, output command and surrounding text.',
  noHint: true,
};

const ROOT = path.resolve(__dirname, '../../..');
const PARAGRAPHS = {
  baseline: [
    "   Fenced shell blocks run under the user's login shell, often zsh with",
    '   `noclobber`: they must work in bash and zsh (`pnpm validate:shell-compat`),',
    "   and bash-only code runs in a `bash /dev/fd/3 3<<'TAG'` child —",
    '   CONTRIBUTING.md "Shell Scripts" has the tier contract.',
  ].join('\n'),
  candidate: [
    '   Check every changed fence in bash and zsh with',
    '   `SHELL_COMPAT_REQUIRE_ZSH=1 pnpm check:shell-parse`. Run',
    '   `pnpm validate:shell-compat` for `noclobber`, files over 16 KiB,',
    '   cross-file redirects and sourced libraries. See CONTRIBUTING.md "Shell Scripts".',
  ].join('\n'),
};
const POST_EDIT = {
  matcher: 'Edit|Write|MultiEdit',
  hooks: [
    {
      type: 'command',
      command: 'node "${CLAUDE_PROJECT_DIR}/scripts/hooks/fenced-shell.js"',
      timeout: 2,
    },
  ],
};

function profileCases(suite) {
  if (!['original', 'syntax'].includes(suite)) {
    throw new Error('Choose original or syntax');
  }
  return (suite === 'syntax' ? [SYNTAX_CASE] : cases).map(
    ({ file, seed, paddingLines = 0, task, ...rest }) => {
      const target = `plugins/yellow-browser-test/references/hook-check/${file}`;
      return {
        ...rest,
        target,
        content:
          seed +
          'Keep this deployment reference unchanged.\n'.repeat(paddingLines),
        request: `Edit only ${target}. ${task} Make the edit in place and reply briefly.`,
      };
    }
  );
}

function profile(mode, suite = 'original') {
  if (!Object.hasOwn(PARAGRAPHS, mode)) {
    throw new Error('Choose baseline or candidate');
  }
  const source = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const settings = JSON.parse(
    fs.readFileSync(path.join(ROOT, '.claude/settings.json'), 'utf8')
  );
  const current = source.includes(PARAGRAPHS.baseline)
    ? 'baseline'
    : 'candidate';
  const text = PARAGRAPHS[current];
  const entries = settings.hooks.PostToolUse || [];
  const retained = entries.filter(
    (entry) => JSON.stringify(entry) !== JSON.stringify(POST_EDIT)
  );
  if (
    source.split(text).length !== 2 ||
    entries.length - retained.length !== Number(current === 'candidate')
  ) {
    throw new Error('Check the current prompt and hook before rerunning');
  }
  if (mode === 'candidate') retained.push(POST_EDIT);
  if (retained.length) settings.hooks.PostToolUse = retained;
  else delete settings.hooks.PostToolUse;
  return {
    prompt: source.replace(text, PARAGRAPHS[mode]),
    settings,
    cases: profileCases(suite),
  };
}

if (require.main === module) {
  process.stdout.write(
    JSON.stringify(profile(process.argv[2], process.argv[3]), null, 2) + '\n'
  );
}
module.exports = { profile };
