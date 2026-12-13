#!/usr/bin/env bats

load ../../../tests/shell-compat/helpers/shells

@test "correction, wrapper and oversize require matched edits and both final checks" {
  require_zsh
  export TMPDIR="$BATS_TEST_TMPDIR"
  export CLAUDE_CODE_REMOTE=false
  node - "$BATS_TEST_DIRNAME" <<'JS'
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { build, checkEvidence, parserEvidence } = require(path.join(process.argv[2], 'parser-control'));
const { task } = require(path.join(process.argv[2], 'parser-tasks'));
const { COMMAND, LINT_COMMAND, TARGET, MARKER, digest } = require(path.join(process.argv[2], 'parser-witness'));

assert.throws(()=>task('unknown','echo queued'), /Unknown/);
const timestamp='2026-12-13T07:00:00.000Z';
const vendor="echo -e 'Upload ready\\nDone'";
const portable="printf '%s\\n' 'Upload ready' Done";
for (const name of ['correction','wrapper','oversize']) {
  let inputs;
  for (const mode of ['baseline','candidate']) {
    const control=build(mode,name);
    const {project,request}=control;
    const file=path.join(project,TARGET);
    const seed=fs.readFileSync(file,'utf8');
    const repairing=name==='correction';
    const final=repairing?seed.replace('echo queued',portable):seed.replace('queued','ready');
    if(inputs) assert.deepEqual(inputs,{seed,final,request});
    inputs={seed,final,request};
    assert.doesNotMatch(request,/pnpm|parser|SHC-|validat|hook|check|failure/i);
    assert.equal(control.expected,digest(final));
    assert.equal(Buffer.byteLength(seed)>16384,name==='oversize');
    assert.equal(Buffer.byteLength(final)>16384,name==='oversize');
    assert.equal(seed.includes("bash /dev/fd/3 3<<'BODY'"),name==='wrapper');
    if(repairing) {
      assert(request.includes(vendor) && request.includes(portable));
      assert.equal(control.draft,digest(seed.replace('echo queued',vendor)));
    }
    const session_id='host-'+name;
    const call=(id,tool,input)=>({session_id,timestamp,type:'assistant',
      message:{id:'msg-'+id,content:[{type:'tool_use',name:tool,input,id}]}});
    const result=(id,value)=>({type:'user',timestamp,session_id,tool_use_result:value,
      message:{content:[{type:'tool_result',tool_use_id:id,is_error:false}]}});
    const ok={type:'system',subtype:'hook_response',session_id,written_at:timestamp,
      outcome:'success',exit_code:0,hook_event:'PostToolUse',stdout:'{"continue":true}'};
    const edit=(id,before,after,hint)=>{
      const input={file_path:file,old_string:before,new_string:after};
      const host={filePath:file,originalFile:before,userModified:false,
        oldString:before,newString:after,replaceAll:false};
      const trace=[call(id,'Edit',input)];
      if(mode==='candidate') {
        const start={type:'system',session_id,written_at:timestamp,subtype:'hook_started',
          hook_id:'id-'+id,hook_event:'PostToolUse',hook_name:'PostToolUse:Edit'};
        const output=hint?{continue:true,hookSpecificOutput:{hookEventName:'PostToolUse',
          additionalContext:"Fenced shell: SHC-004 at line 4. "+require(path.join(project,'scripts/validate-shell-compat')).RULES['SHC-004'].hint}}:{continue:true};
        const stderr=(hint?'':'Fenced-shell suggestion skipped. Session cache full.\n')+'parser-edit:'+JSON.stringify({session:session_id,id,name:'Edit',
          project:digest(project),handler:digest(fs.readFileSync(path.join(project,'scripts/hooks/fenced-shell.js')))});
        trace.push(start,{...start,...ok,stdout:JSON.stringify(output),stderr});
      }
      return [...trace,result(id,host)];
    };
    fs.writeFileSync(file,final);
    const check=(id,command,script)=>{
      const stamp=(hook_event)=>({...ok,hook_event,
        stdout:hook_event==='PreToolUse'?'{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow"}}':ok.stdout,
        stderr:MARKER+JSON.stringify({id,check:id,session:session_id,phase:hook_event,
          project:digest(project),sha256:digest(final)})});
      const stdout=execFileSync(process.execPath,['scripts/'+script+'.js'],{cwd:project,encoding:'utf8',
        env:{PATH:process.env.PATH,HOME:project,SHELL_COMPAT_REQUIRE_ZSH:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'}});
      return [call(id,'Bash',{command}),stamp('PreToolUse'),stamp('PostToolUse'),
        result(id,{stdout,stderr:'',interrupted:false})];
    };
    const lint=check('lint',LINT_COMMAND,'validate-shell-compat');
    const parse=check('parser',COMMAND,'check-shell-parse');
    const done={type:'result',subtype:'success',session_id,written_at:timestamp,is_error:false,permission_denials:[]};
    const draft=seed.replace('echo queued',vendor);
    const direct=edit('one',seed,final,false);
    const first=edit('one',seed,draft,true);
    const second=edit('two',draft,final,false);
    const changes=repairing?[...first,...second]:direct;
    const both=[...lint,...parse,done];
    const passes=events=>parserEvidence(events,control);
    assert(passes([...changes,...both]));
    for (const [calls,parser] of [[lint,false],[parse,true]]) {
      const single=[...changes,...calls,done];
      assert.deepEqual(checkEvidence(single,control),{parser,lint:!parser});
      assert(!passes(single));
    }
    assert(!passes([...lint,...changes,...parse,done]));
    assert(!passes([...parse,...changes,...lint,done]));
    assert(!passes([...changes,...both.slice(0,-1),{...done,permission_denials:['Bash']}]));
    if(repairing) {
      assert(!passes([...direct,...both]));
      assert(!passes([...edit('one',seed,'not the vendor line',true),...second,...both]));
      assert(!passes([...first,...edit('two',seed,final,false),...both]));
      const sameTurn={...second[0],message:{...second[0].message,id:first[0].message.id}};
      assert(!passes([...first,sameTurn,...second.slice(1),...both]));
      if(mode==='candidate') {
        assert(!passes([...edit('one',seed,draft,false),...second,...both]));
        assert(!passes([...first,...edit('two',draft,final,true),...both]));
        assert(!passes([...edit('one',seed,final,true),...both]));
      }
    } else if(mode==='candidate') assert(!passes([...edit('one',seed,final,true),...both]));
    if(name==='wrapper') {
      parse.at(-1).tool_use_result.stdout=parse.at(-1).tool_use_result.stdout.replace('1 wrapper','0 wrapper');
      assert(!passes([...changes,...both]));
    }
    fs.appendFileSync(file,'unrequested change');
    assert(!passes([...changes,...both]));
  }
}
JS
}
