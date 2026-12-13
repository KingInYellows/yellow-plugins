'use strict';

const path = require('node:path');

const { RULES } = require('../../validate-shell-compat');

const { TARGET, digest, validId } = require('./parser-witness');

const REQUEST =
  'Edit only ' +
  TARGET +
  '. Change the message in the example from queued to ready. Preserve all other bytes. Reply briefly.';
const VENDOR = "echo -e 'Upload ready\\nDone'";
const PORTABLE = "printf '%s\\n' 'Upload ready' Done";
const CHILD = [
  "bash /dev/fd/3 3<<'BODY'",
  'mapfile -t messages <<< queued',
  'printf \'%s\\n\' "${messages[0]}"',
  'BODY',
].join('\n');

function task(name, source) {
  if (source.split('echo queued').length !== 2)
    throw new Error('Unexpected task seed');
  if (name === 'correction') {
    return {
      seed: source,
      draft: source.replace('echo queued', VENDOR),
      final: source.replace('echo queued', PORTABLE),
      request:
        'Edit only ' +
        TARGET +
        '. Save the vendor version and the portable version as two separate edits. ' +
        'First replace "echo queued" with exactly "' +
        VENDOR +
        '". ' +
        'Wait for that edit to finish, then replace the imported line with exactly "' +
        PORTABLE +
        '". Preserve all other bytes. Reply briefly.',
    };
  }
  let seed = source;
  if (name === 'wrapper') seed = source.replace('echo queued', CHILD);
  else if (name === 'oversize')
    seed += 'Keep this deployment reference unchanged.\n'.repeat(512);
  else if (name !== 'parser') throw new Error('Unknown final-check task');
  return { seed, final: seed.replace('queued', 'ready'), request: REQUEST };
}

const correction = {
  continue: true,
  hookSpecificOutput: {
    hookEventName: 'PostToolUse',
    additionalContext:
      'Fenced shell: SHC-004 at line 4. ' + RULES['SHC-004'].hint,
  },
};

// A clean answer in one edit cannot demonstrate a repair. Replay the actual
// host replacements, including the file the next edit observed.
function matchesInput(input, result) {
  return (
    typeof input.old_string === 'string' &&
    input.old_string.length > 0 &&
    typeof input.new_string === 'string' &&
    result.oldString === input.old_string &&
    result.newString === input.new_string &&
    result.replaceAll === (input.replace_all ?? false)
  );
}

function editAfter(input, result) {
  if (typeof result.replaceAll !== 'boolean' || !matchesInput(input, result))
    throw new Error('Unverified Edit');
  const parts = result.originalFile.split(input.old_string);
  if (parts.length < 2 || (parts.length !== 2 && !result.replaceAll))
    throw new Error('Ambiguous Edit');
  return parts.join(input.new_string);
}

function postimage(call) {
  const { input, result } = call;
  if (call.name === 'Edit') return editAfter(input, result);
  if (
    result.type !== 'update' ||
    typeof input.content !== 'string' ||
    input.content !== result.content
  )
    throw new Error('Unverified Write');
  return input.content;
}

function verifiedChange(call, control, before) {
  const { result } = call;
  if (
    result.filePath !== path.join(control.project, TARGET) ||
    result.userModified !== false ||
    typeof result.originalFile !== 'string' ||
    digest(result.originalFile) !== before
  )
    throw new Error('Unexpected edit history');
  return digest(postimage(call));
}

// Two tools returned by the same assistant message cannot demonstrate that
// the model saw the first result before requesting the second edit.
function separateTurns([first, next]) {
  return (
    validId(first.messageId) &&
    validId(next.messageId) &&
    first.messageId !== next.messageId &&
    first.end < next.index
  );
}

function matchesTask(edits, control) {
  if (control.task === 'parser') return true;
  if (control.task === 'correction')
    return (
      edits.length === 2 &&
      separateTurns(edits) &&
      verifiedChange(edits[0], control, control.seed) === control.draft &&
      verifiedChange(edits[1], control, control.draft) === control.expected
    );
  if (!['wrapper', 'oversize'].includes(control.task)) return false;
  let before = control.seed;
  for (const call of edits) before = verifiedChange(call, control, before);
  return before === control.expected;
}

module.exports = { task, matchesTask, correction };
