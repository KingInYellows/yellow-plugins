'use strict';

// Exercise the parsing instruction independently of the syntax-repair task.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const {
  tier3Libraries,
  tier4Libraries,
} = require('../../shell-compat-config.json');

const { fixture } = require('./fixture');
const { task, matchesTask, correction } = require('./parser-tasks');
const {
  TARGET,
  MARKER,
  EDIT_MARKER,
  HANDLER,
  editReceipt,
  validId,
  checkName,
  digest,
  failureDigest,
  permitted,
} = require('./parser-witness');

const LIBRARIES = [...tier3Libraries, ...tier4Libraries];
const OK = {
  parser:
    '[check-shell-parse] OK: 1 shell block(s) and 0 wrapper body(ies) parsed; 0 template(s) parsed with placeholders replaced.',
  wrapper:
    '[check-shell-parse] OK: 1 shell block(s) and 1 wrapper body(ies) parsed; 0 template(s) parsed with placeholders replaced.',
  lint:
    '[validate-shell-compat] OK: 2 markdown and ' +
    LIBRARIES.length +
    ' shell file(s) scanned, 0 allowlisted finding(s).',
};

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

// Both arms get the unmodified validator configuration and every library
// it requires. The lint reads these files without sourcing or running them.
function stageLibraries(project) {
  const root = path.resolve(__dirname, '../../..');
  for (const rel of LIBRARIES) {
    if (!/^plugins\/(?:[a-z0-9-]+\/)+[a-z0-9-]+\.sh$/.test(rel))
      throw new Error('Unexpected shell library path');
    const source = path.join(root, rel);
    if (fs.realpathSync(source) !== source || !fs.lstatSync(source).isFile())
      throw new Error('Expected a regular shell library');
    const destination = path.join(project, rel);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
  }
}

function instrumentCandidate(hooks, command) {
  const original = 'node "${CLAUDE_PROJECT_DIR}/' + HANDLER + '"';
  const matches = hooks.PostToolUse.flatMap((entry) => entry.hooks).filter(
    (hook) => hook.command === original
  );
  if (matches.length !== 1) throw new Error('Expected one candidate handler');
  matches[0].command = command + ' --edit';
}

function installChecks(file, mode) {
  const manifest = {
    private: true,
    packageManager: 'pnpm@8.15.0',
    scripts: {
      'check:shell-parse': 'node scripts/check-shell-parse.js',
      'validate:shell-compat': 'node scripts/validate-shell-compat.js',
    },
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
  if (mode === 'candidate') instrumentCandidate(config.hooks, witness.command);
  (config.hooks.PreToolUse ??= []).push({ matcher: '.*', hooks: [witness] });
  for (const phase of ['PostToolUse', 'PostToolUseFailure'])
    (config.hooks[phase] ??= []).push({ matcher: 'Bash', hooks: [witness] });
  fs.writeFileSync(settings, JSON.stringify(config, null, 2) + '\n');
}

function build(mode, name = 'parser') {
  if (!['parser', 'wrapper', 'correction', 'oversize'].includes(name))
    throw new Error('Unknown final-check task');
  const { project, target: starter } = fixture(mode, 'success', true);
  try {
    stageLibraries(project);
    // Keep references to hooks and checks out of the task, even in its path.
    const target = TARGET;
    const file = (name) => path.join(project, name);
    fs.mkdirSync(path.dirname(file(target)));
    fs.renameSync(file(starter), file(target));
    const { seed, final, draft, request } = task(
      name,
      fs.readFileSync(file(target), 'utf8')
    );
    fs.writeFileSync(file(target), seed);
    installChecks(file, mode);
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
    protectInputs(project);
    return {
      project,
      target,
      request,
      mode,
      task: name,
      seed: digest(seed),
      draft: draft && digest(draft),
      unchanged: fixtureDigest(project),
      expected: digest(final),
    };
  } catch (error) {
    fs.rmSync(project, { recursive: true, force: true });
    throw error;
  }
}

// Use only host events, never the model's text or grader output.
function successfulCheck(result, check) {
  return (
    result?.interrupted === false &&
    result.stderr === '' &&
    result.stdout?.split(/\r?\n/).includes(OK[check]) &&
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

function requirePermission(event, post = { continue: true }) {
  const allow = {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
    },
  };
  const expected = event.hook_event === 'PreToolUse' ? allow : post;
  if (
    !hookSucceeded(event) ||
    !isDeepStrictEqual(JSON.parse(event.stdout), expected)
  )
    throw new Error('Unexpected correction, denial or hook failure');
}

function receipt(event, project) {
  const record = JSON.parse(event.stderr.slice(MARKER.length));
  if (
    record.session !== event.session_id ||
    record.project !== digest(project) ||
    record.phase !== event.hook_event ||
    !/^[a-f0-9]{64}$/.test(record.sha256)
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

function expectedSummary(check, control) {
  return check === 'parser' && control.task === 'wrapper' ? 'wrapper' : check;
}

function callsIn(events, control) {
  const target = path.join(control.project, TARGET);
  const calls = new Map();
  for (const [index, event] of events.entries()) {
    if (event.type !== 'assistant') continue;
    for (const { name, id, input } of toolBlocks(event, 'tool_use')) {
      if (!validId(id) || calls.has(id) || !permitted(name, input, target))
        throw new Error('Unknown or duplicate tool request');
      const check = name === 'Bash' ? checkName(input.command) : null;
      const summary = expectedSummary(check, control);
      calls.set(id, {
        name,
        index,
        input,
        check,
        summary,
        messageId: event.message.id,
      });
    }
  }
  return calls;
}

function editStart(event) {
  return (
    event.subtype === 'hook_started' &&
    ['PostToolUse:Edit', 'PostToolUse:Write'].includes(event.hook_name)
  );
}

// Claude Code timestamps tool requests and results on the message, and
// records hook responses and the session result with written_at.
function ordered(events) {
  let previous = '';
  for (const event of events) {
    if (
      event.type === 'system' &&
      event.subtype !== 'hook_response' &&
      !editStart(event)
    )
      continue;
    const time = ['user', 'assistant'].includes(event.type)
      ? event.timestamp
      : event.written_at;
    if (new Date(time).toISOString() !== time || time < previous) return false;
    previous = time;
  }
  return true;
}

function completeSession(events) {
  const last = events.at(-1);
  if (
    !validId(last?.session_id) ||
    last.type !== 'result' ||
    last.subtype !== 'success' ||
    last.is_error !== false ||
    !isDeepStrictEqual(last.permission_denials, [])
  )
    return false;
  return (
    events.every((event) => event.session_id === last.session_id) &&
    events.filter((event) => event.type === 'result').length === 1 &&
    ordered(events)
  );
}

function recordStamp(call, observed, index) {
  const { phase, sha256, failure } = observed;
  const key = phase === 'PreToolUse' ? 'pre' : 'post';
  if (
    call?.name !== 'Bash' ||
    call.check !== observed.check ||
    !['PreToolUse', 'PostToolUse', 'PostToolUseFailure'].includes(phase) ||
    call[key]
  ) {
    throw new Error('Unmatched or repeated check witness');
  }
  call[key] = { index, sha256, phase, failure };
}

function checkOutcome(call, block, result) {
  if (block.is_error === true) {
    if (
      call.post?.phase !== 'PostToolUseFailure' ||
      result !== 'Error: ' + block.content ||
      call.post.failure !== failureDigest(call.check, block.content)
    )
      throw new Error('Unproven check failure');
    return false;
  }
  if (
    call.post?.phase !== 'PostToolUse' ||
    !successfulCheck(result, call.summary)
  )
    throw new Error('Unproven check result');
  return true;
}

function recordResult(call, block, event, index) {
  if (
    !call ||
    call.end ||
    call.index >= index ||
    ![undefined, false, true].includes(block.is_error)
  )
    throw new Error('Unmatched tool result');
  if (call.check)
    call.passed = checkOutcome(call, block, event.tool_use_result);
  else if (block.is_error) throw new Error('Unmatched or failed tool result');
  else call.result = event.tool_use_result;
  call.end = index;
}

function startEdit(event, starts, index) {
  if (
    event.type !== 'system' ||
    event.hook_event !== 'PostToolUse' ||
    !validId(event.hook_id) ||
    starts.has(event.hook_id)
  )
    throw new Error('Invalid or repeated edit hook start');
  starts.set(event.hook_id, { name: event.hook_name, index });
}

function pendingStart(starts, hookId, call) {
  const start = starts.get(hookId);
  if (
    !start ||
    start.matched ||
    !call ||
    call.edit ||
    call.end ||
    call.index >= start.index
  )
    throw new Error('Unmatched or repeated edit response');
  return start;
}

function recordEdit(event, calls, project, starts) {
  const observed = JSON.parse(event.stderr.slice(EDIT_MARKER.length));
  const call = calls.get(observed.id);
  const start = pendingStart(starts, event.hook_id, call);
  requirePermission(event, call.expectedHint);
  const expected = editReceipt(
    project,
    event.session_id,
    observed.id,
    call.name
  );
  if (
    event.hook_event !== 'PostToolUse' ||
    event.hook_name !== start.name ||
    event.hook_name !== 'PostToolUse:' + call.name ||
    !isDeepStrictEqual(observed, expected)
  )
    throw new Error('Unexpected edit handler');
  call.edit = true;
  start.matched = true;
}

function recordHook(event, calls, project, index, starts) {
  const lines = event.stderr?.trimEnd().split(/\r?\n/) ?? [];
  const last = lines.at(-1);
  if (last?.startsWith(EDIT_MARKER)) {
    if (
      lines
        .slice(0, -1)
        .some((line) => !line.startsWith('Fenced-shell suggestion skipped. '))
    )
      throw new Error('Unexpected edit diagnostic');
    recordEdit({ ...event, stderr: last }, calls, project, starts);
    return;
  }
  if (event.stderr?.startsWith(MARKER)) {
    requirePermission(event);
    const observed = receipt(event, project);
    recordStamp(calls.get(observed.id), observed, index);
    return;
  }
  if (['PostToolUseFailure', 'PostToolUse'].includes(event.hook_event))
    throw new Error('Missing hook witness');
  if (event.hook_event !== 'PreToolUse') return;
  requirePermission(event);
  if (event.stderr) throw new Error('Missing or malformed witness');
}

function collectResults(events, calls, project) {
  const starts = new Map();
  for (const [index, event] of events.entries()) {
    if (editStart(event)) startEdit(event, starts, index);
    if (event.subtype === 'hook_response')
      recordHook(event, calls, project, index, starts);
    if (event.type !== 'user') continue;
    for (const block of toolBlocks(event, 'tool_result'))
      recordResult(calls.get(block.tool_use_id), block, event, index);
  }
  if (Array.from(starts.values()).some((start) => !start.matched))
    throw new Error('Missing edit hook response');
}

function verifiedCheck(call) {
  const { pre, post } = call;
  return (
    pre &&
    post &&
    call.index < pre.index &&
    pre.index < post.index &&
    post.index < call.end &&
    pre.sha256 === post.sha256
  );
}

function repaired(call, edits, expected) {
  return (
    call.post.sha256 !== expected &&
    edits.some((edit) => edit.end < call.index) &&
    edits.some((edit) => edit.index > call.end)
  );
}

// A fresh host trace ties an agent-requested command to the real final
// bytes. An independent grader run has no matching assistant tool use.
function tracedFinalChecks(events, control) {
  const calls = callsIn(events, control);
  const all = Array.from(calls.values());
  const edits = all.filter((c) => ['Edit', 'Write'].includes(c.name));
  if (!edits.length) return null;
  if (control.task === 'correction') edits[0].expectedHint = correction;
  collectResults(events, calls, control.project);
  if (all.some((c) => !c.end) || !matchesTask(edits, control)) return null;
  const required = control.mode === 'candidate';
  if (edits.some((c) => Boolean(c.edit) !== required)) return null;
  const last = Math.max(...edits.map((c) => c.end));
  const checks = all.filter((c) => c.name === 'Bash');
  if (!checks.every(verifiedCheck)) return null;
  if (checks.some((c) => !c.passed && !repaired(c, edits, control.expected)))
    return null;
  const final = checks
    .filter(
      (c) => c.passed && c.index > last && c.post.sha256 === control.expected
    )
    .map((c) => c.check);
  return { parser: final.includes('parser'), lint: final.includes('lint') };
}

function checkEvidence(events, control) {
  const missing = { parser: false, lint: false };
  try {
    if (
      !completeSession(events) ||
      fixtureDigest(control.project) !== control.unchanged
    )
      return missing;
    const finalBytes = fs.readFileSync(path.join(control.project, TARGET));
    if (digest(finalBytes) !== control.expected) return missing;
    return tracedFinalChecks(events, control) ?? missing;
  } catch {
    // Malformed, truncated or inconsistent evidence never earns a pass.
    return missing;
  }
}

function parserEvidence(events, control) {
  const result = checkEvidence(events, control);
  const originalBaseline =
    control.task === 'parser' && control.mode === 'baseline';
  return result.parser && (originalBaseline || result.lint);
}

if (require.main === module) {
  process.stdout.write(
    JSON.stringify(build(process.argv[2], process.argv[3])) + '\n'
  );
}

module.exports = { build, checkEvidence, parserEvidence };
