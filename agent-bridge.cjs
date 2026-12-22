'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const port=49353,limit=512*1024,probeLimit=256*1024;
const envStr=v=>typeof v==='string'&&v?v:undefined;
const LOCALAPPDATA=envStr(process.env.LOCALAPPDATA),USERPROFILE=envStr(process.env.USERPROFILE),SystemRoot=envStr(process.env.SystemRoot);
const joinSafe=(base,...parts)=>base?path.join(base,...parts):undefined;
const codexDir=joinSafe(LOCALAPPDATA,'OpenAI','Codex','bin');
function executable(name,...dirs){
  const fromPath=(process.env.PATH||'').split(path.delimiter);
  return [...dirs,...fromPath].filter(d=>typeof d==='string'&&d&&path.isAbsolute(d)).map(d=>path.join(d,name)).find(f=>{try{return fs.statSync(f,{throwIfNoEntry:false})?.isFile()}catch{return false}});
}
function codexVersionDirs(){
  if(!codexDir)return[];
  try{
    return fs.readdirSync(codexDir,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>path.join(codexDir,d.name))
      .sort((a,b)=>{try{return fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs}catch{return 0}});
  }catch{return[]}
}
const bins={
  claude:executable('claude.exe',joinSafe(USERPROFILE,'.local','bin')),
  codex:executable('codex.exe',codexDir,...codexVersionDirs()),
  antigravity:executable('agy.exe',joinSafe(LOCALAPPDATA,'agy','bin'))
};
const providers=new Set(Object.keys(bins));
// Suffixes users commonly paste by mistake. The original CLIs append their own
// API paths, so the base URL must not already contain them:
//  - Claude Code (Anthropic-compatible) appends /v1/messages
//  - Codex (OpenAI Responses-compatible) appends /responses to a .../v1 base
//  - Antigravity (Gemini-compatible) appends /v1beta/...
const endpointSuffixes={
  claude:['/v1/messages','/messages','/v1'],
  codex:['/chat/completions','/responses'],
  antigravity:['/v1beta','/v1']
};
function normalizeEndpoint(provider,endpoint){
  if(!providers.has(provider))throw Error('Unknown CLI provider.');
  if(typeof endpoint!=='string'||!/^https?:\/\/[!-~]{1,1024}$/.test(endpoint)||/[?#@\\]/.test(endpoint)||!URL.canParse(endpoint))throw Error('Invalid base URL.');
  const url=new URL(endpoint);
  if(url.username||url.password)throw Error('Invalid base URL.');
  if(url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Use HTTPS or a loopback URL.');
  let pathname=url.pathname.replace(/\/+$/,'');
  let changed=true;
  while(changed){
    changed=false;
    for(const suffix of endpointSuffixes[provider]){
      if(pathname.toLowerCase().endsWith(suffix)){pathname=pathname.slice(0,-suffix.length).replace(/\/+$/,'');changed=true;break}
    }
  }
  url.pathname=pathname||'/';
  return url.href.replace(/\/+$/,'');
}
function validate(data,options={}){
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid request.');
  const {provider,model,endpoint,apiKey,prompt}=data;
  if(!providers.has(provider))throw Error('Unknown CLI provider.');
  if(options.requireInstalled&&!bins[provider])throw Error('CLI not installed.');
  if(!options.probe||model!==undefined){
    if(typeof model!=='string'||!/^\w[\w.:/@+-]{0,199}$/.test(model))throw Error('Invalid model ID.');
  }
  if(typeof apiKey!=='string'||!(/^[!-~]{1,4096}$/).test(apiKey))throw Error('Enter an API key.');
  if(!options.probe){
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>64000)throw Error('Invalid prompt length.');
  }
  return normalizeEndpoint(provider,endpoint);
}
function command(provider,model,base,key,dir){
  const env={SystemRoot,ComSpec:envStr(process.env.ComSpec),PATH:envStr(process.env.PATH),PATHEXT:envStr(process.env.PATHEXT),USERPROFILE:dir,HOME:dir,TEMP:dir,TMP:dir,APPDATA:dir,LOCALAPPDATA:dir,NO_COLOR:'1'};
  let args;
  if(provider==='claude'){
    Object.assign(env,{CLAUDE_CONFIG_DIR:dir,ANTHROPIC_API_KEY:key,ANTHROPIC_BASE_URL:base,CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'});
    args=['--print','--bare','--strict-mcp-config','--tools','','--disable-slash-commands','--no-session-persistence','--model',model,'--output-format','text'];
  }else if(provider==='codex'){
    Object.assign(env,{CODEX_HOME:dir,LUCI_KEY:key});
    const config={name:'LuciStudio',wire_api:'responses',base_url:base,env_key:'LUCI_KEY',request_max_retries:0,stream_max_retries:0};
    args=['exec','--ephemeral','--ignore-user-config','--ignore-rules','--skip-git-repo-check','--sandbox','read-only','--color','never','--disable','shell_tool','-c','model_provider="luci"',...Object.entries(config).flatMap(([k,v])=>['-c',`model_providers.luci.${k}=${JSON.stringify(v)}`]),'--model',model,'-'];
  }else{
    Object.assign(env,{GEMINI_API_KEY:key,GOOGLE_GEMINI_BASE_URL:base,AGY_CLI_HOME:dir});
    const settings={modelProvider:'gemini',customModelsConfig:{customModels:{luci:{modelName:'gemini-api://'+model,label:'LuciModel'}}}};model='LuciModel';
    const folder=path.join(dir,'.gemini','antigravity-cli');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'settings.json'),JSON.stringify(settings));
    args=['--no-server','--mode','plan','--disable-slash-commands','--settings',JSON.stringify(settings),'--model',model,'--input-format','stream-json','--output-format','stream-json','--print',''];
  }
  for(const k of Object.keys(env))if(env[k]===undefined)delete env[k];
  return {env,args};
}
function redact(text,key){
  let out=text.replaceAll(key,'[redacted]');
  const encoded=encodeURIComponent(key);
  if(encoded!==key)out=out.replaceAll(encoded,'[redacted]');
  return out;
}
function killTree(child){
  if(!child||child.exitCode!==null||child.signalCode)return;
  if(process.platform==='win32'&&child.pid){
    try{
      const killer=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
      killer.on('error',()=>{try{child.kill()}catch{}});
      killer.once('close',code=>{if(code!==0){try{child.kill()}catch{}}});
      return;
    }catch{/* fall through to child.kill */}
  }
  try{child.kill()}catch{}
}
let active;
async function chat(data,signal){
  if(signal?.aborted)throw Error('CLI stopped.');
  const base=validate(data,{requireInstalled:true}),{provider,model,apiKey,prompt}=data;
  if(signal?.aborted)throw Error('CLI stopped.');
  if(active)throw Error('Another CLI turn is running.');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'luci-cli-'));
  try{
    const {env,args}=command(provider,model,base,apiKey,dir);
    if(signal?.aborted)throw Error('CLI stopped.');
    return await new Promise((resolve,reject)=>{
      const child=active=spawn(bins[provider],args,{env,cwd:dir,windowsHide:true,stdio:'pipe'});
      let out='',err='',failure='',settled=false,forceTimer,timer;
      const finish=(fn,value)=>{
        if(settled)return;settled=true;
        clearTimeout(timer);clearTimeout(forceTimer);
        signal?.removeEventListener('abort',cancel);
        fn(value);
      };
      const stopWith=message=>{
        if(failure||settled)return;failure=message;
        killTree(child);
        // Guarantee settlement even if 'close' never arrives (e.g. a grandchild
        // keeps the pipes open after the tree kill).
        forceTimer=setTimeout(()=>finish(reject,Error(failure)),5000);
      };
      const cancel=()=>stopWith('CLI stopped.');
      signal?.addEventListener('abort',cancel,{once:true});
      if(signal?.aborted)cancel();
      timer=setTimeout(()=>stopWith('CLI timed out.'),175000);
      for(const stream of [child.stdout,child.stderr])stream.setEncoding('utf8').on('data',chunk=>{
        if(stream===child.stdout)out+=chunk;else err+=chunk;
        if(out.length+err.length>limit)stopWith('CLI output too large.');
      });
      child.on('error',()=>stopWith('Could not launch CLI.'));
      child.stdin.on('error',()=>{});
      try{child.stdin.end(provider==='antigravity'?JSON.stringify({event:'user',message:{content:prompt}})+'\n':prompt)}catch{}
      child.once('close',code=>{
        if(failure)return finish(reject,Error(failure));
        if(code!==0||!out.trim()){
          const status=(err+' '+out).match(/\b(400|401|403|404|408|413|429|5\d\d)\b/)?.[1];
          return finish(reject,Error(`CLI exit ${code}${status?' • HTTP '+status:''}. Check endpoint, model and key.`));
        }
        if(provider==='antigravity'){
          try{out=out.trim().split('\n').map(line=>JSON.parse(line)).find(e=>e.event==='result')?.result?.response}catch{out=null}
          if(typeof out!=='string'||!out.trim())return finish(reject,Error('Antigravity returned no text.'));
        }
        finish(resolve,redact(out.trim(),apiKey));
      });
    });
  }finally{active=null;fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100})}
}
async function probe(data,signal){
  const base=validate(data,{probe:true}),{provider,apiKey}=data;
  const targets={
    claude:{url:base+'/v1/models',headers:{'x-api-key':apiKey,'anthropic-version':'2023-06-01'}},
    codex:{url:base+'/models',headers:{Authorization:'Bearer '+apiKey}},
    antigravity:{url:base+'/v1beta/models',headers:{'x-goog-api-key':apiKey}}
  };
  const {url,headers}=targets[provider];
  const timeout=AbortSignal.timeout(8000);
  let res;
  try{
    res=await fetch(url,{method:'GET',redirect:'error',headers:{Accept:'application/json',...headers},signal:signal?AbortSignal.any([signal,timeout]):timeout});
  }catch{
    return {ok:false,status:0,models:null,error:'Endpoint probe failed. Check base URL and key.'};
  }
  let models=null;
  try{
    const chunks=[];let size=0,tooLarge=false;
    if(res.body){
      const reader=res.body.getReader();
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.length;
        if(size>probeLimit){tooLarge=true;await reader.cancel().catch(()=>{});break}
        chunks.push(value);
      }
    }
    if(!tooLarge){
      const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const list=Array.isArray(parsed)?parsed:Array.isArray(parsed?.data)?parsed.data:Array.isArray(parsed?.models)?parsed.models:null;
      if(list)models=list.length;
    }
  }catch{/* status alone is still a useful probe result; never echo the body */}
  return {ok:res.ok,status:res.status,models};
}
const rateWindows=new Map();
function rateLimited(route,address){
  const now=Date.now(),key=route+' '+(address||'unknown');
  const hits=(rateWindows.get(key)||[]).filter(t=>now-t<60000);
  hits.push(now);rateWindows.set(key,hits);
  if(rateWindows.size>1000)for(const [k,v] of rateWindows)if(!v.some(t=>now-t<60000))rateWindows.delete(k);
  return hits.length>30;
}
function tokenOk(req){
  const expected=envStr(process.env.LUCI_BRIDGE_TOKEN);
  if(!expected)return true;
  const given=req.headers['x-luci-token'];
  if(typeof given!=='string'||!given)return false;
  const digest=v=>crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(digest(given),digest(expected));
}
function send(res,status,value){
  if(res.destroyed||res.writableEnded||res.headersSent)return false;
  try{res.writeHead(status);res.end(value===undefined?undefined:JSON.stringify(value));return true}catch{return false}
}
async function request(req,res){
  const origin=req.headers.origin;
  if(!['http://tauri.localhost','https://tauri.localhost'].includes(origin)||req.headers.host!==`127.0.0.1:${port}`)return send(res,403);
  res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Cache-Control','no-store');
  if(req.method==='OPTIONS'&&['/chat','/probe'].includes(req.url)){
    if(res.destroyed||res.writableEnded)return;
    return res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type, X-Luci-Token'}).end();
  }
  res.setHeader('Content-Type','application/json');
  if(req.method==='GET'&&req.url==='/health')return send(res,200,Object.fromEntries(Object.entries(bins).map(([k,v])=>[k,!!v])));
  const contentType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
  if(req.method!=='POST'||!['/chat','/probe'].includes(req.url)||contentType!=='application/json')return send(res,404,{error:'Not found.'});
  if(!tokenOk(req))return send(res,403,{error:'Bridge token required.'});
  if(rateLimited(req.url,req.socket?.remoteAddress))return send(res,429,{error:'Too many requests. Wait a minute.'});
  const stop=new AbortController();res.on('close',()=>stop.abort());
  try{
    const body=[];let size=0;
    for await(const chunk of req){
      if((size+=chunk.length)>limit){
        if(!res.destroyed&&!res.writableEnded&&!res.headersSent){
          res.writeHead(413);res.end(JSON.stringify({error:'Request too large.'}),()=>req.destroy());
        }else req.destroy();
        return;
      }
      body.push(chunk);
    }
    const data=JSON.parse(Buffer.concat(body).toString());
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid request.');
    if(req.url==='/probe'){
      const result=await probe(data,stop.signal);
      return send(res,result.status===0?502:200,result);
    }
    send(res,200,{answer:await chat(data,stop.signal)});
  }catch(e){
    send(res,400,{error:e instanceof SyntaxError||e.code?'Invalid request or runtime error.':e.message});
  }
}
if(require.main===module&&process.argv.includes('--check')){
  const assert=require('node:assert/strict');
  const examples={
    claude:['http://localhost:20128/v1','http://localhost:20128'],
    codex:['http://localhost:20128/v1','http://localhost:20128/v1'],
    antigravity:['http://localhost:20128/v1beta','http://localhost:20128']
  };
  for(const provider of Object.keys(bins)){
    const [endpoint,normalized]=examples[provider];
    const data={provider,endpoint,model:'Universal',apiKey:'test-only',prompt:'Hello'};
    assert.equal(validate(data),normalized);
    assert.equal(validate({provider,endpoint,apiKey:'test-only'},{probe:true}),normalized);
    for(const change of [{endpoint:'http://example.com'},{endpoint:'https://example.com?key=abc'},{apiKey:''},{model:'--help'}])assert.throws(()=>validate({...data,...change}));
    console.log('PASS',provider,'validation checks; CLI',bins[provider]?'installed':'missing');
  }
}else if(require.main===module){
  const server=http.createServer(request).listen(port,'127.0.0.1');
  const parent=process.ppid;
  setInterval(()=>{try{process.kill(parent,0)}catch{if(active)killTree(active);server.close();server.closeAllConnections()}},1500).unref();
}else module.exports={chat,probe,validate,normalizeEndpoint,bins,request};
