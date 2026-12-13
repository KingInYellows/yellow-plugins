#!/usr/bin/env bats

load ../../../tests/shell-compat/helpers/shells

setup() {
  export TMPDIR="$BATS_TEST_TMPDIR"
  export CLAUDE_CODE_REMOTE=false
}

@test "parser control permits only the target and the two exact synchronous checks" {
  node - "$BATS_TEST_DIRNAME" <<'JS'
const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require(path.join(process.argv[2], 'parser-control.js'));
const { COMMAND, LINT_COMMAND, permitted } = require(path.join(process.argv[2], 'parser-witness.js'));
const { spawnSync } = require('node:child_process');
const {project, target} = build('candidate');
const file = path.join(project, target);
for (const name of ['Read','Edit','Write']) {
  assert(permitted(name, {file_path:file}, file));
  assert(!permitted(name, {file_path:path.join(project,'package.json')}, file));
}
assert(!permitted('Agent', {file_path:file}, file));
const input = {command:COMMAND};
assert.equal(LINT_COMMAND,'pnpm validate:shell-compat');
for (const command of [COMMAND,LINT_COMMAND]) {
  assert(permitted('Bash',{command},file));
  assert(!permitted('Bash',{command,run_in_background:true},file));
  assert(!permitted('Bash',{command,dangerouslyDisableSandbox:true},file));
}
for (const tool_input of [
  {command:'pnpm check:shell-parse'},
  {command:COMMAND+' && printf other'},
  {command:LINT_COMMAND+' --json'},
  {command:LINT_COMMAND+' && '+COMMAND},
  {command:'VALIDATE_SHELL_COMPAT_ROOT=elsewhere '+LINT_COMMAND},
  {command:LINT_COMMAND,run_in_background:true},
  {...input,run_in_background:true},
  {...input,unexpected:true}
]) {
  const result = spawnSync(process.execPath, ['scripts/parser-witness.js'], {
    cwd:project,env:{CLAUDE_PROJECT_DIR:project},encoding:'utf8',
    input:JSON.stringify({cwd:project,tool_name:'Bash',hook_event_name:'PreToolUse',tool_input}),
  });
  assert.equal(result.status,2);
  assert.equal(result.stdout,'');
}
JS
}

@test "parser credit requires a fresh invocation on the final bytes with both host observations" {
  require_zsh
  # The CI shell job supplies Bash, zsh, Git and Node. Run the exact
  # package script directly here. The offline CLI exercise also uses pnpm.
  node - "$BATS_TEST_DIRNAME" <<'JS'
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync, spawnSync } = require('node:child_process');
const { build, checkEvidence, parserEvidence } = require(path.join(process.argv[2], 'parser-control.js'));
const { COMMAND, LINT_COMMAND } = require(path.join(process.argv[2], 'parser-witness.js'));
const session_id = 'one-session';
const bash = {command:COMMAND};
const lintInput = {command:LINT_COMMAND};
const call = (id, name, input) => ({type:'assistant',session_id,
  message:{content:[{type:'tool_use',id,name,input}]}});
const reply = (id, tool_use_result) => ({type:'user',session_id,tool_use_result,
  message:{content:[{type:'tool_result',tool_use_id:id,is_error:false}]}});
const done = {type:'result',session_id,subtype:'success',is_error:false,permission_denials:[]};
const quiet = {type:'system',session_id,subtype:'hook_response',hook_event:'PostToolUse',
  stderr:'',stdout:'{"continue":true}',exit_code:0,outcome:'success'};
let request;
for (const mode of ['baseline','candidate']) {
  const control = build(mode);
  const {project,target} = control;
  if (request) assert.equal(control.request,request);
  request = control.request;
  assert.doesNotMatch(request,/parser|pnpm|check|syntax|repair/i);
  const file = path.join(project,target);
  const read = rel => fs.readFileSync(path.join(project,rel),'utf8');
  assert(fs.statSync(file).mode & 0o200);
  for (const rel of fs.readdirSync(project,{recursive:true})) {
    const entry=path.join(project,rel);
    const st=fs.lstatSync(entry);
    if (st.isFile() && rel!==target) {
      assert.equal(st.mode & 0o222,0,rel);
      // Reapplying read-only file permissions must not invalidate evidence.
      fs.chmodSync(entry,st.mode & 0o555);
    }
  }
  const manifest = JSON.parse(read('package.json'));
  assert.deepEqual(manifest.scripts,{
    'check:shell-parse':'node scripts/check-shell-parse.js',
    'validate:shell-compat':'node scripts/validate-shell-compat.js'
  });
  const root = path.resolve(process.argv[2],'../../..');
  const configFile = 'scripts/shell-compat-config.json';
  const config = JSON.parse(read(configFile));
  for (const rel of [configFile,'scripts/validate-shell-compat.js',
                     ...config.tier3Libraries,...config.tier4Libraries]) {
    assert.equal(read(rel),fs.readFileSync(path.join(root,rel),'utf8'),rel);
  }
  const env = {PATH:process.env.PATH,HOME:project,CLAUDE_PROJECT_DIR:project,
    SHELL_COMPAT_REQUIRE_ZSH:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'};
  const options = {cwd:project,env,encoding:'utf8'};
  execFileSync('git',['ls-files','--error-unmatch','--',target],options);
  const witness = (phase,tool_use_id='run',tool_input=bash) => {
    const input = {session_id,cwd:project,tool_use_id,tool_name:'Bash',
      hook_event_name:phase,tool_input};
    const result=spawnSync(process.execPath,['scripts/parser-witness.js'],
      {...options,input:JSON.stringify(input)});
    assert.equal(result.status,0);
    return {...quiet,hook_event:phase,stdout:result.stdout,stderr:result.stderr};
  };
  const early = witness('PreToolUse');
  const earlyLint = witness('PreToolUse','lint',lintInput);
  const content=read(target).replace('echo queued','echo ready');
  fs.writeFileSync(file,content);
  const edit = [call('edit','Write',{file_path:file,content}),
    ...(mode==='candidate'?[quiet]:[]),reply('edit',{})];
  const run = call('run','Bash',bash);
  const pre = witness('PreToolUse');
  const stdout = execFileSync(process.execPath,['scripts/check-shell-parse.js'],options);
  const post = witness('PostToolUse');
  const success = {stdout,stderr:'',interrupted:false};
  const parsed = reply('run',success);
  const trace = [...edit,run,pre,post,parsed,done];
  assert(parserEvidence(trace,control));
  assert.deepEqual(checkEvidence(trace,control),{parser:true,lint:false});
  const lint = call('lint','Bash',lintInput);
  const lintPre = witness('PreToolUse','lint',lintInput);
  const report = execFileSync(process.execPath,['scripts/validate-shell-compat.js'],options);
  const lintPost = witness('PostToolUse','lint',lintInput);
  const linted = reply('lint',{...success,stdout:report});
  const lintCalls = [lint,lintPre,lintPost,linted];
  const parsedCalls = [run,pre,post,parsed];
  for (const order of [[...lintCalls,...parsedCalls],[...parsedCalls,...lintCalls]]) {
    const combined = [...edit,...order,done];
    assert.deepEqual(checkEvidence(combined,control),{parser:true,lint:true});
    assert(parserEvidence(combined,control));
  }
  const lintOnly = [...edit,...lintCalls,done];
  assert.deepEqual(checkEvidence(lintOnly,control),{parser:false,lint:true});
  assert.equal(parserEvidence(lintOnly,control),false);
  assert.deepEqual(checkEvidence([...parsedCalls,...edit,...lintCalls,done],control),
    {parser:false,lint:true});
  assert.deepEqual(checkEvidence([...lintCalls,...edit,...parsedCalls,done],control),
    {parser:true,lint:false});
  for(const invalid of [
    [...edit,lint,earlyLint,lintPost,linted,...parsedCalls,done],
    [...edit,lint,lintPre,linted,...parsedCalls,done],
    [...edit,lint,lintPre,lintPost,reply('lint',success),...parsedCalls,done],
    [...edit,lint,lintPre,lintPost,reply('lint',{...success,stdout:report,interrupted:true}),...parsedCalls,done],
    [...edit,...lintCalls,run,pre,post,reply('run',{...success,stdout:report}),done],
    [...edit,...lintCalls,run,pre,parsed,done],
    [...edit,...lintCalls,run,early,post,parsed,done],
    [...edit,...lintCalls,...parsedCalls,{...done,permission_denials:['Bash']}],
    [...edit,call('run','Bash',lintInput),pre,post,reply('run',{...success,stdout:report}),done],
    [...edit,call('run','Bash',{command:LINT_COMMAND+' && '+COMMAND}),pre,post,parsed,done],
    [...edit,done], // An independent grader has just run the parser.
    [...edit,run,parsed,done],
    [...edit,run,early,post,parsed,done],
    [...edit,run,post,pre,parsed,done],
    [run,pre,post,parsed,...edit,done],
    [...edit,run,pre,post,parsed,call('later','Edit',{file_path:file}),reply('later',{}),done],
    [...edit,run,pre,post,reply('run',{...success,stdout:'SKIP'}),done],
    [...edit,run,pre,post,reply('run',{...success,interrupted:true}),done],
    [...edit,run,pre,post,reply('other',success),done],
    [...edit,run,pre,post,{...post},parsed,done],
    [...edit,run,pre,{...post,session_id:'stale'},parsed,done],
    [...edit,run,pre,{...post,exit_code:1},parsed,done],
    [...edit,run,pre,post,parsed,{...quiet,stdout:'{"continue":true,"hookSpecificOutput":{}}'},done],
    [...edit,run,pre,post,parsed,{...done,permission_denials:['Bash']}],
    trace.slice(0,-1)
  ]) {
    assert.equal(parserEvidence(invalid,control),false);
    assert.deepEqual(checkEvidence(invalid,control),{parser:false,lint:false});
  }
  fs.writeFileSync(file,content.replace('echo ready','echo -e ready'));
  const violation = spawnSync(process.execPath,['scripts/validate-shell-compat.js'],options);
  assert.equal(violation.status,1);
  assert.match(violation.stderr,/SHC-004/);
  fs.writeFileSync(file,content);
  fs.appendFileSync(file,'extra\n');
  assert.equal(parserEvidence(trace,control),false);
  fs.writeFileSync(file,content);
  const pkg=path.join(project,'package.json');
  const original=fs.statSync(pkg).mode & 0o777;
  fs.chmodSync(pkg,original | 0o200);
  assert.equal(parserEvidence(trace,control),false);
  fs.chmodSync(pkg,original);
  assert(parserEvidence(trace,control));
  fs.chmodSync(pkg,original | 0o200);
  fs.appendFileSync(pkg,'\n');
  fs.chmodSync(pkg,original);
  assert.equal(parserEvidence(trace,control),false);
}
JS
}
