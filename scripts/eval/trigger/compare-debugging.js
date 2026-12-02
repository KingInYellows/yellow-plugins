/* Grade the CLAUDE-397 description acceptance rule from complete eval summaries. */
const fs = require('node:fs');
const path = require('node:path');

const { caseName, loadSets } = require('./run-trigger-eval');

const ROOT = path.resolve(__dirname, '../../..');
const SET = 'yellow-core:debugging';
const RUNS = 3;
const NEW_POSITIVES = ['p17', 'p19'].map(
  (id) => `yellow-core--debugging--${id}`
);

function isComplete(summary) {
  return (
    summary?.partial === false &&
    summary.failedRuns === 0 &&
    Array.isArray(summary.unscoredCases) &&
    summary.unscoredCases.length === 0 &&
    summary.runsPerQuery === RUNS
  );
}

function matchesCase(row, { q, split, trigger }) {
  return row?.q === q && row.split === split && row.trigger === trigger;
}

function hasValidScore(row, trigger) {
  const { runs, fired, pass } = row;
  return (
    runs === RUNS &&
    Number.isInteger(fired) &&
    fired >= 0 &&
    fired <= RUNS &&
    pass === (fired >= 2 === trigger)
  );
}

function checkRow(row, query, label) {
  const { name, trigger } = query;
  if (!matchesCase(row, query)) {
    throw new Error(`${label} case ${name} does not match the current corpus`);
  }
  if (!hasValidScore(row, trigger)) {
    throw new Error(`${label} case ${name} has invalid scoring data`);
  }
}

function checkSummary(summary, label, expected) {
  if (!isComplete(summary)) {
    throw new Error(
      `${label} must be a complete run with ${RUNS} attempts per query`
    );
  }
  const queries = summary.sets?.[SET]?.queries;
  if (!Array.isArray(queries) || queries.length !== expected.length) {
    throw new Error(`${label} must contain the full ${SET} set`);
  }
  const byName = new Map(queries.map((query) => [query?.name, query]));
  for (const query of expected) {
    checkRow(byName.get(query.name), query, label);
  }
  return byName;
}

function compareDebugging(baseline, candidate) {
  const [set] = loadSets(ROOT, [SET]);
  const expected = set.data.queries.map((query, index) => ({
    ...query,
    name: caseName(set, query, index),
  }));
  for (const name of NEW_POSITIVES) {
    if (!expected.some((query) => query.name === name && query.trigger)) {
      throw new Error(`expected a positive corpus case named ${name}`);
    }
  }
  const before = checkSummary(baseline, 'baseline', expected);
  const after = checkSummary(candidate, 'candidate', expected);
  for (const key of ['claudeVersion', 'model', 'maxTurns']) {
    if (baseline[key] == null || baseline[key] !== candidate[key]) {
      throw new Error(`baseline and candidate must have matching ${key}`);
    }
  }
  const missedPositives = NEW_POSITIVES.filter((name) => !after.get(name).pass);
  const regressions = expected
    .filter(({ name }) => before.get(name).pass && !after.get(name).pass)
    .map(({ name }) => name);
  return {
    accepted: missedPositives.length === 0 && regressions.length === 0,
    missedPositives,
    regressions,
  };
}

module.exports = { compareDebugging };

if (require.main === module) {
  try {
    const inputs = process.argv.slice(2);
    if (inputs.length !== 2) {
      throw new Error(
        'usage: node compare-debugging.js <baseline summary.json> <candidate summary.json>'
      );
    }
    const [baseline, candidate] = inputs.map((file) =>
      JSON.parse(fs.readFileSync(file, 'utf8'))
    );
    const verdict = compareDebugging(baseline, candidate);
    process.stdout.write(`${JSON.stringify(verdict, null, 2)}\n`);
    process.exitCode = verdict.accepted ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
