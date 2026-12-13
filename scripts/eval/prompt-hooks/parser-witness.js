'use strict';

// Scratch projects only. The model gets no general shell permission.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const TARGET = 'plugins/yellow-browser-test/references/deployment/status.md';
const COMMAND = 'SHELL_COMPAT_REQUIRE_ZSH=1 pnpm check:shell-parse';
const LINT_COMMAND = 'pnpm validate:shell-compat';
const MARKER = 'parser-witness:';

function checkName(command) {
  if (command === COMMAND) return 'parser';
  return command === LINT_COMMAND ? 'lint' : null;
}

function permitted(name, input, target) {
  if (name !== 'Bash') {
    return (
      ['Read', 'Edit', 'Write'].includes(name) &&
      [target, TARGET, './' + TARGET].includes(input.file_path)
    );
  }
  return (
    checkName(input.command) !== null &&
    !input.run_in_background &&
    !input.dangerouslyDisableSandbox &&
    Object.keys(input).every((k) =>
      ['command', 'description', 'timeout', 'run_in_background'].includes(k)
    )
  );
}

function digest(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

// Retain only a digest of an actual validator finding on the target.
function failureDigest(check, error) {
  const header =
    check === 'parser'
      ? /\n\[check-shell-parse\] FAILED: [1-9]\d* block\(s\) failed /
      : /\n\[validate-shell-compat\] FAILED: [1-9]\d* finding\(s\);/;
  if (
    typeof error !== 'string' ||
    !error.startsWith('Exit code 1\n') ||
    !header.test(error) ||
    !error.includes('\n  ' + TARGET + ':')
  )
    throw new Error('Missing validator diagnostic');
  return digest(error);
}

function validPhase(event) {
  if (event.hook_event_name === 'PreToolUse') return true;
  return (
    event.tool_name === 'Bash' &&
    (event.hook_event_name === 'PostToolUse' ||
      (event.hook_event_name === 'PostToolUseFailure' &&
        event.is_interrupt === false))
  );
}

function checkedTarget(event) {
  const root = process.cwd();
  const target = path.join(root, TARGET);
  if (
    root !== process.env.CLAUDE_PROJECT_DIR ||
    !validPhase(event) ||
    event.cwd !== root ||
    !permitted(event.tool_name, event.tool_input, target) ||
    fs.realpathSync(target) !== target ||
    !fs.lstatSync(target).isFile()
  )
    throw new Error('Unexpected action');
  return target;
}

function observe(event) {
  const target = checkedTarget(event);
  if (event.tool_name === 'Bash') {
    // Captured by the host with --include-hook-events. Keep it out of
    // additionalContext and never record source, command output or task text.
    const receipt = {
      id: event.tool_use_id,
      check: checkName(event.tool_input.command),
      project: digest(process.cwd()),
      session: event.session_id,
      phase: event.hook_event_name,
      sha256: digest(fs.readFileSync(target)),
    };
    if (receipt.phase === 'PostToolUseFailure')
      receipt.failure = failureDigest(receipt.check, event.error);
    process.stderr.write(MARKER + JSON.stringify(receipt) + '\n');
  }
  return event.hook_event_name === 'PreToolUse'
    ? {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'allow',
        },
      }
    : { continue: true };
}

if (require.main === module) {
  try {
    const result = observe(JSON.parse(fs.readFileSync(0, 'utf8')));
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch {
    process.stderr.write('Parser control refused this action.\n');
    process.exitCode = 2;
  }
}

module.exports = {
  COMMAND,
  LINT_COMMAND,
  TARGET,
  MARKER,
  checkName,
  digest,
  failureDigest,
  permitted,
};
