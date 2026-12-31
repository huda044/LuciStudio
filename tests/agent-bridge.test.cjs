'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {normalizeEndpoint,validate,validateAgent,normalizeClaudeEvent,normalizeCodexEvent,normalizeAgyEvent,agentCommand,codexAgentCommand,agyAgentCommand,agyMissingFlag,decidePermission,workspaceCheck,hookTool,formatHookOutput,prepareAgyHooks,restoreAgyHooks,prepareAgyMcpConfig,restoreAgyMcpConfig,prepareCodexHooks,startCheckpoint,finalizeCheckpoint,listCheckpoints,rollbackCheckpoint,restoreCheckpointFiles,diffBuffers,diffOps,threadIdValue,parseSkillDocument,loadVendoredSkills,vendoredSkillMeta,readProjectInstructions,buildAgentContext,augmentAgentPrompt,studioMcpServer,studioMcpConfig,studioMcpInfo,studioMcpToolBase,studioMcpToolKind,mcpDisplayName,validateRememberedList,toolRemembered,emitAudit,validateMentionList,listWorkspacePaths,readWorkspaceFile,writeWorkspaceFile,deleteWorkspaceFile,renameWorkspaceFile,createWorkspaceFile,createWorkspaceFolder,duplicateWorkspaceFile,searchWorkspaceFiles,readMentionedFiles,formatMentionText,STUDIO_MCP_SERVER,STUDIO_MCP_TOOLS,bins}=require('../agent-bridge.cjs');

test('module loads without Windows env vars or CLIs installed',()=>{
  assert.deepEqual(Object.keys(bins).sort(),['antigravity','claude','codex']);
  for(const value of Object.values(bins))assert.ok(value===undefined||typeof value==='string');
});

test('claude: strips Anthropic path suffixes, keeps custom prefix',()=>{
  assert.equal(normalizeEndpoint('claude','https://api.anthropic.com'),'https://api.anthropic.com');
  assert.equal(normalizeEndpoint('claude','https://api.anthropic.com/v1'),'https://api.anthropic.com');
  assert.equal(normalizeEndpoint('claude','https://api.anthropic.com/v1/messages'),'https://api.anthropic.com');
  assert.equal(normalizeEndpoint('claude','https://proxy.example.com/anthropic/v1/'),'https://proxy.example.com/anthropic');
  assert.equal(normalizeEndpoint('claude','https://proxy.example.com/anthropic/messages'),'https://proxy.example.com/anthropic');
  assert.equal(normalizeEndpoint('claude','http://127.0.0.1:20128/v1'),'http://127.0.0.1:20128');
});

test('codex: strips Responses suffixes but keeps the /v1 base',()=>{
  assert.equal(normalizeEndpoint('codex','https://api.openai.com/v1'),'https://api.openai.com/v1');
  assert.equal(normalizeEndpoint('codex','https://api.openai.com/v1/responses'),'https://api.openai.com/v1');
  assert.equal(normalizeEndpoint('codex','https://api.openai.com/v1/chat/completions'),'https://api.openai.com/v1');
  assert.equal(normalizeEndpoint('codex','http://localhost:20128/v1/responses/'),'http://localhost:20128/v1');
});

test('antigravity: strips Gemini version suffixes',()=>{
  assert.equal(normalizeEndpoint('antigravity','https://generativelanguage.googleapis.com'),'https://generativelanguage.googleapis.com');
  assert.equal(normalizeEndpoint('antigravity','https://generativelanguage.googleapis.com/v1beta'),'https://generativelanguage.googleapis.com');
  assert.equal(normalizeEndpoint('antigravity','https://proxy.example.com/gemini/v1'),'https://proxy.example.com/gemini');
});

test('endpoint validation rejects unsafe URLs',()=>{
  for(const provider of ['claude','codex','antigravity']){
    assert.throws(()=>normalizeEndpoint(provider,'http://example.com/v1'),/HTTPS or a loopback/);
    assert.throws(()=>normalizeEndpoint(provider,'https://example.com/v1?key=abc'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,'https://example.com/v1#frag'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,'https://user:pass@example.com/v1'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,'https://example.com\\v1'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,'not a url'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,undefined),/Invalid base URL/);
  }
  assert.throws(()=>normalizeEndpoint('unknown','https://example.com'),/Unknown CLI provider/);
});

test('validate returns the normalized base and does not require the CLI',()=>{
  const data={provider:'claude',endpoint:'https://proxy.example.com/v1/messages',model:'claude-sonnet-4-5',apiKey:'sk-test',prompt:'Hello'};
  assert.equal(validate(data),'https://proxy.example.com');
});

test('validate rejects flag-injection models, empty keys and prompts',()=>{
  const data={provider:'codex',endpoint:'https://api.openai.com/v1',model:'gpt-5.4',apiKey:'sk-test',prompt:'Hello'};
  assert.throws(()=>validate({...data,model:'--help'}),/Invalid model ID/);
  assert.throws(()=>validate({...data,model:'-c'}),/Invalid model ID/);
  assert.throws(()=>validate({...data,model:''}),/Invalid model ID/);
  assert.throws(()=>validate({...data,apiKey:''}),/API key/);
  assert.throws(()=>validate({...data,apiKey:'has space'}),/API key/);
  assert.throws(()=>validate({...data,prompt:'  '}),/Invalid prompt/);
  assert.throws(()=>validate({...data,provider:'nope'}),/Unknown CLI provider/);
  assert.throws(()=>validate(null),/Invalid request/);
  assert.throws(()=>validate([data]),/Invalid request/);
});

test('validate probe mode needs only provider, endpoint and key',()=>{
  assert.equal(
    validate({provider:'antigravity',endpoint:'https://proxy.example.com/v1beta',apiKey:'k'},{probe:true}),
    'https://proxy.example.com'
  );
  assert.throws(()=>validate({provider:'antigravity',endpoint:'https://proxy.example.com'},{probe:true}),/API key/);
});

test('validateAgent requires an existing absolute workspace and a safe session id',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-agent-test-'));
  const file=path.join(workspace,'not-a-folder.txt');
  fs.writeFileSync(file,'x');
  try{
    const data={provider:'claude',endpoint:'https://api.anthropic.com/v1/messages',model:'claude-sonnet-4-5',apiKey:'sk-test',prompt:'Hello',workspace};
    const ok=validateAgent(data);
    assert.equal(ok.base,'https://api.anthropic.com');
    assert.equal(ok.workspace,path.resolve(workspace));
    assert.equal(ok.sessionId,null);
    assert.equal(validateAgent({...data,sessionId:'550e8400-e29b-41d4-a716-446655440000'}).sessionId,'550e8400-e29b-41d4-a716-446655440000');
    for(const change of [
      {workspace:'relative/folder'},
      {workspace:path.join(workspace,'missing')},
      {workspace:file},
      {provider:'custom'},
      {sessionId:'bad id'},
      {sessionId:'--resume'},
      {apiKey:''},
      {prompt:'  '}
    ])assert.throws(()=>validateAgent({...data,...change}));
    const codex={provider:'codex',endpoint:'https://api.openai.com/v1',model:'gpt-5.4',apiKey:'sk-test',prompt:'Hello',workspace};
    assert.equal(validateAgent(codex).base,'https://api.openai.com/v1');
    assert.equal(validateAgent(codex).sandbox,'workspace-write');
    assert.equal(validateAgent({...codex,sandbox:'read-only'}).sandbox,'read-only');
    assert.equal(validateAgent({...codex,sandbox:'danger-full-access'}).sandbox,'danger-full-access');
    assert.throws(()=>validateAgent({...codex,sandbox:'unsafe'}),/sandbox mode/);
    const agy={provider:'antigravity',endpoint:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-2.5-flash',apiKey:'sk-test',prompt:'Hello',workspace};
    assert.equal(validateAgent(agy).base,'https://generativelanguage.googleapis.com');
    assert.equal(validateAgent(agy).mode,'execute');
    assert.equal(validateAgent({...agy,mode:'plan'}).mode,'plan');
    assert.throws(()=>validateAgent({...agy,mode:'turbo'}),/Antigravity mode/);
    assert.equal(validateAgent(data).permission,'ask');
    assert.equal(validateAgent({...data,permission:'read-only'}).permission,'read-only');
    assert.equal(validateAgent({...data,permission:'auto-edit'}).permission,'auto-edit');
    assert.throws(()=>validateAgent({...data,permission:'turbo'}),/permission mode/);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('agentCommand enables Claude Code tools, keeps sessions, and resumes only when asked',()=>{
  const previous=process.env.LUCI_BRIDGE_TOKEN;
  process.env.LUCI_BRIDGE_TOKEN='bridge-secret';
  try{
    const fresh=agentCommand('claude-sonnet-4-5','https://api.anthropic.com','sk-test',null);
    assert.equal(fresh.env.ANTHROPIC_API_KEY,'sk-test');
    assert.equal(fresh.env.ANTHROPIC_BASE_URL,'https://api.anthropic.com');
    assert.equal(fresh.env.LUCI_BRIDGE_TOKEN,undefined);
    assert.equal(fresh.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC,'1');
    for(const flag of ['--print','--verbose','--output-format','stream-json','--include-partial-messages','--permission-mode','default','--settings'])
      assert.ok(fresh.args.includes(flag),flag);
    assert.ok(!fresh.args.includes('--no-session-persistence'));
    assert.ok(!fresh.args.includes('--bare'));
    assert.ok(!fresh.args.includes('--allowedTools'));
    assert.ok(!fresh.args.includes('--tools'));
    assert.ok(!fresh.args.includes('--resume'));
    assert.equal(fresh.args[fresh.args.indexOf('--model')+1],'claude-sonnet-4-5');
    const hookSettings=JSON.parse(fresh.args[fresh.args.indexOf('--settings')+1]);
    assert.equal(hookSettings.hooks.PreToolUse[0].hooks[0].type,'command');
    assert.match(hookSettings.hooks.PreToolUse[0].hooks[0].command,/--permission-hook/);
    const readOnly=agentCommand('claude-sonnet-4-5','https://api.anthropic.com','sk-test',null,'read-only');
    assert.equal(readOnly.args[readOnly.args.indexOf('--tools')+1],'Read,Glob,Grep,LS,WebFetch,WebSearch');
    const resumed=agentCommand('claude-sonnet-4-5','https://api.anthropic.com','sk-test','550e8400-e29b-41d4-a716-446655440000');
    assert.equal(resumed.args[resumed.args.indexOf('--resume')+1],'550e8400-e29b-41d4-a716-446655440000');
  }finally{
    if(previous===undefined)delete process.env.LUCI_BRIDGE_TOKEN;
    else process.env.LUCI_BRIDGE_TOKEN=previous;
  }
});

test('codexAgentCommand runs codex exec JSONL with sandbox choices, real config, and resume only when asked',()=>{
  const previous=process.env.LUCI_BRIDGE_TOKEN;
  process.env.LUCI_BRIDGE_TOKEN='bridge-secret';
  try{
    const fresh=codexAgentCommand('gpt-5.4','https://api.openai.com/v1','sk-test',null,'read-only');
    assert.equal(fresh.env.LUCI_KEY,'sk-test');
    assert.equal(fresh.env.LUCI_BRIDGE_TOKEN,undefined);
    assert.equal(fresh.env.NO_COLOR,'1');
    for(const flag of ['exec','--json','--color','never','--skip-git-repo-check','--sandbox','read-only','--model'])
      assert.ok(fresh.args.includes(flag),flag);
    assert.equal(fresh.args[fresh.args.indexOf('--sandbox')+1],'read-only');
    assert.equal(fresh.args[fresh.args.indexOf('--model')+1],'gpt-5.4');
    assert.ok(fresh.args.includes('model_provider="luci"'));
    assert.ok(fresh.args.includes('approval_policy="never"'));
    assert.ok(fresh.args.some(a=>a.startsWith('model_providers.luci.base_url=')));
    assert.ok(fresh.args.includes('--dangerously-bypass-hook-trust'));
    assert.ok(fresh.args.includes('features.codex_hooks=true'));
    assert.ok(!fresh.args.includes('--ephemeral'));
    assert.ok(!fresh.args.includes('--ignore-user-config'));
    assert.ok(!fresh.args.includes('--ignore-rules'));
    assert.ok(!fresh.args.includes('resume'));
    assert.equal(fresh.args[fresh.args.length-1],'-');
    const readOnly=codexAgentCommand('gpt-5.4','https://api.openai.com/v1','sk-test',null,'danger-full-access','read-only');
    assert.equal(readOnly.args[readOnly.args.indexOf('--sandbox')+1],'read-only');
    assert.ok(readOnly.args.includes('--disable')&&readOnly.args.includes('shell_tool'));
    const resumed=codexAgentCommand('gpt-5.4','https://api.openai.com/v1','sk-test','thr-1','workspace-write');
    const ri=resumed.args.indexOf('resume');
    assert.ok(ri>0);
    assert.equal(resumed.args[ri+1],'thr-1');
    assert.equal(resumed.args[ri+2],'-');
    assert.equal(resumed.args[resumed.args.indexOf('--sandbox')+1],'workspace-write');
  }finally{
    if(previous===undefined)delete process.env.LUCI_BRIDGE_TOKEN;
    else process.env.LUCI_BRIDGE_TOKEN=previous;
  }
});

test('agyAgentCommand runs headless stream-json with plan/execute modes, resume, and clear missing-flag errors',()=>{
  const previous=process.env.LUCI_BRIDGE_TOKEN;
  process.env.LUCI_BRIDGE_TOKEN='bridge-secret';
  try{
    const exec=agyAgentCommand('gemini-2.5-flash','https://generativelanguage.googleapis.com','sk-test',null,'execute');
    assert.equal(exec.env.GEMINI_API_KEY,'sk-test');
    assert.equal(exec.env.GOOGLE_GEMINI_BASE_URL,'https://generativelanguage.googleapis.com');
    assert.equal(exec.env.LUCI_BRIDGE_TOKEN,undefined);
    assert.equal(exec.env.NO_COLOR,'1');
    assert.equal(exec.env.AGY_CLI_HOME,process.env.AGY_CLI_HOME);
    for(const flag of ['--no-server','--mode','--settings','--model','--input-format','--output-format','--print'])
      assert.ok(exec.args.includes(flag),flag);
    assert.equal(exec.args[exec.args.indexOf('--mode')+1],'accept-edits');
    assert.equal(exec.args[exec.args.indexOf('--model')+1],'LuciModel');
    assert.equal(exec.args[exec.args.indexOf('--input-format')+1],'stream-json');
    assert.equal(exec.args[exec.args.indexOf('--output-format')+1],'stream-json');
    assert.ok(exec.args.includes('--dangerously-skip-permissions'));
    assert.ok(!exec.args.includes('--conversation'));
    const settings=JSON.parse(exec.args[exec.args.indexOf('--settings')+1]);
    assert.equal(settings.modelProvider,'gemini');
    assert.equal(settings.customModelsConfig.customModels.luci.modelName,'gemini-api://gemini-2.5-flash');
    assert.equal(settings.mcpServers,undefined);
    const plan=agyAgentCommand('gemini-2.5-flash','https://generativelanguage.googleapis.com','sk-test','conv-1','plan');
    assert.equal(plan.args[plan.args.indexOf('--mode')+1],'plan');
    assert.ok(!plan.args.includes('--dangerously-skip-permissions'));
    assert.equal(plan.args[plan.args.indexOf('--conversation')+1],'conv-1');
    assert.equal(agyMissingFlag("error: unexpected argument '--no-server' found"),'--no-server');
    assert.equal(agyMissingFlag("error: unknown flag: --conversation"),'--conversation');
    assert.equal(agyMissingFlag("error: invalid value 'stream-json' for '--input-format <FORMAT>'"),'--input-format');
    assert.equal(agyMissingFlag('error: stream-json is not supported by this build'),'--input-format stream-json / --output-format stream-json');
    assert.equal(agyMissingFlag('some other warning'),null);
  }finally{
    if(previous===undefined)delete process.env.LUCI_BRIDGE_TOKEN;
    else process.env.LUCI_BRIDGE_TOKEN=previous;
  }
});

test('normalizeClaudeEvent turns stream-json into text, tool calls, diffs, results and session',()=>{
  const state={sawDelta:false,sawThinkingDelta:false,textEmitted:false,stopReason:null,sessionId:null};
  const collect=ev=>normalizeClaudeEvent(ev,state);

  assert.deepEqual(collect({type:'system',subtype:'init',session_id:'ses-1'}),[{type:'session',sessionId:'ses-1'}]);
  assert.deepEqual(collect({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'Hi'}}}),[{type:'text',text:'Hi'}]);
  assert.equal(state.sawDelta,true);

  const assistant=collect({type:'assistant',message:{content:[
    {type:'text',text:'Hi'},
    {type:'tool_use',id:'toolu_1',name:'Edit',input:{file_path:'src/a.luau',old_string:'a',new_string:'b'}}
  ]}});
  assert.equal(assistant.filter(e=>e.type==='text').length,0);
  assert.equal(assistant.length,1);
  assert.deepEqual(assistant[0],{
    type:'tool',toolCallId:'toolu_1',title:'Edit file',kind:'edit',status:'pending',
    rawInput:{file_path:'src/a.luau',old_string:'a',new_string:'b'},
    content:[{type:'diff',path:'src/a.luau',oldText:'a',newText:'b'}]
  });
  assert.equal(state.sawDelta,false);

  assert.deepEqual(collect({type:'assistant',message:{content:[{type:'text',text:'Done.'}]}}),[{type:'text',text:'Done.'}]);

  const result=collect({type:'user',message:{content:[{type:'tool_result',tool_use_id:'toolu_1',content:[{type:'text',text:'ok'}],is_error:false}]}});
  assert.deepEqual(result,[{
    type:'tool_update',toolCallId:'toolu_1',status:'completed',
    content:[{type:'content',content:{type:'text',text:'ok'}}],rawOutput:'ok'
  }]);
  assert.equal(collect({type:'user',message:{content:[{type:'tool_result',tool_use_id:'toolu_1',content:'boom',is_error:true}]}})[0].status,'failed');

  collect({type:'result',subtype:'success',is_error:false,result:'Done.'});
  assert.equal(state.stopReason,'end_turn');
  assert.deepEqual(collect({type:'result',subtype:'error_during_execution',is_error:true,result:'Bad key'}),[{type:'error',message:'Bad key'}]);
  assert.equal(state.stopReason,'error');
});

test('normalizeCodexEvent turns JSONL into text, reasoning, commands, file changes, errors and session',()=>{
  const state={textEmitted:false,errorEmitted:false,stopReason:null,sessionId:null};
  const collect=ev=>normalizeCodexEvent(ev,state);

  assert.deepEqual(collect({type:'thread.started',thread_id:'thr-1'}),[{type:'session',sessionId:'thr-1'}]);
  assert.deepEqual(collect({type:'turn.started'}),[]);
  assert.deepEqual(collect({type:'item.completed',item:{id:'i1',type:'agent_message',text:'Hello'}}),[{type:'text',text:'Hello'}]);
  assert.deepEqual(collect({type:'item.completed',item:{id:'i1',type:'agent_message',text:'Hello'}}),[]);
  assert.deepEqual(collect({type:'item.completed',item:{id:'i2',type:'reasoning',text:'Thinking'}}),[{type:'thought',text:'Thinking'}]);

  assert.deepEqual(collect({type:'item.started',item:{id:'c1',type:'command_execution',command:'dir',aggregated_output:'',exit_code:null,status:'in_progress'}}),[
    {type:'tool',toolCallId:'c1',title:'Run command',kind:'execute',status:'in_progress',rawInput:{command:'dir'}}
  ]);
  assert.deepEqual(collect({type:'item.completed',item:{id:'c1',type:'command_execution',command:'dir',aggregated_output:'file.txt',exit_code:0,status:'completed'}}),[
    {type:'tool_update',toolCallId:'c1',title:'Run command',kind:'execute',status:'completed',rawInput:{command:'dir'},rawOutput:'file.txt',content:[{type:'content',content:{type:'text',text:'file.txt'}}]}
  ]);
  assert.equal(collect({type:'item.completed',item:{id:'c2',type:'command_execution',command:'bad',aggregated_output:'error',exit_code:1,status:'failed'}})[0].status,'failed');

  const fileChange=collect({type:'item.completed',item:{id:'f1',type:'file_change',changes:[{path:'a.luau',kind:'update'},{path:'b.luau',kind:'add'}],status:'completed'}});
  assert.equal(fileChange[0].type,'tool');
  assert.equal(fileChange[0].title,'File changes');
  assert.equal(fileChange[0].kind,'edit');
  assert.equal(fileChange[0].status,'completed');
  assert.match(fileChange[0].rawOutput,/update a\.luau/);
  assert.match(fileChange[0].rawOutput,/add b\.luau/);

  collect({type:'item.started',item:{id:'f2',type:'file_change',changes:[{path:'c.luau',kind:'update'}],status:'in_progress'}});
  assert.equal(collect({type:'item.completed',item:{id:'f2',type:'file_change',changes:[{path:'c.luau',kind:'update'}],status:'completed'}})[0].type,'tool_update');

  collect({type:'turn.completed',usage:{}});
  assert.equal(state.stopReason,'end_turn');
  assert.deepEqual(collect({type:'turn.failed',error:{message:'Bad key'}}),[{type:'error',message:'Bad key'}]);
  assert.equal(state.stopReason,'error');
  assert.deepEqual(collect({type:'item.completed',item:{id:'e1',type:'error',message:'Warning',severity:'warning'}}),[{type:'error',message:'Warning'}]);
});

test('normalizeAgyEvent turns stream-json into text, tool calls/results, session and errors',()=>{
  const state={textEmitted:false,errorEmitted:false,stopReason:null,sessionId:null};
  const collect=ev=>normalizeAgyEvent(ev,state);

  assert.deepEqual(collect({event:'init',conversation_id:'conv-1',init:{cwd:'/tmp',tools:['run_command'],permission_mode:'request-review'}}),[{type:'session',sessionId:'conv-1'}]);
  assert.deepEqual(collect({event:'step_update',step_update:{conversation_id:'conv-1',step_index:0,state:'DONE',step_type:'user_input'}}),[]);
  assert.deepEqual(collect({event:'step_update',step_update:{conversation_id:'conv-1',step_index:1,state:'ACTIVE',step_type:'agent_response',text_delta:'Hel'}}),[{type:'text',text:'Hel'}]);
  assert.deepEqual(collect({event:'step_update',step_update:{conversation_id:'conv-1',step_index:1,state:'DONE',step_type:'agent_response',text_delta:'lo'}}),[{type:'text',text:'lo'}]);

  assert.deepEqual(collect({event:'step_update',step_update:{conversation_id:'conv-1',step_index:2,state:'ACTIVE',step_type:'tool',tool_name:'run_command',tool_info:{name:'run_command',parameters:{CommandLine:'echo hi'}}}}),[
    {type:'tool',toolCallId:'agy-2',title:'Run command',kind:'execute',status:'in_progress',rawInput:{CommandLine:'echo hi'}}
  ]);
  assert.deepEqual(collect({event:'step_update',step_update:{conversation_id:'conv-1',step_index:2,state:'DONE',step_type:'tool',tool_name:'run_command',tool_info:{name:'run_command',parameters:{CommandLine:'echo hi'},output:'hi\r\n'}}}),[
    {type:'tool_update',toolCallId:'agy-2',title:'Run command',kind:'execute',status:'completed',rawInput:{CommandLine:'echo hi'},rawOutput:'hi\r\n',content:[{type:'content',content:{type:'text',text:'hi\r\n'}}]}
  ]);

  const failed=collect({event:'step_update',step_update:{conversation_id:'conv-1',step_index:3,state:'DONE',step_type:'tool',tool_name:'write_to_file',tool_info:{name:'write_to_file',parameters:{Path:'a.luau'},error:{type:'permission_denied',message:'Denied'}}}});
  assert.equal(failed[0].type,'tool');
  assert.equal(failed[0].kind,'edit');
  assert.equal(failed[0].status,'failed');
  assert.equal(failed[0].rawOutput,'Denied');

  assert.deepEqual(collect({event:'result',result:{conversation_id:'conv-1',status:'SUCCESS',response:'Final'}}),[{type:'text',text:'Final'}]);
  assert.equal(state.stopReason,'end_turn');
  assert.deepEqual(collect({event:'result',result:{conversation_id:'conv-1',status:'ERROR',response:'',error:'Bad key'}}),[{type:'error',message:'Bad key'}]);
  assert.equal(state.stopReason,'error');
});

test('decidePermission enforces read-only, ask, auto-edit and the workspace boundary',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-perm-test-'));
  const inside=path.join(workspace,'a.luau');
  const outside=path.join(path.dirname(workspace),'outside.luau');
  try{
    assert.equal(workspaceCheck(workspace,inside).ok,true);
    assert.equal(workspaceCheck(workspace,'../outside.luau').ok,false);
    assert.equal(decidePermission({provider:'claude',toolName:'Read',toolInput:{file_path:inside},workspace,permission:'read-only'}).decision,'allow');
    assert.equal(decidePermission({provider:'claude',toolName:'Edit',toolInput:{file_path:inside},workspace,permission:'read-only'}).decision,'deny');
    assert.equal(decidePermission({provider:'claude',toolName:'Bash',toolInput:{command:'dir'},workspace,permission:'read-only'}).decision,'deny');
    assert.equal(decidePermission({provider:'claude',toolName:'Edit',toolInput:{file_path:inside},workspace,permission:'ask'}).decision,'ask');
    assert.equal(decidePermission({provider:'claude',toolName:'Edit',toolInput:{file_path:inside},workspace,permission:'auto-edit'}).decision,'allow');
    assert.equal(decidePermission({provider:'claude',toolName:'Bash',toolInput:{command:'dir'},workspace,permission:'auto-edit'}).decision,'ask');
    assert.equal(decidePermission({provider:'claude',toolName:'Edit',toolInput:{file_path:outside},workspace,permission:'auto-edit'}).decision,'deny');
    assert.equal(decidePermission({provider:'claude',toolName:'Edit',toolInput:{file_path:'../outside.luau'},workspace,permission:'auto-edit'}).decision,'deny');
    assert.equal(decidePermission({provider:'claude',toolName:'Bash',toolInput:{command:'cat "'+outside+'"'},workspace,permission:'auto-edit'}).decision,'deny');
    assert.equal(decidePermission({provider:'codex',toolName:'apply_patch',toolInput:'*** Begin Patch\n*** Update File: a.luau\n*** End Patch',workspace,permission:'auto-edit'}).decision,'allow');
    assert.equal(decidePermission({provider:'codex',toolName:'apply_patch',toolInput:{patch:'*** Update File: ../x.luau'},workspace,permission:'auto-edit'}).decision,'deny');
    assert.equal(decidePermission({provider:'codex',toolName:'shell',toolInput:{command:'dir'},workspace,permission:'ask'}).decision,'ask');
    assert.equal(decidePermission({provider:'antigravity',toolName:'write_file',toolInput:{Path:inside,Content:'x'},workspace,permission:'auto-edit'}).decision,'allow');
    assert.equal(decidePermission({provider:'antigravity',toolName:'run_command',toolInput:{CommandLine:'echo hi'},workspace,permission:'ask'}).decision,'ask');
    assert.equal(decidePermission({provider:'antigravity',toolName:'read_file',toolInput:{Path:outside},workspace,permission:'read-only'}).decision,'deny');
    assert.equal(decidePermission({provider:'claude',toolName:'mcp__studio__run',toolInput:{},workspace,permission:'read-only'}).decision,'deny');
    assert.equal(decidePermission({provider:'claude',toolName:'mcp__studio__run',toolInput:{},workspace,permission:'ask'}).decision,'ask');
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('hook input/output adapters support Claude, Codex and Antigravity',()=>{
  assert.deepEqual(hookTool({tool_name:'Edit',tool_input:{file_path:'a'}}),{name:'Edit',input:{file_path:'a'}});
  assert.deepEqual(hookTool({toolCall:{name:'write_file',args:{Path:'a'}}}),{name:'write_file',input:{Path:'a'}});
  const agyMcp=hookTool({toolCall:{name:'call_mcp_tool',args:{ServerName:'Roblox_Studio',ToolName:'script_read',Arguments:{Path:'a'}}}});
  assert.equal(agyMcp.name,'mcp__Roblox_Studio__script_read');
  assert.equal(agyMcp.originalName,'call_mcp_tool');
  assert.equal(studioMcpToolBase(agyMcp.name),'script_read');
  const ws=os.tmpdir();
  assert.equal(decidePermission({provider:'antigravity',toolName:agyMcp.name,toolInput:agyMcp.input,workspace:ws,permission:'read-only'}).decision,'allow');
  assert.equal(decidePermission({provider:'antigravity',toolName:agyMcp.name,toolInput:agyMcp.input,workspace:ws,permission:'ask'}).decision,'ask');
  assert.equal(decidePermission({provider:'antigravity',toolName:agyMcp.name,toolInput:agyMcp.input,workspace:ws,permission:'ask',remembered:[agyMcp.name]}).decision,'allow');
  const claude=formatHookOutput('claude','allow','ok');
  assert.equal(claude.hookSpecificOutput.hookEventName,'PreToolUse');
  assert.equal(claude.hookSpecificOutput.permissionDecision,'allow');
  assert.equal(formatHookOutput('codex','deny','outside').hookSpecificOutput.permissionDecision,'deny');
  const agy=formatHookOutput('antigravity','allow','ok');
  assert.equal(agy.decision,'auto_approve');
  assert.equal(formatHookOutput('antigravity','deny','no').decision,'deny');
});

test('prepareAgyHooks merges and restores workspace .agents/hooks.json',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-agy-hooks-'));
  try{
    const dir=path.join(workspace,'.agents'),file=path.join(dir,'hooks.json');
    const freshState=prepareAgyHooks(workspace);
    assert.ok(freshState);
    const created=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(created.__luci_permission.PreToolUse[0].hooks[0].type,'command');
    assert.match(created.__luci_permission.PreToolUse[0].hooks[0].command,/--permission-hook/);
    restoreAgyHooks(freshState);
    assert.equal(fs.existsSync(file),false);
    assert.equal(fs.existsSync(dir),false);

    fs.mkdirSync(dir);
    const existing={mine:{PreToolUse:[]}};
    fs.writeFileSync(file,JSON.stringify(existing));
    const mergedState=prepareAgyHooks(workspace);
    const merged=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.ok(merged.mine);
    assert.ok(merged.__luci_permission);
    restoreAgyHooks(mergedState);
    assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),existing);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('prepareAgyMcpConfig merges Roblox_Studio into workspace .agents/mcp_config.json and restores it',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-agy-mcp-'));
  try{
    const dir=path.join(workspace,'.agents'),file=path.join(dir,'mcp_config.json');
    const entry={command:'cmd.exe',args:['/c','mcp.bat']};
    const freshState=prepareAgyMcpConfig(workspace,{entry});
    assert.ok(freshState);
    const created=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.deepEqual(created.mcpServers.Roblox_Studio,entry);
    restoreAgyMcpConfig(freshState);
    assert.equal(fs.existsSync(file),false);
    assert.equal(fs.existsSync(dir),false);

    fs.mkdirSync(dir);
    const existing={mcpServers:{other:{command:'node',args:['server.js']}},keep:true};
    fs.writeFileSync(file,JSON.stringify(existing));
    const mergedState=prepareAgyMcpConfig(workspace,{entry});
    const merged=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.deepEqual(merged.mcpServers.other,existing.mcpServers.other);
    assert.deepEqual(merged.mcpServers.Roblox_Studio,entry);
    assert.equal(merged.keep,true);
    restoreAgyMcpConfig(mergedState);
    assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),existing);
    assert.equal(prepareAgyMcpConfig(workspace,null),null);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('prepareCodexHooks merges and restores CODEX_HOME/hooks.json',()=>{
  const previous=process.env.CODEX_HOME;
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'luci-codex-hooks-'));
  process.env.CODEX_HOME=home;
  try{
    const file=path.join(home,'hooks.json');
    const freshState=prepareCodexHooks();
    assert.ok(freshState);
    const created=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(created.hooks.PreToolUse[0].hooks[0].type,'command');
    assert.match(created.hooks.PreToolUse[0].hooks[0].command,/--permission-hook/);
    restoreAgyHooks(freshState);
    assert.equal(fs.existsSync(file),false);

    const existing={hooks:{PreToolUse:[{matcher:'Bash',hooks:[{type:'command',command:'echo keep'}]}]}};
    fs.writeFileSync(file,JSON.stringify(existing));
    const mergedState=prepareCodexHooks();
    const merged=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(merged.hooks.PreToolUse.length,2);
    assert.equal(merged.hooks.PreToolUse[0].hooks[0].command,'echo keep');
    restoreAgyHooks(mergedState);
    assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),existing);
  }finally{
    if(previous===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=previous;
    fs.rmSync(home,{recursive:true,force:true});
  }
});

test('agyAgentCommand read-only permission forces plan mode and disables skip-permissions',()=>{
  const ro=agyAgentCommand('gemini-2.5-flash','https://generativelanguage.googleapis.com','sk-test',null,'execute','read-only');
  assert.equal(ro.args[ro.args.indexOf('--mode')+1],'plan');
  assert.ok(!ro.args.includes('--dangerously-skip-permissions'));
  const ask=agyAgentCommand('gemini-2.5-flash','https://generativelanguage.googleapis.com','sk-test',null,'execute','ask');
  assert.equal(ask.args[ask.args.indexOf('--mode')+1],'accept-edits');
  assert.ok(ask.args.includes('--dangerously-skip-permissions'));
});

test('threadIdValue validates thread ids and diffOps/diffBuffers count per-file line changes',()=>{
  assert.equal(threadIdValue(undefined),'default');
  assert.equal(threadIdValue('550e8400-e29b-41d4-a716-446655440000'),'550e8400-e29b-41d4-a716-446655440000');
  assert.equal(threadIdValue('t-abc_1'),'t-abc_1');
  assert.throws(()=>threadIdValue('bad id'),/Invalid thread ID/);
  assert.throws(()=>threadIdValue('../escape'),/Invalid thread ID/);

  assert.deepEqual(diffOps(['a','b'],['a','b']).map(o=>o.t),[' ',' ']);
  const ops=diffOps(['one','two','three'],['one','TWO','three','four']);
  assert.equal(ops.filter(o=>o.t==='+').length,2);
  assert.equal(ops.filter(o=>o.t==='-').length,1);
  const added=diffBuffers(Buffer.alloc(0),Buffer.from('x\ny\n'),'new.txt');
  assert.equal(added.additions,2);
  assert.equal(added.deletions,0);
  assert.match(added.preview,/\+x/);
  const deleted=diffBuffers(Buffer.from('x\ny\n'),Buffer.alloc(0),'old.txt');
  assert.equal(deleted.additions,0);
  assert.equal(deleted.deletions,2);
  assert.match(deleted.preview,/-x/);
  const binary=diffBuffers(Buffer.from([0,1,2]),Buffer.from([0,3]),'b.bin');
  assert.equal(binary.binary,true);
  assert.equal(binary.additions,0);
  assert.equal(binary.deletions,0);
  assert.ok(binary.preview.includes('Binary file'));
});

test('checkpoints snapshot changed files, keep per thread, report per-file stats and roll back',()=>{
  const previous=process.env.LUCI_CHECKPOINT_DIR;
  const store=fs.mkdtempSync(path.join(os.tmpdir(),'luci-ck-store-'));
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-ck-ws-'));
  process.env.LUCI_CHECKPOINT_DIR=store;
  try{
    fs.mkdirSync(path.join(workspace,'sub'));
    fs.mkdirSync(path.join(workspace,'node_modules'));
    fs.writeFileSync(path.join(workspace,'modify.txt'),'a\nb\nc\n');
    fs.writeFileSync(path.join(workspace,'delete.txt'),'keep me\n');
    fs.writeFileSync(path.join(workspace,'same.txt'),'unchanged\n');
    fs.writeFileSync(path.join(workspace,'binary.bin'),Buffer.from([0,1,2,3]));
    fs.writeFileSync(path.join(workspace,'node_modules','skip.txt'),'skip\n');

    const ctx=startCheckpoint({threadId:'thread-1',workspace,provider:'claude'});
    assert.ok(ctx&&ctx.manifest.has('modify.txt'));
    assert.equal(ctx.manifest.has('node_modules/skip.txt'),false);

    fs.writeFileSync(path.join(workspace,'modify.txt'),'a\nB\nc\nd\n');
    fs.rmSync(path.join(workspace,'delete.txt'));
    fs.writeFileSync(path.join(workspace,'new.txt'),'new\nfile\n');
    fs.mkdirSync(path.join(workspace,'sub','deep'),{recursive:true});
    fs.writeFileSync(path.join(workspace,'sub','deep','added.txt'),'hello\n');
    fs.writeFileSync(path.join(workspace,'binary.bin'),Buffer.from([0,9]));
    fs.writeFileSync(path.join(workspace,'node_modules','skip.txt'),'changed\n');

    const record=finalizeCheckpoint(ctx);
    assert.ok(record);
    assert.equal(record.threadId,'thread-1');
    assert.equal(record.filesChanged,5);
    assert.equal(record.additions,5);
    assert.equal(record.deletions,2);
    assert.equal(record.rolledBackAt,null);
    const files=Object.fromEntries(record.files.map(f=>[f.path,f]));
    assert.equal(files['modify.txt'].status,'modified');
    assert.equal(files['modify.txt'].additions,2);
    assert.equal(files['modify.txt'].deletions,1);
    assert.match(files['modify.txt'].preview,/--- a\/modify\.txt/);
    assert.equal(files['delete.txt'].status,'deleted');
    assert.equal(files['delete.txt'].deletions,1);
    assert.equal(files['new.txt'].status,'added');
    assert.equal(files['new.txt'].additions,2);
    assert.equal(files['sub/deep/added.txt'].status,'added');
    assert.equal(files['binary.bin'].binary,true);
    assert.equal(files['node_modules/skip.txt'],undefined);

    assert.equal(listCheckpoints('thread-1').length,1);
    assert.equal(listCheckpoints('thread-1',workspace).length,1);
    assert.equal(listCheckpoints('thread-1',path.join(workspace,'other')).length,0);
    assert.equal(listCheckpoints('thread-2').length,0);

    const rolled=rollbackCheckpoint('thread-1',record.id);
    assert.ok(rolled.rolledBackAt);
    assert.equal(fs.readFileSync(path.join(workspace,'modify.txt'),'utf8'),'a\nb\nc\n');
    assert.equal(fs.readFileSync(path.join(workspace,'delete.txt'),'utf8'),'keep me\n');
    assert.equal(fs.existsSync(path.join(workspace,'new.txt')),false);
    assert.equal(fs.existsSync(path.join(workspace,'sub','deep')),false);
    assert.deepEqual(fs.readFileSync(path.join(workspace,'binary.bin')),Buffer.from([0,1,2,3]));
    assert.equal(fs.readFileSync(path.join(workspace,'node_modules','skip.txt'),'utf8'),'changed\n');
    assert.equal(listCheckpoints('thread-1')[0].rolledBackAt,rolled.rolledBackAt);

    assert.equal(finalizeCheckpoint(startCheckpoint({threadId:'thread-1',workspace,provider:'claude'})),null);
    assert.throws(()=>rollbackCheckpoint('thread-1','missing-id'),/Checkpoint not found/);
    assert.throws(()=>rollbackCheckpoint('thread-2',record.id),/Checkpoint not found/);
  }finally{
    if(previous===undefined)delete process.env.LUCI_CHECKPOINT_DIR;else process.env.LUCI_CHECKPOINT_DIR=previous;
    fs.rmSync(store,{recursive:true,force:true});
    fs.rmSync(workspace,{recursive:true,force:true});
  }
});

test('checkpoint rollback rejects stored paths that escape the workspace',()=>{
  const previous=process.env.LUCI_CHECKPOINT_DIR;
  const store=fs.mkdtempSync(path.join(os.tmpdir(),'luci-ck-escape-'));
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-ck-escape-ws-'));
  process.env.LUCI_CHECKPOINT_DIR=store;
  try{
    fs.writeFileSync(path.join(workspace,'a.txt'),'before\n');
    const record=finalizeCheckpoint((()=>{
      const ctx=startCheckpoint({threadId:'thread-safe',workspace,provider:'codex'});
      fs.writeFileSync(path.join(workspace,'a.txt'),'after\n');
      return ctx;
    })());
    assert.ok(record);
    const findMeta=dir=>{
      for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
        if(ent.isDirectory()){if(ent.name!=='old'){const hit=findMeta(path.join(dir,ent.name));if(hit)return hit}}
        else if(ent.name==='meta.json')return path.join(dir,ent.name);
      }
      return null;
    };
    const metaPath=findMeta(store);
    assert.ok(metaPath);
    const meta=JSON.parse(fs.readFileSync(metaPath,'utf8'));
    meta.files[0].path='../outside.txt';
    fs.writeFileSync(metaPath,JSON.stringify(meta));
    assert.throws(()=>rollbackCheckpoint('thread-safe',record.id),/Invalid checkpoint path/);
    assert.equal(fs.readFileSync(path.join(workspace,'a.txt'),'utf8'),'after\n');
  }finally{
    if(previous===undefined)delete process.env.LUCI_CHECKPOINT_DIR;else process.env.LUCI_CHECKPOINT_DIR=previous;
    fs.rmSync(store,{recursive:true,force:true});
    fs.rmSync(workspace,{recursive:true,force:true});
  }
});

test('vendored skills library loads all skills and parses frontmatter',()=>{
  const parsed=parseSkillDocument('---\nname: demo-skill\ndescription: "A demo: skill"\n---\n\n# Body\nUse it.\n','demo-skill');
  assert.equal(parsed.id,'demo-skill');
  assert.equal(parsed.name,'demo-skill');
  assert.equal(parsed.description,'A demo: skill');
  assert.match(parsed.body,/Use it/);
  const skills=loadVendoredSkills();
  assert.equal(skills.length,30);
  assert.ok(skills.some(s=>s.id==='lucistudio-roblox'));
  assert.ok(skills.some(s=>s.id==='roblox-studio-mcp'));
  assert.ok(skills.every(s=>s.name&&s.description&&s.body));
  const meta=vendoredSkillMeta();
  assert.equal(meta.length,30);
  assert.ok(meta.every(s=>s.vendored===true&&s.enabled===true&&s.category==='Roblox'));
});

test('project AGENTS.md and CLAUDE.md are read and injected with active skills, library and recap',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-skills-ws-'));
  try{
    fs.writeFileSync(path.join(workspace,'AGENTS.md'),'Always run tests before reporting.\n');
    fs.writeFileSync(path.join(workspace,'claude.md'),'Keep functions small.\n');
    const files=readProjectInstructions(workspace);
    assert.deepEqual(files.map(f=>f.name),['AGENTS.md','claude.md']);
    assert.match(files[0].text,/Always run tests/);
    const ctx=buildAgentContext({workspace,skills:['roblox-ui','missing-skill','roblox-ui'],mcpEnabled:false,recap:'Earlier: we built a menu.'});
    assert.deepEqual(ctx.active.map(s=>s.id),['roblox-ui']);
    assert.equal(ctx.project.length,2);
    assert.equal(ctx.library.length,30);
    assert.equal(ctx.mcp.enabled,false);
    assert.equal(ctx.mcp.configured,false);
    assert.deepEqual(ctx.mcp.tools,[]);
    assert.equal(ctx.mcpConfig,null);
    assert.match(ctx.preamble,/Always run tests before reporting/);
    assert.match(ctx.preamble,/Keep functions small/);
    assert.match(ctx.preamble,/Active skill: roblox-ui/);
    assert.match(ctx.preamble,/LuciStudio routing skill/);
    assert.match(ctx.preamble,/Vendored skill library/);
    assert.match(ctx.preamble,/Earlier: we built a menu/);
    assert.match(augmentAgentPrompt('Build a shop',ctx),/\[User request\]\nBuild a shop/);
    assert.equal(augmentAgentPrompt('Build a shop',{preamble:''}),'Build a shop');
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('Studio MCP config connects for Claude, Codex and Antigravity and tools require explicit approval',()=>{
  const previous=process.env.LUCI_STUDIO_MCP;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'luci-mcp-'));
  const fake=path.join(dir,process.platform==='win32'?'fake-mcp.cmd':'fake-mcp');
  fs.writeFileSync(fake,'#!/bin/sh\n');
  process.env.LUCI_STUDIO_MCP=fake;
  try{
    const server=studioMcpServer();
    assert.equal(server.available,true);
    const config=studioMcpConfig(true);
    assert.ok(config);
    assert.equal(config.server,STUDIO_MCP_SERVER);
    if (process.platform === 'win32') { assert.match(config.command, /cmd\.exe$/i); assert.ok(config.args.some(a => a.includes('fake-mcp.cmd'))); }
    else assert.equal(config.command, fake);
    assert.equal(studioMcpConfig(false),null);
    const info=studioMcpInfo(true);
    assert.equal(info.available,true);
    assert.equal(info.configured,true);
    assert.equal(info.approvals,'explicit');
    assert.ok(info.tools.includes('script_read'));
    assert.ok(info.tools.includes('multi_edit'));
    assert.equal(STUDIO_MCP_TOOLS.length,info.tools.length);
    assert.equal(studioMcpToolBase('mcp__Roblox_Studio__script_read'),'script_read');
    assert.equal(studioMcpToolKind('mcp__Roblox_Studio__script_read'),'mcp-read');
    assert.equal(studioMcpToolKind('mcp__Roblox_Studio__multi_edit'),'mcp-edit');
    assert.equal(studioMcpToolKind('mcp__Other__thing'),null);
    assert.equal(mcpDisplayName('mcp__Roblox_Studio__script_read'),'Studio MCP · script_read');
    assert.equal(mcpDisplayName('other_tool'),'');

    const claude=agentCommand('claude-sonnet-4-5','https://api.anthropic.com','sk-test',null,'ask',config);
    const ci=claude.args.indexOf('--mcp-config');
    assert.ok(ci>0);
    assert.ok(claude.args.includes('--strict-mcp-config'));
    const parsedClaude=JSON.parse(claude.args[ci+1]);
    if (process.platform === 'win32') { assert.match(parsedClaude.mcpServers.Roblox_Studio.command, /cmd\.exe$/i); }
    else assert.equal(parsedClaude.mcpServers.Roblox_Studio.command,fake);

    const codex=codexAgentCommand('gpt-5.4','https://api.openai.com/v1','sk-test',null,'workspace-write','ask',config);
    if (process.platform === 'win32') {
      const cmdArg=codex.args.find(a=>a.startsWith('mcp_servers.Roblox_Studio.command='));
      assert.ok(cmdArg && /cmd\.exe"/i.test(cmdArg));
      assert.ok(codex.args.some(a=>a.startsWith('mcp_servers.Roblox_Studio.args=')));
    } else {
      assert.ok(codex.args.includes('mcp_servers.Roblox_Studio.command='+JSON.stringify(fake)));
      assert.ok(!codex.args.some(a=>a.includes('mcp_servers.Roblox_Studio.args=')));
    }

    const agy=agyAgentCommand('gemini-2.5-flash','https://generativelanguage.googleapis.com','sk-test',null,'execute','ask');
    const agySettings=JSON.parse(agy.args[agy.args.indexOf('--settings')+1]);
    assert.equal(agySettings.mcpServers,undefined);
    assert.equal(agySettings.modelProvider,'gemini');

    const ws=os.tmpdir();
    const roRead=decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__script_read',toolInput:{},workspace:ws,permission:'read-only'});
    assert.equal(roRead.decision,'allow');
    assert.equal(roRead.title,'Studio MCP · script_read');
    const roEdit=decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__multi_edit',toolInput:{},workspace:ws,permission:'read-only'});
    assert.equal(roEdit.decision,'deny');
    const askRead=decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__script_read',toolInput:{},workspace:ws,permission:'ask'});
    assert.equal(askRead.decision,'ask');
    assert.equal(askRead.reason,'Studio MCP tool approval');
    const autoRead=decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__script_read',toolInput:{},workspace:ws,permission:'auto-edit'});
    assert.equal(autoRead.decision,'ask');
    const autoEdit=decidePermission({provider:'codex',toolName:'Roblox_Studio__multi_edit',toolInput:{},workspace:ws,permission:'auto-edit'});
    assert.equal(autoEdit.decision,'ask');
    assert.equal(autoEdit.title,'Studio MCP · multi_edit');
  }finally{
    if(previous===undefined)delete process.env.LUCI_STUDIO_MCP;else process.env.LUCI_STUDIO_MCP=previous;
    fs.rmSync(dir,{recursive:true,force:true});
  }
});

test('restoreCheckpointFiles restores only selected files and marks partial and full restore states',()=>{
  const previous=process.env.LUCI_CHECKPOINT_DIR;
  const store=fs.mkdtempSync(path.join(os.tmpdir(),'luci-ck-restore-'));
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-ck-restore-ws-'));
  process.env.LUCI_CHECKPOINT_DIR=store;
  try{
    fs.writeFileSync(path.join(workspace,'a.txt'),'a-old\n');
    fs.writeFileSync(path.join(workspace,'b.txt'),'b-old\n');
    fs.writeFileSync(path.join(workspace,'c.txt'),'c-old\n');
    const ctx=startCheckpoint({threadId:'thread-restore',workspace,provider:'claude'});
    fs.writeFileSync(path.join(workspace,'a.txt'),'a-new\n');
    fs.writeFileSync(path.join(workspace,'b.txt'),'b-new\n');
    fs.rmSync(path.join(workspace,'c.txt'));
    fs.writeFileSync(path.join(workspace,'new.txt'),'added\n');
    const record=finalizeCheckpoint(ctx);
    assert.ok(record);
    assert.equal(record.filesChanged,4);

    const partial=restoreCheckpointFiles('thread-restore',record.id,['a.txt']);
    assert.equal(partial.rolledBackAt,null);
    assert.ok(partial.partialRestoredAt);
    const byPath=Object.fromEntries(partial.files.map(f=>[f.path,f]));
    assert.ok(byPath['a.txt'].restoredAt);
    assert.equal(byPath['b.txt'].restoredAt,undefined);
    assert.equal(fs.readFileSync(path.join(workspace,'a.txt'),'utf8'),'a-old\n');
    assert.equal(fs.readFileSync(path.join(workspace,'b.txt'),'utf8'),'b-new\n');
    assert.equal(fs.existsSync(path.join(workspace,'c.txt')),false);
    assert.equal(fs.readFileSync(path.join(workspace,'new.txt'),'utf8'),'added\n');
    assert.equal(listCheckpoints('thread-restore')[0].partialRestoredAt,partial.partialRestoredAt);

    const more=restoreCheckpointFiles('thread-restore',record.id,['new.txt','b.txt']);
    assert.equal(more.rolledBackAt,null);
    assert.equal(fs.existsSync(path.join(workspace,'new.txt')),false);
    assert.equal(fs.readFileSync(path.join(workspace,'b.txt'),'utf8'),'b-old\n');

    const full=restoreCheckpointFiles('thread-restore',record.id,['c.txt']);
    assert.ok(full.rolledBackAt);
    assert.equal(full.partialRestoredAt,null);
    assert.equal(fs.readFileSync(path.join(workspace,'c.txt'),'utf8'),'c-old\n');
    assert.ok(full.files.every(f=>f.restoredAt==full.rolledBackAt||f.restoredAt));
    assert.throws(()=>restoreCheckpointFiles('thread-restore',record.id,['missing.txt']),/File not in checkpoint/);
    assert.throws(()=>restoreCheckpointFiles('thread-restore',record.id,['../escape.txt']),/Invalid checkpoint path/);
    assert.throws(()=>restoreCheckpointFiles('thread-restore',record.id,[]),/Invalid files list/);
    assert.throws(()=>restoreCheckpointFiles('other-thread',record.id,['a.txt']),/Checkpoint not found/);
  }finally{
    if(previous===undefined)delete process.env.LUCI_CHECKPOINT_DIR;else process.env.LUCI_CHECKPOINT_DIR=previous;
    fs.rmSync(store,{recursive:true,force:true});
    fs.rmSync(workspace,{recursive:true,force:true});
  }
});

test('remembered Studio MCP tools auto-approve matching tool calls with remembered audit entries',()=>{
  const ws=os.tmpdir();
  assert.deepEqual(validateRememberedList(undefined),[]);
  assert.deepEqual(validateRememberedList(['mcp__Roblox_Studio__script_read','mcp__Roblox_Studio__script_read']),['mcp__Roblox_Studio__script_read']);
  assert.throws(()=>validateRememberedList(Array(51).fill('script_read')),/remembered tools list/);
  assert.throws(()=>validateRememberedList(['bad tool!']),/Invalid tool name/);
  assert.equal(toolRemembered('mcp__Roblox_Studio__script_read',['mcp__Roblox_Studio__script_read']),true);
  assert.equal(toolRemembered('mcp__Roblox_Studio__script_read',new Set(['mcp__Roblox_Studio__script_read'])),true);
  assert.equal(toolRemembered('mcp__Roblox_Studio__multi_edit',['mcp__Roblox_Studio__script_read']),false);

  const remembered=['mcp__Roblox_Studio__script_read','mcp__Roblox_Studio__multi_edit'];
  const askRead=decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__script_read',toolInput:{},workspace:ws,permission:'ask',remembered});
  assert.equal(askRead.decision,'allow');
  assert.equal(askRead.remembered,true);
  assert.equal(askRead.reason,'Studio MCP tool allowed for this thread');
  const autoEdit=decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__multi_edit',toolInput:{},workspace:ws,permission:'auto-edit',remembered:new Set(remembered)});
  assert.equal(autoEdit.decision,'allow');
  assert.equal(autoEdit.remembered,true);
  assert.equal(decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__search_game_tree',toolInput:{},workspace:ws,permission:'ask',remembered}).decision,'ask');
  assert.equal(decidePermission({provider:'claude',toolName:'Bash',toolInput:{command:'dir'},workspace:ws,permission:'ask',remembered}).decision,'ask');
  const readOnlyEdit=decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__multi_edit',toolInput:{},workspace:ws,permission:'read-only',remembered});
  assert.equal(readOnlyEdit.decision,'deny');
  const readOnlyRead=decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__script_read',toolInput:{},workspace:ws,permission:'read-only',remembered});
  assert.equal(readOnlyRead.decision,'allow');
  assert.equal(decidePermission({provider:'claude',toolName:'mcp__Roblox_Studio__new_tool',toolInput:{},workspace:ws,permission:'ask',remembered:['mcp__Roblox_Studio__new_tool']}).decision,'allow');

  const events=[];
  emitAudit({provider:'claude',permission:'ask',emit:e=>events.push(e)},{tool:'mcp__Roblox_Studio__script_read',title:'Studio MCP · script_read',kind:'mcp-read',decision:'allow',reason:'Studio MCP tool allowed for this thread',remembered:true,by:'remembered'});
  assert.equal(events.length,1);
  assert.equal(events[0].type,'audit');
  assert.equal(events[0].remembered,true);
  assert.equal(events[0].by,'remembered');
});

test('validateAgent accepts skills, mcp and recap flags with validation',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-agent-flags-'));
  try{
    const base={provider:'claude',endpoint:'https://api.anthropic.com',model:'claude-sonnet-4-5',apiKey:'sk-test',prompt:'Hi',workspace};
    const ok=validateAgent({...base,skills:['roblox-ui','roblox-luau'],mcp:false,recap:'earlier context'});
    assert.deepEqual(ok.skills,['roblox-ui','roblox-luau']);
    assert.equal(ok.mcp,false);
    assert.equal(ok.recap,'earlier context');
    assert.deepEqual(validateAgent(base).skills,[]);
    assert.deepEqual(validateAgent({...base,skills:['Roblox_UI','v2.skill']}).skills,['Roblox_UI','v2.skill']);
    assert.equal(validateAgent(base).mcp,true);
    assert.equal(validateAgent(base).recap,'');
    assert.deepEqual(validateAgent(base).files,[]);
    assert.deepEqual(validateAgent({...base,files:['src\\a.luau']}).files,['src/a.luau']);
    assert.deepEqual(validateAgent({...base,files:['src/a.luau','src/a.luau']}).files,['src/a.luau']);
    assert.throws(()=>validateAgent({...base,skills:'roblox-ui'}),/skills list/);
    assert.throws(()=>validateAgent({...base,skills:['../bad']}),/skill ID/);
    assert.throws(()=>validateAgent({...base,skills:Array(21).fill('roblox-ui')}),/skills list/);
    assert.throws(()=>validateAgent({...base,mcp:'yes'}),/MCP setting/);
    assert.throws(()=>validateAgent({...base,recap:'x'.repeat(20001)}),/Invalid recap/);
    assert.throws(()=>validateAgent({...base,files:['../escape.luau']}),/Invalid file path/);
    assert.throws(()=>validateAgent({...base,files:['/abs.luau']}),/Invalid file path/);
    assert.throws(()=>validateAgent({...base,files:Array(21).fill('a.luau')}),/files list/);
    assert.throws(()=>validateAgent({...base,files:'a.luau'}),/files list/);
    assert.deepEqual(validateAgent({...base,rememberedMcp:['mcp__Roblox_Studio__script_read']}).rememberedMcp,['mcp__Roblox_Studio__script_read']);
    assert.deepEqual(validateAgent(base).rememberedMcp,[]);
    assert.throws(()=>validateAgent({...base,rememberedMcp:['bad tool!']}),/Invalid tool name/);
    assert.throws(()=>validateAgent({...base,rememberedMcp:Array(51).fill('tool')}),/remembered tools list/);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace file list respects checkpoint ignores and mentions are read with caps and path checks',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-mentions-'));
  try{
    fs.mkdirSync(path.join(workspace,'src'));
    fs.mkdirSync(path.join(workspace,'node_modules'));
    fs.mkdirSync(path.join(workspace,'.git'));
    fs.writeFileSync(path.join(workspace,'src','a.luau'),'print("a")\n');
    fs.writeFileSync(path.join(workspace,'src','big.txt'),'x'.repeat(9000));
    fs.writeFileSync(path.join(workspace,'clip.txt'),'y'.repeat(7000));
    fs.writeFileSync(path.join(workspace,'img.bin'),Buffer.from([0,1,2,3]));
    fs.writeFileSync(path.join(workspace,'.DS_Store'),'junk');
    fs.writeFileSync(path.join(workspace,'node_modules','skip.js'),'skip');
    fs.writeFileSync(path.join(workspace,'.git','HEAD'),'ref');
    const listed=listWorkspacePaths(workspace);
    assert.deepEqual(listed.files,['clip.txt','img.bin','src/a.luau','src/big.txt']);
    assert.equal(listed.truncated,false);

    assert.deepEqual(validateMentionList(['src/a.luau','src/a.luau','src\\b.luau']),['src/a.luau','src/b.luau']);
    assert.throws(()=>validateMentionList(['../outside.txt']),/Invalid file path/);
    assert.throws(()=>validateMentionList(Array(21).fill('a.txt')),/files list/);

    const files=readMentionedFiles(workspace,['src/a.luau','src/big.txt','clip.txt','img.bin','missing.txt','../escape.txt']);
    const byPath=Object.fromEntries(files.map(f=>[f.path,f]));
    assert.equal(byPath['src/a.luau'].text,'print("a")\n');
    assert.equal(byPath['src/a.luau'].truncated,false);
    assert.equal(byPath['src/big.txt'].chars,8000);
    assert.equal(byPath['src/big.txt'].truncated,true);
    assert.equal(byPath['clip.txt'].chars,7000);
    assert.equal(byPath['img.bin'].binary,true);
    assert.match(formatMentionText([byPath['img.bin']]),/binary file, 4 bytes/);
    const textual=files.reduce((n,f)=>n+(f.text?f.text.length:0),0);
    assert.ok(textual<=16000);

    const ctx=buildAgentContext({workspace,skills:[],mcpEnabled:false,files:['src/a.luau','missing.txt','img.bin']});
    assert.equal(ctx.mentions.length,3);
    assert.match(ctx.preamble,/Mentioned workspace files/);
    assert.match(ctx.preamble,/print\("a"\)/);
    assert.match(ctx.preamble,/file not found/);
    assert.match(ctx.preamble,/binary file, 4 bytes/);
    assert.match(augmentAgentPrompt('Explain @src/a.luau',ctx),/\[User request\]\nExplain @src\/a\.luau/);

    const chatData={provider:'claude',endpoint:'https://api.anthropic.com',model:'claude-sonnet-4-5',apiKey:'sk-test',prompt:'Read it',workspace,files:['src/a.luau']};
    assert.equal(validate(chatData),'https://api.anthropic.com');
    assert.throws(()=>validate({...chatData,workspace:'relative'}),/workspace folder/);
    assert.throws(()=>validate({...chatData,files:['../escape.txt']}),/Invalid file path/);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace files panel reads files inside the workspace boundary with binary and size caps',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-wsf-'));
  try{
    fs.mkdirSync(path.join(workspace,'src'),{recursive:true});
    fs.mkdirSync(path.join(workspace,'node_modules'));
    fs.mkdirSync(path.join(workspace,'empty'));
    fs.writeFileSync(path.join(workspace,'src','a.luau'),'local x = 1\n');
    fs.writeFileSync(path.join(workspace,'big.txt'),'a'.repeat(70*1024));
    fs.writeFileSync(path.join(workspace,'bin.dat'),Buffer.from([0,1,2,3]));
    fs.writeFileSync(path.join(workspace,'node_modules','x.js'),'skip');
    const listed=listWorkspacePaths(workspace,true);
    assert.deepEqual(listed.files,['big.txt','bin.dat','src/a.luau']);
    assert.deepEqual(listed.dirs,['empty','src']);
    const byPath=Object.fromEntries(listed.details.map(d=>[d.path,d]));
    assert.equal(byPath['big.txt'].oversized,true);
    assert.equal(byPath['bin.dat'].binary,true);
    assert.equal(byPath['src/a.luau'].oversized,false);
    const text=readWorkspaceFile(workspace,'src/a.luau');
    assert.equal(text.text,'local x = 1\n');
    assert.equal(text.binary,false);
    assert.equal(text.oversized,false);
    const big=readWorkspaceFile(workspace,'big.txt');
    assert.equal(big.oversized,true);
    assert.equal(big.truncated,true);
    assert.equal(big.text.length,64*1024);
    const bin=readWorkspaceFile(workspace,'bin.dat');
    assert.equal(bin.binary,true);
    assert.equal(bin.text,'');
    assert.equal(bin.bytes,4);
    assert.throws(()=>readWorkspaceFile(workspace,'../outside.txt'),/Invalid file path/);
    assert.throws(()=>readWorkspaceFile(workspace,'missing.txt'),/File not found/);
    assert.throws(()=>readWorkspaceFile(workspace,'src'),/Not a file/);
    assert.throws(()=>readWorkspaceFile('relative','a.txt'),/absolute workspace/);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace content search returns line snippets and skips ignored, binary and oversized files',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-wssearch-'));
  try{
    fs.mkdirSync(path.join(workspace,'src'),{recursive:true});
    fs.mkdirSync(path.join(workspace,'node_modules'));
    fs.writeFileSync(path.join(workspace,'src','a.luau'),'local x = 1\nprint("needle here")\n');
    fs.writeFileSync(path.join(workspace,'README.md'),'NEEDLE at the top\nsecond line\n');
    fs.writeFileSync(path.join(workspace,'bin.dat'),Buffer.from([0,1,2,110,101,101,100,108,101]));
    fs.writeFileSync(path.join(workspace,'big.txt'),'needle\n'+'x'.repeat(70*1024));
    fs.writeFileSync(path.join(workspace,'node_modules','skip.js'),'needle\n');
    fs.writeFileSync(path.join(workspace,'.DS_Store'),'needle\n');
    const result=searchWorkspaceFiles(workspace,'NeEdLe');
    assert.deepEqual(result.matches.map(m=>[m.path,m.line]),[['README.md',1],['src/a.luau',2]]);
    assert.match(result.matches[0].text,/NEEDLE/);
    assert.match(result.matches[1].text,/needle here/);
    assert.equal(result.truncated,false);
    assert.deepEqual(searchWorkspaceFiles(workspace,''),{query:'',matches:[],truncated:false});
    assert.throws(()=>searchWorkspaceFiles('relative','needle'),/absolute workspace/);
    assert.throws(()=>searchWorkspaceFiles(workspace,'x'.repeat(201)),/too long/);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace file write saves UTF-8 text inside the workspace and rejects unsafe targets',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-wswrite-'));
  try{
    fs.mkdirSync(path.join(workspace,'src'),{recursive:true});
    fs.writeFileSync(path.join(workspace,'src','a.luau'),'local x = 1\n');
    fs.writeFileSync(path.join(workspace,'bin.dat'),Buffer.from([0,1,2,3]));
    fs.writeFileSync(path.join(workspace,'big.txt'),'x'.repeat(70*1024));
    const saved=writeWorkspaceFile(workspace,'src/a.luau','print("saved")\nreturn 1\n');
    assert.equal(saved.text,'print("saved")\nreturn 1\n');
    assert.equal(saved.bytes,Buffer.byteLength('print("saved")\nreturn 1\n'));
    assert.equal(fs.readFileSync(path.join(workspace,'src','a.luau'),'utf8'),'print("saved")\nreturn 1\n');
    assert.throws(()=>writeWorkspaceFile(workspace,'src/a.luau',123),/Invalid file text/);
    assert.throws(()=>writeWorkspaceFile(workspace,'src/a.luau','x'.repeat(64*1024+1)),/too large/);
    assert.throws(()=>writeWorkspaceFile(workspace,'bin.dat','text'),/Binary files cannot be edited/);
    assert.throws(()=>writeWorkspaceFile(workspace,'big.txt','small'),/too large to edit/);
    assert.throws(()=>writeWorkspaceFile(workspace,'missing/none.txt','x'),/File not found/);
    assert.throws(()=>writeWorkspaceFile(workspace,'../outside.txt','x'),/Invalid file path/);
    assert.throws(()=>writeWorkspaceFile(workspace,'src','x'),/Not a file/);
    assert.throws(()=>writeWorkspaceFile('relative','a.txt','x'),/absolute workspace/);
    assert.throws(()=>writeWorkspaceFile(path.join(workspace,'missing-folder'),'a.txt','x'),/Workspace folder not found/);
    assert.equal(fs.readFileSync(path.join(workspace,'src','a.luau'),'utf8'),'print("saved")\nreturn 1\n');
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace file delete removes files safely inside the workspace and rejects unsafe targets',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-wsdelete-'));
  try{
    fs.mkdirSync(path.join(workspace,'src'),{recursive:true});
    fs.writeFileSync(path.join(workspace,'src','a.luau'),'local x = 1\n');
    const deleted=deleteWorkspaceFile(workspace,'src/a.luau');
    assert.equal(deleted.ok,true);
    assert.equal(deleted.path,'src/a.luau');
    assert.equal(fs.existsSync(path.join(workspace,'src','a.luau')),false);
    assert.throws(()=>deleteWorkspaceFile(workspace,'src/a.luau'),/File not found/);
    assert.throws(()=>deleteWorkspaceFile(workspace,'src'),/Not a file/);
    assert.throws(()=>deleteWorkspaceFile(workspace,'../outside.txt'),/Invalid file path/);
    assert.throws(()=>deleteWorkspaceFile(workspace,'missing/file.txt'),/File not found/);
    assert.throws(()=>deleteWorkspaceFile(workspace,'src'),/Not a file/);
    assert.throws(()=>deleteWorkspaceFile('relative','a.txt'),/absolute workspace/);
    assert.throws(()=>deleteWorkspaceFile(path.join(workspace,'missing-folder'),'a.txt'),/Workspace folder not found/);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace file rename moves files safely inside the workspace and rejects conflicts',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-wsrename-'));
  try{
    fs.mkdirSync(path.join(workspace,'src'),{recursive:true});
    fs.mkdirSync(path.join(workspace,'other'));
    fs.writeFileSync(path.join(workspace,'src','a.luau'),'local x = 1\n');
    fs.writeFileSync(path.join(workspace,'src','b.luau'),'local y = 2\n');
    fs.writeFileSync(path.join(workspace,'outside.txt'),'keep\n');
    const renamed=renameWorkspaceFile(workspace,'src/a.luau','other/moved.luau');
    assert.equal(renamed.ok,true);
    assert.equal(renamed.from,'src/a.luau');
    assert.equal(renamed.path,'other/moved.luau');
    assert.equal(fs.existsSync(path.join(workspace,'src','a.luau')),false);
    assert.equal(fs.readFileSync(path.join(workspace,'other','moved.luau'),'utf8'),'local x = 1\n');
    assert.throws(()=>renameWorkspaceFile(workspace,'src/b.luau','other/moved.luau'),/already exists/);
    assert.equal(fs.existsSync(path.join(workspace,'src','b.luau')),true);
    assert.throws(()=>renameWorkspaceFile(workspace,'missing.luau','other/x.luau'),/File not found/);
    assert.throws(()=>renameWorkspaceFile(workspace,'src','other/src'),/Not a file/);
    assert.throws(()=>renameWorkspaceFile(workspace,'../outside.txt','other/outside.txt'),/Invalid file path/);
    assert.throws(()=>renameWorkspaceFile(workspace,'src/b.luau','../outside.txt'),/Invalid destination path/);
    assert.throws(()=>renameWorkspaceFile(workspace,'src/b.luau','missing/x.luau'),/Destination folder not found/);
    assert.throws(()=>renameWorkspaceFile('relative','a.txt','b.txt'),/absolute workspace/);
    assert.throws(()=>renameWorkspaceFile(path.join(workspace,'missing-folder'),'a.txt','b.txt'),/Workspace folder not found/);
    assert.equal(fs.readFileSync(path.join(workspace,'outside.txt'),'utf8'),'keep\n');
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace folder create makes folders with missing parents and rejects conflicts',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-wsfolder-'));
  try{
    fs.writeFileSync(path.join(workspace,'exists.txt'),'keep\n');
    const created=createWorkspaceFolder(workspace,'src/new/deep/');
    assert.equal(created.ok,true);
    assert.equal(created.path,'src/new/deep');
    assert.equal(fs.statSync(path.join(workspace,'src','new','deep')).isDirectory(),true);
    assert.throws(()=>createWorkspaceFolder(workspace,'src/new/deep'),/already exists/);
    assert.throws(()=>createWorkspaceFolder(workspace,'exists.txt'),/already exists/);
    assert.throws(()=>createWorkspaceFolder(workspace,'exists.txt/child'),/could not be created/);
    assert.throws(()=>createWorkspaceFolder(workspace,'../outside'),/Invalid folder path/);
    assert.throws(()=>createWorkspaceFolder(workspace,'/abs'),/Invalid folder path/);
    assert.throws(()=>createWorkspaceFolder('relative','a'),/absolute workspace/);
    assert.throws(()=>createWorkspaceFolder(path.join(workspace,'missing-folder'),'a'),/Workspace folder not found/);
    assert.equal(fs.existsSync(path.join(workspace,'exists.txt','child')),false);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace file duplicate copies files with missing parents and rejects conflicts',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-wsdup-'));
  try{
    fs.mkdirSync(path.join(workspace,'src'));
    fs.writeFileSync(path.join(workspace,'src','a.bin'),Buffer.from([0,1,2,3]));
    fs.writeFileSync(path.join(workspace,'exists.txt'),'keep\n');
    const copy=duplicateWorkspaceFile(workspace,'src/a.bin','copies/new/a copy.bin');
    assert.equal(copy.ok,true);
    assert.equal(copy.from,'src/a.bin');
    assert.equal(copy.path,'copies/new/a copy.bin');
    assert.deepEqual(fs.readFileSync(path.join(workspace,'copies','new','a copy.bin')),Buffer.from([0,1,2,3]));
    assert.deepEqual(fs.readFileSync(path.join(workspace,'src','a.bin')),Buffer.from([0,1,2,3]));
    assert.throws(()=>duplicateWorkspaceFile(workspace,'src/a.bin','copies/new/a copy.bin'),/Destination already exists/);
    assert.throws(()=>duplicateWorkspaceFile(workspace,'missing.bin','copies/x.bin'),/File not found/);
    assert.throws(()=>duplicateWorkspaceFile(workspace,'src','copies/src'),/Not a file/);
    assert.throws(()=>duplicateWorkspaceFile(workspace,'../outside.bin','a.bin'),/Invalid file path/);
    assert.throws(()=>duplicateWorkspaceFile(workspace,'src/a.bin','../outside.bin'),/Invalid destination path/);
    assert.throws(()=>duplicateWorkspaceFile(workspace,'src/a.bin','exists.txt/child.bin'),/Could not create parent folders/);
    assert.throws(()=>duplicateWorkspaceFile('relative','a.bin','b.bin'),/absolute workspace/);
    assert.throws(()=>duplicateWorkspaceFile(path.join(workspace,'missing-folder'),'a.bin','b.bin'),/Workspace folder not found/);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('workspace file create makes empty files with missing parent folders and rejects conflicts',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-wscreate-'));
  try{
    fs.mkdirSync(path.join(workspace,'src'));
    fs.writeFileSync(path.join(workspace,'exists.txt'),'keep\n');
    const created=createWorkspaceFile(workspace,'src/new/deep.luau');
    assert.equal(created.ok,true);
    assert.equal(created.path,'src/new/deep.luau');
    assert.equal(fs.readFileSync(path.join(workspace,'src','new','deep.luau'),'utf8'),'');
    assert.equal(fs.existsSync(path.join(workspace,'src','new')),true);
    assert.equal(fs.readFileSync(path.join(workspace,'exists.txt'),'utf8'),'keep\n');
    assert.throws(()=>createWorkspaceFile(workspace,'exists.txt'),/already exists/);
    assert.throws(()=>createWorkspaceFile(workspace,'src/new/deep.luau'),/already exists/);
    assert.throws(()=>createWorkspaceFile(workspace,'../outside.txt'),/Invalid file path/);
    assert.throws(()=>createWorkspaceFile(workspace,'/abs.txt'),/Invalid file path/);
    assert.throws(()=>createWorkspaceFile(workspace,'exists.txt/child.txt'),/Could not create parent folders/);
    assert.throws(()=>createWorkspaceFile('relative','a.txt'),/absolute workspace/);
    assert.throws(()=>createWorkspaceFile(path.join(workspace,'missing-folder'),'a.txt'),/Workspace folder not found/);
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('Studio MCP classification and remembered approvals stay scoped to Roblox_Studio',()=>{
  assert.equal(studioMcpToolBase('mcp__Roblox_Studio__script_read'),'script_read');
  assert.equal(studioMcpToolBase('mcp__Other__script_read'),'');
  assert.equal(studioMcpToolKind('mcp__Other__script_read'),null);
  const ws=os.tmpdir();
  const readOnly=decidePermission({provider:'claude',toolName:'mcp__Other__script_read',toolInput:{},workspace:ws,permission:'read-only'});
  assert.equal(readOnly.decision,'deny');
  const ask=decidePermission({provider:'claude',toolName:'mcp__Other__script_read',toolInput:{},workspace:ws,permission:'ask',remembered:['mcp__Roblox_Studio__script_read']});
  assert.equal(ask.decision,'ask');
  assert.equal(ask.remembered,undefined);
  assert.equal(decidePermission({provider:'claude',toolName:'mcp__Other__script_read',toolInput:{},workspace:ws,permission:'ask',remembered:['mcp__Other__script_read']}).decision,'ask');
});

test('permission checks read PascalCase paths and classify Antigravity tools correctly',()=>{
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'luci-pathcase-'));
  try{
    const inside=path.join(workspace,'a.luau');
    const outside=path.join(path.dirname(workspace),'escape.luau');
    const denied=decidePermission({provider:'antigravity',toolName:'write_to_file',toolInput:{TargetFile:outside,CodeContent:'x'},workspace,permission:'auto-edit'});
    assert.equal(denied.decision,'deny');
    assert.match(denied.reason,/Path outside workspace/);
    assert.equal(decidePermission({provider:'antigravity',toolName:'write_to_file',toolInput:{TargetFile:inside,CodeContent:'x'},workspace,permission:'auto-edit'}).decision,'allow');
    assert.equal(decidePermission({provider:'antigravity',toolName:'view_file',toolInput:{AbsolutePath:inside},workspace,permission:'read-only'}).decision,'allow');
    assert.equal(decidePermission({provider:'antigravity',toolName:'execute_command',toolInput:{CommandLine:'dir'},workspace,permission:'read-only'}).decision,'deny');
    assert.equal(decidePermission({provider:'antigravity',toolName:'execute_command',toolInput:{CommandLine:'dir'},workspace,permission:'ask'}).decision,'ask');
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
});

test('mcp-probe enforces the bridge token for snapshots when configured',()=>{
  const probe=require('../mcp-probe.cjs');
  const prevToken=process.env.LUCI_BRIDGE_TOKEN,prevStrict=process.env.LUCI_BRIDGE_TOKEN_STRICT;
  try{
    delete process.env.LUCI_BRIDGE_TOKEN;
    delete process.env.LUCI_BRIDGE_TOKEN_STRICT;
    assert.equal(probe.tokenOk({headers:{}}),true);
    process.env.LUCI_BRIDGE_TOKEN='secret-token';
    assert.equal(probe.tokenOk({headers:{}}),false);
    assert.equal(probe.tokenOk({headers:{'x-luci-token':'wrong'}}),false);
    assert.equal(probe.tokenOk({headers:{'x-luci-token':'secret-token'}}),true);
    delete process.env.LUCI_BRIDGE_TOKEN;
    process.env.LUCI_BRIDGE_TOKEN_STRICT='1';
    assert.equal(probe.tokenOk({headers:{}}),false);
  }finally{
    if(prevToken===undefined)delete process.env.LUCI_BRIDGE_TOKEN;else process.env.LUCI_BRIDGE_TOKEN=prevToken;
    if(prevStrict===undefined)delete process.env.LUCI_BRIDGE_TOKEN_STRICT;else process.env.LUCI_BRIDGE_TOKEN_STRICT=prevStrict;
  }
});
