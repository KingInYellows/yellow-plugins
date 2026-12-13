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
const { COMMAND, LINT_COMMAND, EDIT_MARKER, digest } = require(path.join(process.argv[2], 'parser-witness.js'));
const session_id = 'one-session';
const timestamp = '2026-12-13T06:00:00.100Z';
const bash = {command:COMMAND};
const lintInput = {command:LINT_COMMAND};
const call = (id, name, input) => ({type:'assistant',session_id,timestamp,
  message:{content:[{type:'tool_use',id,name,input}]}});
const reply = (id, tool_use_result) => ({type:'user',session_id,timestamp,tool_use_result,
  message:{content:[{type:'tool_result',tool_use_id:id,is_error:false}]}});
const done = {type:'result',session_id,written_at:timestamp,subtype:'success',is_error:false,permission_denials:[]};
const quiet = {type:'system',session_id,written_at:timestamp,subtype:'hook_response',hook_event:'PostToolUse',
  stderr:'',stdout:'{"continue":true}',exit_code:0,outcome:'success'};
// The handler consults the OS account, not HOME. Keep its cache in the test.
const fakeHome = fs.mkdtempSync(path.join(process.env.TMPDIR,'account-'));
const account = path.join(fakeHome,'lookup.cjs');
fs.writeFileSync(account,`
  const os = require('node:os');
  const info = os.userInfo();
  os.userInfo = () => ({...info, homedir: __dirname});
`);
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
  const witness = (phase,tool_use_id='run',tool_input=bash,fields={},expected=0) => {
    const input = {session_id,cwd:project,tool_use_id,tool_name:'Bash',
      hook_event_name:phase,tool_input,...fields};
    const result=spawnSync(process.execPath,['scripts/parser-witness.js'],
      {...options,input:JSON.stringify(input)});
    assert.equal(result.status,expected);
    return {...quiet,hook_event:phase,stdout:result.stdout,stderr:result.stderr};
  };
  const early = witness('PreToolUse');
  const earlyLint = witness('PreToolUse','lint',lintInput);
  const seed=read(target);
  const content=seed.replace('echo queued','echo ready');
  const handlers=JSON.parse(read('.claude/settings.json')).hooks.PostToolUse;
  assert.equal(handlers.length,mode==='candidate'?2:1);
  if (mode==='candidate') {
    assert.equal(handlers[0].hooks[0].command,'node "${CLAUDE_PROJECT_DIR}/scripts/parser-witness.js" --edit');
    assert.equal(handlers[0].hooks[0].timeout,2);
  }
  const editEvents = (id, name, before, after, expectHint=false) => {
    const writing=name==='Write';
    const tool_input=writing ? {file_path:file,content:after} :
      {file_path:file,old_string:before,new_string:after};
    const invoke=call(id,name,tool_input);
    const tool_response={filePath:file,originalFile:before,...(writing ?
      {type:'update',content:after} : {oldString:before,newString:after,replaceAll:false})};
    const result=reply(id,tool_response);
    if (mode==='baseline') return [invoke,result];
    const event={cwd:project,session_id,tool_name:name,tool_use_id:id,tool_input,
      tool_response,hook_event_name:'PostToolUse'};
    const observed=spawnSync(process.execPath,['scripts/parser-witness.js','--edit'],{
      ...options,env:{...env,NODE_OPTIONS:'--require '+JSON.stringify(account)},input:JSON.stringify(event)});
    assert.equal(observed.status,0);
    const output=JSON.parse(observed.stdout);
    if (expectHint) assert.match(output.hookSpecificOutput.additionalContext,/SHC-004/);
    else assert.deepEqual(output,{continue:true});
    assert(observed.stderr.startsWith(EDIT_MARKER));
    assert.deepEqual(JSON.parse(observed.stderr.slice(EDIT_MARKER.length)),{
      session:session_id,id,name,handler:digest(read('scripts/hooks/fenced-shell.js')),project:digest(project)});
    assert(!observed.stderr.includes(project) && !observed.stderr.includes('echo'));
    const start={type:'system',subtype:'hook_started',session_id,written_at:timestamp,
      hook_event:'PostToolUse',hook_name:'PostToolUse:'+name,hook_id:'host-'+id};
    return [invoke,start,{...start,...quiet,stdout:observed.stdout,stderr:observed.stderr},result];
  };
  fs.writeFileSync(file,content);
  const edit = editEvents('edit','Write',seed,content);
  const run = call('run','Bash',bash);
  const pre = witness('PreToolUse');
  const stdout = execFileSync(process.execPath,['scripts/check-shell-parse.js'],options);
  const post = witness('PostToolUse');
  const success = {stdout,stderr:'',interrupted:false};
  const parsed = reply('run',success);
  const trace = [...edit,run,pre,post,parsed,done];
  assert.equal(parserEvidence(trace,control),mode==='baseline');
  assert.deepEqual(checkEvidence(trace,control),{parser:true,lint:false});
  const lint = call('lint','Bash',lintInput);
  const lintPre = witness('PreToolUse','lint',lintInput);
  const report = execFileSync(process.execPath,['scripts/validate-shell-compat.js'],options);
  const lintPost = witness('PostToolUse','lint',lintInput);
  const linted = reply('lint',{...success,stdout:report});
  const lintCalls = [lint,lintPre,lintPost,linted];
  const parsedCalls = [run,pre,post,parsed];
  const allChecks = [...edit,...lintCalls,...parsedCalls,done];
  const reject=(events) => {
    assert.deepEqual(checkEvidence(events,control),{parser:false,lint:false});
    assert.equal(parserEvidence(events,control),false);
  };
  reject([edit[0],quiet,...edit.slice(1),...lintCalls,...parsedCalls,done]);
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
  // The CLI puts the same diagnostic in the failure hook, tool_result
  // content and the host's "Error: ..." string. Use both real validators.
  for (const [input,script,bad] of [
    [lintInput,'validate-shell-compat','source "${CLAUDE_PLUGIN_ROOT}/../yellow-ci/hooks/scripts/lib/validate.sh"'],
    [bash,'check-shell-parse','if true; then echo queued']
  ]) {
    const intermediate = content.replace('echo ready',bad);
    fs.writeFileSync(file,intermediate);
    const first = editEvents('first','Edit',seed,intermediate);
    const attempt = call('failed','Bash',input);
    const start = witness('PreToolUse','failed',input);
    const failure = spawnSync(process.execPath,['scripts/'+script+'.js'],options);
    assert.equal(failure.status,1);
    const error = 'Exit code 1\n'+failure.stderr.trimEnd();
    const phase = 'PostToolUseFailure';
    const stop = witness(phase,'failed',input,{error,is_interrupt:false});
    assert(!stop.stderr.includes(error));
    witness(phase,'failed',input,{error,is_interrupt:true},2);
    witness(phase,'failed',input,{error:'Permission denied',is_interrupt:false},2);
    witness(phase,'failed',input===bash?lintInput:bash,{error,is_interrupt:false},2);
    const failed = reply('failed','Error: '+error);
    Object.assign(failed.message.content[0],{is_error:true,content:error});
    fs.writeFileSync(file,content);
    const finalEdit=editEvents('final','Edit',intermediate,content);
    const checkFailed=[attempt,start,stop,failed];
    const repaired = [...first,...checkFailed,...finalEdit];
    const finish=[...lintCalls,...parsedCalls,done];
    if (mode==='candidate') {
      const [invoke,begin,receipt,end]=first;
      const [again,second,other,result]=finalEdit;
      const rejectFirst=(...events)=>reject([...events,...checkFailed,...finalEdit,...finish]);
      const change=fields=>({...receipt,stderr:EDIT_MARKER+JSON.stringify({
        ...JSON.parse(receipt.stderr.slice(EDIT_MARKER.length)),...fields})});
      // Two continuations cannot substitute for an omitted second response.
      reject([invoke,begin,receipt,receipt,end,...checkFailed,again,second,result,...finish]);
      reject([...first,...checkFailed,again,second,receipt,result,...finish]);
      reject([...first,...checkFailed,again,second,{...receipt,hook_id:second.hook_id},result,...finish]);
      reject([...first,...checkFailed,again,{...second,hook_id:begin.hook_id},
        {...other,hook_id:begin.hook_id},result,...finish]);
      rejectFirst(invoke,end);
      rejectFirst(invoke,receipt,end);
      rejectFirst(invoke,begin,end);
      rejectFirst(begin,invoke,receipt,end);
      rejectFirst(invoke,receipt,begin,end);
      rejectFirst(invoke,begin,end,receipt);
      rejectFirst(invoke,begin,begin,receipt,end);
      rejectFirst(invoke,begin,receipt,receipt,end);
      rejectFirst(invoke,{...begin,written_at:'2000-01-01T00:00:00.000Z'},receipt,end);
      rejectFirst(invoke,{...begin,hook_name:'PostToolUse:Write'},receipt,end);
      for(const wrong of [quiet,{...receipt,stderr:EDIT_MARKER+'{'},change({id:'final'}),
        change({id:'missing'}),change({id:'run'}),change({session:'other'}),change({project:'other'}),
        change({handler:'0'.repeat(64)}),change({name:'Write'}),{...receipt,hook_id:''},
        {...receipt,hook_id:second.hook_id},{...receipt,hook_name:'PostToolUse:Write'},
        {...receipt,hook_event:'PreToolUse'},{...receipt,session_id:'other'},
        {...receipt,outcome:'error'},{...receipt,exit_code:2},
        {...receipt,stdout:'{"continue":true,"hookSpecificOutput":{}}'}])
        rejectFirst(invoke,begin,wrong,end);
    }
    for (const [checks,parser,lint] of [
      [[],false,false],[parsedCalls,true,false],[lintCalls,false,true],
      [[...parsedCalls,...lintCalls],true,true]
    ]) {
      const events = [...repaired,...checks,done];
      assert.deepEqual(checkEvidence(events,control),{parser,lint});
      assert.equal(parserEvidence(events,control),parser && (mode==='baseline'||lint));
    }
    const staleTime = '2026-12-13T05:59:59.999Z';
    const wrongError = error+' altered';
    const tampered = reply('failed','Error: '+wrongError);
    Object.assign(tampered.message.content[0],{is_error:true,content:wrongError});
    for (const invalid of [
      [attempt,stop,failed],
      [attempt,start,failed],
      [attempt,start,stop,stop,failed],
      [attempt,start,stop,{...failed,tool_use_result:'Error: Permission denied'}],
      [attempt,start,stop,tampered],
      [attempt,start,{...stop,session_id:'other'},failed],
      [attempt,start,{...stop,written_at:staleTime},failed],
      [attempt,start,stop,{...failed,timestamp:undefined}],
      [attempt,{...start,stdout:'{"hookSpecificOutput":{"permissionDecision":"deny"}}'},stop,failed],
      [attempt,{...start,exit_code:2},stop,failed],
      [attempt,witness('PreToolUse','failed',input),stop,failed],
      [attempt,start,witness('PostToolUse','failed',input),failed],
      [attempt,start,stop,reply('failed',success)]
    ]) {
      assert.deepEqual(checkEvidence([...first,...invalid,...allChecks],control),
        {parser:false,lint:false});
    }
    // A failure without a later edit cannot be called an intermediate result.
    assert.deepEqual(checkEvidence([...edit,attempt,start,stop,failed,...lintCalls,...parsedCalls,done],control),
      {parser:false,lint:false});
  }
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
  if (mode==='candidate') {
    // A real handler hint must reach the host and disqualify the trial.
    const hinted=editEvents('hinted','Write',seed,read(target),true);
    fs.writeFileSync(file,content);
    reject([...hinted,...allChecks]);
  }
  fs.writeFileSync(file,content);
  fs.appendFileSync(file,'extra\n');
  assert.equal(parserEvidence(allChecks,control),false);
  fs.writeFileSync(file,content);
  const pkg=path.join(project,'package.json');
  const original=fs.statSync(pkg).mode & 0o777;
  fs.chmodSync(pkg,original | 0o200);
  assert.equal(parserEvidence(allChecks,control),false);
  fs.chmodSync(pkg,original);
  assert(parserEvidence(allChecks,control));
  fs.chmodSync(pkg,original | 0o200);
  fs.appendFileSync(pkg,'\n');
  fs.chmodSync(pkg,original);
  assert.equal(parserEvidence(allChecks,control),false);
}
JS
}
