'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// The installed collector uses an immutable sibling copy of the baseline code.
const baselinePath = path.join(__dirname, 'workflow-cost-baseline.js');
const { aggregate, collectRuns, percentile } = require(
  fs.existsSync(baselinePath) ? baselinePath : '../../workflow-cost-baseline'
);

function openDb(dbPath) {
  const { DatabaseSync } = require('node:sqlite');
  return new DatabaseSync(dbPath, { readOnly: true });
}

function tableExists(db, name) {
  const row = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
    .get(name);
  return Boolean(row);
}

function sessionMedians(runs) {
  const totals = new Map();
  for (const run of runs) {
    const t = run.tokens;
    const total =
      t.input + t.cacheRead + t.cacheWrite5m + t.cacheWrite1h + t.output;
    if (!totals.has(run.sessionId)) totals.set(run.sessionId, []);
    totals.get(run.sessionId).push(total);
  }
  return [...totals.values()].map((values) => percentile(values, 0.5));
}

function benefitGate(arms) {
  const control = sessionMedians(arms.control);
  const rtk = sessionMedians(arms.rtk);
  const counts = { controlSessions: control.length, rtkSessions: rtk.length };
  if (Math.min(control.length, rtk.length) < 5)
    return { ...counts, status: 'insufficient-sample' };
  const controlSpread = percentile(control, 0.9) - percentile(control, 0.1);
  const tokenReduction = percentile(control, 0.5) - percentile(rtk, 0.5);
  return {
    ...counts,
    controlSpread,
    tokenReduction,
    status:
      tokenReduction > controlSpread
        ? 'confirm-on-matched-task'
        : 'no-benefit-beyond-spread',
  };
}

function countRows(db, hasTable, sql, params = []) {
  if (!hasTable) return 0;
  return db.prepare(sql).get(...params).n;
}

function countNonExecuted(db, flags, startSec, endSec, assignments) {
  if (!flags.hasAssignments) return 0;
  if (!flags.hasExecutions) return assignments;
  return db
    .prepare(
      'SELECT count(*) AS n FROM assignments a ' +
        'WHERE a.seen>=? AND a.seen<=? ' +
        'AND NOT EXISTS (' +
        'SELECT 1 FROM executions e WHERE e.session = a.session ' +
        "AND ((a.tool_use_id <> '' AND e.tool_use_id = a.tool_use_id) " +
        "OR (a.tool_use_id = '' AND e.seen >= a.seen)))"
    )
    .get(startSec, endSec).n;
}

function readIntentToTreat(db, flags, startSec, endSec) {
  const assignments = countRows(
    db,
    flags.hasAssignments,
    'SELECT count(*) AS n FROM assignments WHERE seen>=? AND seen<=?',
    [startSec, endSec]
  );
  const executions = countRows(
    db,
    flags.hasExecutions,
    'SELECT count(*) AS n FROM executions WHERE seen>=? AND seen<=?',
    [startSec, endSec]
  );
  const crossoverFallbacks = countRows(
    db,
    flags.hasExecutions,
    "SELECT count(*) AS n FROM executions WHERE seen>=? AND seen<=? AND executed_arm='fallback'",
    [startSec, endSec]
  );
  return {
    assignments,
    executions,
    nonExecuted: countNonExecuted(db, flags, startSec, endSec, assignments),
    crossoverFallbacks,
  };
}

function matchExecutionArms(rows, run, startSec, logicalEndSec) {
  const ids = new Set(run.toolUseIds || []);
  const arms = new Set();
  for (const row of rows) {
    const matched = row.tool_use_id
      ? ids.has(row.tool_use_id)
      : row.seen >= startSec && row.seen <= logicalEndSec;
    if (matched) arms.add(row.executed_arm);
  }
  return [...arms];
}

function pickSingleArm(arms) {
  if (arms.length !== 1) return null;
  return ['control', 'rtk'].includes(arms[0]) ? arms[0] : null;
}

function findRunArm(run, queries, startSec) {
  const logicalEndSec = Date.parse(run.end) / 1000;
  const sessionHash = createHash('sha256').update(run.sessionId).digest('hex');
  if (queries.execRows) {
    const rows = queries.execRows.all(sessionHash);
    return pickSingleArm(
      matchExecutionArms(rows, run, startSec, logicalEndSec)
    );
  }
  if (!queries.eventArms) return null;
  const rows = queries.eventArms.all(sessionHash, startSec, logicalEndSec);
  return pickSingleArm(rows.map((r) => r.arm));
}

function buildLookups(db, window) {
  const flags = {
    hasAssignments: tableExists(db, 'assignments'),
    hasExecutions: tableExists(db, 'executions'),
    hasEvents: tableExists(db, 'events'),
  };
  const legacyEvents =
    flags.hasEvents && !flags.hasExecutions && !flags.hasAssignments;
  return {
    execRows: flags.hasExecutions
      ? db.prepare(
          'SELECT tool_use_id, seen, executed_arm FROM executions WHERE session=?'
        )
      : null,
    eventArms: legacyEvents
      ? db.prepare(
          'SELECT DISTINCT arm FROM events WHERE session=? AND seen>=? AND seen<=?'
        )
      : null,
    intentToTreat: readIntentToTreat(
      db,
      flags,
      window.control_from,
      window.end
    ),
  };
}

function addRunToGroups(groups, run, arm) {
  const key = JSON.stringify([
    run.workflow,
    run.parent || null,
    run.clientVersion,
    Object.keys(run.models).sort(),
  ]);
  if (!groups.has(key)) groups.set(key, { control: [], rtk: [] });
  groups.get(key)[arm].push(run);
}

function partitionGroups(groups) {
  const matched = [];
  const unmeasured = [];
  for (const [key, g] of groups.entries()) {
    const strata = JSON.parse(key);
    if (g.control.length && g.rtk.length) {
      matched.push({
        strata,
        benefitGate: benefitGate(g),
        control: aggregate(g.control).filter((r) => r.runs),
        rtk: aggregate(g.rtk).filter((r) => r.runs),
      });
      continue;
    }
    const arm = g.control.length ? 'control' : 'rtk';
    unmeasured.push({
      strata,
      status: 'unmeasured',
      arm,
      runs: g[arm].length,
      sessions: new Set(g[arm].map((r) => r.sessionId)).size,
    });
  }
  return { matched, unmeasured };
}

function measureArms(root, runs, window) {
  const groups = new Map();
  const dbPath = path.join(root, 'run', 'arms.sqlite3');
  if (!fs.existsSync(dbPath)) {
    return {
      matched: [],
      unmeasured: [],
      intentToTreat: {
        assignments: 0,
        executions: 0,
        nonExecuted: 0,
        crossoverFallbacks: 0,
      },
    };
  }
  const db = openDb(dbPath);
  try {
    const lookups = buildLookups(db, window);
    for (const run of runs) {
      const startSec = Date.parse(run.start) / 1000;
      if (!run.clientVersion || startSec < window.control_from) continue;
      const arm = findRunArm(run, lookups, startSec);
      if (arm) addRunToGroups(groups, run, arm);
    }
    return {
      ...partitionGroups(groups),
      intentToTreat: lookups.intentToTreat,
    };
  } finally {
    db.close();
  }
}

async function measure(
  root,
  reference = false,
  projectsDir = path.join(os.homedir(), '.claude/projects')
) {
  const window = JSON.parse(
    fs.readFileSync(path.join(root, 'window.json'), 'utf8')
  );
  const project = window.checkout.replaceAll('/', '-');
  const since =
    (reference ? window.control_from - 7 * 86400 : window.control_from) * 1000;
  const until = (reference ? window.control_from : window.end) * 1000;
  const runs = await collectRuns({
    projectsDir,
    projectFilters: [...new Set([project, project.replaceAll('_', '-')])].map(
      (name) => ({ name })
    ),
    exactCwd: window.checkout,
    since,
    until,
    containedWindow: true,
  });
  const arms = reference
    ? { matched: [], unmeasured: [], intentToTreat: null }
    : measureArms(root, runs, window);
  return {
    since,
    until,
    observedRuns: runs.length,
    workflows: aggregate(runs),
    matched: arms.matched,
    unmeasured: arms.unmeasured,
    intentToTreat: arms.intentToTreat,
  };
}

if (require.main === module) {
  measure(__dirname, process.argv.includes('--reference'))
    .then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((error) => {
      process.stderr.write(error.message + '\n');
      process.exitCode = 1;
    });
}

module.exports = { measure, benefitGate };
