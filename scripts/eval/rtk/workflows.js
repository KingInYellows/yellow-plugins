'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// The installed collector uses an immutable sibling copy of the baseline code.
const baselinePath = path.join(__dirname, 'workflow-cost-baseline.js');
const { aggregate, collectRuns } = require(
  fs.existsSync(baselinePath) ? baselinePath : '../../workflow-cost-baseline'
);

async function measure(
  root,
  reference = false,
  projectsDir = path.join(os.homedir(), '.claude/projects')
) {
  const window = JSON.parse(
    fs.readFileSync(path.join(root, 'window.json'), 'utf8')
  );
  const project = window.checkout.replaceAll('/', '-');
  const since = (reference ? window.start - 7 * 86400 : window.start) * 1000;
  const until = (reference ? window.start : window.end) * 1000;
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
  const groups = new Map();
  const dbPath = path.join(root, 'run', 'arms.sqlite3');
  if (!reference && fs.existsSync(dbPath)) {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const events = db.prepare(
        'SELECT DISTINCT arm FROM events WHERE session=? AND seen>=? AND seen<=?'
      );
      for (const run of runs) {
        const start = Date.parse(run.start) / 1000;
        if (!run.clientVersion || start < window.control_from) continue;
        const id = createHash('sha256').update(run.sessionId).digest('hex');
        const arms = events.all(id, start, Date.parse(run.end) / 1000);
        if (arms.length !== 1 || !['control', 'rtk'].includes(arms[0].arm))
          continue;
        const key = JSON.stringify([
          run.workflow,
          run.parent || null,
          run.clientVersion,
          Object.keys(run.models).sort(),
        ]);
        if (!groups.has(key)) groups.set(key, { control: [], rtk: [] });
        groups.get(key)[arms[0].arm].push(run);
      }
    } finally {
      db.close();
    }
  }
  return {
    since,
    until,
    observedRuns: runs.length,
    workflows: aggregate(runs),
    matched: [...groups.entries()]
      .filter(([, g]) => g.control.length && g.rtk.length)
      .map(([key, g]) => ({
        strata: JSON.parse(key),
        control: aggregate(g.control).filter((r) => r.runs),
        rtk: aggregate(g.rtk).filter((r) => r.runs),
      })),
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
module.exports = { measure };
