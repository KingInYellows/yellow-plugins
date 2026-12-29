// Read declarations as text from the hash-verified release. Never
// load engine code or depend on a sibling checkout to check the consumer pin.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { RUN_REFUSAL_CODES } from '../dist/errors.js';
import { PINNED_SPEND_EXIT_CLASSES } from '../dist/pin.js';

const source = path.join(process.argv[2], 'backend', 'src');

function unionMembers(file, name) {
  const text = readFileSync(path.join(source, file), 'utf8');
  const declaration = text.split(`export type ${name} =`)[1];
  assert.ok(
    declaration?.includes(';'),
    `Check the release declaration for ${name}`
  );
  return declaration
    .split(';')[0]
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

const failures = unionMembers('types.ts', 'AgentRunFailureClass');
const spend = unionMembers('real-run/outcome.ts', 'SpendExitClass');
assert.ok(spend.includes('AgentRunFailureClass'));
const labels = spend
  .flatMap((part) => (part === 'AgentRunFailureClass' ? failures : [part]))
  .map((literal) => {
    assert.match(literal, /^'[-a-z]+'$/, 'Unexpected spend label declaration');
    return literal.slice(1, -1);
  });

assert.deepEqual([...PINNED_SPEND_EXIT_CLASSES].sort(), labels.sort());
process.stdout.write(
  `Verified all ${labels.length} spend labels against the release\n`
);

// The approval error list covers both issuing an approval and running it.
// Recheck the order of consumption on pin changes. Names alone cannot prove it.
const errors = readFileSync(path.join(source, 'cli/errors.ts'), 'utf8');
const approval = errors.split('export const RUN_APPROVAL_ERROR_CODES = [')[1];
assert.ok(approval?.includes('] as const;'), 'Check the approval error list');
const excluded = new Set([
  'APPROVAL_TTY_REQUIRED',
  'APPROVAL_DECLINED',
  'APPROVAL_OUT_EXISTS',
  'APPROVAL_OUT_UNWRITABLE',
  'EVIDENCE_WRITE_FAILED', // After consumption.
]);
const refusals = approval
  .split('] as const;')[0]
  .split(',')
  .map((part) => part.trim())
  .filter(Boolean)
  .map((literal) => {
    assert.match(literal, /^'[A-Z_]+'$/, 'Unexpected approval error code');
    return literal.slice(1, -1);
  })
  .filter((code) => !excluded.has(code));

// A malformed request is rejected by the CLI before run approval.
const cli = readFileSync(path.join(source, 'cli/index.ts'), 'utf8');
assert.ok(cli.includes("'VALIDATION_FAILED'"), 'Check request validation');
refusals.push('VALIDATION_FAILED');
assert.deepEqual([...RUN_REFUSAL_CODES].sort(), refusals.sort());
process.stdout.write(
  `Verified all ${refusals.length} run refusal codes against the release\n`
);
