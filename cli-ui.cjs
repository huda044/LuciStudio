'use strict';
module.exports=function({replace,range}){
  range('Use your Claude, ChatGPT or Google sign-in through its CLI agent,','{id:`api`,t:`API key (LuciStudio Agent)`', 'Choose a CLI for text chat with your own endpoint. Keys stay in this session.`,stack:!0,children:(0,$.jsx)(`div`,{className:`radio-list`,children:[{id:`claude`,t:`Claude Code`,s:`Anthropic Messages`},{id:`codex`,t:`Codex`,s:`OpenAI Responses`},{id:`antigravity`,t:`Antigravity`,s:`Gemini API`},');
  replace('function ED(){',`const cliTypes={
   claude:['Claude','https://api.anthropic.com','claude-sonnet-4-5','Anthropic • /v1/messages'],
   codex:['Codex','https://api.openai.com/v1','gpt-5.4','OpenAI • /responses'],
   antigravity:['Antigravity','https://generativelanguage.googleapis.com','gemini-2.5-flash','Gemini • /v1beta/models/{model}:streamGenerateContent']
  };
  const cliUrl='http://127.0.0.1:49353/',cliSession=new Map();
  function cliConfig(id){
    if(cliSession.has(id))return cliSession.get(id);
    const [,endpoint,model]=cliTypes[id];let saved;
    try{saved=JSON.parse(localStorage.getItem('lu.cli.profile.'+id))}catch{}
    return {endpoint:saved?.endpoint||endpoint,model:saved?.model||model,apiKey:'',share:false};
  }
  async function cliRequest(payload,signal){
    const r=await fetch(cliUrl+(payload?'chat':'health'),{credentials:'omit',redirect:'error',cache:'no-store',signal,...payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{}});
    const d=await r.json();if(!r.ok)throw Error(d.error||'CLI unavailable.');return d;
  }
  function CliProfile({id,notify}){
    const h=L.createElement,[form,set]=L.useState(()=>cliConfig(id)),[health,status]=L.useState('Checking CLI…');
    L.useEffect(()=>{cliRequest(null,AbortSignal.timeout(3000)).then(d=>status(d[id]?'CLI installed':'CLI missing')).catch(()=>status('Run LuciStudio AI.cmd'))},[id]);
    const input=(name,label)=>h('label',{className:'span'},h('span',null,label),h('input',{className:'input mono',type:name==='apiKey'?'password':'text',autoComplete:'off',spellCheck:false,'aria-label':label,value:form[name],onChange:ev=>set({...form,[name]:ev.target.value,...name==='endpoint'?{apiKey:''}:{}})}));
    const save=()=>{
      const endpoint=form.endpoint.trim().replace(/\\/+$/,''),model=form.model.trim(),apiKey=form.apiKey.trim();
      let url;try{url=new URL(endpoint)}catch{}
      if(!url||!/^https?:\\/\\/[!-~]{1,1024}$/.test(endpoint)||/[?#@\\\\]/.test(endpoint)||url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))return notify('Use an HTTPS or loopback base URL without credentials or query.','err');
      if(!/^\\w[\\w.:/@+-]{0,199}$/.test(model)||!(/^[!-~]{1,4096}$/).test(apiKey))return notify('Enter a model ID and API key.','err');
      try{localStorage.setItem('lu.cli.profile.'+id,JSON.stringify({endpoint,model}))}catch{return notify('Cannot save CLI settings.','err')}
      cliSession.set(id,{endpoint,model,apiKey,share:form.share,token:crypto.randomUUID()});notify('CLI ready. Use Ask '+cliTypes[id][0]+' in the composer.','ok');
    };
    return h(WC,{k:cliTypes[id][0]+' CLI · '+health,d:cliTypes[id][3]+' · Base URL only. Set URL before key. No workspace or Studio edits.',stack:true},
      h('div',{className:'acct-add'},h('div',{className:'edit-grid'},input('endpoint','CLI base URL'),input('model','CLI model ID'),input('apiKey','CLI API key (session only)'),
      h('label',{className:'span row'},h('input',{type:'checkbox',checked:form.share,onChange:ev=>set({...form,share:ev.target.checked})}),' Include Studio name, ID and counts with CLI prompts')),
      h('div',{className:'row'},h('button',{className:'btn primary sm',onClick:save},'Apply CLI'),h('button',{className:'btn sm',onClick:()=>{cliSession.delete(id);set({...form,apiKey:'',share:false});notify('CLI key cleared.','ok')}},'Clear CLI key'))));
  }
  function ED(){
   const cliHistory=L.useRef(new Map());`);
  replace('(0,$.jsx)(BC,{settings:e,set:e=>p(`subagents`,e),openSetup:()=>u(`setup`)})','cliTypes[e.agent]?(0,$.jsx)(CliProfile,{id:e.agent,notify:o},e.agent):(0,$.jsx)(BC,{settings:e,set:e=>p(`subagents`,e),openSetup:()=>u(`setup`)})');
  replace('(0,$.jsx)(WC,{k:`Apply`,d:`Backend and folder changes take effect on restart.`','!cliTypes[e.agent]&&(0,$.jsx)(WC,{k:`Apply`,d:`Backend and folder changes take effect on restart.`');
  replace('const askLocal=async()=>{',`const showCLI=()=>{zt('agent');Lt(true)};
  const askCLI=async()=>{
    const provider=e.agent,cfg=cliSession.get(provider),name=cliTypes[provider]?.[0];
    if(!cfg||!name)return showCLI();
    const id=z,text=ax.get().trim();if(job.current||!id||!text||!we.current[id]||_e[id])return;
    if(yt.length||ot.length||ct.length)return Ut('CLI chat accepts text only. Remove skills and attachments first.','err');
    if(text.length>20000)return Ut('CLI limit: 20000 characters.','err');
    const stop=new AbortController();job.current={id,stop};ve(v=>({...v,[id]:true}));
    const timer=setTimeout(()=>stop.abort('timeout'),180000);let sent=false;
    try{
      const health=await cliRequest(null,AbortSignal.any([stop.signal,AbortSignal.timeout(3000)]));if(!health[provider])throw Error(name+' CLI not installed.');
      let context='';
      if(cfg.share&&place&&!r){
        const fresh=await studioSnapshot();if(fresh.id!==place.id||fresh.placeId!==place.placeId)throw Error('Studio target changed. Retry.');
        const {id:ignored,open,...summary}=fresh;context='Read-only Studio data (direct child counts): '+JSON.stringify(summary);
      }
      if(stop.signal.aborted||Te.current!==id||ax.get().trim()!==text||cliSession.get(provider)!==cfg)return;
      const last=cliHistory.current.get(id),pairs=last?.profile===cfg.token?last.pairs:[];
      const prompt=['LuciStudio text chat. Do not call tools, access files or edit Studio. Reply in the user language.',context,...pairs,'User: '+text].filter(Boolean).join('\\n\\n');
      Kt(id,H.current.find(th=>th.id===id)?.title===lD?{title:SD(text)}:{},true);
      Gt(id,{t:'user',text:name+' CLI: '+text,skills:[],images:[],files:[],verify:false});qe('');sent=true;
      const {answer}=await cliRequest({provider,model:cfg.model,endpoint:cfg.endpoint,apiKey:cfg.apiKey,prompt},stop.signal);
      if(!answer?.trim())throw Error('No CLI reply.');
      Gt(id,{t:'update',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'**'+name+' CLI**\\n\\n'+answer}}});
      cliHistory.current.set(id,{profile:cfg.token,pairs:[...pairs,'User: '+text.slice(0,5000)+'\\nAssistant: '+answer.slice(0,7000)].slice(-3)});
    }catch(err){
      const msg=stop.signal.aborted?(stop.signal.reason==='timeout'?'CLI timed out.':'CLI stopped.'):err instanceof TypeError?'CLI unavailable. Run LuciStudio AI.cmd.':err.message;
      if(sent)Gt(id,{t:'notice',tone:'error',text:msg});else Ut(msg,'err');
    }finally{clearTimeout(timer);job.current=null;ve(v=>({...v,[id]:false}))}
  };
  const askLocal=async()=>{`);
  replace('Stop Qwen before deleting this thread.','Stop the current reply before deleting this thread.');
  replace('onLocal:askLocal,localReady,','onLocal:askLocal,localReady,onCLI:askCLI,showCLI,cliName:cliSession.has(e.agent)?cliTypes[e.agent][0]:null,');
  replace('!e.busy&&(0,$.jsx)(`button`,{className:`btn sm ${e.localReady?"primary":""}`','!e.busy&&(0,$.jsx)("button",{className:"btn sm primary",title:"Custom endpoint · Settings > Agent",disabled:e.localBusy||!!e.cliName&&!S,onClick:e.cliName?e.onCLI:e.showCLI,children:e.cliName?"Ask "+e.cliName:"CLI setup"}),!e.busy&&(0,$.jsx)(`button`,{className:`btn sm ${e.localReady?"primary":""}`');
  replace('Ask Qwen uses local text and Studio counts when available. Enter saves a note.', 'Enter saves a note. Ask Qwen stays local. Configure CLI chat in Settings > Agent.');
};
