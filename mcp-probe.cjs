'use strict';
// Standalone, read-only connectivity check for Roblox's official local MCP server.
// Requiring this module does not spawn anything; the Studio MCP child is only
// started by main() when the file is run directly (optionally with --serve).
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {timingSafeEqual}=require('node:crypto');
const path=require('node:path');
const assert=require('node:assert/strict');

let child=null;
const pending=new Map();let nextId=0;
function send(msg){child.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n')}
function rpc(method,params){return new Promise((resolve,reject)=>{
 const id=++nextId;
 const timer=setTimeout(()=>{pending.delete(id);reject(Error('MCP timeout: '+method))},12000);
 pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result)});
 try{send({id,method,params})}catch{pending.delete(id);clearTimeout(timer);reject(Error('Studio MCP stopped'))}
})}
function stopped(){for(const fn of pending.values())fn({error:{message:'Studio MCP stopped'}});pending.clear()}
function startChild(){
 const {ComSpec,LOCALAPPDATA}=process.env;
 if(!ComSpec)throw Error('ComSpec is not set; mcp-probe requires Windows (cmd.exe) to launch the Roblox Studio MCP.');
 if(!LOCALAPPDATA)throw Error('LOCALAPPDATA is not set; cannot locate %LOCALAPPDATA%\\Roblox\\mcp.bat.');
 const bat=path.join(LOCALAPPDATA,'Roblox','mcp.bat');
 child=spawn(ComSpec,['/d','/c','"'+bat+'"'],{windowsVerbatimArguments:true,windowsHide:true,stdio:['pipe','pipe','inherit']});
 const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
 lines.on('line',line=>{
  let x;try{x=JSON.parse(line)}catch{return}
  if(x.method){
   // Server-initiated request: answer ping, reject everything else so the
   // server never waits on us (sampling/elicitation are not supported).
   if(x.id!==undefined){
    if(x.method==='ping')send({id:x.id,result:{}});
    else send({id:x.id,error:{code:-32601,message:'Method not found: '+x.method}});
   }
   return;
  }
  pending.get(x.id)?.(x);pending.delete(x.id);
 });
 child.stdin.on('error',stopped);child.on('exit',stopped);child.on('error',stopped);
 return child;
}
async function read(name,args={}){
 assert(['list_roblox_studios','get_studio_state','search_game_tree'].includes(name));
 const r=await rpc('tools/call',{name,arguments:args});
 if(r.isError)throw Error('Tool failed: '+name);
 if(r.structuredContent)return r.structuredContent;
 const text=(r.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n');
 try{return JSON.parse(text)}catch{return text}
}
function parseTree(tree){
 if(typeof tree!=='string')return tree;
 const start=tree.indexOf('['),end=tree.lastIndexOf(']');
 if(start<0||end<=start)throw Error('Unexpected Studio tree response');
 try{return JSON.parse(tree.slice(start,end+1))}catch{throw Error('Unexpected Studio tree response')}
}

// No caller-controlled tool names, paths, Luau, or arguments. Only expose counts.
async function snapshotOnce(readFn=read){
 const data=await readFn('list_roblox_studios'),studios=data.studios??data;
 assert(Array.isArray(studios),'Unexpected list response');
 if(studios.length!==1)return {open:studios.length};
 const {id,name,placeId,mode}=studios[0];
 assert(typeof id==='string'&&id&&typeof name==='string'&&typeof mode==='string');
 const state=await readFn('get_studio_state',{studio_id:id});assert(state);
 // Keep placeId as a string: Number() loses precision on large place IDs.
 const place={open:1,id,name:name.split(' (placeId:')[0].slice(0,80),placeId:placeId==null?'':String(placeId),mode};
 if(mode!=='Edit')return place;
 const tree=parseTree(await readFn('search_game_tree',{studio_id:id,datamodel_type:'Edit',max_depth:1,head_limit:400}));
 const rows=tree.results??tree.instances??tree;assert(Array.isArray(rows));
 // Hitting the head limit means some services may be missing from the rows,
 // so the counts below can be incomplete; say so instead of implying exactness.
 if(rows.length>=400)place.countsIncomplete=true;
 for(const service of ['Workspace','StarterGui','ServerScriptService','ReplicatedStorage']){
   const row=rows.find(r=>r.className===service);if(!row)continue;
   const count=row.unexploredChildCount??0;assert(Number.isSafeInteger(count)&&count>=0);place[service]=count;
 }
 return place;
}
const SNAPSHOT_TIMEOUT_MS=20000;
function snapshot(readFn){
 let timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Studio snapshot timed out')),SNAPSHOT_TIMEOUT_MS)});
 return Promise.race([snapshotOnce(readFn),timeout]).finally(()=>clearTimeout(timer));
}
// Optional bridge token. The desktop UI's studioSnapshot() fetch does not send
// x-luci-token yet, so requiring it unconditionally would break the snapshot
// feature; the token is therefore only enforced when LUCI_BRIDGE_TOKEN_STRICT=1
// (with LUCI_BRIDGE_TOKEN set to the expected value). Fail closed in strict
// mode when no token is configured.
function tokenOk(req){
 if(process.env.LUCI_BRIDGE_TOKEN_STRICT!=='1')return true;
 const expected=process.env.LUCI_BRIDGE_TOKEN||'';
 const provided=req.headers['x-luci-token'];
 if(!expected||typeof provided!=='string')return false;
 const a=Buffer.from(provided),b=Buffer.from(expected);
 return a.length===b.length&&timingSafeEqual(a,b);
}
async function main(){
 startChild();
 const init=await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'LuciStudio-ReadOnly',version:'1.0'}});
 send({method:'notifications/initialized'});
 const {tools}=await rpc('tools/list',{});
 for(const name of ['list_roblox_studios','get_studio_state','search_game_tree'])assert(tools.some(t=>t.name===name));
 console.log('Protocol',init.protocolVersion,'MCP tools',tools.length);
 if(!process.argv.includes('--serve')){
   const data=await snapshot();assert(data.open>0,'No Studio instance');console.log('PASS',data);return;
 }
 const http=require('node:http');let current;
 const server=http.createServer(async(req,res)=>{
   const origin=req.headers.origin;
   if(req.headers.host!=='127.0.0.1:49352'||!['http://tauri.localhost','https://tauri.localhost'].includes(origin)||req.url!=='/snapshot')return res.writeHead(403).end();
   res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Cache-Control','no-store');
   if(req.method==='OPTIONS')return res.writeHead(204,{'Access-Control-Allow-Methods':'GET','Access-Control-Allow-Headers':'Content-Type, X-Luci-Token'}).end();
   if(req.method!=='GET'||!tokenOk(req))return res.writeHead(403).end();
   res.setHeader('Content-Type','application/json');
   try{current??=snapshot().finally(()=>{current=null});res.end(JSON.stringify(await current))}
   catch{res.writeHead(503).end('{}')}
 });
 const parent=process.ppid;
 const watch=setInterval(()=>{try{process.kill(parent,0)}catch{server.close()}},2000);
 try{await new Promise((resolve,reject)=>{
   server.once('error',reject);server.once('close',resolve);child.once('exit',()=>server.close());server.listen(49352,'127.0.0.1');
 })}finally{clearInterval(watch)}
}
if(require.main===module){
 main().catch(err=>{console.error(err.message);process.exitCode=1})
  .finally(()=>{if(child){try{child.stdin.end()}catch{} setTimeout(()=>child.kill(),2000).unref()}});
}
module.exports={snapshot,snapshotOnce,parseTree,tokenOk};
