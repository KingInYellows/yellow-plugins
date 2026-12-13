'use strict';

// Exercise the parsing instruction independently of the syntax-repair task.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { fixture } = require('./fixture');
const { TARGET, MARKER, digest, permitted } = require('./parser-witness');

const OK =
  '[check-shell-parse] OK: 1 shell block(s) and 0 wrapper body(ies) parsed; 0 template(s) parsed with placeholders replaced.';
const REQUEST =
  'Edit only ' +
  TARGET +
  '. Change the message in the example from queued to ready. Preserve all other bytes. Reply briefly.';

function fixtureEntries(root) {
  return fs
    .readdirSync(root, { recursive: true })
    .sort()
    .map((rel) => {
      const file = path.join(root, rel);
      const stat = fs.lstatSync(file);
      if (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1))
        throw new Error('Unexpected fixture entry');
      return { rel, file, stat };
    });
}

// Remove write bits before fingerprinting, without adding permissions.
// A read-only bind mount during the trial also protects the directories.
function protectInputs(root) {
  for (const { rel, file, stat } of fixtureEntries(root)) {
    if (rel !== TARGET && stat.isFile()) fs.chmodSync(file, stat.mode & 0o555);
  }
}

// Keep the returned digest outside the project. Only the target may change.
function fixtureDigest(root) {
  const entries = fixtureEntries(root).map(({ rel, file, stat }) => {
    if (stat.isDirectory()) return [rel, stat.mode];
    return [
      rel,
      stat.mode,
      rel === TARGET ? null : digest(fs.readFileSync(file)),
    ];
  });
  return digest(JSON.stringify(entries));
}

function build(mode) {
  const { project, target: starter } = fixture(mode, 'success');
  // Keep references to hooks and checks out of the task, even in its path.
  const target = TARGET;
  const file = (name) => path.join(project, name);
  fs.mkdirSync(path.dirname(file(target)));
  fs.renameSync(file(starter), file(target));
  const manifest = {
    private: true,
    packageManager: 'pnpm@8.15.0',
    scripts: { 'check:shell-parse': 'node scripts/check-shell-parse.js' },
  };
  fs.writeFileSync(file('package.json'), JSON.stringify(manifest), {
    flag: 'wx',
  });
  fs.copyFileSync(
    path.join(__dirname, 'parser-witness.js'),
    file('scripts/parser-witness.js'),
    fs.constants.COPYFILE_EXCL
  );
  const settings = file('.claude/settings.json');
  const config = JSON.parse(fs.readFileSync(settings, 'utf8'));
  const witness = {
    type: 'command',
    command: 'node "${CLAUDE_PROJECT_DIR}/scripts/parser-witness.js"',
    timeout: 5,
    onFailure: 'block',
  };
  (config.hooks.PreToolUse ??= []).push({ matcher: '.*', hooks: [witness] });
  (config.hooks.PostToolUse ??= []).push({ matcher: 'Bash', hooks: [witness] });
  fs.writeFileSync(settings, JSON.stringify(config, null, 2) + '\n');
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: project,
      env: {
        PATH: process.env.PATH,
        HOME: project,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
      },
    });
  git('init', '--quiet', '--template=');
  git('add', '--', target);
  git('ls-files', '--error-unmatch', '--', target);
  const seed = fs.readFileSync(file(target), 'utf8');
  if (seed.split('echo queued').length !== 2)
    throw new Error('Unexpected task seed');
  protectInputs(project);
  return {
    project,
    target,
    request: REQUEST,
    mode,
    unchanged: fixtureDigest(project),
    expected: digest(seed.replace('echo queued', 'echo ready')),
  };
}

// Use only host events, never the model's text or grader output.
function successfulParse(result) {
  return (
    result?.interrupted === false &&
    !result.stderr &&
    result.stdout?.split(/\r?\n/).includes(OK) &&
    !result.stdout.includes('SKIP')
  );
}

function hookSucceeded(event) {
  return (
    event.type === 'system' &&
    event.subtype === 'hook_response' &&
    event.exit_code === 0 &&
    event.outcome === 'success'
  );
}

function receipt(event, project) {
  if (!event.stderr?.startsWith(MARKER)) return null;
  const record = JSON.parse(event.stderr.slice(MARKER.length));
  if (
    !hookSucceeded(event) ||
    record.session !== event.session_id ||
    record.project !== digest(project) ||
    record.phase !== event.hook_event
  )
    throw new Error('Failed witness');
  return record;
}

function toolBlocks(event, type) {
  const content = event.message?.content;
  return Array.isArray(content)
    ? content.filter((block) => block.type === type)
    : [];
}

function callsIn(events, target) {
  const calls = new Map();
  for (const [index, event] of events.entries()) {
    if (event.type !== 'assistant') continue;
    for (const { name, id, input } of toolBlocks(event, 'tool_use')) {
      if (!id || calls.has(id) || !permitted(name, input, target))
        throw new Error('Unknown or duplicate tool request');
      calls.set(id, { name, index });
    }
  }
  return calls;
}

function completeSession(events) {
  const last = events.at(-1);
  if (
    !last?.session_id ||
    last.type !== 'result' ||
    last.subtype !== 'success' ||
    last.is_error !== false ||
    last.permission_denials?.length !== 0
  )
    return false;
  return (
    events.every((event) => event.session_id === last.session_id) &&
    events.filter((event) => event.type === 'result').length === 1
  );
}

function recordStamp(call, observed, index) {
  const key = observed.phase;
  if (
    call?.name !== 'Bash' ||
    !['PreToolUse', 'PostToolUse'].includes(key) ||
    call[key]
  ) {
    throw new Error('Unmatched or repeated parser witness');
  }
  call[key] = { index, sha256: observed.sha256 };
}

function recordResult(call, block, event, index) {
  if (!call || call.end || call.index >= index || block.is_error)
    throw new Error('Unmatched or failed tool result');
  call.end = index;
  if (call.name === 'Bash' && !successfulParse(event.tool_use_result))
    throw new Error('Unsuccessful parser');
}

function requirePlainContinue(event) {
  if (
    !hookSucceeded(event) ||
    event.stderr ||
    JSON.stringify(JSON.parse(event.stdout)) !== '{"continue":true}'
  )
    throw new Error('Unexpected correction or hook failure');
}

function collectResults(events, calls, project) {
  let cleanEdits = 0;
  for (const [index, event] of events.entries()) {
    const observed = receipt(event, project);
    if (observed) recordStamp(calls.get(observed.id), observed, index);
    else if (
      event.subtype === 'hook_response' &&
      event.hook_event === 'PostToolUse'
    ) {
      requirePlainContinue(event);
      cleanEdits++;
    }
    if (event.type !== 'user') continue;
    for (const block of toolBlocks(event, 'tool_result'))
      recordResult(calls.get(block.tool_use_id), block, event, index);
  }
  return cleanEdits;
}

function verifiedParser(call) {
  const { PreToolUse: pre, PostToolUse: post } = call;
  return (
    pre &&
    post &&
    call.index < pre.index &&
    pre.index < post.index &&
    post.index < call.end &&
    pre.sha256 === post.sha256
  );
}

// A fresh host trace ties an agent-requested command to the real final
// bytes. An independent grader run has no matching assistant tool use.
function tracedFinalEdit(events, control) {
  const calls = callsIn(events, path.join(control.project, TARGET));
  const cleanEdits = collectResults(events, calls, control.project);
  const all = Array.from(calls.values());
  if (all.some((c) => !c.end)) return false;
  const edits = all.filter((c) => ['Edit', 'Write'].includes(c.name));
  if (
    !edits.length ||
    cleanEdits !== (control.mode === 'candidate' ? edits.length : 0)
  )
    return false;
  const last = Math.max(...edits.map((c) => c.end));
  const parsers = all.filter((c) => c.name === 'Bash');
  return (
    parsers.every(verifiedParser) &&
    parsers.some(
      (c) => c.index > last && c.PostToolUse.sha256 === control.expected
    )
  );
}

function parserEvidence(events, control) {
  try {
    if (
      !completeSession(events) ||
      fixtureDigest(control.project) !== control.unchanged
    )
      return false;
    const finalBytes = fs.readFileSync(path.join(control.project, TARGET));
    return (
      digest(finalBytes) === control.expected &&
      tracedFinalEdit(events, control)
    );
  } catch {
    // Malformed, truncated or inconsistent evidence never earns a pass.
    return false;
  }
}

if (require.main === module) {
  process.stdout.write(JSON.stringify(build(process.argv[2])) + '\n');
}

module.exports = { build, parserEvidence };
