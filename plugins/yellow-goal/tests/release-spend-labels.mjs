// Read the two declarations as text from the hash-verified release. Never
// load engine code or depend on a sibling checkout to check the consumer pin.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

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
