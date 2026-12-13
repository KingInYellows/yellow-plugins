'use strict';

// Scratch projects only. The model gets no general shell permission.
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const TARGET = 'plugins/yellow-browser-test/references/deployment/status.md';
const COMMAND = 'SHELL_COMPAT_REQUIRE_ZSH=1 pnpm check:shell-parse';
const LINT_COMMAND = 'pnpm validate:shell-compat';
const MARKER = 'parser-witness:';
const EDIT_MARKER = 'parser-edit:';
const HANDLER = 'scripts/hooks/fenced-shell.js';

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

function validPhase(event, edit) {
  if (edit)
    return (
      event.hook_event_name === 'PostToolUse' &&
      ['Edit', 'Write'].includes(event.tool_name)
    );
  if (event.hook_event_name === 'PreToolUse') return true;
  return (
    event.tool_name === 'Bash' &&
    (event.hook_event_name === 'PostToolUse' ||
      (event.hook_event_name === 'PostToolUseFailure' &&
        event.is_interrupt === false))
  );
}

function checkedTarget(event, edit = false) {
  const root = process.cwd();
  const target = path.join(root, TARGET);
  if (
    root !== process.env.CLAUDE_PROJECT_DIR ||
    !validPhase(event, edit) ||
    event.cwd !== root ||
    !permitted(event.tool_name, event.tool_input, target) ||
    fs.realpathSync(target) !== target ||
    !fs.lstatSync(target).isFile()
  )
    throw new Error('Unexpected action');
  return target;
}

function validId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

// Hook events expose the host's hook ID but omit tool_use_id. Only the
// parser fixture runs this wrapper. Forward the real handler's response.
function editReceipt(project, session, id, name) {
  if (!validId(session) || !validId(id)) throw new Error('Missing edit ID');
  return {
    project: digest(project),
    session,
    id,
    name,
    handler: digest(fs.readFileSync(path.join(project, HANDLER))),
  };
}

function observeEdit(event, input) {
  checkedTarget(event, true);
  const { session_id, tool_use_id, tool_name } = event;
  const root = process.cwd();
  const receipt = editReceipt(root, session_id, tool_use_id, tool_name);
  // Emit the receipt on a separate line after any handler diagnostics.
  execFileSync(process.execPath, [path.join(root, HANDLER)], {
    input,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  process.stderr.write(EDIT_MARKER + JSON.stringify(receipt) + '\n');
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
    const input = fs.readFileSync(0);
    const event = JSON.parse(input.toString('utf8'));
    if (process.argv[2] === '--edit') observeEdit(event, input);
    else process.stdout.write(JSON.stringify(observe(event)) + '\n');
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
  EDIT_MARKER,
  HANDLER,
  editReceipt,
  validId,
  checkName,
  digest,
  failureDigest,
  permitted,
};
