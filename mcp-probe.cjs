'use strict';
// Standalone, read-only connectivity check for Roblox's official local MCP server.
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const assert=require('node:assert/strict');
const child=spawn(process.env.ComSpec,['/d','/c','"%LOCALAPPDATA%\\Roblox\\mcp.bat"'],{windowsVerbatimArguments:true,windowsHide:true,stdio:['pipe','pipe','inherit']});
const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
const pending=new Map();let nextId=0;
function send(msg){child.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n')}
function rpc(method,params){return new Promise((resolve,reject)=>{
 const id=++nextId;
 const timer=setTimeout(()=>{pending.delete(id);reject(Error('MCP timeout: '+method))},12000);
 pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result)});
 send({id,method,params});
})}
lines.on('line',line=>{let x;try{x=JSON.parse(line)}catch{return}if(x.method==='ping'){send({id:x.id,result:{}});return}pending.get(x.id)?.(x);pending.delete(x.id)});
function stopped(){for(const fn of pending.values())fn({error:{message:'Studio MCP stopped'}});pending.clear()}
child.stdin.on('error',stopped);child.on('exit',stopped);child.on('error',stopped);
async function read(name,args={}){
 assert(['list_roblox_studios','get_studio_state','search_game_tree'].includes(name));
 const r=await rpc('tools/call',{name,arguments:args});
 if(r.isError)throw Error('Tool failed: '+name);
 if(r.structuredContent)return r.structuredContent;
 const text=r.content.filter(c=>c.type==='text').map(c=>c.text).join('\n');
 try{return JSON.parse(text)}catch{return text}
}

// No caller-controlled tool names, paths, Luau, or arguments. Only expose numeric counts.
async function snapshot(){
 const data=await read('list_roblox_studios'),studios=data.studios??data;
 assert(Array.isArray(studios),'Unexpected list response');
 if(studios.length!==1)return {open:studios.length};
 const {id,name,placeId,mode}=studios[0];
 assert(typeof id==='string'&&id&&typeof name==='string'&&typeof mode==='string');
 const state=await read('get_studio_state',{studio_id:id});assert(state);
 const place={open:1,id,name:name.split(' (placeId:')[0].slice(0,80),placeId:Number(placeId)||0,mode};
 if(mode!=='Edit')return place;
 let tree=await read('search_game_tree',{studio_id:id,datamodel_type:'Edit',max_depth:1,head_limit:400});
 if(typeof tree==='string')tree=JSON.parse(tree.slice(tree.indexOf('['),tree.lastIndexOf(']')+1));
 const rows=tree.results??tree.instances??tree;assert(Array.isArray(rows));
 for(const service of ['Workspace','StarterGui','ServerScriptService','ReplicatedStorage']){
   const row=rows.find(r=>r.className===service);if(!row)continue;
   const count=row.unexploredChildCount??0;assert(Number.isSafeInteger(count)&&count>=0);place[service]=count;
 }
 return place;
}
async function main(){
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
   if(req.headers.host!=='127.0.0.1:49352'||!['http://tauri.localhost','https://tauri.localhost'].includes(origin)||req.method!=='GET'||req.url!=='/snapshot')return res.writeHead(403).end();
   res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
   try{current??=snapshot().finally(()=>{current=null});res.end(JSON.stringify(await current))}
   catch{res.writeHead(503).end('{}')}
 });
 const parent=process.ppid;
 const watch=setInterval(()=>{try{process.kill(parent,0)}catch{server.close()}},2000);
 try{await new Promise((resolve,reject)=>{
   server.once('error',reject);server.once('close',resolve);child.once('exit',()=>server.close());server.listen(49352,'127.0.0.1');
 })}finally{clearInterval(watch)}
}
main().catch(err=>{console.error(err.message);process.exitCode=1}).finally(()=>{child.stdin.end();setTimeout(()=>child.kill(),2000).unref()});
