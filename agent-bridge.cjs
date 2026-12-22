'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const port=49353,limit=512*1024;
const {LOCALAPPDATA,USERPROFILE,SystemRoot}=process.env;
const codexDir=path.join(LOCALAPPDATA,'OpenAI','Codex','bin');
function executable(name,...dirs){
  return [...dirs,...process.env.PATH.split(';')].filter(d=>path.isAbsolute(d)).map(d=>path.join(d,name)).find(f=>fs.statSync(f,{throwIfNoEntry:false})?.isFile());
}
const bins={
  claude:executable('claude.exe',path.join(USERPROFILE,'.local','bin')),
  codex:executable('codex.exe',codexDir,...(fs.existsSync(codexDir)?fs.readdirSync(codexDir,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>path.join(codexDir,d.name)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs):[])),
  antigravity:executable('agy.exe',path.join(LOCALAPPDATA,'agy','bin'))
};
function validate({provider,model,endpoint,apiKey,prompt}){
  if(!Object.hasOwn(bins,provider)||!bins[provider])throw Error('CLI not installed.');
  if(typeof model!=='string'||!/^\w[\w.:/@+-]{0,199}$/.test(model))throw Error('Invalid model ID.');
  if(typeof apiKey!=='string'||!(/^[!-~]{1,4096}$/).test(apiKey))throw Error('Enter an API key.');
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>64000)throw Error('Invalid prompt length.');
  if(typeof endpoint!=='string'||!/^https?:\/\/[!-~]{1,1024}$/.test(endpoint)||/[?#@\\]/.test(endpoint)||!URL.canParse(endpoint))throw Error('Invalid base URL.');
  const url=new URL(endpoint);
  if(url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Use HTTPS or a loopback URL.');
  return url.href.replace(/\/+$/,'');
}
function command(provider,model,base,key,dir){
  const env={SystemRoot,ComSpec:process.env.ComSpec,PATH:process.env.PATH,PATHEXT:process.env.PATHEXT,USERPROFILE:dir,HOME:dir,TEMP:dir,TMP:dir,APPDATA:dir,LOCALAPPDATA:dir,NO_COLOR:'1'};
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
  return {env,args};
}
let active;
async function chat(data,signal){
  const base=validate(data),{provider,model,apiKey,prompt}=data;
  if(active)throw Error('Another CLI turn is running.');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'luci-cli-'));
  try{
    const {env,args}=command(provider,model,base,apiKey,dir);
    return await new Promise((resolve,reject)=>{
      const child=active=spawn(bins[provider],args,{env,cwd:dir,windowsHide:true,stdio:'pipe'});
      let out='',err='',failure='';
      const cancel=()=>{failure='CLI stopped.';child.kill()};
      signal.addEventListener('abort',cancel,{once:true});
      const timer=setTimeout(()=>{failure='CLI timed out.';child.kill()},175000);
      for(const stream of [child.stdout,child.stderr])stream.setEncoding('utf8').on('data',chunk=>{
        if(stream===child.stdout)out+=chunk;else err+=chunk;
        if(out.length+err.length>limit){failure='CLI output too large.';child.kill()}
      });
      child.on('error',()=>{failure='Could not launch CLI.'});
      child.stdin.on('error',()=>{});child.stdin.end(provider==='antigravity'?JSON.stringify({event:'user',message:{content:prompt}})+'\n':prompt);
      child.once('close',code=>{
        clearTimeout(timer);signal.removeEventListener('abort',cancel);
        if(failure)return reject(Error(failure));
        if(code!==0||!out.trim()){
          const status=(err+' '+out).match(/\b(400|401|403|404|408|413|429|5\d\d)\b/)?.[1];
          return reject(Error(`CLI exit ${code}${status?' • HTTP '+status:''}. Check endpoint, model and key.`));
        }
        if(provider==='antigravity'){
          try{out=out.trim().split('\n').map(line=>JSON.parse(line)).find(e=>e.event==='result')?.result?.response}catch{out=null}
          if(typeof out!=='string'||!out.trim())return reject(Error('Antigravity returned no text.'));
        }
        resolve(out.trim().replaceAll(apiKey,'[redacted]'));
      });
    });
  }finally{active=null;fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100})}
}
async function request(req,res){
  const origin=req.headers.origin;
  if(!['http://tauri.localhost','https://tauri.localhost'].includes(origin)||req.headers.host!==`127.0.0.1:${port}`)return res.writeHead(403).end();
  res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Cache-Control','no-store');
  if(req.method==='OPTIONS'&&req.url==='/chat')return res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'}).end();
  res.setHeader('Content-Type','application/json');
  if(req.method==='GET'&&req.url==='/health')return res.end(JSON.stringify(Object.fromEntries(Object.entries(bins).map(([k,v])=>[k,!!v]))));
  if(req.method!=='POST'||req.url!=='/chat'||req.headers['content-type']!=='application/json')return res.writeHead(404).end();
  const stop=new AbortController();res.on('close',()=>stop.abort());
  try{
    const body=[];let size=0;
    for await(const chunk of req){if((size+=chunk.length)>limit)return res.writeHead(413).end();body.push(chunk)}
    const data=JSON.parse(Buffer.concat(body).toString());
    if(!data||typeof data!=='object')throw Error('Invalid request.');
    res.end(JSON.stringify({answer:await chat(data,stop.signal)}));
  }catch(e){res.writeHead(400).end(JSON.stringify({error:e instanceof SyntaxError||e.code?'Invalid request or runtime error.':e.message}))}
}
if(require.main===module&&process.argv.includes('--check')){
  const assert=require('node:assert/strict');
  for(const provider of Object.keys(bins)){
    const data={provider,endpoint:'http://localhost:20128/v1',model:'Universal',apiKey:'test-only',prompt:'Hello'};
    assert.equal(validate(data),data.endpoint);
    for(const change of [{endpoint:'http://example.com'},{endpoint:'https://example.com?key=abc'},{apiKey:''},{model:'--help'}])assert.throws(()=>validate({...data,...change}));
    console.log('PASS',provider,'installed, validation checks');
  }
}else if(require.main===module){
  const server=http.createServer(request).listen(port,'127.0.0.1');
  const parent=process.ppid;
  setInterval(()=>{try{process.kill(parent,0)}catch{active?.kill();server.close();server.closeAllConnections()}},1500).unref();
}else module.exports={chat,validate,bins,request};
