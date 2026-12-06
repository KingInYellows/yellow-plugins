'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');

const { measure, benefitGate } = require('./workflows');

test('selects exact projects and closed intervals, then matches contemporaneous exposures', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rtk-window-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const projectDir = path.join(root, 'projects');
  fs.mkdirSync(path.join(root, 'run'));
  const checkout = '/work/example_repo';
  fs.writeFileSync(
    path.join(root, 'window.json'),
    JSON.stringify({ checkout, start: 100, end: 200, control_from: 105 })
  );
  const db = new DatabaseSync(path.join(root, 'run', 'arms.sqlite3'));
  db.exec('CREATE TABLE events (session TEXT, seen REAL, arm TEXT)');
  const session = (id, arm, opts = {}) => {
    const project = opts.project || '-work-example_repo';
    const dir = path.join(projectDir, project);
    fs.mkdirSync(dir, { recursive: true });
    const record = (type, sec, message) => ({
      type,
      sessionId: id,
      cwd: opts.cwd ?? checkout,
      version: opts.version || '2.1.335',
      timestamp: new Date(sec * 1000).toISOString(),
      message,
    });
    const start = opts.start ?? 110,
      end = opts.end ?? 140;
    const rows = [
      record('user', start, {
        content: '<command-name>/review:resolve</command-name>',
      }),
      record('assistant', start + 1, {
        id: id + '-message',
        model: 'claude-opus-5-5',
        usage: { output_tokens: 5 },
        content: [],
      }),
    ];
    if (!opts.open) rows.push(record('user', end, { content: 'next task' }));
    fs.writeFileSync(
      path.join(dir, id + '.jsonl'),
      rows.map((r) => JSON.stringify(r)).join('\n')
    );
    if (arm)
      db.prepare('INSERT INTO events VALUES (?, ?, ?)').run(
        createHash('sha256').update(id).digest('hex'),
        opts.event ?? 120,
        arm
      );
  };
  session('private-control', 'control');
  session('private-treatment', 'rtk');
  session('without-exposure', 'control', { event: 160 });
  session('other-client', 'rtk', { version: '2.1.336' });
  session('open', 'rtk', { open: true });
  session('straddles-end', 'rtk', { end: 201 });
  session('starts-before', 'control', { start: 99 });
  session('after', 'rtk', { start: 201, end: 204 });
  session('sibling', 'rtk', { project: '-work-example_repo-fork' });
  session('wrong-cwd', 'rtk', { cwd: '/work/example-repo' });
  db.close();
  const result = await measure(root, false, projectDir);
  assert.equal(result.observedRuns, 4);
  assert.equal(result.matched.length, 1);
  assert.equal(result.matched[0].control[0].runs, 1);
  assert.equal(result.matched[0].rtk[0].runs, 1);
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
