'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { measure, benefitGate } = require('./workflows');

function openFixtureDb(dbPath) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec(
    'CREATE TABLE assignments (session TEXT, tool_use_id TEXT, seen REAL, arm TEXT);' +
      'CREATE TABLE executions (session TEXT, tool_use_id TEXT, seen REAL, assigned_arm TEXT, executed_arm TEXT);'
  );
  return db;
}

function makeRecord(id, type, sec, opts, message) {
  return {
    type,
    sessionId: id,
    cwd: opts.cwd,
    version: opts.version || '2.1.335',
    timestamp: new Date(sec * 1000).toISOString(),
    message,
  };
}

function writeChildSubagent(dir, id, opts, base, rows) {
  const start = opts.start ?? 110;
  rows[1].message.content.push({
    type: 'tool_use',
    id: id + '-sub',
    name: 'Agent',
    input: {},
  });
  const subDir = path.join(dir, id, 'subagents');
  fs.mkdirSync(subDir, { recursive: true });
  fs.writeFileSync(
    path.join(subDir, 'agent-1.jsonl'),
    JSON.stringify(
      makeRecord(id, 'assistant', opts.childAt, base, {
        id: id + '-sub-msg',
        model: 'claude-opus-5-5',
        usage: { output_tokens: 3 },
        content: [],
      })
    ) + '\n'
  );
  rows.push(
    makeRecord(id, 'user', start + 2, base, {
      content: [
        {
          type: 'tool_result',
          tool_use_id: id + '-sub',
          content: 'agentId: 1',
        },
      ],
    })
  );
}

function buildSessionRows(dir, id, opts, base) {
  const start = opts.start ?? 110;
  const end = opts.end ?? 140;
  const toolContent = opts.toolUseId
    ? [{ type: 'tool_use', id: opts.toolUseId, name: 'Bash', input: {} }]
    : [];
  const rows = [
    makeRecord(id, 'user', start, base, {
      content: '<command-name>/review:resolve</command-name>',
    }),
    makeRecord(id, 'assistant', start + 1, base, {
      id: id + '-message',
      model: 'claude-opus-5-5',
      usage: { output_tokens: 5 },
      content: toolContent,
    }),
  ];
  if (opts.childAt) writeChildSubagent(dir, id, opts, base, rows);
  if (!opts.open) {
    rows.push(makeRecord(id, 'user', end, base, { content: 'next task' }));
  }
  return rows;
}

function writeSessionFixture(projectDir, db, checkout, id, opts = {}) {
  const dir = path.join(projectDir, opts.project || '-work-example_repo');
  fs.mkdirSync(dir, { recursive: true });
  const base = { ...opts, cwd: opts.cwd || checkout };
  const rows = buildSessionRows(dir, id, opts, base);
  fs.writeFileSync(
    path.join(dir, id + '.jsonl'),
    rows.map((r) => JSON.stringify(r)).join('\n')
  );
  recordDbRows(db, id, opts);
}

function insertExecutionRow(db, hash, execRow) {
  db.prepare('INSERT INTO executions VALUES (?, ?, ?, ?, ?)').run(
    hash,
    execRow.toolUseId,
    execRow.seen,
    execRow.assignedArm,
    execRow.executedArm
  );
}

function insertAssignmentRow(db, hash, opts) {
  db.prepare('INSERT INTO assignments VALUES (?, ?, ?, ?)').run(
    hash,
    opts.toolUseId || '',
    opts.assignSeen || 120,
    opts.assignedArm
  );
}

function insertPrimaryExecution(db, hash, opts) {
  insertExecutionRow(db, hash, {
    toolUseId: opts.execToolUseId || opts.toolUseId || '',
    seen: opts.execSeen || 120,
    assignedArm: opts.assignedArm || opts.executedArm,
    executedArm: opts.executedArm,
  });
}

function recordDbRows(db, id, opts) {
  const hash = createHash('sha256').update(id).digest('hex');
  if (opts.assignedArm) insertAssignmentRow(db, hash, opts);
  if (opts.executedArm) insertPrimaryExecution(db, hash, opts);
  if (opts.extraExecution) insertExecutionRow(db, hash, opts.extraExecution);
}

function seedMatchedFixtures(projectDir, db, checkout) {
  const cases = [
    [
      'private-control',
      {
        assignedArm: 'control',
        executedArm: 'control',
        toolUseId: 'tu-ctrl',
        end: 130,
        childAt: 150,
        extraExecution: {
          toolUseId: '',
          seen: 140,
          assignedArm: 'rtk',
          executedArm: 'fallback',
        },
      },
    ],
    [
      'private-treatment',
      { assignedArm: 'rtk', executedArm: 'rtk', toolUseId: 'tu-rtk' },
    ],
    ['denied-rtk', { assignedArm: 'rtk', toolUseId: 'tu-denied' }],
    [
      'fallback-rtk',
      { assignedArm: 'rtk', executedArm: 'fallback', toolUseId: 'tu-fallback' },
    ],
    [
      'other-client',
      {
        assignedArm: 'rtk',
        executedArm: 'rtk',
        toolUseId: 'tu-other',
        version: '2.1.336',
      },
    ],
  ];
  for (const [id, opts] of cases) {
    writeSessionFixture(projectDir, db, checkout, id, opts);
  }
}

function seedFilteredFixtures(projectDir, db, checkout) {
  const cases = [
    ['open', { assignedArm: 'rtk', executedArm: 'rtk', open: true }],
    ['straddles-end', { assignedArm: 'rtk', executedArm: 'rtk', end: 201 }],
    [
      'starts-before',
      { assignedArm: 'control', executedArm: 'control', start: 99 },
    ],
    ['after', { assignedArm: 'rtk', executedArm: 'rtk', start: 201, end: 204 }],
    [
      'sibling',
      {
        assignedArm: 'rtk',
        executedArm: 'rtk',
        project: '-work-example_repo-fork',
      },
    ],
    [
      'wrong-cwd',
      { assignedArm: 'rtk', executedArm: 'rtk', cwd: '/work/example-repo' },
    ],
  ];
  for (const [id, opts] of cases) {
    writeSessionFixture(projectDir, db, checkout, id, opts);
  }
}

test('isolates child windows, enforces execution confirmation, and exports unmeasured strata', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rtk-window-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const projectDir = path.join(root, 'projects');
  fs.mkdirSync(path.join(root, 'run'));
  const checkout = '/work/example_repo';
  fs.writeFileSync(
    path.join(root, 'window.json'),
    JSON.stringify({ checkout, start: 100, end: 200, control_from: 105 })
  );
  const db = openFixtureDb(path.join(root, 'run', 'arms.sqlite3'));
  seedMatchedFixtures(projectDir, db, checkout);
  seedFilteredFixtures(projectDir, db, checkout);
  db.close();
  const result = await measure(root, false, projectDir);
  assert.equal(result.observedRuns, 5);
  assert.equal(result.matched.length, 1);
  assert.equal(result.matched[0].control[0].runs, 1);
  assert.equal(result.matched[0].rtk[0].runs, 1);
  assert.equal(result.unmeasured.length, 1);
  assert.deepEqual(result.unmeasured[0], {
    strata: ['/review:resolve', null, '2.1.336', ['claude-opus-5-5']],
    status: 'unmeasured',
    arm: 'rtk',
    runs: 1,
    sessions: 1,
  });
  assert.equal(result.intentToTreat.assignments, 11);
  assert.equal(result.intentToTreat.executions, 11);
  assert.equal(result.intentToTreat.nonExecuted, 1);
  assert.equal(result.intentToTreat.crossoverFallbacks, 2);
  assert.ok(!JSON.stringify(result).includes('private-'));
});

test('requires five distinct sessions per arm and a reduction greater than control spread', () => {
  const samples = (outputs) =>
    outputs.map((output, i) => ({
      sessionId: String(i),
      tokens: {
        input: 0,
        cacheRead: 0,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
        output,
      },
    }));
  const control = samples([10, 11, 12, 13, 14]);
  assert.equal(
    benefitGate({ control, rtk: Array(5).fill(samples([6])[0]) }).status,
    'insufficient-sample'
  );
  assert.deepEqual(benefitGate({ control, rtk: samples([5, 6, 7, 8, 9]) }), {
    controlSessions: 5,
    rtkSessions: 5,
    controlSpread: 4,
    tokenReduction: 5,
    status: 'confirm-on-matched-task',
  });
  assert.equal(
    benefitGate({ control, rtk: samples([6, 7, 8, 9, 10]) }).status,
    'no-benefit-beyond-spread'
  );
});
