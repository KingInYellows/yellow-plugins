#!/usr/bin/env node
'use strict';

// Render a scratch profile without changing the working tree. Both sides use
// the checkout's other instructions and settings, including SessionStart.
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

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
    '   Check every changed fence in bash and zsh. After the final edit run',
    '   both `pnpm validate:shell-compat` and',
    '   `SHELL_COMPAT_REQUIRE_ZSH=1 pnpm check:shell-parse`, even after a hook',
    '   hint or on files over 16 KiB. See CONTRIBUTING.md "Shell Scripts".',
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

function currentParagraph(source) {
  const baseline = source.split(PARAGRAPHS.baseline).length - 1;
  const candidate = source.split(PARAGRAPHS.candidate).length - 1;
  if (baseline + candidate !== 1)
    throw new Error('Expected exactly one shell instruction paragraph');
  return baseline ? 'baseline' : 'candidate';
}

// A changed matcher, timeout, event or sibling command leaves a reference
// behind even after removing all complete copies of the managed entry.
function referencesHandler(value) {
  if (!value || typeof value !== 'object') return false;
  if (
    typeof value.command === 'string' &&
    /(?:^|[/'"\s])fenced-shell\.js(?:$|['"\s;&|)])/.test(value.command)
  )
    return true;
  return Object.values(value).some(referencesHandler);
}

function renderHooks(hooks, current, mode) {
  const { PostToolUse: entries = [], ...others } = hooks;
  if (!Array.isArray(entries)) throw new Error('Invalid PostToolUse entries');
  const retained = entries.filter(
    (entry) => !isDeepStrictEqual(entry, POST_EDIT)
  );
  if (
    entries.length - retained.length !== Number(current === 'candidate') ||
    referencesHandler([others, retained])
  ) {
    throw new Error('Check the current prompt and hook before rerunning');
  }
  if (mode === 'candidate') retained.push(POST_EDIT);
  if (retained.length) hooks.PostToolUse = retained;
  else if (entries.length) delete hooks.PostToolUse;
}

function profile(mode, suite = 'original', editOnly = false) {
  if (!Object.hasOwn(PARAGRAPHS, mode)) {
    throw new Error('Choose baseline or candidate');
  }
  const source = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const settings = JSON.parse(
    fs.readFileSync(path.join(ROOT, '.claude/settings.json'), 'utf8')
  );
  const current = currentParagraph(source);
  renderHooks(settings.hooks, current, mode);
  return {
    prompt: source.replace(
      PARAGRAPHS[current],
      editOnly && mode === 'candidate'
        ? '   Check changed fences against CONTRIBUTING.md "Shell Scripts". The host runs both final checks in this edit-only fixture.'
        : PARAGRAPHS[mode]
    ),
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
