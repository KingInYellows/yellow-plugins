#!/usr/bin/env node
'use strict';

const { execFileSync } = require('node:child_process');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

const ARCHIVE_NAME =
  /^([1-9]\d{0,9})-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.json(?![\s\S])/u;
const COUNT_FIELDS = ['raised', 'kept', 'dismissed', 'unresolved'];

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function validReviewer(row, findingCount) {
  return (
    row &&
    typeof row.reviewer === 'string' &&
    /^[A-Za-z0-9._-]{1,64}(?![\s\S])/u.test(row.reviewer) &&
    COUNT_FIELDS.every((field) => isCount(row[field])) &&
    row.raised > 0 &&
    row.raised <= findingCount &&
    row.raised === row.kept + row.dismissed + row.unresolved
  );
}

function matchesClosure(data, pr, closedAt) {
  return (
    (data.v === 1 || data.v === 2) &&
    data.pr === Number(pr) &&
    data.closed_at === closedAt &&
    new Date(closedAt).toISOString() === closedAt.replace('Z', '.000Z') &&
    ['MERGED', 'CLOSED'].includes(data.state)
  );
}

function validCoverage({ finding_count: findingCount, rework, reviewers }) {
  return (
    isCount(findingCount) &&
    typeof rework === 'boolean' &&
    (!rework || findingCount > 0) &&
    Array.isArray(reviewers) &&
    reviewers.every((row) => validReviewer(row, findingCount)) &&
    new Set(reviewers.map((row) => row.reviewer)).size === reviewers.length &&
    reviewers.reduce((sum, row) => sum + row.raised, 0) >= findingCount
  );
}

function readSnapshot(path, entry, match) {
  const [, pr, year, month, day, hour, minute, second] = match;
  const closedAt = `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
  try {
    if (!entry.isFile()) throw new Error();
    const data = JSON.parse(readFileSync(join(path, entry.name), 'utf8'));
    if (!matchesClosure(data, pr, closedAt) || !validCoverage(data)) {
      throw new Error();
    }
    return data;
  } catch {
    throw new Error(`Invalid reviewer yield archive ${entry.name}`);
  }
}

function monthlySnapshots(month) {
  const gitDir = execFileSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  ).replace(/\r?\n$/u, '');
  const path = join(gitDir, 'yellow-review', 'findings-yield');
  let entries;
  try {
    entries = readdirSync(path, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  // A v2 archive is one closure: the ledger restarts after every archived
  // closure (prune tombstones it; the writer gate resets it on reopen), so a
  // PR that closed twice in the month sums its v2 archives. A v1 archive
  // came from a ledger that export-yield kept across a reopen, so it holds
  // every earlier closure too; a PR with any v1 archive in the month keeps
  // only its latest archive, as before.
  const byPr = new Map();
  for (const entry of entries) {
    const match = ARCHIVE_NAME.exec(entry.name);
    if (!match || `${match[2]}-${match[3]}` !== month) continue;
    const snapshot = readSnapshot(path, entry, match);
    const list = byPr.get(snapshot.pr) ?? [];
    list.push(snapshot);
    byPr.set(snapshot.pr, list);
  }
  const merged = new Map();
  for (const [pr, list] of byPr) {
    list.sort((a, b) => a.closed_at.localeCompare(b.closed_at));
    if (list.some((snapshot) => snapshot.v === 1)) {
      merged.set(pr, list[list.length - 1]);
      continue;
    }
    merged.set(
      pr,
      list.reduce((previous, snapshot) => ({
        pr,
        finding_count: previous.finding_count + snapshot.finding_count,
        rework: previous.rework || snapshot.rework,
        reviewers: [...previous.reviewers, ...snapshot.reviewers],
      }))
    );
  }
  return [...merged.values()].sort((a, b) => a.pr - b.pr);
}

function aggregateSnapshots(snapshots) {
  const totals = new Map();
  let reworked = 0;
  let findingCount = 0;
  for (const snapshot of snapshots) {
    if (snapshot.rework) reworked += 1;
    findingCount += snapshot.finding_count;
    for (const row of snapshot.reviewers) {
      const total = totals.get(row.reviewer) ?? {
        raised: 0,
        kept: 0,
        dismissed: 0,
        unresolved: 0,
      };
      for (const field of COUNT_FIELDS) total[field] += row[field];
      totals.set(row.reviewer, total);
    }
  }
  return { totals, reworked, findingCount };
}

function report(month, snapshots) {
  const lines = [`### Reviewer yield — ${month} UTC`, ''];
  if (snapshots.length === 0) {
    return [
      ...lines,
      'Captured PRs: 0. Reviewer yield and rework unavailable.',
    ];
  }
  const { totals, reworked, findingCount } = aggregateSnapshots(snapshots);
  const prs = snapshots.map((snapshot) => `#${snapshot.pr}`).join(', ');
  lines.push(
    `Captured PRs: ${snapshots.length} (${prs}). Unique findings across PRs: ${findingCount}.`,
    `Rework: ${reworked}/${snapshots.length} PRs (${((100 * reworked) / snapshots.length).toFixed(1)}%).`,
    ''
  );
  if (totals.size === 0) return [...lines, 'No findings in captured reviews.'];

  lines.push(
    '| Reviewer | Raised | Kept | Dismissed | Unresolved |',
    '| --- | ---: | ---: | ---: | ---: |'
  );
  for (const reviewer of [...totals.keys()].sort()) {
    const counts = COUNT_FIELDS.map((field) => totals.get(reviewer)[field]);
    lines.push(`| \`${reviewer}\` | ${counts.join(' | ')} |`);
  }
  return lines;
}

const [, , flag, month, ...extra] = process.argv;
if (
  flag !== '--month' ||
  month?.length !== 7 ||
  !/^\d{4}-(0[1-9]|1[0-2])$/u.test(month) ||
  extra.length
) {
  console.error('Usage: node scripts/review-yield-rollup.js --month YYYY-MM');
  process.exitCode = 2;
} else {
  try {
    console.log(report(month, monthlySnapshots(month)).join('\n'));
  } catch (error) {
    console.error(`[review-yield-rollup] ${error.message}`);
    process.exitCode = 1;
  }
}
