#!/usr/bin/env node
'use strict';

/**
 * The only writer behind /ci:setup-self-hosted.
 *
 *   start                             make a private folder and print the path
 *                                     where the agent's report goes
 *   preview --report <path>           read that report, print the exact
 *                                     proposal, write a private plan file
 *   apply --plan <path> --rows <sel>  after the user approves, change the
 *                                     selected `runs-on` values, such as `1,3`
 *
 * The report travels as a file, so no shell ever parses its text. Preview never
 * writes in the repository. Apply takes values only from the
 * plan, refuses a job when it or the workflow's own settings changed since the
 * preview, and uses a plan once.
 * Anything this scanner cannot place exactly is skipped, never guessed.
 *
 * Output is one JSON object. Exit 0: read `status` per row. 2: bad input,
 * nothing written. 3: the plan was already used or is not readable.
 */

const { spawnSync } = require('child_process');
const { createHash, randomBytes } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PLAN_PREFIX = 'yellow-ci-runner-assignment-';
const RESULT = 'RUNNER_ASSIGNMENT_RESULT ';
const MAX_REPORT = 256 * 1024;
const MAX_WORKFLOW = 1024 * 1024;
const MAX_ROWS = 200;
const FILE = /^\.github\/workflows\/[A-Za-z0-9_][A-Za-z0-9._-]*\.ya?ml$/;
const JOB = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const LABEL = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
// A display name, never an SSH target. Reject Step 2c's unsafe `..` and
// the `---` delimiter that could close the report fence.
const RUNNER = /^(?!.*(?:---|\.\.))[A-Za-z0-9_][A-Za-z0-9 ._:-]{0,127}$/;

class Refusal extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}

const sha = (text) => createHash('sha256').update(text).digest('hex');
const indentOf = (line) => line.length - line.trimStart().length;
const isContent = (line) => /^\s*[^\s#]/.test(line);

/**
 * Find one job's simple `runs-on` line, or throw why it cannot be edited.
 * Comments match `[^\n]`, because `.` stops at the CR of a CRLF line.
 */
function locate(text, job) {
  const lines = text.split('\n');
  const tops = lines.flatMap((line, i) =>
    /^jobs:\s*(#[^\n]*)?$/.test(line) ? [i] : []
  );
  if (tops.length !== 1) throw new Error('no single top-level jobs block');
  let end = lines.findIndex(
    (line, i) => i > tops[0] && isContent(line) && indentOf(line) === 0
  );
  if (end < 0) end = lines.length;
  const first = lines.findIndex(
    (line, i) => i > tops[0] && i < end && isContent(line)
  );
  if (first < 0) throw new Error('empty jobs block');
  const jobIndent = indentOf(lines[first]);
  // Deeper tabs are block text, such as a `<<-EOF` body in a run script.
  const tabbed = (line, depth) =>
    isContent(line) && /^ *\t/.test(line) && line.search(/[^ ]/) <= depth;
  if (lines.slice(first, end).some((line) => tabbed(line, jobIndent)))
    throw new Error('tab indentation');
  const heads = [];
  for (let i = first; i < end; i += 1) {
    if (!isContent(lines[i]) || indentOf(lines[i]) > jobIndent) continue;
    if (indentOf(lines[i]) < jobIndent)
      throw new Error('inconsistent job indentation');
    heads.push(i);
  }
  const named = heads.filter((i) => {
    const key = /^\s*(["']?)([^"':]+)\1\s*:/.exec(lines[i]);
    return key && key[2].trim() === job;
  });
  if (named.length !== 1)
    throw new Error(named.length ? 'duplicate job' : 'job not found');
  const start = named[0];
  // Match from the key: a comment may end in `:` after an anchor or a tag.
  if (!/^\s*(["']?)[^"':]+\1\s*:\s*(#[^\n]*)?$/.test(lines[start]))
    throw new Error('job is not a plain block');
  const stop = heads.find((i) => i > start) ?? end;
  const body = [];
  for (let i = start + 1; i < stop; i += 1)
    if (isContent(lines[i])) body.push(i);
  if (!body.length) throw new Error('empty job');
  // An anchor or tag on its own line belongs to the whole job.
  if (/^\s*[&!]/.test(lines[body[0]]))
    throw new Error('job is not a plain block');
  const keyIndent = indentOf(lines[body[0]]);
  if (body.some((i) => tabbed(lines[i], keyIndent)))
    throw new Error('tab indentation');
  if (body.some((i) => indentOf(lines[i]) < keyIndent)) {
    throw new Error('inconsistent indentation in job');
  }
  const runs = body.filter(
    (i) =>
      indentOf(lines[i]) === keyIndent &&
      /^\s*["']?runs-on["']?\s*:/.test(lines[i])
  );
  if (runs.length !== 1)
    throw new Error(runs.length ? 'duplicate runs-on' : 'no runs-on');
  if (
    borrows(
      lines.slice(start, stop).join('\n'),
      [...lines.slice(first, start), ...lines.slice(stop, end)].join('\n')
    )
  )
    throw new Error('job uses a YAML alias to another job');
  const line = runs[0];
  const next = body.find((i) => i > line);
  if (next !== undefined && indentOf(lines[next]) > keyIndent) {
    throw new Error('runs-on is not a simple string');
  }
  const value =
    /^(\s*runs-on:\s+)(?:"([^"\\]+)"|'([^']+)'|([^\s"'#[{&*!|>%@`][^#]*?))(\s*|\s+#[^\n]*)$/.exec(
      lines[line]
    );
  const current = value && (value[2] ?? value[3] ?? value[4]);
  if (!current || !LABEL.test(current))
    throw new Error('runs-on is not a simple string');
  return {
    current,
    // The job plus everything outside `jobs:`, such as triggers, permissions
    // and env. An edit to another job does not count.
    hash: sha(
      JSON.stringify([
        lines.slice(0, tops[0]).join('\n'),
        lines.slice(start, stop).join('\n'),
        lines.slice(end).join('\n'),
      ])
    ),
    replace(scalar) {
      const copy = lines.slice();
      copy[line] = value[1] + scalar + value[5];
      return copy.join('\n');
    },
  };
}

/**
 * True when the job uses an anchor that another job defines. An edit there can
 * change this job without touching its text. A glob in a run script counts too
 * when its name equals such an anchor, which only skips a row.
 */
function borrows(job, others) {
  const names = (text, mark) =>
    [
      ...text.matchAll(
        new RegExp(`(?:^|[\\s[{,])\\${mark}([^\\s,[\\]{}]+)`, 'g')
      ),
    ].map((match) => match[1]);
  const defined = new Set(names(others, '&'));
  return names(job, '*').some((name) => defined.has(name));
}

/** YAML plain scalars such as `on`, `null` or `8` need quotes to stay labels. */
function scalar(label) {
  const plain =
    /^[A-Za-z]/.test(label) &&
    !/^(true|false|yes|no|on|off|null|y|n)$/i.test(label);
  return plain && !label.endsWith(':') ? label : JSON.stringify(label);
}

const render = (value) =>
  Array.isArray(value) ? `[${value.map(scalar).join(', ')}]` : scalar(value);

/** Read a regular workflow file reached through no symlink. */
function readWorkflow(root, file) {
  if (typeof file !== 'string' || !FILE.test(file)) {
    throw new Error('not a file directly in .github/workflows');
  }
  const parts = file.split('/');
  let at = root;
  for (const [index, part] of parts.entries()) {
    at = path.join(at, part);
    let stat;
    try {
      stat = fs.lstatSync(at);
    } catch {
      throw new Error('file is missing');
    }
    if (stat.isSymbolicLink()) throw new Error('path goes through a symlink');
    if (
      index === parts.length - 1 &&
      (!stat.isFile() || stat.size > MAX_WORKFLOW)
    ) {
      throw new Error('not a regular file within the size limit');
    }
  }
  const bytes = fs.readFileSync(at);
  const text = bytes.toString('utf8');
  if (!Buffer.from(text).equals(bytes) || text.includes('\0'))
    throw new Error('not UTF-8 text');
  // YAML ends a line at these too, and this scanner does not.
  if (/\r(?!\n)|[\x85\u2028\u2029]/.test(text))
    throw new Error('unusual line breaks');
  return { at, text };
}

/**
 * Whole-file parse when PyYAML exists: true, false, or null for no parser.
 * A parser that was cut off counts as false: it exists but did not accept.
 */
function parses(text) {
  const code =
    'import sys\ntry:\n import yaml\nexcept ImportError:\n sys.exit(9)\n' +
    'try:\n n=yaml.compose(sys.stdin.buffer.read(),Loader=yaml.SafeLoader)\n' +
    'except (yaml.YAMLError,ValueError,RecursionError):\n sys.exit(1)\n' +
    'sys.exit(0 if isinstance(n,yaml.MappingNode) else 1)\n';
  const run = spawnSync('python3', ['-I', '-c', code], {
    input: text,
    timeout: 10000,
  });
  if (run.status === 0) return true;
  return run.status === 1 || run.signal ? false : null;
}

/** Unvalidated text for display: one line that cannot open or close a fence. */
const clip = (value) =>
  String(value ?? '')
    .slice(0, 120)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/---(?=\s*(?:begin|end))/gi, '[ESCAPED]');

/** The private folder of a file whose path this helper printed earlier. */
function privateDir(file, name) {
  const dir = path.dirname(file);
  if (
    path.basename(file) !== name ||
    path.dirname(dir) !== fs.realpathSync(os.tmpdir()) ||
    !path.basename(dir).startsWith(PLAN_PREFIX)
  ) {
    throw new Refusal(`not a ${name} path printed by this helper`);
  }
  return dir;
}

function ownDir(dir) {
  const stat = fs.lstatSync(dir);
  return (
    stat.isDirectory() && (!process.getuid || stat.uid === process.getuid())
  );
}

function start() {
  const dir = fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), PLAN_PREFIX)
  );
  return { status: 'started', report: path.join(dir, 'report.txt') };
}

function readReport(file) {
  const dir = privateDir(file, 'report.txt');
  let stat;
  try {
    stat = ownDir(dir) && fs.lstatSync(file);
  } catch {
    stat = null;
  }
  if (!stat || !stat.isFile()) throw new Refusal('the report file is missing');
  if (stat.size > MAX_REPORT) throw new Refusal('the report is too large');
  // The host may indent the report and close a tag on its last line.
  const lines = fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith(RESULT));
  if (lines.length !== 1)
    throw new Refusal(
      `expected one ${RESULT.trim()} line, got ${lines.length}`
    );
  return {
    dir,
    json: lines[0].slice(RESULT.length).replace(/<\/result>$/, ''),
  };
}

function preview(root, report) {
  const { dir, json } = readReport(report);
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Refusal('recommendations are not valid JSON');
  }
  const list = data && data.schema === 1 ? data.recommendations : null;
  if (!Array.isArray(list) || list.length > MAX_ROWS) {
    throw new Refusal('expected {"schema":1,"recommendations":[...]}');
  }
  const seen = new Set();
  const rows = [];
  const skipped = [];
  const checked = new Map();
  for (const item of list) {
    if (!item || typeof item !== 'object')
      throw new Refusal('a recommendation is not an object');
    const key = `${item.file}\n${item.job}`;
    if (seen.has(key))
      throw new Refusal('two recommendations name the same job');
    seen.add(key);
    try {
      const labels = Array.isArray(item.recommended)
        ? item.recommended
        : [item.recommended];
      if (
        !labels.length ||
        !labels.every((l) => typeof l === 'string' && LABEL.test(l))
      ) {
        throw new Error('recommended labels are not simple');
      }
      if (typeof item.job !== 'string' || !JOB.test(item.job))
        throw new Error('invalid job id');
      if (typeof item.runner !== 'string' || !RUNNER.test(item.runner)) {
        throw new Error('invalid runner name');
      }
      const { text } = readWorkflow(root, item.file);
      const found = locate(text, item.job);
      if (found.current !== item.current)
        throw new Error('current value differs from the file');
      if (!checked.has(item.file)) checked.set(item.file, parses(text));
      if (checked.get(item.file) === false)
        throw new Error('workflow is not valid YAML');
      const proposed = render(item.recommended);
      if (proposed === scalar(found.current))
        throw new Error('already assigned');
      rows.push({
        row: rows.length + 1,
        file: item.file,
        job: item.job,
        current: found.current,
        proposed,
        runner: item.runner,
        hash: found.hash,
      });
    } catch (error) {
      skipped.push({
        file: clip(item.file),
        job: clip(item.job),
        reason: error.message,
      });
    }
  }
  let plan = null;
  if (rows.length) {
    // One preview per folder, so an approval always matches what was shown.
    if (
      ['plan.json', 'used.json'].some((n) => fs.existsSync(path.join(dir, n)))
    )
      throw new Refusal('this folder was already used. Run start again', 3);
    plan = path.join(dir, 'plan.json');
    try {
      fs.writeFileSync(plan, JSON.stringify({ schema: 1, root, rows }), {
        flag: 'wx',
        mode: 0o600,
      });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      throw new Refusal('this folder was already used. Run start again', 3);
    }
  }
  return {
    status: 'preview',
    plan,
    yaml_check: [...checked.values()].includes(null)
      ? 'structure-only'
      : 'parsed',
    rows: rows.map((row) => ({ ...row, hash: undefined })),
    skipped,
  };
}

/** Take the plan so that a retry or a second call cannot apply it again. */
function claim(root, file) {
  const dir = privateDir(file, 'plan.json');
  const taken = path.join(dir, 'used.json');
  let plan;
  try {
    if (!ownDir(dir)) throw new Error('its folder is not yours');
    fs.linkSync(file, taken); // Fails when used.json exists, so one call wins.
    fs.unlinkSync(file);
    plan = JSON.parse(fs.readFileSync(taken, 'utf8'));
  } catch (error) {
    const used = ['EEXIST', 'ENOENT'].includes(error.code);
    throw new Refusal(
      used
        ? 'plan was already used or is gone. Run the preview again'
        : `plan is not readable: ${error.message}`,
      3
    );
  }
  if (plan.schema !== 1 || plan.root !== root) {
    throw new Refusal('plan belongs to another directory', 3);
  }
  return plan.rows;
}

function selection(spec, total) {
  if (!/^[1-9][0-9]{0,2}(,[1-9][0-9]{0,2})*$/.test(spec || '')) {
    throw new Refusal('--rows must be numbers such as 1,3');
  }
  const numbers = spec.split(',').map(Number);
  if (total !== undefined && numbers.some((n) => n > total)) {
    throw new Refusal(`--rows has a number above ${total}`);
  }
  return new Set(numbers);
}

/**
 * Replace the file if it still holds the bytes that were checked. There is no
 * lock: a write between this read and the rename would be lost.
 */
function publish(at, before, after) {
  const temp = path.join(
    path.dirname(at),
    `.${path.basename(at)}.${randomBytes(6).toString('hex')}`
  );
  try {
    fs.writeFileSync(temp, after, {
      flag: 'wx',
      mode: fs.statSync(at).mode & 0o777,
    });
    fs.chmodSync(temp, fs.statSync(at).mode & 0o777);
    if (fs.readFileSync(at, 'utf8') !== before)
      throw new Error('file changed during the edit');
    fs.renameSync(temp, at);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function apply(root, file, spec) {
  selection(spec);
  const total = (() => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')).rows.length;
    } catch {
      return undefined;
    }
  })();
  const wanted = selection(spec, total);
  const rows = claim(root, file).filter((row) => wanted.has(row.row));
  const report = new Map();
  for (const name of new Set(rows.map((row) => row.file))) {
    const mine = rows.filter((row) => row.file === name);
    const ready = [];
    try {
      const { at, text } = readWorkflow(root, name);
      if (parses(text) === false) throw new Error('workflow is not valid YAML');
      let next = text;
      for (const row of mine) {
        try {
          const found = locate(next, row.job);
          if (found.hash !== row.hash)
            throw new Error(
              'job or workflow settings changed since the preview'
            );
          next = found.replace(row.proposed);
          ready.push(row);
        } catch (error) {
          report.set(row.row, { status: 'skipped', reason: error.message });
        }
      }
      if (!ready.length) continue;
      if (parses(next) === false)
        throw new Error('edit would produce invalid YAML');
      publish(at, text, next);
      for (const row of ready) report.set(row.row, { status: 'applied' });
    } catch (error) {
      for (const row of mine) {
        if (!report.has(row.row))
          report.set(row.row, { status: 'skipped', reason: error.message });
      }
    }
  }
  const out = rows.map((row) => ({
    row: row.row,
    file: row.file,
    job: row.job,
    current: row.current,
    proposed: row.proposed,
    ...report.get(row.row),
  }));
  const applied = out.filter((row) => row.status === 'applied').length;
  return {
    status:
      applied === out.length ? 'applied' : applied ? 'partial' : 'unchanged',
    applied,
    rows: out,
  };
}

function main(argv) {
  const root = fs.realpathSync(process.cwd());
  if (argv.length === 1 && argv[0] === 'start') return start();
  if (argv.length === 3 && argv[0] === 'preview' && argv[1] === '--report') {
    return preview(root, path.resolve(argv[2]));
  }
  if (
    argv.length === 5 &&
    argv[0] === 'apply' &&
    argv[1] === '--plan' &&
    argv[3] === '--rows'
  ) {
    return apply(root, path.resolve(argv[2]), argv[4]);
  }
  throw new Refusal(
    'usage: start | preview --report <path> | apply --plan <path> --rows <1,3>'
  );
}

try {
  process.stdout.write(
    `${JSON.stringify(main(process.argv.slice(2)), null, 2)}\n`
  );
} catch (error) {
  process.stdout.write(
    `${JSON.stringify({ status: 'refused', reason: error.message })}\n`
  );
  process.exitCode = error instanceof Refusal ? error.code : 2;
}
