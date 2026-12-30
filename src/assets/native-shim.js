(function(){
  if(window.__luciNativeShim)return;
  window.__luciNativeShim=true;
  if(window.__LUCI_BOOT_CLEAR__){
    try{Storage.prototype.clear.call(window.localStorage)}catch{}
  }
  const boot=window.__LUCI_BOOT_STORAGE__;
  if(boot&&typeof boot==='object'){
    for(const key of Object.keys(boot)){
      const value=boot[key];
      if(typeof value!=='string')continue;
      try{Storage.prototype.setItem.call(window.localStorage,key,value)}catch{}
    }
  }
  if(!('__TAURI_INTERNALS__' in window))return;
  const invoke=(command,args)=>{
    try{
      const internals=window.__TAURI_INTERNALS__;
      if(!internals||typeof internals.invoke!=='function')return null;
      const result=internals.invoke(command,args);
      if(result&&typeof result.catch==='function')result.catch(()=>{});
      return result;
    }catch{return null}
  };
  const snapshot=()=>{
    const out={};
    try{
      for(let i=0;i<window.localStorage.length;i++){
        const key=window.localStorage.key(i);
        if(key==null)continue;
        const value=window.localStorage.getItem(key);
        if(typeof value==='string')out[key]=value;
      }
    }catch{}
    return out;
  };
  let timer=null;
  const flush=()=>{timer=null;invoke('storage_save',{data:snapshot()})};
  const schedule=()=>{if(timer)return;timer=setTimeout(flush,200)};
  const origSet=Storage.prototype.setItem,origRemove=Storage.prototype.removeItem,origClear=Storage.prototype.clear;
  Storage.prototype.setItem=function(key,value){origSet.call(this,key,value);if(this===window.localStorage)schedule()};
  Storage.prototype.removeItem=function(key){origRemove.call(this,key);if(this===window.localStorage)schedule()};
  Storage.prototype.clear=function(){origClear.call(this);if(this===window.localStorage)schedule()};
  const flushNow=()=>{if(timer){clearTimeout(timer);timer=null}flush()};
  window.addEventListener('pagehide',flushNow);
  window.addEventListener('beforeunload',flushNow);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushNow()});
  window.__luciFlushStorage=flushNow;
})();
(function(){
  const QWEN_IDLE={status:'stopped',ready:false,port:49351,alias:'luci-qwen-coder',endpoint:'http://127.0.0.1:49351/v1'};
  const LOCAL_AI_ENDPOINT_KEY='lu.localai.endpoint',LOCAL_AI_MODEL_KEY='lu.localai.model';
  const LOCAL_AI_DEFAULT_ENDPOINT='http://127.0.0.1:49351/v1',LOCAL_AI_DEFAULT_MODEL='luci-qwen-coder';
  function normalizeBase(raw){
    let s=String(raw||'').trim().replace(/\/+$/,'');
    if(!s)return '';
    if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(s))s='http://'+s;
    s=s.replace(/\/chat\/completions$/i,'').replace(/\/models$/i,'');
    try{
      const url=new URL(s);
      const path=url.pathname.replace(/\/+$/,'');
      url.pathname=path||'/v1';
      return url.toString().replace(/\/+$/,'');
    }catch{return s.replace(/\/+$/,'')}
  }
  function localAiConfig(){
    let endpoint=LOCAL_AI_DEFAULT_ENDPOINT,model=LOCAL_AI_DEFAULT_MODEL;
    try{
      const savedEndpoint=localStorage.getItem(LOCAL_AI_ENDPOINT_KEY);
      if(savedEndpoint&&savedEndpoint.trim())endpoint=savedEndpoint.trim();
      const savedModel=localStorage.getItem(LOCAL_AI_MODEL_KEY);
      if(savedModel&&savedModel.trim())model=savedModel.trim();
    }catch{}
    const base=normalizeBase(endpoint);
    const custom=!!base&&base!==LOCAL_AI_DEFAULT_ENDPOINT||model!==LOCAL_AI_DEFAULT_MODEL;
    return {endpoint,model,base,custom};
  }
  function saveLocalAiConfig(patch){
    try{
      if(patch&&typeof patch.endpoint==='string'){
        const value=patch.endpoint.trim();
        if(value)localStorage.setItem(LOCAL_AI_ENDPOINT_KEY,value);else localStorage.removeItem(LOCAL_AI_ENDPOINT_KEY);
      }
      if(patch&&typeof patch.model==='string'){
        const value=patch.model.trim();
        if(value)localStorage.setItem(LOCAL_AI_MODEL_KEY,value);else localStorage.removeItem(LOCAL_AI_MODEL_KEY);
      }
    }catch{}
    return localAiConfig();
  }
  function localAiRequestInfo(route){
    const cfg=localAiConfig();
    const raw=String(cfg.endpoint||'').trim().replace(/\/+$/,'');
    const base=normalizeBase(raw);
    let url='http://127.0.0.1:49351/v1/'+route;
    if(base){
      if(/\/chat\/completions$/i.test(raw)&&route==='chat/completions')url=raw;
      else url=base+'/'+route;
    }
    return {url,model:cfg.model,base,endpoint:raw||LOCAL_AI_DEFAULT_ENDPOINT,custom:cfg.custom};
  }
  async function probeEndpoint(signal){
    const info=localAiRequestInfo('models');
    try{
      const response=await fetch(info.url,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal||AbortSignal.timeout(3000),headers:{Accept:'application/json'}});
      return response.ok;
    }catch{return false}
  }
  const state={current:QWEN_IDLE};
  function onStatus(fn){
    const handler=event=>{try{fn(event.detail)}catch{}};
    window.addEventListener('luci-qwen-status',handler);
    return()=>window.removeEventListener('luci-qwen-status',handler);
  }
  function publish(value){
    const status=value&&typeof value==='object'?value:QWEN_IDLE;
    state.current=status;
    try{window.dispatchEvent(new CustomEvent('luci-qwen-status',{detail:status}))}catch{}
    return status;
  }
  function invoke(command,args){
    const internals=window.__TAURI_INTERNALS__;
    if(!internals||typeof internals.invoke!=='function')return Promise.reject(Error('Native app required.'));
    return internals.invoke(command,args||{});
  }
  async function probe(){
    try{
      const response=await fetch('http://127.0.0.1:49351/v1/models',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
      if(!response.ok)return false;
      const data=await response.json();
      return Array.isArray(data?.data)&&data.data.some(model=>model.id==='luci-qwen-coder');
    }catch{return false}
  }
  async function status(){
    const cfg=localAiConfig();
    if(cfg.custom){
      const info=localAiRequestInfo('models');
      const ready=await probeEndpoint(AbortSignal.timeout(3000));
      return publish({...QWEN_IDLE,status:ready?'ready':'unavailable',ready,endpoint:info.base||info.endpoint,model:info.model,modelFile:info.model,modelDefault:false,custom:true,error:ready?'':'Endpoint not reachable: '+(info.base||info.endpoint)});
    }
    try{
      const value=await invoke('qwen_status');
      if(value&&typeof value==='object')return publish({...value,custom:false});
    }catch{}
    const ready=await probe();
    return publish({...QWEN_IDLE,status:ready?'ready':'stopped',ready,custom:false});
  }
  async function checkLocalAi(signal){
    const cfg=localAiConfig();
    if(cfg.custom)return await probeEndpoint(signal||AbortSignal.timeout(3000));
    try{
      const response=await fetch('http://127.0.0.1:49351/v1/models',{credentials:'omit',cache:'no-store',redirect:'error',signal:signal||AbortSignal.timeout(3000)});
      if(!response.ok)return false;
      const data=await response.json();
      return Array.isArray(data?.data)&&data.data.some(model=>model.id==='luci-qwen-coder');
    }catch{return false}
  }
  async function command(name){
    const value=await invoke(name);
    return value&&typeof value==='object'?publish(value):await status();
  }
  window.__luciQwenStatus=status;
  window.__luciQwenCommand=command;
  window.__luciQwenOnChange=onStatus;
  window.__luciLocalAiGetConfig=()=>{const cfg=localAiConfig();return {endpoint:cfg.endpoint,model:cfg.model,custom:cfg.custom}};
  window.__luciLocalAiSetConfig=saveLocalAiConfig;
  window.__luciLocalAiRequest=localAiRequestInfo;
  window.__luciLocalAiCheck=checkLocalAi;
  window.__LQ={s:status,o:onStatus,f:null};
  function ensureSetupStyle(){
    if(document.getElementById('luci-ai-setup-style'))return;
    const style=document.createElement('style');
    style.id='luci-ai-setup-style';
    style.textContent=`
.luci-ai-setup-scrim{position:fixed;inset:0;z-index:12000;background:rgba(3,5,12,.68);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;padding:22px;box-sizing:border-box}
.luci-ai-setup{flex:1;min-width:0;display:grid;grid-template-columns:224px minmax(0,1fr);border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:22px;background:var(--luci-glass2,rgba(24,28,48,.92));box-shadow:0 40px 100px rgba(0,0,0,.62),inset 0 1px 0 rgba(255,255,255,.05);color:var(--text,#eef1ff);backdrop-filter:blur(30px) saturate(1.4);-webkit-backdrop-filter:blur(30px) saturate(1.4);overflow:hidden;font-family:var(--font-ui,"Segoe UI",system-ui,sans-serif)}
.luci-ai-setup-rail{padding:22px 14px;background:var(--luci-soft,rgba(255,255,255,.05));border-right:1px solid var(--luci-line,rgba(148,163,255,.14));display:flex;flex-direction:column;gap:10px;min-height:0}
.luci-ai-setup-rail h2{margin:2px 8px 0;font-size:15px;font-weight:650;letter-spacing:-.01em}
.luci-ai-setup-rail-sub{margin:0 8px 8px;font-size:11px;line-height:1.5;color:var(--text-3,#727aa4)}
.luci-ai-setup-steps{display:flex;flex-direction:column;gap:8px}
.luci-ai-setup-step{display:flex;align-items:flex-start;gap:10px;width:100%;border:1px solid transparent;border-radius:12px;background:none;color:var(--text-2,#aab2d6);padding:9px 10px;text-align:left;cursor:pointer;font:inherit;transition:background .15s,border-color .15s,color .15s}
.luci-ai-setup-step:hover{background:var(--luci-soft,rgba(255,255,255,.05));color:var(--text)}
.luci-ai-setup-step.on{background:var(--accent-soft);border-color:var(--luci-line2);color:var(--text)}
.luci-ai-setup-step.done .luci-ai-setup-dot{background:var(--ok,#6fbf8b);border-color:var(--ok,#6fbf8b);color:#08110b}
.luci-ai-setup-step.err .luci-ai-setup-dot{background:var(--err,#e5716a);border-color:var(--err,#e5716a);color:#1a0808}
.luci-ai-setup-dot{flex-shrink:0;width:24px;height:24px;border-radius:50%;border:1px solid var(--luci-line2);display:flex;align-items:center;justify-content:center;font:11px/1 var(--font-mono,ui-monospace,monospace);background:var(--bg-sunken,#080a12)}
.luci-ai-setup-step.on .luci-ai-setup-dot{border-color:var(--accent);color:var(--accent)}
.luci-ai-setup-step b{display:block;font-size:12px;font-weight:650}
.luci-ai-setup-step span.sub{display:block;font-size:10.5px;color:var(--text-3);margin-top:2px}
.luci-ai-setup-main{display:flex;flex-direction:column;min-width:0;min-height:0}
.luci-ai-setup-head{display:flex;align-items:center;gap:12px;padding:20px 24px 14px;border-bottom:1px solid var(--luci-line);flex-shrink:0}
.luci-ai-setup-head h1{margin:0;font-size:18px;font-weight:680;letter-spacing:-.015em}
.luci-ai-setup-head p{margin:3px 0 0;font-size:11.5px;color:var(--text-3)}
.luci-ai-setup-close{margin-left:auto;width:30px;height:30px;border-radius:9px;border:1px solid var(--luci-line);background:var(--luci-soft);color:var(--text-2);cursor:pointer;font-size:16px;line-height:1}
.luci-ai-setup-close:hover{color:var(--text);background:var(--luci-soft2,rgba(255,255,255,.085))}
.luci-ai-setup-body{flex:1;min-height:0;overflow:auto;padding:20px 24px;display:flex;flex-direction:column;gap:16px}
.luci-ai-setup-card{border:1px solid var(--luci-line);border-radius:16px;background:var(--luci-glass,rgba(16,19,34,.72));padding:16px;display:flex;flex-direction:column;gap:14px}
.luci-ai-setup-card-top{display:flex;align-items:flex-start;gap:12px}
.luci-ai-setup-card-title{flex:1;min-width:0}
.luci-ai-setup-card-title b{display:block;font-size:13.5px;font-weight:660;margin-bottom:3px}
.luci-ai-setup-card-title span{display:block;font-size:11.5px;color:var(--text-3);line-height:1.45}
.luci-ai-setup-open{flex-shrink:0;border:1px solid var(--luci-line2);border-radius:9px;background:var(--luci-soft);color:var(--text-2);font:inherit;font-size:11px;padding:6px 9px;cursor:pointer}
.luci-ai-setup-open:hover{color:var(--text);background:var(--luci-soft2,rgba(255,255,255,.085))}
.luci-ai-setup-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.luci-ai-setup-meta-row{border:1px solid var(--luci-line);border-radius:11px;background:var(--bg-sunken);padding:8px 10px;min-width:0}
.luci-ai-setup-meta-row.full{grid-column:1/-1}
.luci-ai-setup-meta-row small{display:block;font-size:9.5px;text-transform:uppercase;letter-spacing:.09em;color:var(--text-3);margin-bottom:3px}
.luci-ai-setup-meta-row span{display:block;font:11px/1.45 var(--font-mono,ui-monospace,monospace);color:var(--text-2);word-break:break-all}
.luci-ai-setup-progress{display:flex;flex-direction:column;gap:8px}
.luci-ai-setup-progress-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.luci-ai-setup-progress-head b{font-size:22px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.luci-ai-setup-progress-head span{font:11.5px/1.4 var(--font-mono,ui-monospace,monospace);color:var(--text-3);text-align:right}
.luci-ai-setup-bar{height:18px;border-radius:999px;border:1px solid var(--luci-line);background:var(--bg-sunken);overflow:hidden}
.luci-ai-setup-bar i{display:block;height:100%;width:0;border-radius:999px;background:var(--luci-grad,linear-gradient(135deg,var(--accent),#5ee7ff));transition:width .18s linear;box-shadow:0 0 18px var(--accent-soft)}
.luci-ai-setup-bar.busy i{background:linear-gradient(90deg,var(--luci-soft),var(--accent) 45%,var(--luci-soft));background-size:200% 100%;animation:luci-ai-setup-shimmer 1.4s linear infinite}
@keyframes luci-ai-setup-shimmer{0%{background-position:0 0}100%{background-position:-200% 0}}
.luci-ai-setup-status{font-size:12px;line-height:1.55;color:var(--text-2);min-height:20px}
.luci-ai-setup-error{border:1px solid var(--err);border-radius:12px;background:rgba(229,113,106,.12);color:var(--err);padding:10px 12px;font-size:12px;line-height:1.5;word-break:break-word}
.luci-ai-setup-warn{border:1px solid var(--warn,#d9a54a);border-radius:12px;background:rgba(217,165,74,.1);color:var(--warn,#d9a54a);padding:9px 12px;font-size:11.5px;line-height:1.5}
.luci-ai-setup-ok{border:1px solid var(--ok,#6fbf8b);border-radius:12px;background:rgba(111,191,139,.12);color:var(--ok,#6fbf8b);padding:10px 12px;font-size:12px;line-height:1.5}
.luci-ai-setup-log{border:1px solid var(--luci-line);border-radius:12px;background:var(--bg-sunken);padding:0;overflow:hidden}
.luci-ai-setup-log summary{cursor:pointer;padding:9px 12px;font-size:11.5px;color:var(--text-2);user-select:none;list-style:none;display:flex;align-items:center;gap:7px}
.luci-ai-setup-log summary::-webkit-details-marker{display:none}
.luci-ai-setup-log summary:before{content:"▸";color:var(--text-3);font-size:10px;transition:transform .15s}
.luci-ai-setup-log[open] summary:before{transform:rotate(90deg)}
.luci-ai-setup-log pre{margin:0;padding:10px 12px;border-top:1px solid var(--luci-line);max-height:160px;overflow:auto;font:10.5px/1.5 var(--font-mono,ui-monospace,monospace);color:var(--text-2);white-space:pre-wrap;word-break:break-word}
.luci-ai-setup-foot{display:flex;align-items:center;gap:8px;justify-content:flex-end;padding:14px 24px;border-top:1px solid var(--luci-line);flex-shrink:0;background:var(--luci-soft)}
.luci-ai-setup-foot button{height:32px;padding:0 14px;border-radius:10px;border:1px solid var(--luci-line2);background:var(--luci-soft);color:var(--text);font:inherit;font-size:12px;cursor:pointer}
.luci-ai-setup-foot button:hover:not(:disabled){background:var(--luci-soft2,rgba(255,255,255,.085))}
.luci-ai-setup-foot button.primary{background:var(--luci-grad);border-color:transparent;color:#fff;font-weight:650}
.luci-ai-setup-foot button:disabled{opacity:.45;cursor:default}
@media (max-width:720px){.luci-ai-setup-scrim{padding:8px}.luci-ai-setup{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}.luci-ai-setup-rail{border-right:0;border-bottom:1px solid var(--luci-line);padding:14px}.luci-ai-setup-steps{flex-direction:row;flex-wrap:wrap}.luci-ai-setup-step{width:auto;flex:1 1 130px}.luci-ai-setup-rail-sub{display:none}}
`;
    document.head.appendChild(style);
  }
  function formatBytes(value){
    const bytes=Number(value)||0;
    if(bytes<1024)return bytes+' B';
    const units=['KB','MB','GB','TB'];
    let amount=bytes,index=-1;
    while(amount>=1024&&index<units.length-1){amount/=1024;index++}
    return amount.toFixed(amount>=100?0:amount>=10?1:2)+' '+units[index];
  }
  function formatSpeed(value){return formatBytes(value)+'/s'}
  function formatEta(seconds){
    if(seconds==null||!isFinite(seconds))return '—';
    let total=Math.max(0,Math.round(Number(seconds)||0));
    const h=Math.floor(total/3600);total-=h*3600;
    const m=Math.floor(total/60);const s=total-m*60;
    const pad=n=>String(n).padStart(2,'0');
    return h>0?h+':'+pad(m)+':'+pad(s):pad(m)+':'+pad(s);
  }
  function openSetupWizard(options){
    options=options||{};
    ensureSetupStyle();
    if(document.querySelector('.luci-ai-setup-scrim'))return;
    const mk=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el};
    const scrim=mk('div','luci-ai-setup-scrim');
    const modal=mk('div','luci-ai-setup');modal.setAttribute('role','dialog');modal.setAttribute('aria-label','Local AI setup');
    const rail=mk('aside','luci-ai-setup-rail');
    const railSub=mk('div','luci-ai-setup-rail-sub','Download llama-server and the Qwen model, verify the model hash, then start the local runner.');
    rail.append(mk('h2',null,'Local AI setup'),railSub);
    const stepsWrap=mk('div','luci-ai-setup-steps');rail.append(stepsWrap);
    const steps=[['engine','Engine','llama-server'],['model','Model','Qwen2.5 Coder'],['verify','Verify','SHA-256 check'],['ready','Ready','Start runner']];
    const stepEls={};
    steps.forEach(([id,label,sub],index)=>{
      const btn=mk('button','luci-ai-setup-step');btn.type='button';
      const dot=mk('span','luci-ai-setup-dot',String(index+1));
      const textWrap=mk('span');
      const subEl=mk('span','sub',sub);
      textWrap.append(mk('b',null,label),subEl);
      btn.append(dot,textWrap);
      btn.addEventListener('click',()=>{selected=id;render()});
      stepEls[id]={btn,dot,sub:subEl};
      stepsWrap.append(btn);
    });
    const main=mk('div','luci-ai-setup-main');
    const head=mk('div','luci-ai-setup-head');
    const headText=mk('div');headText.style.flex='1';
    headText.append(mk('h1',null,'Local AI setup'),mk('p',null,'Runs inside the app while everything else keeps working'));
    const closeBtn=mk('button','luci-ai-setup-close','×');closeBtn.type='button';closeBtn.title='Close';
    head.append(headText,closeBtn);
    const body=mk('div','luci-ai-setup-body');
    const card=mk('div','luci-ai-setup-card');
    const cardTop=mk('div','luci-ai-setup-card-top');
    const titleWrap=mk('div','luci-ai-setup-card-title');
    const cardTitle=mk('b',null,'');
    const cardDesc=mk('span',null,'');
    titleWrap.append(cardTitle,cardDesc);
    const folderBtn=mk('button','luci-ai-setup-open','Open folder');folderBtn.type='button';
    cardTop.append(titleWrap,folderBtn);
    const meta=mk('div','luci-ai-setup-meta');
    const addMeta=(label,full)=>{
      const row=mk('div','luci-ai-setup-meta-row'+(full?' full':''));
      const lab=mk('small',null,label);
      const val=mk('span',null,'—');
      row.append(lab,val);meta.append(row);
      return {row,lab,val};
    };
    const sourceMeta=addMeta('Source URL',true);
    const sizeMeta=addMeta('Expected size',false);
    const diskMeta=addMeta('Disk space',false);
    const pathMeta=addMeta('Install path',true);
    card.append(cardTop,meta);
    const progressWrap=mk('div','luci-ai-setup-progress');
    const progressHead=mk('div','luci-ai-setup-progress-head');
    const percentEl=mk('b',null,'0%');
    const speedEl=mk('span',null,'— · ETA —');
    progressHead.append(percentEl,speedEl);
    const bar=mk('div','luci-ai-setup-bar');
    const fill=mk('i');bar.append(fill);
    const statusEl=mk('div','luci-ai-setup-status','Reading setup status…');
    progressWrap.append(progressHead,bar,statusEl);
    card.append(progressWrap);
    const errorEl=mk('div','luci-ai-setup-error');errorEl.style.display='none';card.append(errorEl);
    const warnEl=mk('div','luci-ai-setup-warn');warnEl.style.display='none';card.append(warnEl);
    const okEl=mk('div','luci-ai-setup-ok');okEl.style.display='none';card.append(okEl);
    const logWrap=mk('details','luci-ai-setup-log');
    logWrap.append(mk('summary',null,'Engine log tail (llama-server.log)'));
    const logPre=mk('pre',null,'No engine log lines yet.');
    logWrap.append(logPre);
    card.append(logWrap);
    body.append(card);
    main.append(head,body);
    const foot=mk('div','luci-ai-setup-foot');
    const cancelBtn=mk('button',null,'Cancel');cancelBtn.type='button';
    const retryBtn=mk('button',null,'Retry');retryBtn.type='button';
    const continueBtn=mk('button','primary','Continue');continueBtn.type='button';
    foot.append(cancelBtn,retryBtn,continueBtn);
    main.append(foot);
    modal.append(rail,main);
    scrim.append(modal);
    document.body.append(scrim);

    let status=null,selected='',lastStep='',closed=false,starting=false,runnerError='',polling=false,timer=null;

    const close=()=>{
      if(closed)return;
      closed=true;
      if(timer)clearInterval(timer);
      document.removeEventListener('keydown',onKey,true);
      scrim.remove();
      if(typeof options.onClose==='function'){try{options.onClose()}catch{}}
    };
    const onKey=event=>{
      if(event.key==='Escape'&&!starting&&!(status&&status.running))close();
    };
    document.addEventListener('keydown',onKey,true);

    const render=()=>{
      if(closed)return;
      const s=status||{};
      const phase=String(s.phase||'idle');
      const isDefault=s.activeModelDefault!==false;
      const activeModel=String(s.activeModel||'');
      const step=s.step||'engine';
      if(!selected)selected=step;
      if(!steps.some(item=>item[0]===selected))selected=step;
      const done={engine:!!s.engineExists,model:!!s.modelExists&&!!s.modelReady,verify:isDefault?!!s.modelVerified:true,ready:phase==='ready'};
      if(stepEls.model){
        const modelSub=activeModel||'Qwen2.5 Coder';
        stepEls.model.sub.textContent=modelSub;
        stepEls.model.sub.title=modelSub;
      }
      if(stepEls.verify&&stepEls.verify.sub)stepEls.verify.sub.textContent=isDefault?'SHA-256 check':'Not needed for custom';
      railSub.textContent=isDefault?'Download llama-server and the Qwen model, verify the model hash, then start the local runner.':'Download llama-server and use the selected GGUF model, then start the local runner.';
      steps.forEach(([id],index)=>{
        const entry=stepEls[id];
        const err=phase==='error'&&id===step;
        const isDone=!err&&!!done[id];
        entry.btn.classList.toggle('on',id===selected);
        entry.btn.classList.toggle('done',isDone);
        entry.btn.classList.toggle('err',err);
        entry.dot.textContent=err?'!':isDone?'✓':String(index+1);
      });
      let title='llama-server engine',desc='',sourceLabel='Source URL',sourceValue='—',sizeValue='—',pathLabel='Install path',pathValue=s.inferenceDir||'—';
      if(selected==='engine'){
        title='llama-server engine';
        desc='Windows CPU build from llama.cpp. Downloads the archive and installs llama-server.exe with its DLLs.';
        sourceValue=s.engineUrl||'—';
        sizeValue=formatBytes(s.engineSize);
        pathLabel='Engine path';pathValue=s.enginePath||'—';
      }else if(selected==='model'){
        if(isDefault){
          title='Qwen2.5-Coder-1.5B-Instruct Q4_K_M';
          desc='GGUF model used by Ask Qwen. Partial downloads are kept so Retry resumes where it stopped.';
          sourceValue=s.modelUrl||'—';
          sizeValue=formatBytes(s.modelSizeExpected);
          pathLabel='Model path';pathValue=s.modelPath||'—';
        }else{
          title=activeModel||'Custom GGUF model';
          desc='GGUF model selected in Local AI settings. It is used by Ask Qwen directly without downloading.';
          sourceLabel='Model file';sourceValue=activeModel||'—';
          sizeValue=formatBytes(s.modelBytes);
          pathLabel='Model path';pathValue=s.modelPath||'—';
        }
      }else if(selected==='verify'){
        if(isDefault){
          title='Verify model SHA-256';
          desc='Checks the Qwen model against the expected SHA-256 before starting llama-server.';
          sourceValue=s.modelUrl||'—';
          sizeValue=formatBytes(s.modelSizeExpected);
          pathLabel='Expected SHA-256';pathValue=s.modelSha256||'—';
        }else{
          title='Model verification';
          desc='SHA-256 verification is only used for the default Qwen2.5-Coder model. Custom models are used as provided.';
          sourceLabel='Model file';sourceValue=activeModel||'—';
          sizeValue=formatBytes(s.modelBytes);
          pathLabel='Verification';pathValue='Skipped for custom models';
        }
      }else{
        title='Local AI ready';
        desc=isDefault?'llama-server and the Qwen model are installed and verified. Continue starts the runner on 127.0.0.1:49351.':'llama-server and the selected model are ready. Continue starts the runner on 127.0.0.1:49351.';
        sourceLabel='Install folder';sourceValue=s.inferenceDir||'—';
        sizeValue=formatBytes(s.engineSize)+' + '+formatBytes(s.modelSizeExpected);
        pathLabel='Model path';pathValue=s.modelPath||'—';
      }
      cardTitle.textContent=title;
      cardDesc.textContent=desc;
      sourceMeta.lab.textContent=sourceLabel;sourceMeta.val.textContent=sourceValue;sourceMeta.val.title=sourceValue;
      sizeMeta.val.textContent=sizeValue;
      const free=Number(s.diskFree)||0;
      const required=Number(s.diskRequired)||0;
      diskMeta.val.textContent='Free '+formatBytes(free)+(required>0?' · Needed '+formatBytes(required):'');
      pathMeta.lab.textContent=pathLabel;pathMeta.val.textContent=pathValue;pathMeta.val.title=pathValue;
      let percent=Number(s.percent)||0;
      if(!isFinite(percent))percent=0;
      if(phase==='ready')percent=100;
      percent=Math.max(0,Math.min(100,percent));
      percentEl.textContent=Math.round(percent)+'%';
      const running=!!s.running||starting;
      let speedText='Speed — · ETA —';
      if(phase==='extracting')speedText='Extracting archive';
      else if(running&&Number(s.speed)>0)speedText='Speed '+formatSpeed(s.speed)+' · ETA '+formatEta(s.eta);
      else if(running)speedText='Starting…';
      else if(phase==='ready')speedText='Complete';
      else if(phase==='error')speedText='Failed';
      else if(phase==='cancelled')speedText='Paused';
      speedEl.textContent=speedText;
      fill.style.width=percent.toFixed(1)+'%';
      bar.classList.toggle('busy',running&&(phase==='extracting'||Number(s.speed)<=0));
      statusEl.textContent=starting?'Starting llama-server…':(runnerError||s.message||(status?'':'Reading setup status…'));
      const errorText=String(runnerError||(phase==='error'&&(s.error||s.message))||'');
      if(errorText){errorEl.textContent=errorText;errorEl.style.display='block'}else errorEl.style.display='none';
      let warnText='';
      if(!running&&phase!=='ready'&&!isDefault&&!s.modelReady)warnText='Selected model file is missing. Import it or choose another model in Settings → Local AI.';
      else if(!running&&phase!=='ready'&&required>0&&free>0&&free<required)warnText='Not enough free disk space: need '+formatBytes(required)+', available '+formatBytes(free)+'.';
      if(phase==='cancelled'&&!errorText&&!warnText)warnText='Setup cancelled. Partial downloads are saved; Retry resumes where it stopped.';
      if(warnText){warnEl.textContent=warnText;warnEl.style.display='block'}else warnEl.style.display='none';
      if(phase==='ready'&&!starting&&!runnerError&&!errorText){okEl.textContent='Local AI is ready. Continue starts llama-server.';okEl.style.display='block'}else okEl.style.display='none';
      logPre.textContent=s.logTail||'No engine log lines yet.';
      cancelBtn.disabled=starting;
      retryBtn.disabled=starting||running||!status||!(phase==='error'||phase==='cancelled');
      continueBtn.disabled=starting||running||!status||!(phase==='idle'||phase==='ready');
      continueBtn.textContent=starting?'Starting…':'Continue';
    };

    const applyStatus=value=>{
      if(!value||typeof value!=='object')return;
      status=value;
      const step=String(value.step||'');
      if(step&&step!==lastStep){selected=step;lastStep=step}
      else if(!selected&&step){selected=step;lastStep=step}
      render();
    };
    const poll=async()=>{
      if(closed||polling)return;
      polling=true;
      try{
        const value=await invoke('qwen_setup_status');
        if(!closed&&value&&typeof value==='object')applyStatus(value);
      }catch(error){
        if(!closed&&!status&&!runnerError){runnerError=String(error&&error.message||error||'Could not read setup status.');render()}
      }finally{polling=false}
    };
    const startSetup=async()=>{
      if(starting||closed)return;
      runnerError='';
      try{
        const value=await invoke('qwen_setup_start');
        if(value&&typeof value==='object')applyStatus(value);else await poll();
      }catch(error){
        runnerError=String(error&&error.message||error||'Could not start setup.');
        render();
      }
    };
    const startRunner=async()=>{
      if(starting||closed)return;
      starting=true;runnerError='';
      render();
      try{
        const result=await command('qwen_start');
        if(result&&typeof result==='object'&&result.ready){
          if(options.notify)options.notify('Local AI started.','ok');
          starting=false;close();return;
        }
        runnerError=String(result&&result.error||'Could not start llama-server.');
      }catch(error){
        runnerError=String(error&&error.message||error||'Could not start llama-server.');
      }
      starting=false;render();
    };
    folderBtn.addEventListener('click',async()=>{
      try{await invoke('qwen_setup_open_folder')}
      catch(error){if(options.notify)options.notify(String(error&&error.message||error||'Could not open the inference folder.'),'err')}
    });
    cancelBtn.addEventListener('click',async()=>{
      if(starting)return;
      if(status&&status.running){
        try{
          const value=await invoke('qwen_setup_cancel');
          if(value&&typeof value==='object')applyStatus(value);
        }catch(error){
          runnerError=String(error&&error.message||error||'Could not cancel setup.');
          render();
        }
      }else close();
    });
    retryBtn.addEventListener('click',()=>{startSetup()});
    continueBtn.addEventListener('click',()=>{
      if(!status||starting||status.running)return;
      if(status.phase==='ready')startRunner();else startSetup();
    });
    closeBtn.addEventListener('click',()=>{if(!starting)close()});
    render();
    poll();
    timer=setInterval(poll,300);
  }
  window.__luciOpenSetup=openSetupWizard;
  window.__luciLocalAi=function(React,Field){
    return function LuciLocalAiSettings({notify,onModelSelected}){
      const h=React.createElement;
      const [current,setCurrent]=React.useState(()=>state.current);
      const [busy,setBusy]=React.useState('');
      const [models,setModels]=React.useState(null);
      const [modelsError,setModelsError]=React.useState('');
      const [modelBusy,setModelBusy]=React.useState('');
      const configTimer=React.useRef(null);
      const readLocalConfig=()=>{
        if(typeof window.__luciLocalAiGetConfig==='function'){
          try{const cfg=window.__luciLocalAiGetConfig();if(cfg&&typeof cfg==='object')return cfg}catch{}
        }
        return {endpoint:'http://127.0.0.1:49351/v1',model:'luci-qwen-coder',custom:false};
      };
      const [localConfig,setLocalConfig]=React.useState(readLocalConfig);
      React.useEffect(()=>()=>{if(configTimer.current)clearTimeout(configTimer.current)},[]);
      const updateLocalConfig=patch=>{
        setLocalConfig(prev=>({...prev,...patch}));
        let saved=null;
        if(typeof window.__luciLocalAiSetConfig==='function'){
          try{saved=window.__luciLocalAiSetConfig(patch)}catch{}
        }
        if(saved&&typeof saved==='object'){
          setLocalConfig(prev=>({...prev,custom:!!saved.custom}));
        }
        if(configTimer.current)clearTimeout(configTimer.current);
        configTimer.current=setTimeout(()=>{
          const refresh=typeof window.__luciQwenStatus==='function'?window.__luciQwenStatus():status();
          refresh.then(value=>{if(value&&typeof value==='object')setCurrent(value)}).catch(()=>{});
        },350);
      };
      React.useEffect(()=>{
        let live=true;
        const apply=value=>{if(live)setCurrent(value)};
        const off=onStatus(apply);
        const poll=()=>status().then(apply).catch(()=>{});
        poll();
        const timer=setInterval(poll,1500);
        return()=>{live=false;clearInterval(timer);off()};
      },[]);
      React.useEffect(()=>{
        let live=true;
        const load=async()=>{
          try{
            const value=await invoke('qwen_models_list');
            if(live&&value&&typeof value==='object'){setModels(value);setModelsError('')}
          }catch(error){
            if(live)setModelsError(String(error&&error.message||error||'Could not load models.'))
          }
        };
        load();
        return()=>{live=false};
      },[]);
      const refreshModels=async()=>{
        try{
          const value=await invoke('qwen_models_list');
          if(value&&typeof value==='object'){setModels(value);setModelsError('')}
        }catch(error){
          const message=String(error&&error.message||error||'Could not load models.');
          setModelsError(message);
          if(notify)notify(message,'err');
        }
      };
      const importModel=async()=>{
        if(modelBusy)return;
        setModelBusy('import');
        try{
          const selected=await invoke('plugin:dialog|open',{options:{title:'Import GGUF model',multiple:false,directory:false,filters:[{name:'GGUF model',extensions:['gguf']}]}});
          const path=Array.isArray(selected)?selected[0]:selected;
          if(!path)return;
          const value=await invoke('qwen_model_import',{path:String(path)});
          if(value&&typeof value==='object')setModels(value);
          setModelsError('');
          if(notify)notify('Model imported. Choose Use model to activate it.','ok');
        }catch(error){
          const message=String(error&&error.message||error||'Could not import the model.');
          setModelsError(message);
          if(notify)notify(message,'err');
        }finally{setModelBusy('')}
      };
      const selectModel=async name=>{
        if(modelBusy)return;
        setModelBusy('select:'+name);
        try{
          const value=await invoke('qwen_model_select',{name});
          if(value&&typeof value==='object')setModels(value);
          setModelsError('');
          if(typeof onModelSelected==='function'){try{onModelSelected(name)}catch{}}
          let runnerReady=false;
          try{const runner=await status();runnerReady=!!(runner&&runner.ready)}catch{}
          if(notify)notify('Active model set to '+name+(runnerReady?'. Restart the runner to load it.':'.'),'ok');
        }catch(error){
          const message=String(error&&error.message||error||'Could not switch model.');
          setModelsError(message);
          if(notify)notify(message,'err');
        }finally{setModelBusy('')}
      };
      const removeModel=async name=>{
        if(modelBusy)return;
        let confirmed=true;
        try{confirmed=typeof window.confirm!=='function'||window.confirm('Remove '+name+'? This deletes the model file from the inference folder.')}catch{confirmed=true}
        if(!confirmed)return;
        setModelBusy('remove:'+name);
        try{
          const value=await invoke('qwen_model_remove',{name});
          if(value&&typeof value==='object')setModels(value);
          setModelsError('');
          if(notify)notify('Removed '+name+'.','ok');
        }catch(error){
          const message=String(error&&error.message||error||'Could not remove the model.');
          setModelsError(message);
          if(notify)notify(message,'err');
        }finally{setModelBusy('')}
      };
      const run=async action=>{
        if(busy)return;
        setBusy(action);
        try{
          if(action!=='start')await command('qwen_stop');
          if(action!=='stop')await command('qwen_start');
          const value=await status();
          setCurrent(value);
          const error=value&&!value.ready&&value.error;
          if(notify)notify(error?String(value.error):action==='stop'?'Qwen stopped.':'Qwen started.',error?'err':'ok');
          refreshModels();
        }catch(error){
          if(notify)notify(String(error&&error.message||error||'Qwen action failed.'),'err');
        }finally{setBusy('')}
      };
      const s=current||{},key=String(s.status||'stopped'),ready=!!s.ready;
      const waiting=key==='starting'||key==='checking';
      const bad=key==='unavailable'||key==='error'||key==='unhealthy';
      const error=String(s.error||'');
      const customMode=!!localConfig.custom;
      const missing=!customMode&&(key==='unavailable'||/not found|unexpected model/i.test(error));
      const modelList=models&&Array.isArray(models.models)?models.models:[];
      const openSetup=()=>openSetupWizard({notify});
      const customStatus=customMode?(ready?'Connected · '+(s.endpoint||localConfig.endpoint)+' · '+(s.model||localConfig.model):waiting?'Checking endpoint…':error||'Endpoint not reachable'):(ready?'Ready':'Built-in local model');
      return h(React.Fragment,null,
        h(Field,{k:'Custom model endpoint',d:'Use 9Router or another OpenAI-compatible endpoint for Ask Qwen instead of the built-in llama-server.',stack:!0},
          h('div',{style:{display:'flex',flexDirection:'column',gap:10}},
            h('label',{className:'span'},
              h('span',null,'Base URL / Endpoint'),
              h('input',{className:'input mono',type:'text',autoComplete:'off',spellCheck:false,'aria-label':'Local AI base URL or endpoint',placeholder:'http://localhost:20128/v1',value:localConfig.endpoint||'',onChange:event=>updateLocalConfig({endpoint:event.target.value})})
            ),
            h('label',{className:'span'},
              h('span',null,'Model'),
              h('input',{className:'input mono',type:'text',autoComplete:'off',spellCheck:false,'aria-label':'Local AI model',placeholder:'model-id',value:localConfig.model||'',onChange:event=>updateLocalConfig({model:event.target.value})})
            ),
            h('div',{className:'row',style:{gap:8,alignItems:'center',flexWrap:'wrap'}},
              h('span',{className:ready?'dot ok':waiting?'dot busy':bad?'dot err':'dot'}),
              h('span',{style:{fontSize:11.5,lineHeight:1.45,color:'var(--text-2)',wordBreak:'break-word'}},customStatus),
              h('span',{className:'pill'},customMode?'Custom endpoint':'Built-in local model')
            ),
            customMode&&error?h('div',{className:'luci-tpl-notice err'},error):null,
            h('div',{className:'luci-tpl-notice'},customMode?'Ask Qwen and the status indicator now use this endpoint and model. A full /chat/completions URL is accepted too.':'Replace these with your 9Router base URL (for example http://localhost:20128/v1) and model id to stop using the built-in llama-server.')
          )
        ),
        !customMode&&h(Field,{k:'Local Qwen runner',d:'Native llama-server on 127.0.0.1:49351 for Ask Qwen.',stack:!0},
          h('div',{style:{display:'flex',flexDirection:'column',gap:8}},
            h('div',{className:'row',style:{gap:8,alignItems:'center',flexWrap:'wrap'}},
              h('span',{className:ready?(key==='external'?'dot':'dot ok'):waiting?'dot busy':bad?'dot err':'dot'}),
              h('b',null,key[0].toUpperCase()+key.slice(1)),
              s.pid?h('span',{className:'pill mono'},'PID '+s.pid):null
            ),
            (error||key==='unavailable')?h('div',{className:'luci-tpl-notice err'},error||'Model or llama-server file is missing.'):null,
            missing?h('div',{className:'luci-tpl-notice'},s.modelDefault===false?'The selected model file is missing. Import a .gguf model or choose another one below.':'Download llama-server and the Qwen model to set up Local AI.'):null,
            h('div',{className:'row',style:{gap:6,flexWrap:'wrap'}},
              h('button',{className:'btn sm primary',disabled:!!busy||ready||waiting||missing,onClick:()=>run('start')},'Start'),
              h('button',{className:'btn sm',disabled:!!busy||!s.owned||!(ready||bad||waiting),onClick:()=>run('stop')},'Stop'),
              h('button',{className:'btn sm',disabled:!!busy||waiting,onClick:()=>run('restart')},'Restart'),
              h('button',{className:'btn sm'+(missing?' primary':''),disabled:!!busy,onClick:openSetup},missing?'Set up Local AI':'Set up')
            )
          )
        ),
        !customMode&&h(Field,{k:'Models',d:'Installed GGUF models in the inference folder. Choose which one llama-server uses.',stack:!0},
          h('div',{style:{display:'flex',flexDirection:'column',gap:8}},
            h('div',{className:'row',style:{gap:8,alignItems:'center',flexWrap:'wrap'}},
              h('button',{className:'btn sm primary',disabled:!!modelBusy,onClick:importModel},modelBusy==='import'?'Importing…':'Import .gguf'),
              h('button',{className:'btn sm',disabled:!!modelBusy,onClick:refreshModels},'Refresh'),
              models&&Number(models.diskFree)>0?h('span',{className:'pill'},'Free '+formatBytes(models.diskFree)):null
            ),
            models&&models.inferenceDir?h('div',{className:'mono',style:{fontSize:10.5,lineHeight:1.4,wordBreak:'break-all',color:'var(--text-3)'}},'Folder: '+models.inferenceDir):null,
            modelsError?h('div',{className:'luci-tpl-notice err'},modelsError):null,
            !models?h('div',{className:'luci-tpl-notice'},'Loading models…'):
              (modelList.length?h('div',{style:{display:'flex',flexDirection:'column',gap:6}},
                modelList.map(model=>h('div',{key:model.name,style:{border:'1px solid var(--luci-line)',borderRadius:10,padding:'8px 10px',display:'flex',flexDirection:'column',gap:6,minWidth:0}},
                  h('div',{className:'row',style:{gap:6,alignItems:'center',flexWrap:'wrap'}},
                    h('b',{style:{fontSize:11.5,wordBreak:'break-all'}},model.name),
                    model.active?h('span',{className:'pill'},'Active'):null,
                    model.default?h('span',{className:'pill'},'Default'):null
                  ),
                  h('div',{className:'mono',style:{fontSize:10.5,lineHeight:1.45,wordBreak:'break-all',color:'var(--text-3)'}},formatBytes(model.size)+' · '+(model.path||'')),
                  h('div',{className:'row',style:{gap:6,flexWrap:'wrap'}},
                    h('button',{className:'btn sm'+(model.active?'':' primary'),disabled:!!modelBusy||!!busy||model.active,onClick:()=>selectModel(model.name)},model.active?'In use':'Use model'),
                    h('button',{className:'btn sm',disabled:!!modelBusy||model.active,title:model.active?'Switch to another model before removing this one.':'Delete this model file',onClick:()=>removeModel(model.name)},modelBusy==='remove:'+model.name?'Removing…':'Remove')
                  )
                ))
              ):h('div',{className:'luci-tpl-notice'},'No GGUF models installed yet. Import a .gguf file or set up Local AI.'))
          )
        ),
        !customMode&&h(Field,{k:'Runner details',stack:!0},
          h('div',{className:'mono',style:{fontSize:11.5,lineHeight:1.55,wordBreak:'break-all',userSelect:'text',color:'var(--text-2)'}},
            'PID: '+(s.pid==null?'—':s.pid)+'\nEndpoint: '+(s.endpoint||QWEN_IDLE.endpoint)+'\nActive model: '+(s.modelFile||'—')+(s.modelDefault===false?' (custom)':s.modelDefault===true?' (default)':'')+'\nModel path: '+(s.model||'—')+'\nEngine: '+(s.engine||'—')
          )
        )
      );
    };
  };
  window.__LQ.f=window.__luciLocalAi;
})();
(function(){
  if(!('__TAURI_INTERNALS__' in window))return;
  const invokeArgs=(command,args)=>{
    const internals=window.__TAURI_INTERNALS__;
    if(!internals||typeof internals.invoke!=='function')return Promise.reject(Error('Native app required.'));
    return internals.invoke(command,args||{});
  };
  const ensureStyle=()=>{
    if(document.getElementById('luci-thread-search-style'))return;
    const style=document.createElement('style');
    style.id='luci-thread-search-style';
    style.textContent=`
.luci-tsr-panel{margin:0 8px 8px;padding:4px;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:14px;background:var(--luci-glass2,rgba(24,28,48,.92));backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 18px 46px rgba(0,0,0,.38);display:flex;flex-direction:column;gap:4px;max-height:calc(100vh - 170px);overflow:auto}
.luci-tsr-row{display:flex;flex-direction:column;gap:4px;width:100%;border:1px solid transparent;border-radius:11px;background:none;color:var(--text-2,#aab2d6);padding:8px 9px;text-align:left;cursor:pointer;font:inherit}
.luci-tsr-row:hover,.luci-tsr-row:focus-visible{background:var(--accent-soft);border-color:var(--luci-line,rgba(148,163,255,.14));color:var(--text,#eef1ff);outline:none}
.luci-tsr-top{display:flex;align-items:center;gap:6px;min-width:0}
.luci-tsr-title{flex:1;min-width:0;font-size:11.5px;font-weight:650;color:var(--text,#eef1ff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-tsr-role{font-size:9px;text-transform:uppercase;letter-spacing:.06em;border:1px solid var(--luci-line2);border-radius:999px;padding:1px 5px;color:var(--text-3,#727aa4);flex-shrink:0}
.luci-tsr-role.user{color:var(--accent,#a493ec);border-color:var(--accent,#a493ec)}
.luci-tsr-role.assistant{color:var(--ok,#6fbf8b);border-color:var(--ok,#6fbf8b)}
.luci-tsr-time{font-size:9.5px;color:var(--text-3,#727aa4);white-space:nowrap;flex-shrink:0}
.luci-tsr-snippet{font-size:11px;line-height:1.45;color:var(--text-2,#aab2d6);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.luci-tsr-snippet mark{background:var(--accent-soft);color:var(--text,#eef1ff);border-radius:3px;padding:0 1px}
.luci-tsr-state{padding:10px 11px;font-size:11.5px;line-height:1.5;color:var(--text-3,#727aa4);text-align:center}
.luci-tsr-count{padding:4px 8px 2px;font-size:9.5px;text-transform:uppercase;letter-spacing:.09em;color:var(--text-3,#727aa4)}
.luci-tsr-filters{display:flex;align-items:center;gap:5px;padding:2px 5px 4px;flex-wrap:wrap}
.luci-tsr-filter{flex:1;min-width:0;height:26px;padding:0 6px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:8px;background:var(--bg-sunken,rgba(0,0,0,.18));color:var(--text-2,#aab2d6);font:10.5px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);outline:none;cursor:pointer;box-sizing:border-box}
.luci-tsr-filter:focus{border-color:var(--accent,#a493ec);box-shadow:0 0 0 2px var(--accent-soft,rgba(164,147,236,.22))}
.luci-tsr-results{display:flex;flex-direction:column;gap:4px;min-height:0}
.luci-tsr-recent-head{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 8px 2px}
.luci-tsr-clear-recent{border:0;background:none;color:var(--text-3,#727aa4);font:9.5px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);cursor:pointer;padding:2px 4px;border-radius:6px}
.luci-tsr-clear-recent:hover{color:var(--text,#eef1ff);background:var(--luci-soft,rgba(255,255,255,.06))}
.luci-tsr-recent-row{display:flex;align-items:center;gap:7px;width:100%;min-width:0;border:1px solid transparent;border-radius:10px;background:none;color:var(--text-2,#aab2d6);padding:7px 9px;text-align:left;cursor:pointer;font:11px/1.4 var(--font-ui,"Segoe UI",system-ui,sans-serif);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;box-sizing:border-box}
.luci-tsr-recent-row:hover,.luci-tsr-recent-row:focus-visible{background:var(--accent-soft);border-color:var(--luci-line,rgba(148,163,255,.14));color:var(--text,#eef1ff);outline:none}
.luci-thread-search-hit{outline:2px solid var(--accent,#a493ec)!important;outline-offset:2px;border-radius:14px;animation:luci-thread-search-flash 1.4s ease-out}
@keyframes luci-thread-search-flash{0%{box-shadow:0 0 0 8px var(--accent-soft)}100%{box-shadow:0 0 0 0 transparent}}
.luci-thread-search-mark{background:var(--accent-soft);color:var(--text,#eef1ff);border-radius:3px;padding:0 1px}
`;
    document.head.appendChild(style);
  };
  const escapeRegExp=value=>String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const formatTime=value=>{
    const ms=Number(value)||0;
    if(!ms)return '';
    try{
      return new Date(ms).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
    }catch{return ''}
  };
  const appendHighlighted=(container,text,query)=>{
    const source=String(text||'');
    if(!query){container.textContent=source;return;}
    let pattern;
    try{pattern=new RegExp(escapeRegExp(query),'gi')}catch{container.textContent=source;return;}
    let last=0,found=false,match;
    while((match=pattern.exec(source))){
      if(!match[0]){pattern.lastIndex++;continue;}
      if(match.index>last)container.append(document.createTextNode(source.slice(last,match.index)));
      const mark=document.createElement('mark');
      mark.textContent=match[0];
      container.append(mark);
      last=match.index+match[0].length;
      found=true;
      if(pattern.lastIndex>200000)break;
    }
    if(!found){container.textContent=source;return;}
    if(last<source.length)container.append(document.createTextNode(source.slice(last)));
  };
  let input=null,cleanup=[],panel=null,query='',timer=null,seq=0,lastHit=null;
  let roleFilter='any',dateFilter='any',allResults=[],lastQuery='',resultList=null,resultCount=null;
  const RECENT_KEY='luci.recentThreadSearches';
  const MAX_RECENT=10;
  let recentsOpen=false,inputFocused=false,suppressRecents=false,suppressNextRecents=false,lastCompletedQuery='';
  let recentQueries=loadRecentQueries();
  function loadRecentQueries(){
    try{
      const raw=localStorage.getItem(RECENT_KEY);
      const list=raw?JSON.parse(raw):[];
      if(!Array.isArray(list))return [];
      const clean=[];
      for(const item of list){
        if(typeof item!=='string')continue;
        const q=item.trim();
        if(!q)continue;
        if(clean.some(x=>x.toLowerCase()===q.toLowerCase()))continue;
        clean.push(q);
        if(clean.length>=MAX_RECENT)break;
      }
      return clean;
    }catch{return []}
  }
  function saveRecentQueries(){
    try{
      if(recentQueries.length)localStorage.setItem(RECENT_KEY,JSON.stringify(recentQueries.slice(0,MAX_RECENT)));
      else localStorage.removeItem(RECENT_KEY);
    }catch{}
  }
  function rememberQuery(value){
    const q=String(value||'').trim();
    if(!q)return;
    recentQueries=[q,...recentQueries.filter(item=>item.toLowerCase()!==q.toLowerCase())].slice(0,MAX_RECENT);
    saveRecentQueries();
  }
  const sidebar=()=>document.querySelector('.sidebar:not(.collapsed)');
  const findRow=id=>{
    for(const row of document.querySelectorAll('.sidebar .th-row')){
      if(row.getAttribute('data-thread-id')===id)return row;
    }
    return null;
  };
  const setInputValue=(target,value)=>{
    try{
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;
      if(setter)setter.call(target,value);else target.value=value;
    }catch{target.value=value}
    target.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const ensurePanel=()=>{
    const side=sidebar();if(!side)return null;
    const search=side.querySelector('.sb-search');if(!search)return null;
    if(!panel||!panel.isConnected){panel=document.createElement('div');panel.className='luci-tsr-panel';panel.style.display='none';}
    if(panel.previousElementSibling!==search)search.insertAdjacentElement('afterend',panel);
    return panel;
  };
  const clearPanel=()=>{
    if(panel){panel.textContent='';panel.style.display='none';}
    resultList=null;resultCount=null;
    recentsOpen=false;
  };
  const resetFilters=()=>{
    roleFilter='any';dateFilter='any';allResults=[];lastQuery='';resultList=null;resultCount=null;
  };
  const hideRecentsPanel=()=>{
    recentsOpen=false;
    if(!query){
      if(panel){panel.textContent='';panel.style.display='none';}
      resultList=null;resultCount=null;
      const side=sidebar();
      const list=side?side.querySelector('.sb-list'):null;
      if(list)list.style.display='';
    }
  };
  const showRecentsPanel=()=>{
    if(!input||!inputFocused||suppressRecents)return false;
    if(String(input.value||'').trim())return false;
    if(!recentQueries.length){hideRecentsPanel();return false;}
    if(!ensurePanel())return false;
    panel.textContent='';
    const head=document.createElement('div');
    head.className='luci-tsr-recent-head';
    const label=document.createElement('span');
    label.className='luci-tsr-count';
    label.textContent='Recent searches';
    const clear=document.createElement('button');
    clear.type='button';
    clear.className='luci-tsr-clear-recent';
    clear.textContent='Clear recent';
    clear.title='Clear recent thread searches';
    clear.addEventListener('mousedown',event=>event.preventDefault());
    clear.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      recentQueries=[];
      saveRecentQueries();
      hideRecentsPanel();
      if(input)try{input.focus()}catch{}
    });
    head.append(label,clear);
    panel.append(head);
    for(const q of recentQueries){
      const row=document.createElement('button');
      row.type='button';
      row.className='luci-tsr-recent-row';
      row.textContent=q;
      row.title=q;
      row.addEventListener('mousedown',event=>event.preventDefault());
      row.addEventListener('click',event=>{
        event.preventDefault();
        event.stopPropagation();
        if(!input)return;
        rememberQuery(q);
        suppressRecents=false;
        setInputValue(input,q);
      });
      panel.append(row);
    }
    recentsOpen=true;
    resultList=null;resultCount=null;
    syncVisibility();
    return true;
  };
  const syncVisibility=()=>{
    const side=sidebar();if(!side)return;
    const list=side.querySelector('.sb-list');
    if(!panel||!panel.isConnected){if(query||recentsOpen)ensurePanel();}
    if(!panel)return;
    if(query){
      recentsOpen=false;
      panel.style.display='flex';
      if(list)list.style.display='none';
    }else if(recentsOpen&&panel.childElementCount){
      panel.style.display='flex';
      if(list)list.style.display='';
    }else{
      recentsOpen=false;
      panel.style.display='none';
      if(list)list.style.display='';
    }
  };
  const renderState=text=>{
    if(!ensurePanel())return;
    panel.textContent='';
    resultList=null;resultCount=null;
    const state=document.createElement('div');state.className='luci-tsr-state';state.textContent=text;panel.append(state);
    syncVisibility();
  };
  const highlightTarget=(element,needle)=>{
    if(!element)return;
    if(lastHit&&lastHit!==element){
      lastHit.classList.remove('luci-thread-search-hit');
      for(const mark of lastHit.querySelectorAll('.luci-thread-search-mark')){
        const parent=mark.parentNode;
        if(parent){parent.replaceChild(document.createTextNode(mark.textContent||''),mark);parent.normalize();}
      }
    }
    lastHit=element;
    element.classList.add('luci-thread-search-hit');
    if(needle){
      let pattern;
      try{pattern=new RegExp(escapeRegExp(needle),'gi')}catch{pattern=null;}
      if(pattern){
        const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT,{acceptNode(node){
          if(!node.nodeValue||!node.nodeValue.trim())return NodeFilter.FILTER_REJECT;
          const parent=node.parentElement;
          if(parent&&/^(MARK|SCRIPT|STYLE|TEXTAREA|INPUT)$/.test(parent.tagName))return NodeFilter.FILTER_REJECT;
          pattern.lastIndex=0;
          return pattern.test(node.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
        }});
        pattern.lastIndex=0;
        const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
        for(const node of nodes){
          const source=node.nodeValue||'';
          pattern.lastIndex=0;
          const fragment=document.createDocumentFragment();
          let last=0,found=false,match;
          while((match=pattern.exec(source))){
            if(!match[0]){pattern.lastIndex++;continue;}
            if(match.index>last)fragment.append(document.createTextNode(source.slice(last,match.index)));
            const mark=document.createElement('mark');mark.className='luci-thread-search-mark';mark.textContent=match[0];fragment.append(mark);
            last=match.index+match[0].length;found=true;
            if(pattern.lastIndex>200000)break;
          }
          if(found){
            if(last<source.length)fragment.append(document.createTextNode(source.slice(last)));
            node.parentNode?.replaceChild(fragment,node);
          }
        }
      }
    }
    try{element.scrollIntoView({behavior:'smooth',block:'center'})}catch{try{element.scrollIntoView(true)}catch{}}
  };
  const openResult=(result,needle)=>{
    const threadId=String(result.threadId||'');
    const itemId=result.itemId!=null?String(result.itemId):'';
    const role=String(result.role||'');
    const title=String(result.threadTitle||'');
    const searchQuery=String(needle||'');
    const side=sidebar();
    const currentInput=side?side.querySelector('.sb-search input'):input;
    if(searchQuery)rememberQuery(searchQuery);
    query='';seq++;if(timer){clearTimeout(timer);timer=null;}
    lastCompletedQuery='';
    resetFilters();
    clearPanel();
    if(currentInput){
      suppressNextRecents=true;
      setInputValue(currentInput,'');
      suppressNextRecents=false;
    }
    syncVisibility();
    const deadline=Date.now()+4500;
    let earlierClicks=0;
    const waitForMessage=()=>{
      const row=findRow(threadId);
      if(row&&!row.classList.contains('on')&&Date.now()<deadline){setTimeout(waitForMessage,50);return;}
      if(role==='title'){
        const thread=document.querySelector('.thread');
        if(thread){
          if(thread.scrollTo)thread.scrollTo({top:0,behavior:'smooth'});else thread.scrollTop=0;
          if(row)highlightTarget(row,searchQuery);
          return;
        }
        if(Date.now()<deadline){setTimeout(waitForMessage,50);return;}
        return;
      }
      let target=null;
      if(itemId){
        for(const node of document.querySelectorAll('.thread [data-item-id]')){
          if(node.getAttribute('data-item-id')===itemId){target=node;break;}
        }
      }
      if(!target&&searchQuery){
        const lower=searchQuery.toLowerCase();
        for(const node of document.querySelectorAll('.thread .msg-user,.thread .msg-agent')){
          if((node.textContent||'').toLowerCase().includes(lower)){target=node;break;}
        }
      }
      if(target){highlightTarget(target,searchQuery);return;}
      if(itemId&&earlierClicks<8){
        const earlier=document.querySelector('.thread .show-earlier');
        if(earlier){earlierClicks++;earlier.click();}
      }
      if(Date.now()<deadline)setTimeout(waitForMessage,50);
    };
    const openRow=()=>{
      const row=findRow(threadId)||(()=>{
        if(!title)return null;
        for(const candidate of document.querySelectorAll('.sidebar .th-row')){
          const el=candidate.querySelector('.th-title');
          if(el&&el.textContent===title)return candidate;
        }
        return null;
      })();
      if(row){row.click();waitForMessage();return;}
      if(Date.now()<deadline){setTimeout(openRow,40);return;}
      waitForMessage();
    };
    openRow();
  };
  const filterResults=results=>{
    const now=Date.now();
    const todayDate=new Date();
    todayDate.setHours(0,0,0,0);
    const todayStart=todayDate.getTime();
    return results.filter(result=>{
      const role=String(result&&result.role||'').toLowerCase();
      if(roleFilter==='user'&&role!=='user')return false;
      if(roleFilter==='assistant'&&role!=='assistant')return false;
      if(dateFilter!=='any'){
        const ts=Number(result&&result.timestamp)||0;
        if(!ts)return false;
        if(dateFilter==='today'&&ts<todayStart)return false;
        if(dateFilter==='7d'&&ts<now-7*864e5)return false;
        if(dateFilter==='30d'&&ts<now-30*864e5)return false;
      }
      return true;
    });
  };
  const makeFilterSelect=(label,options,value,onChange)=>{
    const sel=document.createElement('select');
    sel.className='luci-tsr-filter';
    sel.setAttribute('aria-label',label);
    for(const [optValue,optLabel] of options){
      const opt=document.createElement('option');
      opt.value=optValue;
      opt.textContent=optLabel;
      sel.appendChild(opt);
    }
    sel.value=value;
    sel.addEventListener('change',()=>{try{onChange(sel.value)}catch{}});
    return sel;
  };
  const buildFilterBar=()=>{
    const bar=document.createElement('div');
    bar.className='luci-tsr-filters';
    const roleSelect=makeFilterSelect('Filter by message role',[['any','Any'],['user','User'],['assistant','Assistant']],roleFilter,value=>{roleFilter=value;renderFiltered();});
    const dateSelect=makeFilterSelect('Filter by date range',[['any','Any time'],['today','Today'],['7d','Last 7 days'],['30d','Last 30 days']],dateFilter,value=>{dateFilter=value;renderFiltered();});
    bar.append(roleSelect,dateSelect);
    return bar;
  };
  const renderFiltered=()=>{
    if(!resultList)return;
    const filtered=filterResults(allResults);
    const hasFilters=roleFilter!=='any'||dateFilter!=='any';
    if(resultCount){
      const total=allResults.length;
      if(!total)resultCount.textContent='0 matches';
      else if(hasFilters)resultCount.textContent=filtered.length+' of '+total+(total===1?' match':' matches');
      else resultCount.textContent=total+(total===1?' match':' matches');
    }
    resultList.textContent='';
    if(!allResults.length){
      const empty=document.createElement('div');
      empty.className='luci-tsr-state';
      empty.textContent='No matches for “'+lastQuery+'”.';
      resultList.append(empty);
      syncVisibility();
      return;
    }
    if(!filtered.length){
      const empty=document.createElement('div');
      empty.className='luci-tsr-state';
      empty.textContent='No results match these filters.';
      resultList.append(empty);
      syncVisibility();
      return;
    }
    const labels={title:'Title',user:'User',assistant:'Assistant'};
    for(const result of filtered){
      const row=document.createElement('button');row.type='button';row.className='luci-tsr-row';
      const top=document.createElement('div');top.className='luci-tsr-top';
      const title=document.createElement('span');title.className='luci-tsr-title';title.textContent=String(result.threadTitle||'Untitled thread');
      const role=String(result.role||'');const roleEl=document.createElement('span');roleEl.className='luci-tsr-role '+role;roleEl.textContent=labels[role]||role;
      const time=document.createElement('span');time.className='luci-tsr-time';time.textContent=formatTime(result.timestamp);
      top.append(title,roleEl,time);
      const snippet=document.createElement('div');snippet.className='luci-tsr-snippet';
      appendHighlighted(snippet,String(result.snippet||''),lastQuery);
      row.append(top,snippet);
      row.title=title.textContent;
      row.addEventListener('click',()=>openResult(result,lastQuery));
      resultList.append(row);
    }
    syncVisibility();
  };
  const renderResults=(searchQuery,results)=>{
    lastQuery=String(searchQuery||'');
    allResults=Array.isArray(results)?results.filter(result=>result&&typeof result==='object'):[];
    if(!ensurePanel())return;
    panel.textContent='';
    panel.append(buildFilterBar());
    resultCount=document.createElement('div');
    resultCount.className='luci-tsr-count';
    resultList=document.createElement('div');
    resultList.className='luci-tsr-results';
    panel.append(resultCount,resultList);
    renderFiltered();
  };
  const handleQuery=value=>{
    const next=String(value||'').trim();
    query=next;seq++;if(timer){clearTimeout(timer);timer=null;}
    if(!next){
      if(lastCompletedQuery)rememberQuery(lastCompletedQuery);
      lastCompletedQuery='';
      resetFilters();
      recentsOpen=false;
      if(inputFocused&&!suppressRecents&&showRecentsPanel())return;
      hideRecentsPanel();
      syncVisibility();
      return;
    }
    recentsOpen=false;
    renderState('Searching…');
    const mine=seq;
    timer=setTimeout(async()=>{
      try{
        const results=await invokeArgs('threads_search',{query:next});
        if(mine!==seq)return;
        lastCompletedQuery=next;
        renderResults(next,Array.isArray(results)?results:[]);
      }catch(error){
        if(mine!==seq)return;
        renderState('Search failed: '+String(error&&error.message||error||'Unknown error'));
      }
    },200);
  };
  const bindInput=target=>{
    const onInput=()=>{
      const suppress=suppressNextRecents;
      suppressNextRecents=false;
      suppressRecents=suppress;
      handleQuery(target.value);
    };
    const onFocus=()=>{
      inputFocused=true;
      suppressRecents=false;
      if(!String(target.value||'').trim())showRecentsPanel();
    };
    const onBlur=()=>{
      inputFocused=false;
      const val=String(target.value||'').trim();
      if(val)rememberQuery(val);
      setTimeout(()=>{
        if(!inputFocused&&!query)hideRecentsPanel();
      },120);
    };
    const onKeyDown=event=>{
      if(event.key==='Enter'&&String(target.value||'').trim()){
        event.preventDefault();
        rememberQuery(target.value);
        return;
      }
      if(event.key==='Escape'){
        if(query||recentsOpen){
          event.preventDefault();event.stopPropagation();
          if(query){
            if(lastCompletedQuery)rememberQuery(lastCompletedQuery);
            query='';seq++;if(timer){clearTimeout(timer);timer=null;}
            lastCompletedQuery='';
            resetFilters();
            suppressNextRecents=true;
            setInputValue(target,'');
            suppressNextRecents=false;
            clearPanel();syncVisibility();
          }else{
            suppressRecents=true;
            hideRecentsPanel();
          }
        }
      }
    };
    target.addEventListener('input',onInput);
    target.addEventListener('focus',onFocus);
    target.addEventListener('blur',onBlur);
    target.addEventListener('keydown',onKeyDown);
    target.placeholder='Search threads and messages';
    target.title='Search threads by title and message text';
    target.setAttribute('aria-label','Search threads and messages');
    cleanup.push(()=>{
      target.removeEventListener('input',onInput);
      target.removeEventListener('focus',onFocus);
      target.removeEventListener('blur',onBlur);
      target.removeEventListener('keydown',onKeyDown);
    });
    if(document.activeElement===target)inputFocused=true;
    if(target.value&&target.value.trim())handleQuery(target.value);
  };
  const detachInput=()=>{
    for(const fn of cleanup){try{fn()}catch{}}
    cleanup=[];input=null;inputFocused=false;recentsOpen=false;
  };
  const attach=()=>{
    const side=sidebar();
    if(!side){
      detachInput();
      if(panel){panel.remove();panel=null;}
      query='';if(timer){clearTimeout(timer);timer=null;}
      lastCompletedQuery='';
      resetFilters();
      recentsOpen=false;
      return;
    }
    const search=side.querySelector('.sb-search');
    const nextInput=search?search.querySelector('input'):null;
    if(!nextInput){detachInput();return;}
    if(input!==nextInput){detachInput();input=nextInput;bindInput(input);}
    if(!ensurePanel())return;
    if(query&&panel&&!panel.childElementCount&&input)handleQuery(input.value);
    else if(recentsOpen&&inputFocused&&input&&!String(input.value||'').trim()&&panel&&!panel.childElementCount)showRecentsPanel();
    else syncVisibility();
  };
  let scheduled=false;
  const scheduleAttach=()=>{
    if(scheduled)return;scheduled=true;
    requestAnimationFrame(()=>{scheduled=false;try{attach()}catch{}});
  };
  ensureStyle();
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    if(query){
      event.preventDefault();event.stopPropagation();
      if(lastCompletedQuery)rememberQuery(lastCompletedQuery);
      query='';seq++;if(timer){clearTimeout(timer);timer=null;}
      lastCompletedQuery='';
      resetFilters();
      suppressNextRecents=true;
      if(input)setInputValue(input,'');
      suppressNextRecents=false;
      clearPanel();syncVisibility();
      return;
    }
    if(recentsOpen){
      event.preventDefault();event.stopPropagation();
      suppressRecents=true;
      hideRecentsPanel();
    }
  },true);
  new MutationObserver(scheduleAttach).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  scheduleAttach();
})();


(function(){
  if(window.__luciCommandPalette)return;
  window.__luciCommandPalette=true;
  const isMac=/Mac|iPhone|iPad|iPod/.test((navigator&&navigator.platform)||'')||/Macintosh|Mac OS X/.test((navigator&&navigator.userAgent)||'');
  const modKey=key=>isMac?'⌘'+key:'Ctrl+'+key;
  const RECENT_KEY='luci.commandPalette.recent';
  const SETTINGS_SECTIONS=[
    {id:'setup',label:'Setup',icon:'settings'},
    {id:'appearance',label:'Appearance',icon:'sun'},
    {id:'agent',label:'Agent',icon:'robot'},
    {id:'localai',label:'Local AI',icon:'cube'},
    {id:'voice',label:'Voice input',icon:'mic'},
    {id:'memory',label:'Memory',icon:'memory'},
    {id:'remote',label:'Remote access',icon:'globe'},
    {id:'studio',label:'Roblox Studio',icon:'cube'},
    {id:'safety',label:'Safety & review',icon:'shield'},
    {id:'shortcuts',label:'Shortcuts',icon:'keyboard'},
    {id:'about',label:'About',icon:'info'}
  ];
  const DEFAULT_TEMPLATES=[
    {id:'code-review',name:'Code review',text:'Review the current changes for bugs, edge cases and regressions. List issues with file and line references and suggest fixes; do not edit files until I confirm.'},
    {id:'bug-fix',name:'Bug fix',text:'Investigate and fix this bug. Find the root cause first, explain it briefly, then make the smallest safe fix and verify it.'},
    {id:'feature-plan',name:'Feature plan',text:'Plan this feature before coding: outline the files to change, steps, risks and how to test it.'},
    {id:'write-tests',name:'Write tests',text:'Add focused tests for this change and run them. Report failures with the exact command and output.'}
  ];
  const ICONS={
    search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    thread:'<path d="M4 5h16v10H8l-4 4z"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    folder:'<path d="M3 6h6l2 2h10v11H3z"/>',
    play:'<path d="M8 5l11 7-11 7z"/>',
    stop:'<rect x="6" y="6" width="12" height="12" rx="1"/>',
    export:'<path d="M12 3v12M7 8l5-5 5 5M5 21h14"/>',
    import:'<path d="M12 15V3M7 10l5 5 5-5M5 21h14"/>',
    template:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    skill:'<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 0-3 3z"/><path d="M8 8h7M8 12h7"/>',
    cube:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    robot:'<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M9 13h.01M15 13h.01M9 3h6M12 3v5"/>',
    mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
    memory:'<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14 0 18M12 3c-3 3.5-3 14 0 18"/>',
    shield:'<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="m9 12 2 2 4-4"/>',
    keyboard:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>'
  };
  let open=false,activeIndex=0,query='',visible=[];
  let overlay=null,panelEl=null,inputEl=null,listEl=null;
  let threadsData=[],skillsData=[],templatesData=[];
  let staticCommands=[],loadSeq=0,toastTimer=null;
  let staticMap={};

  function make(tag,cls,text){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  }
  function icon(name,size){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('width',String(size||16));
    svg.setAttribute('height',String(size||16));
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','1.7');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML=ICONS[name]||ICONS.info;
    return svg;
  }
  function ensureStyle(){
    if(document.getElementById('luci-cmd-palette-style'))return;
    const style=document.createElement('style');
    style.id='luci-cmd-palette-style';
    style.textContent=`
.luci-cp-scrim{position:fixed;inset:0;z-index:13000;display:flex;align-items:flex-start;justify-content:center;padding:clamp(42px,12vh,120px) 16px 20px;box-sizing:border-box;background:radial-gradient(circle at 50% 22%,rgba(20,24,46,.55),rgba(3,5,12,.82));backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
[data-theme=light] .luci-cp-scrim{background:radial-gradient(circle at 50% 22%,rgba(30,34,66,.22),rgba(16,18,36,.48))}
.luci-cp-panel{width:min(680px,100%);max-height:min(72vh,640px);display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:20px;background:var(--luci-glass2,rgba(20,23,38,.96));color:var(--text,#eef1ff);font-family:var(--font-ui,"Segoe UI",system-ui,sans-serif);box-shadow:0 38px 100px rgba(0,0,0,.62),inset 0 1px 0 rgba(255,255,255,.07);backdrop-filter:blur(30px) saturate(1.4);-webkit-backdrop-filter:blur(30px) saturate(1.4)}
[data-theme=light] .luci-cp-panel{box-shadow:0 38px 100px rgba(30,40,90,.22),inset 0 1px 0 #fff}
.luci-cp-search{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--luci-line,rgba(148,163,255,.14));background:linear-gradient(180deg,var(--luci-soft,rgba(255,255,255,.05)),transparent);flex-shrink:0}
.luci-cp-search-ico{display:flex;align-items:center;justify-content:center;color:var(--accent,#a493ec);flex-shrink:0}
.luci-cp-input{flex:1;min-width:0;height:34px;background:transparent;border:0;outline:none;color:var(--text,#eef1ff);font:500 16px/1.4 var(--font-ui,"Segoe UI",system-ui,sans-serif);padding:0;letter-spacing:0}
.luci-cp-input::placeholder{color:var(--text-3,#727aa4)}
.luci-cp-kbd{flex-shrink:0;font:10.5px/1 var(--font-mono,ui-monospace,monospace);color:var(--text-3,#727aa4);border:1px solid var(--luci-line,rgba(148,163,255,.14));background:var(--luci-soft,rgba(255,255,255,.05));border-radius:7px;padding:5px 7px;white-space:nowrap}
.luci-cp-list{flex:1;min-height:0;overflow-y:auto;padding:6px 8px 8px;scrollbar-width:thin}
.luci-cp-group{padding:8px 9px 4px;font-size:10px;font-weight:650;letter-spacing:.11em;text-transform:uppercase;color:var(--text-3,#727aa4)}
.luci-cp-row{display:flex;align-items:center;gap:10px;width:100%;min-width:0;border:1px solid transparent;border-radius:11px;background:none;color:var(--text-2,#aab2d6);padding:7px 9px;text-align:left;cursor:pointer;font:inherit}
.luci-cp-row:hover{background:var(--luci-soft,rgba(255,255,255,.05))}
.luci-cp-row.on{background:var(--accent-soft,rgba(164,147,236,.16));border-color:var(--luci-line2,rgba(148,163,255,.26));color:var(--text,#eef1ff);box-shadow:inset 0 0 0 1px var(--accent-soft,rgba(164,147,236,.16)),0 8px 24px rgba(0,0,0,.16)}
.luci-cp-row-ico{width:28px;height:28px;border-radius:9px;display:flex;align-items:center;justify-content:center;flex-shrink:0;border:1px solid var(--luci-line,rgba(148,163,255,.14));background:var(--luci-soft,rgba(255,255,255,.05));color:var(--text-2,#aab2d6)}
.luci-cp-row.on .luci-cp-row-ico{color:var(--accent,#a493ec);border-color:var(--luci-line2,rgba(148,163,255,.26));background:var(--accent-soft,rgba(164,147,236,.16))}
.luci-cp-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.luci-cp-row-title{font-size:12.5px;font-weight:600;color:var(--text,#eef1ff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-cp-row.on .luci-cp-row-title{color:var(--text,#eef1ff)}
.luci-cp-row-sub{font-size:11px;line-height:1.4;color:var(--text-3,#727aa4);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-cp-row-hint{flex-shrink:0;font:10px/1 var(--font-mono,ui-monospace,monospace);color:var(--text-3,#727aa4);border:1px solid var(--luci-line,rgba(148,163,255,.14));background:var(--luci-soft,rgba(255,255,255,.05));border-radius:6px;padding:4px 6px;white-space:nowrap}
.luci-cp-empty{padding:30px 16px;text-align:center;font-size:12px;line-height:1.6;color:var(--text-3,#727aa4)}
.luci-cp-foot{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:9px 14px;border-top:1px solid var(--luci-line,rgba(148,163,255,.14));background:var(--luci-soft,rgba(255,255,255,.05));color:var(--text-3,#727aa4);font-size:10.5px;flex-shrink:0}
.luci-cp-foot .grow{flex:1}
.luci-cp-key{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.luci-cp-key kbd{font:10px/1 var(--font-mono,ui-monospace,monospace);border:1px solid var(--luci-line2,rgba(148,163,255,.26));background:var(--bg-sunken,#080a12);border-radius:5px;padding:3px 5px;color:var(--text-2,#aab2d6)}
.luci-cp-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:13050;max-width:min(440px,calc(100vw - 32px));padding:9px 14px;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:12px;background:var(--luci-glass2,rgba(20,23,38,.96));color:var(--text,#eef1ff);font:12px/1.45 var(--font-ui,"Segoe UI",system-ui,sans-serif);text-align:center;box-shadow:0 18px 46px rgba(0,0,0,.48);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)}
.luci-cp-toast.err{color:var(--err,#e5716a);border-color:var(--err,#e5716a)}
@media (max-width:680px){.luci-cp-scrim{padding-top:36px}.luci-cp-panel{max-height:78vh}.luci-cp-row-hint{display:none}}
`;
    document.head.appendChild(style);
  }
  function toast(message,kind){
    try{
      ensureStyle();
      let el=document.querySelector('.luci-cp-toast');
      if(!el){el=make('div','luci-cp-toast');el.setAttribute('role','status');document.body.appendChild(el)}
      el.classList.toggle('err',kind==='err');
      el.textContent=String(message||'');
      if(toastTimer)clearTimeout(toastTimer);
      toastTimer=setTimeout(()=>{try{el.remove()}catch{}},2800);
    }catch{}
  }
  function wait(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
  function waitFor(fn,timeout){
    return new Promise(resolve=>{
      const start=Date.now();
      const tick=()=>{
        let value=null;
        try{value=fn()}catch{}
        if(value)return resolve(value);
        if(Date.now()-start>=(timeout||1500))return resolve(null);
        setTimeout(tick,30);
      };
      tick();
    });
  }
  function hasTauri(){
    return !!(window.__TAURI_INTERNALS__&&typeof window.__TAURI_INTERNALS__.invoke==='function');
  }
  function tauriInvoke(command,args){
    if(!hasTauri())return Promise.reject(Error('Open the desktop app to use this action.'));
    try{return window.__TAURI_INTERNALS__.invoke(command,args||{});}catch(error){return Promise.reject(error);}
  }
  function bridgeRequest(route,payload){
    let token='';
    try{token=localStorage.getItem('lu.bridge.token')||''}catch{}
    const headers={'Content-Type':'application/json'};
    if(token)headers['x-luci-token']=token;
    return fetch('http://127.0.0.1:49353/'+route,{
      method:'POST',
      credentials:'omit',
      redirect:'error',
      cache:'no-store',
      headers,
      body:JSON.stringify(payload||{}),
      signal:AbortSignal.timeout(2000)
    }).then(async response=>{
      const text=await response.text();
      let data=null;
      try{data=text?JSON.parse(text):null}catch{}
      if(!response.ok)throw Error((data&&data.error)||('HTTP '+response.status));
      return data;
    });
  }
  function cssEscape(value){
    try{return window.CSS&&typeof CSS.escape==='function'?CSS.escape(String(value)):String(value).replace(/["\\]/g,'\\$&')}catch{return String(value).replace(/["\\]/g,'\\$&')}
  }
  function setInputValue(input,value){
    try{
      const desc=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
      if(desc&&desc.set)desc.set.call(input,value);else input.value=value;
    }catch{input.value=value}
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function findButtonByTitle(re){
    const buttons=[...document.querySelectorAll('button')];
    for(const btn of buttons){
      const title=btn.getAttribute('title')||btn.getAttribute('aria-label')||'';
      if(re.test(title)&&!btn.disabled&&btn.getClientRects().length)return btn;
    }
    for(const btn of buttons){
      const title=btn.getAttribute('title')||btn.getAttribute('aria-label')||'';
      if(re.test(title)&&!btn.disabled)return btn;
    }
    return null;
  }
  function loadRecent(){
    try{
      const raw=localStorage.getItem(RECENT_KEY);
      const arr=raw?JSON.parse(raw):[];
      if(!Array.isArray(arr))return [];
      return arr.filter(item=>item&&typeof item==='object'&&typeof item.key==='string'&&typeof item.title==='string').slice(0,8);
    }catch{return []}
  }
  function saveRecent(list){
    try{localStorage.setItem(RECENT_KEY,JSON.stringify((Array.isArray(list)?list:[]).slice(0,8)))}catch{}
  }
  function recordRecent(cmd){
    if(!cmd||!cmd.key)return;
    const entry={key:cmd.key,kind:cmd.kind,id:cmd.id,title:String(cmd.title||''),sub:String(cmd.sub||'').slice(0,160)};
    if(cmd.kind==='template'&&typeof cmd.text==='string')entry.text=cmd.text.slice(0,4000);
    const list=loadRecent().filter(item=>item.key!==cmd.key);
    list.unshift(entry);
    saveRecent(list);
  }
  function localTemplates(){
    try{
      const raw=localStorage.getItem('lu.prompt.templates');
      if(!raw)return DEFAULT_TEMPLATES.map(t=>({...t}));
      const arr=JSON.parse(raw);
      if(!Array.isArray(arr))return DEFAULT_TEMPLATES.map(t=>({...t}));
      return arr.filter(t=>t&&typeof t==='object'&&typeof t.id==='string'&&typeof t.name==='string'&&typeof t.text==='string').map(t=>({id:t.id,name:t.name,text:t.text}));
    }catch{return DEFAULT_TEMPLATES.map(t=>({...t}))}
  }
  function normalizeTemplates(list){
    return (Array.isArray(list)?list:[]).filter(t=>t&&typeof t==='object'&&typeof t.id==='string'&&typeof t.name==='string'&&typeof t.text==='string').map(t=>({id:t.id,name:t.name,text:t.text}));
  }
  function normalizeSkills(list){
    return (Array.isArray(list)?list:[]).filter(s=>s&&typeof s==='object'&&typeof s.id==='string'&&s.enabled!==false).map(s=>({
      id:s.id,
      name:String(s.name||s.id),
      description:String(s.description||''),
      category:String(s.category||''),
      icon:String(s.icon||'book')
    }));
  }
  function clickNewThread(){
    const btn=findButtonByTitle(/^New thread\b/i);
    if(btn){btn.click();return;}
    try{window.dispatchEvent(new KeyboardEvent('keydown',{key:'n',ctrlKey:!isMac,metaKey:isMac,bubbles:true}));}catch{}
  }
  function clickExportThread(){
    const btn=findButtonByTitle(/^Export thread\b/i);
    if(!btn){toast('Open a thread to export.','err');return;}
    btn.click();
  }
  function clickImportThread(){
    const btn=findButtonByTitle(/^Import a thread\b/i);
    if(!btn){toast('Could not find the thread import button.','err');return;}
    btn.click();
  }
  function toggleTheme(){
    const btn=findButtonByTitle(/^Toggle theme\b/i);
    if(btn){btn.click();return;}
    try{window.dispatchEvent(new KeyboardEvent('keydown',{key:'l',ctrlKey:!isMac,metaKey:isMac,shiftKey:true,bubbles:true}));}catch{}
  }
  async function openInferenceFolder(){
    if(!hasTauri()){toast('Open the desktop app to use the inference folder.','err');return;}
    await tauriInvoke('qwen_setup_open_folder',{});
  }
  async function runQwenCommand(command){
    if(typeof window.__luciQwenCommand==='function')return window.__luciQwenCommand(command);
    const result=await tauriInvoke(command,{});
    if(result&&typeof result==='object'){
      try{window.dispatchEvent(new CustomEvent('luci-qwen-status',{detail:result}))}catch{}
    }
    return result;
  }
  async function localAiAction(command){
    let result=null;
    try{result=await runQwenCommand(command);}catch(error){toast(String(error&&error.message||error||'Local AI action failed.'),'err');return;}
    if(command==='qwen_stop'){toast('Local AI stopped.','ok');return;}
    if(result&&result.ready){toast('Local AI started.','ok');return;}
    if(result&&result.error){toast(String(result.error),'err');return;}
    if(result&&result.status==='starting'){toast('Starting Local AI…','ok');return;}
    toast(command==='qwen_start'?'Local AI start requested.':'Local AI request sent.','ok');
  }
  async function openSettingsSection(section){
    const label=section.label;
    let modal=document.querySelector('.settings[role="dialog"][aria-label="Settings"]');
    if(!modal){
      const btn=findButtonByTitle(/^Settings\b/i);
      if(!btn){toast('Could not find the Settings button.','err');return;}
      btn.click();
      modal=await waitFor(()=>document.querySelector('.settings[role="dialog"][aria-label="Settings"]'),1500);
    }
    if(!modal){toast('Could not open Settings.','err');return;}
    let target=null;
    const buttons=[...modal.querySelectorAll('nav button')];
    for(const btn of buttons){if((btn.textContent||'').trim()===label){target=btn;break}}
    if(!target){for(const btn of buttons){if((btn.textContent||'').trim().toLowerCase()===label.toLowerCase()){target=btn;break}}}
    if(!target){toast('Settings section not found: '+label,'err');return;}
    target.click();
  }
  async function activeThreadId(){
    const row=document.querySelector('.th-row.on[data-thread-id]');
    if(row){const id=row.getAttribute('data-thread-id');if(id)return id;}
    const heading=document.querySelector('.thread-head h1');
    const title=heading?(heading.textContent||'').trim():'';
    if(title&&hasTauri()){
      try{
        const rows=await tauriInvoke('threads_list',{});
        if(Array.isArray(rows)){
          const matches=rows.filter(t=>t&&String(t.title||'').trim()===title);
          if(matches.length===1&&typeof matches[0].id==='string')return matches[0].id;
        }
      }catch{}
    }
    return '';
  }
  async function attachSkill(skill){
    const id=await activeThreadId();
    if(!id){toast('Open a thread to attach a skill.','err');return;}
    let map={};
    try{
      const raw=localStorage.getItem('lu.cli.thread.skills');
      map=raw?JSON.parse(raw):{};
      if(!map||typeof map!=='object'||Array.isArray(map))map={};
    }catch{map={}}
    const current=Array.isArray(map[id])?map[id].filter(x=>typeof x==='string'):[];
    if(current.includes(skill.id)){toast('Skill already attached: '+(skill.name||skill.id),'ok');return;}
    map[id]=[...current,skill.id];
    try{localStorage.setItem('lu.cli.thread.skills',JSON.stringify(map))}catch{}
    try{window.dispatchEvent(new Event('lu-cli-saved'))}catch{}
    toast('Skill attached: '+(skill.name||skill.id),'ok');
  }
  function insertTemplate(template){
    const textarea=document.querySelector('.composer textarea');
    if(!textarea){toast('Open a thread to insert a template.','err');return;}
    const text=String(template&&template.text||'');
    try{
      const desc=window.HTMLTextAreaElement?Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value'):null;
      if(desc&&desc.set)desc.set.call(textarea,text);else textarea.value=text;
    }catch{textarea.value=text;}
    textarea.dispatchEvent(new Event('input',{bubbles:true}));
    try{textarea.focus();textarea.setSelectionRange(text.length,text.length)}catch{}
    toast('Template inserted: '+(template&&template.name||'prompt'),'ok');
  }
  async function openThread(thread){
    const id=String(thread&&thread.id||'');
    if(!id){toast('Thread not found.','err');return;}
    const selector='.th-row[data-thread-id="'+cssEscape(id)+'"]';
    let row=document.querySelector(selector);
    if(!row){
      const sidebar=document.querySelector('.sidebar');
      if(sidebar&&sidebar.classList.contains('collapsed')){
        const show=findButtonByTitle(/^Show threads\b/i);
        if(show){show.click();await wait(80);row=document.querySelector(selector);}
      }
    }
    if(!row){
      const search=document.querySelector('.sb-search input');
      if(search&&search.value){setInputValue(search,'');await wait(60);row=document.querySelector(selector);}
    }
    if(!row){
      const show=findButtonByTitle(/^Show threads\b/i);
      if(show){show.click();await wait(80);row=document.querySelector(selector);}
    }
    if(!row){toast('Could not find that thread.','err');return;}
    row.click();
  }
  function settingCommand(section){
    return {
      key:'setting:'+section.id,kind:'setting',id:section.id,group:'Actions',
      title:'Settings: '+section.label,
      sub:'Open the '+section.label+' settings section',
      icon:section.icon||'settings',
      keywords:'settings preferences '+section.label+' '+section.id,
      run:()=>openSettingsSection(section)
    };
  }
  function buildStaticCommands(){
    const list=[
      {key:'action:new-thread',kind:'action',id:'new-thread',group:'Actions',title:'New thread',sub:'Start a fresh thread',icon:'plus',hint:modKey('N'),keywords:'new thread create start',run:clickNewThread},
      ...SETTINGS_SECTIONS.map(settingCommand),
      {key:'action:export-thread',kind:'action',id:'export-thread',group:'Actions',title:'Export current thread',sub:'Download a Markdown report and JSON bundle',icon:'export',keywords:'export save download thread markdown json',run:clickExportThread},
      {key:'action:import-thread',kind:'action',id:'import-thread',group:'Actions',title:'Import thread',sub:'Create a thread from an export JSON bundle',icon:'import',keywords:'import load thread export bundle',run:clickImportThread},
      {key:'action:open-inference',kind:'action',id:'open-inference',group:'Actions',title:'Open inference folder',sub:'Show the local model and llama-server folder',icon:'folder',keywords:'open inference folder model llama server qwen',run:openInferenceFolder},
      {key:'action:start-local-ai',kind:'action',id:'start-local-ai',group:'Actions',title:'Start Local AI',sub:'Start llama-server on 127.0.0.1:49351',icon:'play',keywords:'start local ai qwen llama server runner',run:()=>localAiAction('qwen_start')},
      {key:'action:stop-local-ai',kind:'action',id:'stop-local-ai',group:'Actions',title:'Stop Local AI',sub:'Stop the local llama-server runner',icon:'stop',keywords:'stop local ai qwen llama server runner',run:()=>localAiAction('qwen_stop')},
      {key:'action:toggle-theme',kind:'action',id:'toggle-theme',group:'Actions',title:'Toggle theme',sub:'Switch between dark and light theme',icon:'sun',hint:isMac?'⌘⇧L':'Ctrl+Shift+L',keywords:'toggle theme dark light appearance color',run:toggleTheme}
    ];
    staticMap={};
    for(const cmd of list)staticMap[cmd.key]=cmd;
    return list;
  }
  function threadCommand(thread){
    const id=String(thread.id);
    const title=String(thread.title||'Untitled thread');
    return {
      key:'thread:'+id,kind:'thread',id,group:'Threads',title,
      sub:'Open thread',icon:'thread',hint:'Open',
      keywords:'thread '+title,
      run:()=>openThread({id,title})
    };
  }
  function skillCommand(skill){
    const id=String(skill.id);
    const name=String(skill.name||id);
    return {
      key:'skill:'+id,kind:'skill',id,group:'Skills',title:name,
      sub:skill.description||('Attach skill /'+id),
      icon:'skill',hint:'Attach',
      keywords:'skill attach '+id+' '+name+' '+(skill.description||''),
      run:()=>attachSkill({id,name})
    };
  }
  function templateCommand(template){
    const id=String(template.id);
    const name=String(template.name||id);
    const text=String(template.text||'');
    return {
      key:'template:'+id,kind:'template',id,group:'Templates',title:name,
      sub:text,icon:'template',hint:'Insert',text,
      keywords:'template prompt insert '+id+' '+name+' '+text,
      run:()=>insertTemplate({id,name,text})
    };
  }
  function recentToCommand(entry){
    if(!entry)return null;
    if(entry.kind==='action'||entry.kind==='setting')return staticMap[entry.key]||null;
    if(entry.kind==='thread')return threadCommand({id:entry.id,title:entry.title});
    if(entry.kind==='skill')return skillCommand({id:entry.id,name:entry.title});
    if(entry.kind==='template'){
      const found=templatesData.find(t=>String(t.id)===String(entry.id));
      if(found)return templateCommand(found);
      const text=String(entry.text||'');
      return {
        key:entry.key,kind:'template',id:entry.id,group:'Templates',title:entry.title,
        sub:text||entry.sub||'Prompt template',icon:'template',hint:'Insert',text,
        keywords:'template prompt insert '+entry.title+' '+text,
        run:()=>insertTemplate({id:entry.id,name:entry.title,text})
      };
    }
    return null;
  }
  function matches(cmd,terms){
    if(!terms.length)return true;
    const hay=((cmd.title||'')+' '+(cmd.sub||'')+' '+(cmd.keywords||'')+' '+(cmd.group||'')).toLowerCase();
    return terms.every(term=>hay.includes(term));
  }
  async function refreshDynamic(seq){
    const threadsPromise=(async()=>{
      try{
        if(hasTauri()){
          const rows=await tauriInvoke('threads_list',{});
          if(Array.isArray(rows)){
            return rows.filter(t=>t&&typeof t.id==='string').map(t=>({id:t.id,title:String(t.title||'Untitled thread')}));
          }
        }
      }catch{}
      return [...document.querySelectorAll('.sidebar .th-row[data-thread-id]')].map(row=>{
        const id=row.getAttribute('data-thread-id')||'';
        const titleEl=row.querySelector('.th-title');
        const title=(titleEl&&titleEl.textContent)||String(row.title||'Untitled thread').split('\n')[0];
        return id?{id,title}:null;
      }).filter(Boolean);
    })();
    const bridgePromise=(async()=>{
      try{return await bridgeRequest('skills',{});}catch{return null;}
    })();
    const results=await Promise.all([threadsPromise,bridgePromise]);
    if(seq!==loadSeq)return;
    const threads=Array.isArray(results[0])?results[0]:[];
    const bridge=results[1];
    let skills=bridge&&Array.isArray(bridge.skills)?normalizeSkills(bridge.skills):[];
    let templates=bridge&&Array.isArray(bridge.templates)?normalizeTemplates(bridge.templates):[];
    if(!skills.length&&hasTauri()){
      try{
        const res=await tauriInvoke('skills_list',{});
        if(Array.isArray(res))skills=normalizeSkills(res);
      }catch{}
    }
    if(!templates.length){
      try{
        const res=await bridgeRequest('template-list',{legacy:localTemplates()});
        if(res&&Array.isArray(res.templates))templates=normalizeTemplates(res.templates);
      }catch{}
    }
    if(!templates.length)templates=normalizeTemplates(localTemplates());
    if(seq!==loadSeq)return;
    threadsData=threads;
    skillsData=skills;
    templatesData=templates;
  }
  function setActive(index,scroll){
    activeIndex=index;
    if(!listEl)return;
    const rows=listEl.querySelectorAll('.luci-cp-row');
    rows.forEach((row,i)=>{
      const on=i===index;
      row.classList.toggle('on',on);
      row.setAttribute('aria-selected',on?'true':'false');
      if(on&&scroll){try{row.scrollIntoView({block:'nearest'})}catch{}}
    });
  }
  function moveActive(delta){
    if(!visible.length)return;
    const next=(activeIndex+delta+visible.length)%visible.length;
    setActive(next,true);
  }
  function render(preserveActive){
    if(!open||!listEl)return;
    const prevKey=preserveActive&&visible[activeIndex]?visible[activeIndex].key:'';
    const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const sections=[];
    if(!terms.length){
      const recent=loadRecent().map(recentToCommand).filter(Boolean);
      if(recent.length)sections.push({label:'Recent',items:recent});
    }
    const actions=staticCommands.filter(cmd=>matches(cmd,terms));
    if(actions.length)sections.push({label:'Actions',items:actions});
    if(terms.length){
      const matchedThreads=threadsData.map(threadCommand).filter(cmd=>matches(cmd,terms));
      if(matchedThreads.length)sections.push({label:'Threads',items:matchedThreads.slice(0,60)});
      const matchedSkills=skillsData.map(skillCommand).filter(cmd=>matches(cmd,terms));
      if(matchedSkills.length)sections.push({label:'Skills',items:matchedSkills});
      const matchedTemplates=templatesData.map(templateCommand).filter(cmd=>matches(cmd,terms));
      if(matchedTemplates.length)sections.push({label:'Templates',items:matchedTemplates});
    }else{
      if(threadsData.length)sections.push({label:'Threads',items:threadsData.slice(0,6).map(threadCommand)});
      if(skillsData.length)sections.push({label:'Skills',items:skillsData.slice(0,8).map(skillCommand)});
      if(templatesData.length)sections.push({label:'Templates',items:templatesData.slice(0,8).map(templateCommand)});
    }
    visible=[];
    listEl.textContent='';
    for(const section of sections){
      listEl.appendChild(make('div','luci-cp-group',section.label));
      for(const cmd of section.items){
        const index=visible.length;
        visible.push(cmd);
        const row=make('button','luci-cp-row');
        row.type='button';
        row.setAttribute('role','option');
        row.setAttribute('aria-selected','false');
        const ico=make('span','luci-cp-row-ico');
        ico.appendChild(icon(cmd.icon||'info',15));
        const text=make('span','luci-cp-row-text');
        text.appendChild(make('span','luci-cp-row-title',cmd.title||''));
        if(cmd.sub)text.appendChild(make('span','luci-cp-row-sub',cmd.sub));
        row.appendChild(ico);
        row.appendChild(text);
        if(cmd.hint)row.appendChild(make('span','luci-cp-row-hint',cmd.hint));
        row.addEventListener('mouseenter',()=>setActive(index,false));
        row.addEventListener('click',event=>{event.preventDefault();execute(cmd);});
        listEl.appendChild(row);
      }
    }
    if(!visible.length){
      listEl.appendChild(make('div','luci-cp-empty','No commands, threads, skills or templates match “'+query.trim()+'”.'));
      activeIndex=0;
      return;
    }
    let nextIndex=0;
    if(prevKey){const found=visible.findIndex(cmd=>cmd.key===prevKey);if(found>=0)nextIndex=found;}
    setActive(nextIndex,false);
  }
  async function execute(cmd){
    if(!cmd)return;
    closePalette();
    recordRecent(cmd);
    try{await cmd.run();}catch(error){toast(String(error&&error.message||error||'Action failed.'),'err');}
  }
  function closePalette(){
    if(!open)return;
    open=false;
    loadSeq++;
    if(overlay){try{overlay.remove()}catch{}}
    overlay=null;panelEl=null;inputEl=null;listEl=null;
    visible=[];activeIndex=0;
  }
  function openPalette(){
    if(open)return;
    ensureStyle();
    open=true;
    query='';
    activeIndex=0;
    const scrim=make('div','luci-cp-scrim');
    scrim.addEventListener('mousedown',event=>{if(event.target===scrim)closePalette();});
    const panel=make('div','luci-cp-panel');
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label','Command palette');
    const search=make('div','luci-cp-search');
    const searchIcon=make('span','luci-cp-search-ico');
    searchIcon.appendChild(icon('search',17));
    const input=document.createElement('input');
    input.type='text';
    input.className='luci-cp-input';
    input.placeholder='Search commands, threads, skills and templates…';
    input.autocomplete='off';
    input.spellcheck=false;
    input.setAttribute('aria-label','Search commands');
    input.addEventListener('input',()=>{query=input.value;activeIndex=0;render(false);});
    const kbd=make('span','luci-cp-kbd',modKey('K'));
    search.append(searchIcon,input,kbd);
    const list=make('div','luci-cp-list');
    list.setAttribute('role','listbox');
    list.setAttribute('aria-label','Command results');
    list.addEventListener('mousedown',event=>{
      const target=event.target&&event.target.closest?event.target.closest('button.luci-cp-row'):null;
      if(target)event.preventDefault();
    });
    const foot=make('div','luci-cp-foot');
    foot.appendChild(make('span','grow',''));
    const key=label=>{
      const wrap=make('span','luci-cp-key');
      wrap.appendChild(make('kbd',null,'↑'));
      wrap.appendChild(make('kbd',null,'↓'));
      wrap.appendChild(document.createTextNode(label));
      return wrap;
    };
    const enterWrap=make('span','luci-cp-key');
    enterWrap.appendChild(make('kbd',null,'↵'));
    enterWrap.appendChild(document.createTextNode('Run'));
    const escWrap=make('span','luci-cp-key');
    escWrap.appendChild(make('kbd',null,'Esc'));
    escWrap.appendChild(document.createTextNode('Close'));
    foot.appendChild(key('Navigate'));
    foot.appendChild(enterWrap);
    foot.appendChild(escWrap);
    panel.append(search,list,foot);
    scrim.appendChild(panel);
    document.body.appendChild(scrim);
    overlay=scrim;panelEl=panel;inputEl=input;listEl=list;
    render(false);
    requestAnimationFrame(()=>{try{input.focus()}catch{}});
    const seq=++loadSeq;
    refreshDynamic(seq).then(()=>{if(open&&seq===loadSeq)render(true);}).catch(()=>{});
  }
  function onKeyDown(event){
    const key=event.key;
    const modifier=isMac?event.metaKey:event.ctrlKey;
    if(modifier&&!event.altKey&&!event.shiftKey&&(key==='k'||key==='K')){
      event.preventDefault();
      event.stopPropagation();
      if(event.stopImmediatePropagation)event.stopImmediatePropagation();
      if(event.repeat)return;
      if(open)closePalette();else openPalette();
      return;
    }
    if(!open)return;
    if(key==='Escape'){
      event.preventDefault();
      event.stopPropagation();
      if(event.stopImmediatePropagation)event.stopImmediatePropagation();
      closePalette();
      return;
    }
    if(key==='ArrowDown'){
      event.preventDefault();
      event.stopPropagation();
      if(event.stopImmediatePropagation)event.stopImmediatePropagation();
      moveActive(1);
      return;
    }
    if(key==='ArrowUp'){
      event.preventDefault();
      event.stopPropagation();
      if(event.stopImmediatePropagation)event.stopImmediatePropagation();
      moveActive(-1);
      return;
    }
    if(key==='Enter'){
      event.preventDefault();
      event.stopPropagation();
      if(event.stopImmediatePropagation)event.stopImmediatePropagation();
      const cmd=visible[activeIndex];
      if(cmd)execute(cmd);
      return;
    }
    if(key==='Tab'){
      event.preventDefault();
      event.stopPropagation();
      if(event.stopImmediatePropagation)event.stopImmediatePropagation();
      return;
    }
  }
  function boot(){
    ensureStyle();
    staticCommands=buildStaticCommands();
    window.addEventListener('keydown',onKeyDown,true);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(typeof window.__luciLocalModelStream==='function')return;
  window.__luciLocalModelStream=async function(route,signal,payload,onDelta){
    const req=typeof window.__luciLocalAiRequest==='function'?window.__luciLocalAiRequest(route):{url:'http://127.0.0.1:49351/v1/'+route,model:'luci-qwen-coder'};
    const body={...payload,model:req.model||(payload&&payload.model)};
    const res=await fetch(req.url,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal,headers:{'Content-Type':'application/json','Accept':'text/event-stream'},body:JSON.stringify(body)});
    if(!res.ok)throw Error(res.status===400?'Shorten your message or start a new thread.':'Local AI HTTP '+res.status);
    if(!res.body)throw Error('Local AI returned no stream.');
    const ct=(res.headers.get('content-type')||'').toLowerCase();
    if(ct.includes('application/json')){
      const data=await res.json();
      if(data&&data.error)throw Error(typeof data.error==='string'?data.error:(data.error.message||'Local AI error.'));
      const answer=data&&data.choices&&data.choices[0]&&data.choices[0].message?data.choices[0].message.content:'';
      if(typeof answer==='string'&&answer)onDelta(answer);
      return {content:typeof answer==='string'?answer:'',finishReason:data&&data.choices&&data.choices[0]?data.choices[0].finish_reason:null};
    }
    const reader=res.body.getReader(),dec=new TextDecoder();let buf='',full='',finishReason=null;
    const line=raw=>{
      const s=raw.trim();
      if(!s||!s.startsWith('data:'))return;
      const data=s.slice(5).trim();
      if(!data||data==='[DONE]')return;
      let obj;try{obj=JSON.parse(data)}catch{return}
      if(obj&&obj.error)throw Error(typeof obj.error==='string'?obj.error:(obj.error.message||'Local AI error.'));
      const choice=obj&&Array.isArray(obj.choices)?obj.choices[0]:null;
      if(!choice)return;
      if(choice.finish_reason)finishReason=choice.finish_reason;
      const delta=typeof choice.delta?.content==='string'?choice.delta.content:(typeof choice.message?.content==='string'?choice.message.content:'');
      if(delta){full+=delta;onDelta(delta);}
    };
    try{
      for(;;){
        if(signal&&signal.aborted)throw Error('Aborted');
        const {done,value}=await reader.read();
        if(done)break;
        buf+=dec.decode(value,{stream:true});
        let nl;
        while((nl=buf.indexOf('\n'))>=0){line(buf.slice(0,nl));buf=buf.slice(nl+1);}
      }
      buf+=dec.decode();
      if(buf.trim())line(buf);
    }catch(err){try{reader.cancel().catch(()=>{})}catch{};throw err}
    return {content:full,finishReason};
  };
})();


(function(){
  if(window.__luciThreadPins)return;
  window.__luciThreadPins=true;
  const PIN_KEY='luci.pinnedThreads';
  const ORDER_KEY='luci.pinnedThreadOrder';
  const pinned=new Set(loadPins());
  let pinnedOrder=loadOrder();
  let scheduled=false,suppressed=false,cleanupBusy=false;
  function loadPins(){
    try{
      const raw=localStorage.getItem(PIN_KEY);
      const list=raw?JSON.parse(raw):[];
      if(!Array.isArray(list))return [];
      return [...new Set(list.filter(id=>typeof id==='string'&&id.trim()).map(id=>id.trim()))];
    }catch{return []}
  }
  function savePins(){
    try{localStorage.setItem(PIN_KEY,JSON.stringify([...pinned]))}catch{}
  }
  function loadOrder(){
    try{
      const raw=localStorage.getItem(ORDER_KEY);
      const list=raw?JSON.parse(raw):[];
      if(!Array.isArray(list))return [];
      return [...new Set(list.filter(id=>typeof id==='string'&&id.trim()).map(id=>id.trim()))];
    }catch{return []}
  }
  function saveOrder(){
    try{
      const clean=[...new Set(pinnedOrder.filter(id=>typeof id==='string'&&id.trim()).map(id=>id.trim()))];
      if(clean.length)localStorage.setItem(ORDER_KEY,JSON.stringify(clean));
      else localStorage.removeItem(ORDER_KEY);
    }catch{}
  }
  function hasTauri(){
    return !!(window.__TAURI_INTERNALS__&&typeof window.__TAURI_INTERNALS__.invoke==='function');
  }
  function tauriInvoke(command,args){
    if(!hasTauri())return Promise.reject(Error('Desktop app required.'));
    try{return window.__TAURI_INTERNALS__.invoke(command,args||{});}catch(error){return Promise.reject(error);}
  }
  function ensureStyle(){
    if(document.getElementById('luci-pin-style'))return;
    const style=document.createElement('style');
    style.id='luci-pin-style';
    style.textContent=`
.luci-pin-hidden{display:none!important}
.luci-pin-empty-group{display:none!important}
.luci-pinned-group{margin-top:2px}
.luci-pin-btn{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
.luci-pin-btn svg{width:12px;height:12px;display:block}
.luci-pin-btn.on{color:var(--accent,#a493ec)!important}
.luci-pin-row .luci-pin-btn{color:var(--accent,#a493ec)!important}
.luci-pin-move-btn{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
.luci-pin-move-btn svg{width:11px;height:11px;display:block}
.luci-pin-move-btn:disabled{opacity:.32;cursor:default}
`;
    document.head.appendChild(style);
  }
  function escapeId(value){
    try{return window.CSS&&typeof CSS.escape==='function'?CSS.escape(String(value)):String(value).replace(/["\\]/g,'\\$&')}catch{return String(value).replace(/["\\]/g,'\\$&')}
  }
  function pinIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','12');
    svg.setAttribute('height','12');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','1.7');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="M9 4h6l-1 4 3 3v1H7v-1l3-3-1-4z"/><path d="M12 12v8"/>';
    return svg;
  }
  function makePinButton(id){
    const button=document.createElement('button');
    button.type='button';
    button.className='icon-btn sm luci-pin-btn';
    const pinnedNow=pinned.has(id);
    button.title=pinnedNow?'Unpin thread':'Pin thread';
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',pinnedNow?'true':'false');
    button.classList.toggle('on',pinnedNow);
    button.appendChild(pinIcon());
    button.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      togglePin(id);
    });
    button.addEventListener('dblclick',event=>event.stopPropagation());
    return button;
  }
  function moveIcon(direction){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','11');
    svg.setAttribute('height','11');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','1.8');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML=direction<0?'<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>':'<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>';
    return svg;
  }
  function syncMoveButton(button,index,total){
    if(!button)return;
    const up=button.dataset.luciPinMove==='up';
    const disabled=up?index<=0:index>=total-1;
    const label=up?'Move up':'Move down';
    if(button.disabled!==disabled)button.disabled=disabled;
    if(button.title!==label){button.title=label;button.setAttribute('aria-label',label);}
  }
  function makeMoveButton(id,direction,index,total){
    const button=document.createElement('button');
    button.type='button';
    button.className='icon-btn sm luci-pin-move-btn';
    button.dataset.luciPinMove=direction<0?'up':'down';
    button.appendChild(moveIcon(direction));
    syncMoveButton(button,index,total);
    button.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      movePinned(id,direction);
    });
    button.addEventListener('dblclick',event=>event.stopPropagation());
    return button;
  }
  function ensureMoveButtons(clone,id){
    const actions=clone.querySelector('.th-actions');
    if(!actions)return;
    let up=actions.querySelector('.luci-pin-move-btn[data-luci-pin-move="up"]');
    let down=actions.querySelector('.luci-pin-move-btn[data-luci-pin-move="down"]');
    const pinBtn=actions.querySelector('.luci-pin-btn');
    if(!up){
      up=makeMoveButton(id,-1,0,2);
      if(pinBtn)actions.insertBefore(up,pinBtn);else actions.insertBefore(up,actions.firstChild);
    }
    if(!down){
      down=makeMoveButton(id,1,1,2);
      const anchor=pinBtn&&pinBtn.parentNode===actions?pinBtn:null;
      if(anchor)actions.insertBefore(down,anchor);else actions.appendChild(down);
    }
  }
  function orderedPinnedRows(originals){
    const rows=originals||originalRows();
    const byId=new Map();
    for(const row of rows){
      const id=row.getAttribute('data-thread-id');
      if(id&&pinned.has(id))byId.set(id,row);
    }
    const list=[];const used=new Set();
    for(const id of pinnedOrder){
      const row=byId.get(id);
      if(row&&!used.has(id)){list.push(row);used.add(id);}
    }
    for(const row of rows){
      const id=row.getAttribute('data-thread-id');
      if(id&&byId.has(id)&&!used.has(id)){list.push(byId.get(id));used.add(id);}
    }
    return list;
  }
  function movePinned(id,direction){
    const ids=orderedPinnedRows().map(row=>row.getAttribute('data-thread-id')).filter(Boolean);
    const index=ids.indexOf(id);
    if(index<0)return;
    const next=index+direction;
    if(next<0||next>=ids.length)return;
    const swap=ids[index];ids[index]=ids[next];ids[next]=swap;
    pinnedOrder=ids;
    saveOrder();
    scheduleSync();
  }
  function togglePin(id){
    if(!id)return;
    if(pinned.has(id)){
      pinned.delete(id);
      if(pinnedOrder.includes(id)){
        pinnedOrder=pinnedOrder.filter(item=>item!==id);
        saveOrder();
      }
    }else{
      pinned.add(id);
    }
    savePins();
    scheduleSync();
  }
  function findOriginalRow(id){
    return document.querySelector('.sb-list .th-row[data-thread-id="'+escapeId(id)+'"]:not(.luci-pin-clone)');
  }
  function originalRows(){
    return [...document.querySelectorAll('.sb-list .th-row[data-thread-id]:not(.luci-pin-clone)')];
  }
  function cleanupDeleted(liveIds){
    let changed=false;
    for(const id of [...pinned])if(!liveIds.has(id)){pinned.delete(id);changed=true}
    let orderChanged=false;
    if(pinnedOrder.length){
      const next=pinnedOrder.filter(id=>liveIds.has(id)&&pinned.has(id));
      if(next.length!==pinnedOrder.length){pinnedOrder=next;orderChanged=true}
    }
    if(changed)savePins();
    if(orderChanged)saveOrder();
  }
  async function cleanupPinsFromStore(){
    if(!pinned.size||cleanupBusy||!hasTauri())return;
    cleanupBusy=true;
    try{
      const rows=await tauriInvoke('threads_list',{});
      if(Array.isArray(rows)){
        const live=new Set(rows.map(row=>row&&typeof row.id==='string'?row.id:'').filter(Boolean));
        let changed=false;
        for(const id of [...pinned])if(!live.has(id)){pinned.delete(id);changed=true}
        let orderChanged=false;
        if(pinnedOrder.length){
          const next=pinnedOrder.filter(id=>live.has(id)&&pinned.has(id));
          if(next.length!==pinnedOrder.length){pinnedOrder=next;orderChanged=true}
        }
        if(changed)savePins();
        if(orderChanged)saveOrder();
        if(changed||orderChanged)scheduleSync();
      }
    }catch{}
    finally{cleanupBusy=false}
  }
  function createPinnedClone(original,id){
    const clone=original.cloneNode(true);
    clone.classList.add('luci-pin-clone','luci-pin-row');
    clone.classList.remove('luci-pin-hidden','luci-arch-hidden','confirm');
    const actions=clone.querySelector('.th-actions');
    if(actions){
      actions.textContent='';
      const up=makeMoveButton(id,-1,0,2);
      const down=makeMoveButton(id,1,1,2);
      const button=makePinButton(id);
      button.classList.add('on');
      actions.append(up,down,button);
    }
    clone.addEventListener('click',event=>{
      const target=event.target;
      if(target&&target.closest&&target.closest('.luci-pin-btn,.luci-pin-move-btn'))return;
      event.preventDefault();
      event.stopPropagation();
      const row=findOriginalRow(id);
      if(row&&!row.classList.contains('confirm'))row.click();
    });
    clone.addEventListener('dblclick',event=>{event.preventDefault();event.stopPropagation();});
    return clone;
  }
  function syncPinnedClone(clone,original,id,index,total){
    clone.classList.toggle('on',original.classList.contains('on'));
    clone.classList.remove('luci-pin-hidden','luci-arch-hidden');
    if(clone.title!==original.title)clone.title=original.title;
    const pairs=[['.th-title','textContent'],['.th-place','textContent'],['.th-time','textContent']];
    for(const [selector,prop] of pairs){
      const from=original.querySelector(selector),to=clone.querySelector(selector);
      if(from&&to&&to[prop]!==from[prop])to[prop]=from[prop];
    }
    const originalDot=original.querySelector('.dot.busy, .th-pip');
    const cloneDot=clone.querySelector('.dot.busy, .th-pip');
    if(originalDot&&cloneDot&&cloneDot.className!==originalDot.className){
      cloneDot.replaceWith(originalDot.cloneNode(true));
    }
    ensureMoveButtons(clone,id);
    const actions=clone.querySelector('.th-actions');
    if(actions){
      syncMoveButton(actions.querySelector('.luci-pin-move-btn[data-luci-pin-move="up"]'),index,total);
      syncMoveButton(actions.querySelector('.luci-pin-move-btn[data-luci-pin-move="down"]'),index,total);
    }
    const button=clone.querySelector('.luci-pin-btn');
    if(button){
      const pinnedNow=pinned.has(id);
      const title=pinnedNow?'Unpin thread':'Pin thread';
      if(button.title!==title){
        button.title=title;
        button.setAttribute('aria-label',title);
        button.setAttribute('aria-pressed',pinnedNow?'true':'false');
        button.classList.toggle('on',pinnedNow);
      }
    }
  }
  function syncSidebar(){
    if(suppressed)return;
    suppressed=true;
    try{
      ensureStyle();
      const sidebar=document.querySelector('.sidebar:not(.collapsed)');
      const sbList=sidebar?sidebar.querySelector('.sb-list'):null;
      if(!sbList)return;
      const originals=originalRows();
      const liveIds=new Set(originals.map(row=>row.getAttribute('data-thread-id')).filter(Boolean));
      const search=sidebar.querySelector('.sb-search input');
      const filtering=!!(search&&search.value.trim());
      if(!filtering&&originals.length)cleanupDeleted(liveIds);
      for(const row of originals){
        const id=row.getAttribute('data-thread-id');
        if(!id)continue;
        const pinnedNow=pinned.has(id);
        row.classList.toggle('luci-pin-hidden',pinnedNow);
        const actions=row.querySelector('.th-actions');
        if(!actions)continue;
        let button=actions.querySelector('.luci-pin-btn');
        if(!button){
          button=makePinButton(id);
          actions.appendChild(button);
        }else{
          const title=pinnedNow?'Unpin thread':'Pin thread';
          if(button.title!==title){
            button.title=title;
            button.setAttribute('aria-label',title);
            button.setAttribute('aria-pressed',pinnedNow?'true':'false');
            button.classList.toggle('on',pinnedNow);
          }
        }
      }
      for(const group of [...sbList.children]){
        if(!group.classList||!group.classList.contains('sb-group')||group.classList.contains('luci-pinned-group'))continue;
        const rows=[...group.querySelectorAll('.th-row[data-thread-id]:not(.luci-pin-clone)')];
        const allHidden=rows.length>0&&rows.every(row=>row.classList.contains('luci-pin-hidden'));
        group.classList.toggle('luci-pin-empty-group',allHidden);
      }
      const pinnedRows=orderedPinnedRows(originals);
      let pinnedGroup=[...sbList.children].find(el=>el.classList&&el.classList.contains('luci-pinned-group'))||null;
      if(!pinnedRows.length){
        if(pinnedGroup)pinnedGroup.remove();
        return;
      }
      if(!pinnedGroup){
        pinnedGroup=document.createElement('div');
        pinnedGroup.className='sb-group luci-pinned-group';
        const label=document.createElement('div');
        label.className='menu-label';
        label.textContent='Pinned';
        pinnedGroup.append(label);
        sbList.insertBefore(pinnedGroup,sbList.firstChild);
      }
      const existing=new Map();
      for(const clone of [...pinnedGroup.querySelectorAll('.luci-pin-clone[data-thread-id]')])existing.set(clone.getAttribute('data-thread-id'),clone);
      const wanted=new Set();
      const desiredClones=[];
      for(let pinnedIndex=0;pinnedIndex<pinnedRows.length;pinnedIndex++){
        const original=pinnedRows[pinnedIndex];
        const id=original.getAttribute('data-thread-id');
        if(!id)continue;
        wanted.add(id);
        let clone=existing.get(id);
        if(!clone){
          clone=createPinnedClone(original,id);
          pinnedGroup.append(clone);
        }
        syncPinnedClone(clone,original,id,pinnedIndex,pinnedRows.length);
        desiredClones.push(clone);
      }
      for(const [id,clone] of existing)if(!wanted.has(id))clone.remove();
      const currentClones=[...pinnedGroup.children].filter(el=>el.classList&&el.classList.contains('luci-pin-clone'));
      let sameOrder=currentClones.length===desiredClones.length;
      if(sameOrder){
        for(let i=0;i<desiredClones.length;i++){
          if(currentClones[i]!==desiredClones[i]){sameOrder=false;break;}
        }
      }
      if(!sameOrder){for(const clone of desiredClones)pinnedGroup.appendChild(clone);}
    }finally{
      setTimeout(()=>{suppressed=false},0);
    }
  }
  function scheduleSync(){
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{scheduled=false;try{syncSidebar()}catch{}},0);
  }
  document.addEventListener('click',event=>{
    const target=event.target;
    const button=target&&target.closest?target.closest('.th-row.confirm button[title="Delete"]'):null;
    if(!button)return;
    const row=button.closest('.th-row');
    const id=row&&row.getAttribute('data-thread-id');
    if(id){
      let changed=false;
      if(pinned.delete(id)){savePins();changed=true;}
      if(pinnedOrder.includes(id)){
        pinnedOrder=pinnedOrder.filter(item=>item!==id);
        saveOrder();
        changed=true;
      }
      if(changed)scheduleSync();
    }
  },true);
  const boot=()=>{
    ensureStyle();
    new MutationObserver(scheduleSync).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','title']});
    scheduleSync();
    setTimeout(cleanupPinsFromStore,800);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciLuauHighlight)return;
  window.__luciLuauHighlight=true;
  const KEYWORDS=new Set('and break do else elseif end for function if in local not or repeat return then until while continue type export typeof'.split(' '));
  const BOOLS=new Set(['true','false','nil']);
  const BUILTINS=new Set('print warn error assert pcall xpcall select type typeof tostring tonumber ipairs pairs next rawget rawset rawequal rawlen setmetatable getmetatable unpack require loadstring collectgarbage newproxy gcinfo tick time wait delay spawn task math string table coroutine os debug bit32 utf8 buffer vector Instance TweenInfo Random RaycastParams OverlapParams PhysicalProperties NumberRange ColorSequence NumberSequence Font DateTime SharedTable'.split(' '));
  const GLOBALS=new Set('game workspace script Enum Color3 Vector2 Vector3 CFrame UDim UDim2 BrickColor Ray Region3 Path2D _G _VERSION shared'.split(' '));
  let scheduled=false;
  function ensureStyle(){
    if(document.getElementById('luci-luau-hl-style'))return;
    const style=document.createElement('style');
    style.id='luci-luau-hl-style';
    style.textContent=`
.luci-hl-kw{color:var(--accent,#a493ec);font-weight:500}
.luci-hl-bool{color:var(--accent,#a493ec)}
.luci-hl-str{color:#7ec8a2}
.luci-hl-num{color:#e0a96d}
.luci-hl-com{color:var(--text-3,#727aa4);font-style:italic}
.luci-hl-bi{color:#5eb7e7}
.luci-hl-global{color:#d98cc4}
[data-theme=light] .luci-hl-str{color:#1f7a52}
[data-theme=light] .luci-hl-num{color:#9a5a17}
[data-theme=light] .luci-hl-bi{color:#1d6fa5}
[data-theme=light] .luci-hl-global{color:#9a3e86}
`;
    document.head.appendChild(style);
  }
  function pushToken(tokens,pending,text,cls){
    if(!text)return;
    if(!cls){pending.text+=text;return}
    if(pending.text){tokens.push([pending.text,'']);pending.text=''}
    tokens.push([text,cls]);
  }
  function tokenizeLine(line,state){
    const tokens=[],pending={text:''};
    const i=0;
    let pos=0;
    while(pos<line.length){
      if(state.pending){
        const end=state.pending.close,cls=state.pending.cls;
        const closeAt=line.indexOf(end,pos);
        if(closeAt<0){pushToken(tokens,pending,line.slice(pos),cls);pos=line.length;break}
        pushToken(tokens,pending,line.slice(pos,closeAt+end.length),cls);
        pos=closeAt+end.length;state.pending=null;continue;
      }
      const rest=line.slice(pos);
      if(rest.startsWith('--')){
        const m=/^--\[(=*)\[/.exec(rest);
        if(m){
          const close=']'+m[1]+']';
          const closeAt=line.indexOf(close,pos+m[0].length);
          if(closeAt<0){pushToken(tokens,pending,line.slice(pos),'com');state.pending={close,cls:'com'};pos=line.length;break}
          pushToken(tokens,pending,line.slice(pos,closeAt+close.length),'com');
          pos=closeAt+close.length;continue;
        }
        pushToken(tokens,pending,line.slice(pos),'com');pos=line.length;break;
      }
      if(rest[0]==='['){
        const m=/^\[(=*)\[/.exec(rest);
        if(m){
          const close=']'+m[1]+']';
          const closeAt=line.indexOf(close,pos+m[0].length);
          if(closeAt<0){pushToken(tokens,pending,line.slice(pos),'str');state.pending={close,cls:'str'};pos=line.length;break}
          pushToken(tokens,pending,line.slice(pos,closeAt+close.length),'str');
          pos=closeAt+close.length;continue;
        }
      }
      const ch=rest[0];
      if(ch==='"'||ch==="'"||ch==='`'){
        let end=pos+1;
        while(end<line.length){
          const c=line[end];
          if(c==='\\'){end+=2;continue}
          end++;
          if(c===ch)break;
        }
        end=Math.min(end,line.length);
        pushToken(tokens,pending,line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(/[A-Za-z_]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_]/.test(line[end]))end++;
        const word=line.slice(pos,end);
        const cls=BOOLS.has(word)?'bool':KEYWORDS.has(word)?'kw':BUILTINS.has(word)?'bi':GLOBALS.has(word)?'global':'';
        pushToken(tokens,pending,word,cls);
        pos=end;continue;
      }
      if(/[0-9]/.test(ch)||(ch==='.'&&/[0-9]/.test(line[pos+1]||''))){
        let end=pos;
        if(ch==='0'&&/[xXbB]/.test(line[pos+1]||'')){
          end=pos+2;
          while(end<line.length&&/[0-9a-fA-F_]/.test(line[end]))end++;
        }else{
          while(end<line.length&&/[0-9_]/.test(line[end]))end++;
          if(line[end]==='.'){end++;while(end<line.length&&/[0-9_]/.test(line[end]))end++}
          if(/[eE]/.test(line[end]||'')){
            let exp=end+1;
            if(/[+-]/.test(line[exp]||''))exp++;
            if(/[0-9]/.test(line[exp]||'')){
              end=exp;
              while(end<line.length&&/[0-9_]/.test(line[end]))end++;
            }
          }
        }
        pushToken(tokens,pending,line.slice(pos,end),'num');
        pos=end;continue;
      }
      pushToken(tokens,pending,ch,'');
      pos++;
    }
    if(pending.text)tokens.push([pending.text,'']);
    return tokens;
  }
  function applyTokens(el,tokens){
    el.textContent='';
    const frag=document.createDocumentFragment();
    for(const [text,cls] of tokens){
      if(!text)continue;
      if(!cls){frag.appendChild(document.createTextNode(text));continue}
      const span=document.createElement('span');
      span.className='luci-hl-'+cls;
      span.textContent=text;
      frag.appendChild(span);
    }
    el.appendChild(frag);
  }
  function highlightLuau(){
    ensureStyle();
    const previews=document.querySelectorAll('.luci-wf-preview');
    for(const preview of previews){
      const name=preview.querySelector('.luci-wf-preview-name');
      const path=name?(name.getAttribute('title')||name.textContent||'').trim():'';
      if(!/\.(lua|luau)$/i.test(path))continue;
      const wrap=preview.querySelector('.luci-wf-codewrap');
      if(!wrap)continue;
      const rows=[...wrap.querySelectorAll('.luci-wf-coderow')];
      if(!rows.length)continue;
      if(wrap.dataset.luciHlPath===path&&wrap.dataset.luciHlRows===String(rows.length))continue;
      const state={pending:null};
      for(const row of rows){
        const code=row.querySelector('.luci-wf-codetext');
        if(!code)continue;
        const text=code.textContent||'';
        const tokens=tokenizeLine(text,state);
        applyTokens(code,tokens);
        code.dataset.luciHlPath=path;
      }
      wrap.dataset.luciHlPath=path;
      wrap.dataset.luciHlRows=String(rows.length);
    }
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{scheduled=false;try{highlightLuau()}catch{}},0);
  }
  const boot=()=>{
    ensureStyle();
    new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['title']});
    schedule();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciPromptHistory)return;
  window.__luciPromptHistory=true;
  const STORAGE_KEY='luci.promptHistory';
  const FAVORITES_KEY='luci.promptHistoryFavorites';
  const MAX_ENTRIES=50;
  const states=new WeakMap();
  function readAll(){
    try{
      const raw=localStorage.getItem(STORAGE_KEY);
      const parsed=raw?JSON.parse(raw):null;
      return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};
    }catch{return {}}
  }
  function writeAll(data){
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(data))}catch{}
  }
  function readFavoritesAll(){
    try{
      const raw=localStorage.getItem(FAVORITES_KEY);
      const parsed=raw?JSON.parse(raw):null;
      return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};
    }catch{return {}}
  }
  function writeFavoritesAll(data){
    try{localStorage.setItem(FAVORITES_KEY,JSON.stringify(data))}catch{}
  }
  function readHistory(key){
    const all=readAll();
    const list=Array.isArray(all[key])?all[key]:[];
    return list.filter(item=>typeof item==='string'&&item.trim().length>0).slice(-MAX_ENTRIES);
  }
  function readFavorites(key){
    const all=readFavoritesAll();
    const list=Array.isArray(all[key])?all[key]:[];
    return list.filter(item=>typeof item==='string'&&item.trim().length>0);
  }
  function writeFavorites(key,list){
    const all=readFavoritesAll();
    const clean=[...new Set(list.filter(item=>typeof item==='string'&&item.trim().length>0))];
    if(clean.length)all[key]=clean;
    else delete all[key];
    writeFavoritesAll(all);
  }
  function pruneFavorites(key,entries){
    const favs=readFavorites(key);
    if(!favs.length)return;
    const valid=new Set(entries);
    const next=favs.filter(item=>valid.has(item));
    if(next.length!==favs.length)writeFavorites(key,next);
  }
  function savePrompt(key,text){
    const prompt=String(text||'').trim();
    if(!prompt)return;
    const all=readAll();
    let list=Array.isArray(all[key])?all[key].filter(item=>typeof item==='string'&&item.trim().length>0):[];
    if(list[list.length-1]!==prompt){
      list=list.filter(item=>item!==prompt);
      list.push(prompt.slice(0,20000));
    }
    if(list.length>MAX_ENTRIES)list=list.slice(-MAX_ENTRIES);
    all[key]=list;
    writeAll(all);
    pruneFavorites(key,list);
  }
  function threadKey(){
    const row=document.querySelector('.th-row.on[data-thread-id]');
    if(row){const id=row.getAttribute('data-thread-id');if(id)return id}
    const heading=document.querySelector('.thread-head h1');
    const title=heading?(heading.textContent||'').trim():'';
    if(title)return 'title:'+title;
    return 'default';
  }
  function resetNav(){
    const ta=document.querySelector('.composer textarea');
    if(!ta)return;
    const state=states.get(ta);
    if(!state)return;
    state.key=threadKey();state.draft='';state.index=-1;state.entries=[];
  }
  function removePrompt(key,text){
    const all=readAll();
    let list=Array.isArray(all[key])?all[key]:[];
    const next=list.filter(item=>item!==text);
    if(next.length)all[key]=next.slice(-MAX_ENTRIES);
    else delete all[key];
    writeAll(all);
    const favs=readFavorites(key);
    if(favs.includes(text))writeFavorites(key,favs.filter(item=>item!==text));
    resetNav();
  }
  function clearHistory(key){
    const all=readAll();
    if(Object.prototype.hasOwnProperty.call(all,key)){delete all[key];writeAll(all)}
    const favs=readFavoritesAll();
    if(Object.prototype.hasOwnProperty.call(favs,key)){delete favs[key];writeFavoritesAll(favs)}
    resetNav();
  }
  function toggleFavorite(key,text){
    const prompt=String(text||'');
    if(!prompt)return false;
    const list=readHistory(key);
    if(!list.includes(prompt))return false;
    const favs=readFavorites(key);
    const has=favs.includes(prompt);
    writeFavorites(key,has?favs.filter(item=>item!==prompt):[...favs,prompt]);
    return !has;
  }
  window.__luciPromptHistoryApi={
    threadKey,
    read:key=>readHistory(typeof key==='string'?key:threadKey()),
    favorites:key=>readFavorites(typeof key==='string'?key:threadKey()),
    toggleFavorite,
    remove:removePrompt,
    clear:clearHistory,
    resetNav
  };
  function isMenuOpen(ta){
    const composer=ta.closest('.composer');
    if(composer&&composer.querySelector('.slash-menu'))return true;
    const mentionMenu=document.querySelector('.luci-mention-menu');
    if(mentionMenu&&!mentionMenu.hidden&&mentionMenu.childElementCount>0)return true;
    const val=String(ta.value||''),caret=typeof ta.selectionStart==='number'?ta.selectionStart:val.length;
    if(/(^|\s)@[A-Za-z0-9_.\/-]*$/.test(val.slice(0,caret)))return true;
    return false;
  }
  function setTextareaValue(ta,value){
    const desc=window.HTMLTextAreaElement?Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value'):null;
    const previous=window.__luciHistoryApplying;
    window.__luciHistoryApplying=true;
    try{
      try{if(desc&&desc.set)desc.set.call(ta,value);else ta.value=value}catch{ta.value=value}
      ta.dispatchEvent(new Event('input',{bubbles:true}));
    }finally{
      window.__luciHistoryApplying=previous;
    }
    const caret=String(value).length;
    try{ta.setSelectionRange(caret,caret)}catch{}
    setTimeout(()=>{try{if(document.activeElement===ta)ta.setSelectionRange(caret,caret)}catch{}},0);
  }
  function stateFor(ta,key){
    let state=states.get(ta);
    if(!state){state={key,draft:'',index:-1,applying:false,entries:[]};states.set(ta,state)}
    if(state.key!==key){state.key=key;state.draft='';state.index=-1;state.entries=[];}
    return state;
  }
  function loadEntries(state,key){
    state.entries=readHistory(key);
    return state.entries;
  }
  function inComposer(target){
    return !!target&&target.tagName==='TEXTAREA'&&target.closest&&target.closest('.composer');
  }
  function sendsOnEnter(ta){
    const composer=ta.closest('.composer');
    const btn=composer?(composer.querySelector('button.send:not(.stop)')||composer.querySelector('.queue-btn')):null;
    const title=btn?(btn.getAttribute('title')||''):'';
    if(!title)return true;
    if(/Ctrl\+Enter|⌘\+Enter|Cmd\+Enter/i.test(title))return false;
    return true;
  }
  function recordFrom(ta){
    if(!ta)return;
    const text=String(ta.value||'').trim();
    if(!text)return;
    const key=threadKey();
    savePrompt(key,text);
    const state=states.get(ta);
    if(state){state.key=key;state.index=-1;state.draft='';state.entries=[];}
    try{window.dispatchEvent(new CustomEvent('luci-prompt-sent',{detail:{key,text}}))}catch{}
  }
  document.addEventListener('keydown',ev=>{
    const ta=ev.target;
    if(!inComposer(ta))return;
    if(ev.isComposing||ev.keyCode===229)return;
    if(ev.key==='Enter'&&!ev.shiftKey&&!ev.altKey){
      if(isMenuOpen(ta))return;
      const wantsCtrl=ev.ctrlKey||ev.metaKey;
      if(wantsCtrl||sendsOnEnter(ta))recordFrom(ta);
      return;
    }
    if(ev.key!=='ArrowUp'&&ev.key!=='ArrowDown')return;
    if(ev.shiftKey||ev.altKey||ev.ctrlKey||ev.metaKey)return;
    if(typeof ta.selectionStart==='number'&&typeof ta.selectionEnd==='number'&&ta.selectionStart!==ta.selectionEnd)return;
    if(isMenuOpen(ta))return;
    const key=threadKey();
    const state=stateFor(ta,key);
    if(state.applying)return;
    const value=String(ta.value||'');
    const caret=typeof ta.selectionStart==='number'?ta.selectionStart:value.length;
    if(ev.key==='ArrowUp'){
      const onFirstLine=value.lastIndexOf('\n',caret-1)===-1;
      if(!(value.length===0||onFirstLine))return;
      const entries=loadEntries(state,key);
      if(!entries.length)return;
      if(state.index<0)state.draft=value;
      const next=state.index<0?entries.length-1:Math.min(entries.length-1,Math.max(0,state.index-1));
      ev.preventDefault();
      if(state.index>=0&&next===state.index)return;
      state.index=next;
      state.applying=true;
      try{setTextareaValue(ta,entries[next])}finally{state.applying=false}
      return;
    }
    if(state.index<0)return;
    const entries=loadEntries(state,key);
    if(!entries.length){state.index=-1;state.draft='';return;}
    const next=state.index+1;
    ev.preventDefault();
    state.applying=true;
    try{
      if(next>=entries.length){state.index=-1;setTextareaValue(ta,state.draft)}
      else{state.index=next;setTextareaValue(ta,entries[next])}
    }finally{state.applying=false}
  },true);
  document.addEventListener('click',ev=>{
    const target=ev.target;
    if(!target||!target.closest)return;
    const button=target.closest('.composer button');
    if(!button||button.disabled)return;
    const isSend=(button.classList.contains('send')&&!button.classList.contains('stop'))||button.classList.contains('queue-btn')||/^Ask\b/i.test((button.textContent||'').trim());
    if(!isSend)return;
    const composer=button.closest('.composer');
    const ta=composer?composer.querySelector('textarea'):null;
    if(ta)recordFrom(ta);
  },true);
  document.addEventListener('focusout',ev=>{
    const ta=ev.target;
    if(!inComposer(ta))return;
    const state=states.get(ta);
    if(!state)return;
    setTimeout(()=>{
      if(document.activeElement===ta)return;
      state.index=-1;state.draft='';state.entries=[];
    },0);
  },true);
})();


(function(){
  if(window.__luciThreadDrafts)return;
  window.__luciThreadDrafts=true;
  const STORAGE_KEY='luci.threadDrafts';
  const MAX_LEN=100000;
  const INDICATOR_DELAY=450;
  const INDICATOR_VISIBLE=1400;
  let applying=false;
  let scheduled=false;
  let lastKey=null;
  let lastTa=null;
  let indicatorTimer=null;
  let indicatorHideTimer=null;
  let styleAdded=false;
  function readAll(){
    try{
      const raw=localStorage.getItem(STORAGE_KEY);
      const parsed=raw?JSON.parse(raw):null;
      return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};
    }catch{return {}}
  }
  function writeAll(data){
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(data));return true}catch{return false}
  }
  function readDraft(key){
    const all=readAll();
    const value=all[key];
    return typeof value==='string'?value:'';
  }
  function saveDraft(key,text){
    const value=String(text||'');
    const all=readAll();
    if(!value.trim()){
      if(Object.prototype.hasOwnProperty.call(all,key)){delete all[key];return writeAll(all)}
      return true;
    }
    const stored=value.length>MAX_LEN?value.slice(0,MAX_LEN):value;
    if(all[key]===stored)return true;
    all[key]=stored;
    return writeAll(all);
  }
  function clearDraft(key){
    const all=readAll();
    if(Object.prototype.hasOwnProperty.call(all,key)){delete all[key];writeAll(all)}
  }
  function threadKey(){
    const row=document.querySelector('.th-row.on[data-thread-id]');
    if(row){const id=row.getAttribute('data-thread-id');if(id)return id}
    const heading=document.querySelector('.thread-head h1');
    const title=heading?(heading.textContent||'').trim():'';
    if(title)return 'title:'+title;
    return 'default';
  }
  function inComposer(target){
    return !!target&&target.tagName==='TEXTAREA'&&target.closest&&target.closest('.composer');
  }
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-draft-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-draft-style';
    style.textContent=`
.luci-draft-status{position:fixed;z-index:90;pointer-events:none;padding:1px 7px;border-radius:999px;font:10px/1.5 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);letter-spacing:.02em;color:var(--text-3,#8a90b8);background:var(--luci-glass2,rgba(24,26,40,.86));border:1px solid var(--luci-line2,rgba(255,255,255,.1));opacity:0;transform:translateY(1px);transition:opacity .18s ease,transform .18s ease}
.luci-draft-status.on{opacity:.95;transform:none}
@media (prefers-reduced-motion:reduce){.luci-draft-status{transition:none}}
`;
    document.head.appendChild(style);
  }
  function ensureIndicator(){
    ensureStyle();
    let el=document.getElementById('luci-draft-status');
    if(!el){
      el=document.createElement('div');
      el.id='luci-draft-status';
      el.className='luci-draft-status';
      el.setAttribute('role','status');
      el.setAttribute('aria-live','polite');
      el.textContent='Draft saved';
      document.body.appendChild(el);
    }
    return el;
  }
  function positionIndicator(el){
    const ta=document.querySelector('.composer textarea');
    const composer=ta?ta.closest('.composer'):null;
    if(!composer)return false;
    const rect=composer.getBoundingClientRect();
    if(!rect.width&&!rect.height)return false;
    el.style.right=Math.max(8,window.innerWidth-rect.right+2)+'px';
    el.style.top=Math.max(4,Math.min(window.innerHeight-20,rect.bottom+2))+'px';
    return true;
  }
  function hideIndicator(){
    if(indicatorTimer){clearTimeout(indicatorTimer);indicatorTimer=null}
    if(indicatorHideTimer){clearTimeout(indicatorHideTimer);indicatorHideTimer=null}
    const el=document.getElementById('luci-draft-status');
    if(el)el.classList.remove('on');
  }
  function showIndicator(){
    const ta=document.querySelector('.composer textarea');
    if(!ta)return;
    if(lastKey&&threadKey()!==lastKey)return;
    if(!String(ta.value||'').trim())return;
    const el=ensureIndicator();
    if(!positionIndicator(el))return;
    el.classList.add('on');
    clearTimeout(indicatorHideTimer);
    indicatorHideTimer=setTimeout(()=>{indicatorHideTimer=null;el.classList.remove('on')},INDICATOR_VISIBLE);
  }
  function scheduleIndicator(){
    if(indicatorTimer)clearTimeout(indicatorTimer);
    indicatorTimer=setTimeout(()=>{
      indicatorTimer=null;
      if(!document.hidden)showIndicator();
    },INDICATOR_DELAY);
  }
  function applyValue(ta,value){
    const desc=window.HTMLTextAreaElement?Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value'):null;
    applying=true;
    try{
      try{if(desc&&desc.set)desc.set.call(ta,value);else ta.value=value}catch{ta.value=value}
      ta.dispatchEvent(new Event('input',{bubbles:true}));
    }finally{
      applying=false;
    }
    const caret=String(value).length;
    try{ta.setSelectionRange(caret,caret)}catch{}
  }
  function syncDraft(){
    const ta=document.querySelector('.composer textarea');
    if(!ta){
      lastKey=null;lastTa=null;
      hideIndicator();
      return;
    }
    const key=threadKey();
    if(key===lastKey&&ta===lastTa)return;
    lastKey=key;lastTa=ta;
    hideIndicator();
    const draft=readDraft(key);
    if(String(ta.value||'')!==draft)applyValue(ta,draft);
  }
  function scheduleSync(){
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{scheduled=false;try{syncDraft()}catch{}},0);
  }
  document.addEventListener('input',ev=>{
    const ta=ev.target;
    if(!inComposer(ta))return;
    if(applying||window.__luciHistoryApplying)return;
    const key=threadKey();
    if(key!==lastKey||ta!==lastTa){lastKey=key;lastTa=ta}
    const value=String(ta.value||'');
    const ok=saveDraft(key,value);
    if(value.trim()&&ok)scheduleIndicator();
    else hideIndicator();
  },true);
  window.addEventListener('luci-prompt-sent',ev=>{
    const detail=ev&&ev.detail?ev.detail:{};
    const key=detail&&detail.key;
    if(!key)return;
    setTimeout(()=>{
      try{
        const ta=document.querySelector('.composer textarea');
        const active=threadKey();
        if(active===key&&ta){
          const current=String(ta.value||'');
          if(current.trim()){saveDraft(key,current);return}
        }
        clearDraft(key);
        if(key===lastKey)hideIndicator();
      }catch{}
    },80);
  });
  const isRelevant=record=>{
    const target=record.target;
    const el=target&&target.nodeType===1?target:(target&&target.parentElement);
    if(!el)return false;
    if(el.closest&&el.closest('.thread')&&!(el.closest&&el.closest('.thread-head')))return false;
    return true;
  };
  const boot=()=>{
    ensureStyle();
    new MutationObserver(records=>{
      for(const record of records){if(isRelevant(record)){scheduleSync();break}}
    }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class'],characterData:true});
    document.addEventListener('click',ev=>{
      const target=ev.target;
      if(!target||!target.closest)return;
      if(target.closest('.th-row')||target.closest('.sidebar'))scheduleSync();
    },true);
    window.addEventListener('luci-workspace-changed',scheduleSync);
    scheduleSync();
    setTimeout(scheduleSync,250);
    setTimeout(scheduleSync,900);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciFindInThread)return;
  window.__luciFindInThread=true;
  const HIGHLIGHT_CLASS='luci-find-mark';
  const IGNORE_SELECTOR='button,script,style,textarea,input,select,svg,details,.skills,.user-shots,.meta,.file-chip,.skill-chip,.code-head,.code-actions,.tl-tool,.tl-thought,.thought,.tool';
  let bar=null,inputEl=null,roleEl=null,countEl=null,prevBtn=null,nextBtn=null,closeBtn=null;
  let matches=[];
  let active=-1;
  let query='';
  let role='all';
  let previousFocus=null;
  let observer=null;
  let observedThread=null;
  let recomputeTimer=null;
  let styleAdded=false;
  const reduceMotion=()=>{try{return window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches}catch{return false}};
  const escapeRegExp=value=>String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const hasOpenOverlay=()=>{
    for(const selector of ['.settings[role="dialog"]','.luci-cp-scrim']){
      const el=document.querySelector(selector);
      if(!el)continue;
      const rect=el.getBoundingClientRect();
      if(rect.width>0||rect.height>0||el.offsetParent!==null)return true;
    }
    return false;
  };
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-find-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-find-style';
    style.textContent=`
.luci-find{position:fixed;z-index:120;display:flex;align-items:center;gap:6px;padding:6px 8px;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:12px;background:var(--luci-glass2,rgba(20,23,38,.96));color:var(--text,#eef1ff);font-family:var(--font-ui,"Segoe UI",system-ui,sans-serif);box-shadow:0 16px 40px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.06);backdrop-filter:blur(20px) saturate(1.3);-webkit-backdrop-filter:blur(20px) saturate(1.3)}
[data-theme=light] .luci-find{box-shadow:0 16px 40px rgba(30,40,90,.18),inset 0 1px 0 #fff}
.luci-find[hidden]{display:none}
.luci-find-input{flex:1;min-width:0;height:28px;padding:0 9px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:8px;background:var(--bg-sunken,rgba(0,0,0,.18));color:var(--text,#eef1ff);font:12px/1.4 var(--font-ui,"Segoe UI",system-ui,sans-serif);outline:none}
.luci-find-input:focus{border-color:var(--accent,#a493ec);box-shadow:0 0 0 3px var(--accent-soft,rgba(164,147,236,.22))}
.luci-find-input::placeholder{color:var(--text-3,#727aa4)}
.luci-find-role{height:28px;padding:0 4px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:8px;background:var(--bg-sunken,rgba(0,0,0,.18));color:var(--text-2,#aab2d6);font:11px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);outline:none;cursor:pointer;flex-shrink:0;max-width:82px}
.luci-find-role:focus{border-color:var(--accent,#a493ec);box-shadow:0 0 0 3px var(--accent-soft,rgba(164,147,236,.22))}
.luci-find-count{font:10.5px/1 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--text-3,#727aa4);white-space:nowrap;min-width:46px;text-align:right}
.luci-find button{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--text-2,#aab2d6);font:13px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);cursor:pointer;flex-shrink:0}
.luci-find button:hover:not(:disabled){background:var(--luci-soft,rgba(255,255,255,.07));color:var(--text,#eef1ff)}
.luci-find button:disabled{opacity:.35;cursor:default}
.luci-find-mark{background:var(--accent-soft,rgba(164,147,236,.28));color:inherit;border-radius:2px;padding:0 1px}
.luci-find-mark.current{background:var(--accent,#a493ec);color:#0b1020;box-shadow:0 0 0 2px var(--accent-soft,rgba(164,147,236,.22))}
@media (max-width:520px){.luci-find-count{min-width:38px}}
`;
    document.head.appendChild(style);
  }
  function positionBar(){
    if(!bar)return;
    const thread=document.querySelector('.thread');
    const rect=thread?thread.getBoundingClientRect():null;
    const vw=Math.max(320,window.innerWidth||document.documentElement.clientWidth||0);
    const vh=Math.max(320,window.innerHeight||document.documentElement.clientHeight||0);
    let width=Math.min(430,Math.max(280,vw-24));
    let right=12,top=12;
    if(rect&&(rect.width||rect.height)){
      width=Math.min(430,Math.max(280,Math.min(vw-24,rect.width-24)));
      const rightEdge=Math.min(vw-12,Math.max(12,rect.right-12));
      right=Math.max(12,vw-rightEdge);
      top=Math.max(8,Math.min(vh-48,rect.top+10));
    }
    bar.style.width=width+'px';
    bar.style.right=right+'px';
    bar.style.top=top+'px';
    bar.style.left='auto';
  }
  function detachObserver(){
    if(observer){observer.disconnect();observer=null}
    if(recomputeTimer){clearTimeout(recomputeTimer);recomputeTimer=null}
    observedThread=null;
  }
  function attachObserver(){
    if(observer)observer.disconnect();
    observedThread=document.querySelector('.thread');
    if(!observedThread||!bar||bar.hidden){observer=null;return}
    observer=new MutationObserver(records=>{
      if(!bar||bar.hidden)return;
      const threadNow=document.querySelector('.thread');
      let relevant=threadNow!==observedThread;
      if(!relevant&&threadNow){
        for(const record of records){
          const target=record.target;
          const el=target&&target.nodeType===1?target:(target&&target.parentElement);
          if(el&&threadNow.contains(el)){relevant=true;break}
        }
      }
      if(!relevant)return;
      observedThread=threadNow;
      if(!query)return;
      if(recomputeTimer)return;
      recomputeTimer=setTimeout(()=>{
        recomputeTimer=null;
        if(bar&&!bar.hidden&&query&&inputEl)runSearch();
      },160);
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});
  }
  function clearMarks(){
    for(const mark of [...document.querySelectorAll('.'+HIGHLIGHT_CLASS)]){
      const parent=mark.parentNode;
      if(!parent)continue;
      parent.replaceChild(document.createTextNode(mark.textContent||''),mark);
      parent.normalize();
    }
    matches=[];
    active=-1;
  }
  function updateCount(){
    if(!countEl)return;
    if(!query){countEl.textContent='0 / 0';if(prevBtn)prevBtn.disabled=true;if(nextBtn)nextBtn.disabled=true;return}
    if(!matches.length){
      countEl.textContent=role==='user'?'No user matches':role==='assistant'?'No assistant matches':'No matches';
      if(prevBtn)prevBtn.disabled=true;
      if(nextBtn)nextBtn.disabled=true;
      return;
    }
    if(prevBtn)prevBtn.disabled=false;
    if(nextBtn)nextBtn.disabled=false;
    countEl.textContent=(active>=0?active+1:0)+' / '+matches.length;
  }
  function setActiveMark(index,scroll){
    if(index<0||!matches[index])return;
    for(let i=0;i<matches.length;i++){
      if(i===index)matches[i].classList.add('current');
      else matches[i].classList.remove('current');
    }
    active=index;
    if(scroll){
      const mark=matches[index];
      try{mark.scrollIntoView({behavior:reduceMotion()?'auto':'smooth',block:'center',inline:'nearest'})}catch{try{mark.scrollIntoView()}catch{}}
    }
    updateCount();
  }
  function buildMatches(){
    matches=[];active=-1;
    if(!query)return;
    let pattern;
    try{pattern=new RegExp(escapeRegExp(query),'gi')}catch{return}
    const root=document.querySelector('.thread');
    if(!root)return;
    const maxMatches=5000;
    const messages=root.querySelectorAll('.msg-user,.msg-agent');
    for(const msg of messages){
      if(matches.length>=maxMatches)break;
      if(role==='user'&&!msg.classList.contains('msg-user'))continue;
      if(role==='assistant'&&!msg.classList.contains('msg-agent'))continue;
      const walker=document.createTreeWalker(msg,NodeFilter.SHOW_TEXT,{acceptNode(node){
        const value=node.nodeValue;
        if(!value)return NodeFilter.FILTER_REJECT;
        const parent=node.parentElement;
        if(!parent)return NodeFilter.FILTER_REJECT;
        if(parent.closest('.'+HIGHLIGHT_CLASS))return NodeFilter.FILTER_REJECT;
        const skip=parent.closest(IGNORE_SELECTOR);
        if(skip&&msg.contains(skip))return NodeFilter.FILTER_REJECT;
        pattern.lastIndex=0;
        return pattern.test(value)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
      }});
      pattern.lastIndex=0;
      const nodes=[];
      while(walker.nextNode()){
        nodes.push(walker.currentNode);
        if(nodes.length>=maxMatches)break;
      }
      for(const node of nodes){
        if(matches.length>=maxMatches)break;
        const source=node.nodeValue||'';
        pattern.lastIndex=0;
        const fragment=document.createDocumentFragment();
        let last=0,found=false,changed=false,match;
        while((match=pattern.exec(source))){
          if(!match[0]){pattern.lastIndex++;continue}
          if(match.index>last){fragment.appendChild(document.createTextNode(source.slice(last,match.index)));changed=true}
          const mark=document.createElement('mark');
          mark.className=HIGHLIGHT_CLASS;
          mark.textContent=match[0];
          fragment.appendChild(mark);
          matches.push(mark);
          last=match.index+match[0].length;found=true;changed=true;
          if(matches.length>=maxMatches)break;
        }
        if(!found)continue;
        if(last<source.length)fragment.appendChild(document.createTextNode(source.slice(last)));
        if(changed&&node.parentNode)node.parentNode.replaceChild(fragment,node);
      }
    }
  }
  function runSearch(){
    if(!bar||bar.hidden)return;
    positionBar();
    detachObserver();
    clearMarks();
    query=String(inputEl&&inputEl.value||'').trim();
    if(query)buildMatches();
    if(matches.length)setActiveMark(0,true);
    else updateCount();
    attachObserver();
  }
  function go(delta){
    if(!matches.length){updateCount();return}
    let next=active<0?0:active+delta;
    if(next<0)next=matches.length-1;
    if(next>=matches.length)next=0;
    detachObserver();
    setActiveMark(next,true);
    attachObserver();
  }
  function closeFind(restoreFocus){
    if(!bar||bar.hidden)return;
    detachObserver();
    clearMarks();
    query='';
    role='all';
    if(inputEl)inputEl.value='';
    if(roleEl)roleEl.value='all';
    updateCount();
    bar.hidden=true;
    if(restoreFocus&&previousFocus&&previousFocus!==document.body&&previousFocus.isConnected&&typeof previousFocus.focus==='function'){
      try{previousFocus.focus()}catch{}
    }
    previousFocus=null;
  }
  function openFind(){
    if(!document.querySelector('.thread'))return false;
    ensureStyle();
    ensureBar();
    previousFocus=document.activeElement;
    bar.hidden=false;
    positionBar();
    if(inputEl){
      detachObserver();
      clearMarks();
      inputEl.value='';
      query='';
      role='all';
      if(roleEl)roleEl.value='all';
      updateCount();
      try{inputEl.focus();inputEl.select()}catch{}
    }
    attachObserver();
    return true;
  }
  function ensureBar(){
    if(bar&&bar.isConnected)return bar;
    ensureStyle();
    bar=document.createElement('div');
    bar.className='luci-find';
    bar.setAttribute('role','search');
    bar.setAttribute('aria-label','Find in conversation');
    bar.hidden=true;
    inputEl=document.createElement('input');
    inputEl.type='text';
    inputEl.className='luci-find-input';
    inputEl.placeholder='Find in conversation';
    inputEl.setAttribute('aria-label','Find in conversation');
    inputEl.setAttribute('autocomplete','off');
    inputEl.setAttribute('autocapitalize','off');
    inputEl.setAttribute('spellcheck','false');
    roleEl=document.createElement('select');
    roleEl.className='luci-find-role';
    roleEl.setAttribute('aria-label','Filter matches by message role');
    roleEl.title='Search all messages, only user messages or only assistant replies';
    for(const [value,label] of [['all','All'],['user','User'],['assistant','Assistant']]){
      const option=document.createElement('option');
      option.value=value;
      option.textContent=label;
      roleEl.appendChild(option);
    }
    roleEl.value=role;
    countEl=document.createElement('span');
    countEl.className='luci-find-count';
    countEl.setAttribute('aria-live','polite');
    countEl.textContent='0 / 0';
    prevBtn=document.createElement('button');
    prevBtn.type='button';
    prevBtn.className='luci-find-prev';
    prevBtn.title='Previous match (Shift+Enter)';
    prevBtn.setAttribute('aria-label','Previous match');
    prevBtn.textContent='↑';
    nextBtn=document.createElement('button');
    nextBtn.type='button';
    nextBtn.className='luci-find-next';
    nextBtn.title='Next match (Enter)';
    nextBtn.setAttribute('aria-label','Next match');
    nextBtn.textContent='↓';
    closeBtn=document.createElement('button');
    closeBtn.type='button';
    closeBtn.className='luci-find-close';
    closeBtn.title='Close (Esc)';
    closeBtn.setAttribute('aria-label','Close find bar');
    closeBtn.textContent='×';
    bar.append(inputEl,roleEl,countEl,prevBtn,nextBtn,closeBtn);
    document.body.appendChild(bar);
    inputEl.addEventListener('input',()=>{try{runSearch()}catch{}});
    roleEl.addEventListener('change',()=>{
      role=roleEl.value==='user'?'user':roleEl.value==='assistant'?'assistant':'all';
      if(query)runSearch();
      else updateCount();
    });
    prevBtn.addEventListener('click',()=>{try{go(-1)}catch{}});
    nextBtn.addEventListener('click',()=>{try{go(1)}catch{}});
    closeBtn.addEventListener('click',()=>{try{closeFind(true)}catch{}});
    bar.addEventListener('mousedown',ev=>{
      if(ev.target&&ev.target.closest&&ev.target.closest('button'))ev.preventDefault();
    });
    return bar;
  }
  document.addEventListener('keydown',ev=>{
    const key=String(ev.key||'').toLowerCase();
    if((ev.ctrlKey||ev.metaKey)&&!ev.altKey&&!ev.shiftKey&&key==='f'){
      if(bar&&!bar.hidden){
        ev.preventDefault();ev.stopPropagation();
        try{inputEl.focus();inputEl.select()}catch{}
        return;
      }
      if(ev.defaultPrevented)return;
      if(hasOpenOverlay())return;
      if(openFind()){ev.preventDefault();ev.stopPropagation();}
      return;
    }
    if(!bar||bar.hidden)return;
    if(ev.key==='Escape'){
      if(hasOpenOverlay()&&!(bar.contains(document.activeElement)))return;
      ev.preventDefault();ev.stopPropagation();
      closeFind(true);
      return;
    }
    if(ev.key==='Enter'&&document.activeElement===inputEl){
      ev.preventDefault();ev.stopPropagation();
      go(ev.shiftKey?-1:1);
      return;
    }
  },true);
  window.addEventListener('resize',()=>{if(bar&&!bar.hidden)try{positionBar()}catch{}});
})();


(function(){
  if(window.__luciHistoryPicker)return;
  window.__luciHistoryPicker=true;
  const isMac=/Mac|iPhone|iPad|iPod/.test((navigator&&navigator.platform)||'')||/Macintosh|Mac OS X/.test((navigator&&navigator.userAgent)||'');
  const shortcutLabel=isMac?'⌘↑':'Ctrl+↑';
  let overlay=null,panel=null,searchInput=null,countEl=null,listEl=null,clearBtn=null,confirmBar=null,confirmClearBtn=null,confirmCancelBtn=null,closeBtn=null;
  let favFilterBtn=null,allFilterBtn=null;
  let entries=[];
  let favorites=new Set();
  let mode='all';
  let currentKey='';
  let query='';
  let previousFocus=null;
  let pendingFocusText='';
  let styleAdded=false;
  let attachScheduled=false;
  const api=()=>window.__luciPromptHistoryApi;
  const hasOpenOverlay=()=>{
    for(const selector of ['.settings[role="dialog"]','.luci-cp-scrim']){
      const el=document.querySelector(selector);
      if(!el)continue;
      const rect=el.getBoundingClientRect();
      if(rect.width>0||rect.height>0||el.offsetParent!==null)return true;
    }
    return false;
  };
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-ph-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-ph-style';
    style.textContent=`
.luci-ph-overlay{position:fixed;inset:0;z-index:12500;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:radial-gradient(circle at 50% 35%,rgba(20,24,46,.5),rgba(3,5,12,.78));backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.luci-ph-overlay[hidden]{display:none}
[data-theme=light] .luci-ph-overlay{background:radial-gradient(circle at 50% 35%,rgba(30,34,66,.22),rgba(16,18,36,.48))}
.luci-ph-panel{width:min(560px,100%);max-height:min(72vh,640px);display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:18px;background:var(--luci-glass2,rgba(20,23,38,.96));color:var(--text,#eef1ff);font-family:var(--font-ui,"Segoe UI",system-ui,sans-serif);box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.07);backdrop-filter:blur(28px) saturate(1.35);-webkit-backdrop-filter:blur(28px) saturate(1.35)}
[data-theme=light] .luci-ph-panel{box-shadow:0 30px 80px rgba(30,40,90,.22),inset 0 1px 0 #fff}
.luci-ph-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--luci-line,rgba(148,163,255,.14));flex-shrink:0}
.luci-ph-head b{font-size:13px;color:var(--text,#eef1ff)}
.luci-ph-count{font:10px/1 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--text-3,#727aa4);margin-right:auto;white-space:nowrap}
.luci-ph-head .btn{height:24px!important;padding:0 8px!important;font-size:10.5px!important}
.luci-ph-close{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--text-3,#727aa4);font:15px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);cursor:pointer;flex-shrink:0}
.luci-ph-close:hover{background:var(--luci-soft,rgba(255,255,255,.07));color:var(--text,#eef1ff)}
.luci-ph-search{display:flex;align-items:center;gap:8px;padding:10px 14px 6px;flex-shrink:0}
.luci-ph-search-input{flex:1;min-width:0;width:auto;height:32px;padding:0 10px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:9px;background:var(--bg-sunken,rgba(0,0,0,.18));color:var(--text,#eef1ff);font:12px/1.4 var(--font-ui,"Segoe UI",system-ui,sans-serif);outline:none;box-sizing:border-box}
.luci-ph-search-input:focus{border-color:var(--accent,#a493ec);box-shadow:0 0 0 3px var(--accent-soft,rgba(164,147,236,.22))}
.luci-ph-search-input::placeholder{color:var(--text-3,#727aa4)}
.luci-ph-filters{display:inline-flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:10px;background:var(--bg-sunken,rgba(0,0,0,.18));flex-shrink:0}
.luci-ph-filter{height:26px;padding:0 8px;border:0;border-radius:7px;background:transparent;color:var(--text-3,#727aa4);font:10.5px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);cursor:pointer;white-space:nowrap}
.luci-ph-filter:hover{color:var(--text,#eef1ff)}
.luci-ph-filter.on{background:var(--accent-soft,rgba(164,147,236,.24));color:var(--text,#eef1ff);box-shadow:inset 0 0 0 1px var(--accent,#a493ec)}
.luci-ph-list{flex:1;min-height:0;overflow:auto;padding:6px 14px 12px;display:flex;flex-direction:column;gap:6px}
.luci-ph-row{display:flex;align-items:stretch;gap:6px}
.luci-ph-select{flex:1;min-width:0;display:block;text-align:left;padding:8px 10px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:10px;background:var(--bg-sunken,rgba(0,0,0,.18));color:var(--text-2,#aab2d6);font:11.5px/1.5 var(--font-ui,"Segoe UI",system-ui,sans-serif);cursor:pointer}
.luci-ph-select:hover{border-color:var(--accent,#a493ec);color:var(--text,#eef1ff);background:var(--luci-soft,rgba(255,255,255,.05))}
.luci-ph-text{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere}
.luci-ph-star,.luci-ph-del{width:32px;flex-shrink:0;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:10px;background:transparent;color:var(--text-3,#727aa4);cursor:pointer;font:14px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif)}
.luci-ph-star:hover{color:#e6b455;border-color:rgba(230,180,85,.55);background:rgba(230,180,85,.08)}
.luci-ph-star.on{color:#e6b455;border-color:rgba(230,180,85,.55);background:rgba(230,180,85,.08)}
.luci-ph-del:hover{color:var(--err,#e06c75);border-color:var(--err,#e06c75);background:rgba(224,108,117,.08)}
.luci-ph-empty,.luci-ph-nomatch{padding:22px 12px;text-align:center;font-size:11.5px;line-height:1.5;color:var(--text-3,#727aa4)}
.luci-ph-confirm{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 14px;border-top:1px solid var(--luci-line,rgba(148,163,255,.14));background:rgba(224,108,117,.06);flex-shrink:0}
.luci-ph-confirm[hidden]{display:none}
.luci-ph-confirm span{flex:1;min-width:160px;font-size:11.5px;line-height:1.4;color:var(--text-2,#aab2d6)}
.luci-ph-confirm .btn{height:26px!important;padding:0 9px!important;font-size:10.5px!important}
@media (max-width:520px){.luci-ph-overlay{padding:14px}.luci-ph-panel{max-height:82vh}}
`;
    document.head.appendChild(style);
  }
  function hideConfirm(){
    if(confirmBar)confirmBar.hidden=true;
    if(clearBtn)clearBtn.disabled=!entries.length;
  }
  function showConfirm(){
    if(!entries.length||!confirmBar)return;
    confirmBar.hidden=false;
    if(clearBtn)clearBtn.disabled=true;
    try{confirmClearBtn.focus()}catch{}
  }
  function selectPrompt(text){
    const value=String(text||'');
    const ta=document.querySelector('.composer textarea');
    if(!ta){closePicker(true);return;}
    const desc=window.HTMLTextAreaElement?Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value'):null;
    try{if(desc&&desc.set)desc.set.call(ta,value);else ta.value=value}catch{ta.value=value}
    ta.dispatchEvent(new Event('input',{bubbles:true}));
    const caret=value.length;
    try{ta.focus();ta.setSelectionRange(caret,caret)}catch{}
    setTimeout(()=>{try{if(document.activeElement===ta)ta.setSelectionRange(caret,caret)}catch{}},0);
    const historyApi=api();
    if(historyApi&&typeof historyApi.resetNav==='function')historyApi.resetNav();
    closePicker(false);
  }
  function syncFilterButtons(){
    if(favFilterBtn){
      const on=mode==='favorites';
      favFilterBtn.classList.toggle('on',on);
      favFilterBtn.setAttribute('aria-pressed',on?'true':'false');
    }
    if(allFilterBtn){
      const on=mode==='all';
      allFilterBtn.classList.toggle('on',on);
      allFilterBtn.setAttribute('aria-pressed',on?'true':'false');
    }
  }
  function renderList(){
    if(!listEl||!countEl||!clearBtn)return;
    syncFilterButtons();
    const historyApi=api();
    if(historyApi&&typeof historyApi.favorites==='function'){
      const valid=new Set(entries);
      const rawFavorites=historyApi.favorites(currentKey);
      favorites=new Set((Array.isArray(rawFavorites)?rawFavorites:[]).filter(text=>valid.has(text)));
    }else favorites=new Set();
    const favCount=favorites.size;
    countEl.textContent=entries.length+' saved'+(favCount?' · '+favCount+' starred':'');
    if(!confirmBar||confirmBar.hidden)clearBtn.disabled=!entries.length;
    if(confirmBar&&(!entries.length))confirmBar.hidden=true;
    listEl.textContent='';
    if(!entries.length){
      const empty=document.createElement('div');
      empty.className='luci-ph-empty';
      empty.textContent='No saved prompts for this thread yet.';
      listEl.appendChild(empty);
      return;
    }
    const q=String(query||'').trim().toLowerCase();
    const newest=entries.slice().reverse();
    let filtered=q?newest.filter(text=>text.toLowerCase().includes(q)):newest;
    if(mode==='favorites'){
      filtered=filtered.filter(text=>favorites.has(text));
    }else{
      const starred=filtered.filter(text=>favorites.has(text));
      const others=filtered.filter(text=>!favorites.has(text));
      filtered=starred.concat(others);
    }
    if(!filtered.length){
      const empty=document.createElement('div');
      if(mode==='favorites'&&!q){
        empty.className='luci-ph-empty';
        empty.textContent='No favorite prompts in this thread yet.';
      }else{
        empty.className='luci-ph-nomatch';
        empty.textContent='No prompts match “'+String(query||'').trim()+'”.';
      }
      listEl.appendChild(empty);
      return;
    }
    let focusTarget=null;
    for(const text of filtered){
      const isFav=favorites.has(text);
      const row=document.createElement('div');
      row.className='luci-ph-row';
      const select=document.createElement('button');
      select.type='button';
      select.className='luci-ph-select';
      select.title='Insert this prompt into the composer';
      const label=document.createElement('span');
      label.className='luci-ph-text';
      label.textContent=text;
      select.appendChild(label);
      select.addEventListener('click',()=>{try{selectPrompt(text)}catch{}});
      const star=document.createElement('button');
      star.type='button';
      star.className='luci-ph-star'+(isFav?' on':'');
      star.textContent=isFav?'★':'☆';
      star.title=isFav?'Remove from favorites':'Add to favorites';
      star.setAttribute('aria-label',star.title);
      star.setAttribute('aria-pressed',isFav?'true':'false');
      star.addEventListener('click',ev=>{
        ev.stopPropagation();
        try{
          const historyApi=api();
          if(!historyApi||typeof historyApi.toggleFavorite!=='function')return;
          historyApi.toggleFavorite(currentKey,text);
          entries=historyApi.read(currentKey);
          pendingFocusText=text;
          renderList();
          if(mode==='favorites'&&!favorites.has(text)){if(searchInput)try{searchInput.focus()}catch{}}
        }catch{}
      });
      const del=document.createElement('button');
      del.type='button';
      del.className='luci-ph-del';
      del.title='Delete this prompt';
      del.setAttribute('aria-label','Delete prompt');
      del.textContent='×';
      del.addEventListener('click',ev=>{
        ev.stopPropagation();
        try{
          const historyApi=api();
          if(!historyApi)return;
          historyApi.remove(currentKey,text);
          entries=historyApi.read(currentKey);
          renderList();
          if(searchInput)try{searchInput.focus()}catch{}
        }catch{}
      });
      if(pendingFocusText&&text===pendingFocusText)focusTarget=star;
      row.append(select,star,del);
      listEl.appendChild(row);
    }
    pendingFocusText='';
    if(focusTarget&&focusTarget.isConnected)try{focusTarget.focus()}catch{}
  }
  function ensurePicker(){
    if(overlay&&overlay.isConnected)return overlay;
    ensureStyle();
    overlay=document.createElement('div');
    overlay.className='luci-ph-overlay';
    overlay.hidden=true;
    panel=document.createElement('div');
    panel.className='luci-ph-panel';
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label','Prompt history');
    const head=document.createElement('div');
    head.className='luci-ph-head';
    const title=document.createElement('b');
    title.textContent='Prompt history';
    countEl=document.createElement('span');
    countEl.className='luci-ph-count';
    countEl.textContent='0 saved';
    clearBtn=document.createElement('button');
    clearBtn.type='button';
    clearBtn.className='btn ghost sm luci-ph-clear';
    clearBtn.textContent='Clear history';
    clearBtn.title='Clear all saved prompts for this thread';
    clearBtn.addEventListener('click',()=>{try{showConfirm()}catch{}});
    closeBtn=document.createElement('button');
    closeBtn.type='button';
    closeBtn.className='luci-ph-close';
    closeBtn.title='Close (Esc)';
    closeBtn.setAttribute('aria-label','Close prompt history');
    closeBtn.textContent='×';
    closeBtn.addEventListener('click',()=>{try{closePicker(true)}catch{}});
    head.append(title,countEl,clearBtn,closeBtn);
    const searchWrap=document.createElement('div');
    searchWrap.className='luci-ph-search';
    searchInput=document.createElement('input');
    searchInput.type='text';
    searchInput.className='luci-ph-search-input';
    searchInput.placeholder='Search saved prompts';
    searchInput.setAttribute('aria-label','Search saved prompts');
    searchInput.setAttribute('autocomplete','off');
    searchInput.setAttribute('autocapitalize','off');
    searchInput.setAttribute('spellcheck','false');
    searchInput.addEventListener('input',()=>{query=searchInput.value;try{renderList()}catch{}});
    const filterWrap=document.createElement('div');
    filterWrap.className='luci-ph-filters';
    filterWrap.setAttribute('role','group');
    filterWrap.setAttribute('aria-label','Prompt history filter');
    favFilterBtn=document.createElement('button');
    favFilterBtn.type='button';
    favFilterBtn.className='luci-ph-filter';
    favFilterBtn.textContent='Favorites';
    favFilterBtn.title='Show favorite prompts only';
    favFilterBtn.setAttribute('aria-pressed','false');
    favFilterBtn.addEventListener('click',()=>{mode='favorites';try{renderList()}catch{}});
    allFilterBtn=document.createElement('button');
    allFilterBtn.type='button';
    allFilterBtn.className='luci-ph-filter on';
    allFilterBtn.textContent='All';
    allFilterBtn.title='Show all saved prompts';
    allFilterBtn.setAttribute('aria-pressed','true');
    allFilterBtn.addEventListener('click',()=>{mode='all';try{renderList()}catch{}});
    filterWrap.append(favFilterBtn,allFilterBtn);
    searchWrap.append(searchInput,filterWrap);
    listEl=document.createElement('div');
    listEl.className='luci-ph-list';
    confirmBar=document.createElement('div');
    confirmBar.className='luci-ph-confirm';
    confirmBar.hidden=true;
    const confirmText=document.createElement('span');
    confirmText.textContent='Clear all saved prompts and favorites for this thread?';
    confirmClearBtn=document.createElement('button');
    confirmClearBtn.type='button';
    confirmClearBtn.className='btn sm primary luci-ph-confirm-clear';
    confirmClearBtn.textContent='Clear all';
    confirmClearBtn.addEventListener('click',()=>{
      try{
        const historyApi=api();
        if(!historyApi)return;
        historyApi.clear(currentKey);
        entries=historyApi.read(currentKey);
        hideConfirm();
        renderList();
        if(searchInput)try{searchInput.focus()}catch{}
      }catch{}
    });
    confirmCancelBtn=document.createElement('button');
    confirmCancelBtn.type='button';
    confirmCancelBtn.className='btn sm luci-ph-confirm-cancel';
    confirmCancelBtn.textContent='Cancel';
    confirmCancelBtn.addEventListener('click',()=>{hideConfirm();renderList();if(searchInput)try{searchInput.focus()}catch{}});
    confirmBar.append(confirmText,confirmClearBtn,confirmCancelBtn);
    panel.append(head,searchWrap,listEl,confirmBar);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    overlay.addEventListener('mousedown',ev=>{if(ev.target===overlay)try{closePicker(true)}catch{}});
    panel.addEventListener('mousedown',ev=>ev.stopPropagation());
    return overlay;
  }
  function openPicker(){
    const historyApi=api();
    const ta=document.querySelector('.composer textarea');
    if(!historyApi||!ta)return false;
    ensureStyle();
    ensurePicker();
    currentKey=historyApi.threadKey();
    entries=historyApi.read(currentKey);
    query='';
    mode='all';
    pendingFocusText='';
    previousFocus=document.activeElement;
    if(searchInput){searchInput.value='';searchInput.placeholder='Search saved prompts'}
    if(confirmBar)confirmBar.hidden=true;
    overlay.hidden=false;
    renderList();
    try{searchInput.focus();searchInput.select()}catch{}
    return true;
  }
  function closePicker(restoreFocus){
    if(!overlay||overlay.hidden)return;
    hideConfirm();
    overlay.hidden=true;
    query='';
    if(restoreFocus&&previousFocus&&previousFocus!==document.body&&previousFocus.isConnected&&typeof previousFocus.focus==='function'){
      try{previousFocus.focus()}catch{}
    }
    previousFocus=null;
  }
  function ensureHistoryButton(){
    const wrap=document.querySelector('.composer-wrap');
    if(!wrap)return null;
    let tools=null;
    for(const ch of wrap.children){
      if(ch.classList&&ch.classList.contains('luci-template-tools')){tools=ch;break}
    }
    if(!tools){
      tools=document.createElement('div');
      tools.className='luci-template-tools';
      const composer=wrap.querySelector('.composer');
      if(composer)wrap.insertBefore(tools,composer);else wrap.insertBefore(tools,wrap.firstChild);
    }
    let bar=tools.querySelector('.luci-template-bar');
    if(!bar){
      bar=document.createElement('div');
      bar.className='luci-template-bar';
      tools.appendChild(bar);
    }
    let btn=bar.querySelector('.luci-history-btn');
    if(!btn){
      btn=document.createElement('button');
      btn.type='button';
      btn.className='btn ghost sm luci-history-btn';
      btn.textContent='History';
      btn.title='Prompt history ('+shortcutLabel+')';
      btn.setAttribute('aria-label','Prompt history');
      btn.addEventListener('click',ev=>{ev.preventDefault();try{openPicker()}catch{}});
      bar.insertBefore(btn,bar.firstChild);
    }
    return btn;
  }
  function scheduleAttach(){
    if(attachScheduled)return;
    attachScheduled=true;
    setTimeout(()=>{attachScheduled=false;try{ensureHistoryButton()}catch{}},0);
  }
  document.addEventListener('keydown',ev=>{
    if(ev.isComposing)return;
    if((ev.ctrlKey||ev.metaKey)&&!ev.altKey&&!ev.shiftKey&&ev.key==='ArrowUp'){
      if(overlay&&!overlay.hidden){
        ev.preventDefault();ev.stopPropagation();
        try{searchInput.focus();searchInput.select()}catch{}
        return;
      }
      if(ev.defaultPrevented)return;
      if(!document.querySelector('.composer textarea'))return;
      if(hasOpenOverlay())return;
      if(openPicker()){ev.preventDefault();ev.stopPropagation();}
      return;
    }
    if(!overlay||overlay.hidden)return;
    if(ev.key==='Escape'){
      ev.preventDefault();ev.stopPropagation();
      if(confirmBar&&!confirmBar.hidden){
        hideConfirm();
        renderList();
        if(clearBtn)try{clearBtn.focus()}catch{}
      }else closePicker(true);
      return;
    }
  },true);
  const boot=()=>{
    ensureStyle();
    ensureHistoryButton();
    new MutationObserver(()=>{
      if(!document.querySelector('.composer-wrap'))return;
      const btn=document.querySelector('.luci-history-btn');
      if(btn&&btn.isConnected&&btn.parentNode&&btn.parentNode.classList&&btn.parentNode.classList.contains('luci-template-bar'))return;
      scheduleAttach();
    }).observe(document.body,{childList:true,subtree:true});
    setTimeout(scheduleAttach,300);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciKeyboardCheatSheet)return;
  window.__luciKeyboardCheatSheet=true;
  const isMac=/Mac|iPhone|iPad|iPod/.test((navigator&&navigator.platform)||'')||/Macintosh|Mac OS X/.test((navigator&&navigator.userAgent)||'');
  const modKey=isMac?'⌘':'Ctrl';
  const shiftKey=isMac?'⇧':'Shift';
  const altKey=isMac?'⌥':'Alt';
  const voiceMod=isMac?altKey:modKey;
  const toggleThemeKeys=isMac?[shiftKey,modKey,'L']:[modKey,shiftKey,'L'];
  const SHORTCUTS=[
    {group:'Composer',title:'Focus prompt',keys:[[modKey,'L']]},
    {group:'Composer',title:'Send prompt',keys:[['Enter'],[modKey,'Enter']]},
    {group:'Composer',title:'New line in prompt',keys:[[shiftKey,'Enter']]},
    {group:'Composer',title:'Stop agent or reply',keys:[['Esc']]},
    {group:'Composer',title:'Previous saved prompt',keys:[['↑']]},
    {group:'Composer',title:'Next saved prompt',keys:[['↓']]},
    {group:'Composer',title:'Open prompt history',keys:[[modKey,'↑']]},
    {group:'Composer',title:'Insert skill or template',keys:[['/']]},
    {group:'Composer',title:'Mention workspace file',keys:[['@']]},
    {group:'Threads',title:'New thread',keys:[[modKey,'N']]},
    {group:'Palette',title:'Open command palette',keys:[[modKey,'K']]},
    {group:'Palette',title:'Next result',keys:[['↓']]},
    {group:'Palette',title:'Previous result',keys:[['↑']]},
    {group:'Palette',title:'Run selected command',keys:[['Enter']]},
    {group:'Palette',title:'Close command palette',keys:[['Esc']]},
    {group:'Search',title:'Find in conversation',keys:[[modKey,'F']]},
    {group:'Search',title:'Next match',keys:[['Enter']]},
    {group:'Search',title:'Previous match',keys:[[shiftKey,'Enter']]},
    {group:'Search',title:'Close find bar',keys:[['Esc']]},
    {group:'Local AI',title:'Hold to talk (voice input)',keys:[[voiceMod,'Space']]},
    {group:'Local AI',title:'Start or stop Local AI (via Command palette)',keys:[[modKey,'K']]},
    {group:'Local AI',title:'Close Local AI setup',keys:[['Esc']]},
    {group:'Settings',title:'Open settings',keys:[[modKey,',']]},
    {group:'Settings',title:'Toggle inspector',keys:[[modKey,'B']]},
    {group:'Settings',title:'Toggle theme',keys:[toggleThemeKeys]},
    {group:'Settings',title:'Close settings or dialog',keys:[['Esc']]}
  ];
  const GROUP_LABELS={Composer:'Composer',Threads:'Threads',Palette:'Palette',Search:'Search','Local AI':'Local AI',Settings:'Settings'};
  let overlay=null,filterInput=null,countEl=null,emptyEl=null,closeBtn=null,gridEl=null;
  let groups=[];
  let total=0;
  let previousFocus=null;
  let styleAdded=false;
  let settingsScheduled=false;
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-ks-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-ks-style';
    style.textContent=`
.luci-ks-overlay{position:fixed;inset:0;z-index:13500;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:radial-gradient(circle at 50% 30%,rgba(20,24,46,.55),rgba(3,5,12,.82));backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.luci-ks-overlay[hidden]{display:none}
[data-theme=light] .luci-ks-overlay{background:radial-gradient(circle at 50% 30%,rgba(30,34,66,.24),rgba(16,18,36,.5))}
.luci-ks-panel{width:min(760px,100%);max-height:min(84vh,780px);display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:18px;background:var(--luci-glass2,rgba(20,23,38,.96));color:var(--text,#eef1ff);font-family:var(--font-ui,"Segoe UI",system-ui,sans-serif);box-shadow:0 34px 90px rgba(0,0,0,.58),inset 0 1px 0 rgba(255,255,255,.07);backdrop-filter:blur(28px) saturate(1.35);-webkit-backdrop-filter:blur(28px) saturate(1.35)}
[data-theme=light] .luci-ks-panel{box-shadow:0 34px 90px rgba(30,40,90,.22),inset 0 1px 0 #fff}
.luci-ks-head{padding:14px 16px 12px;border-bottom:1px solid var(--luci-line,rgba(148,163,255,.14));flex-shrink:0;display:flex;flex-direction:column;gap:10px}
.luci-ks-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.luci-ks-title{margin:0 auto 0 0;font-size:14px;font-weight:650;color:var(--text,#eef1ff);letter-spacing:.01em}
.luci-ks-mod{font:10px/1.4 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--text-3,#727aa4);padding:2px 7px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:999px;white-space:nowrap}
.luci-ks-count{font:10px/1.4 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--text-3,#727aa4);white-space:nowrap}
.luci-ks-close{height:26px!important;padding:0 10px!important;font-size:11px!important}
.luci-ks-filter{width:100%;height:32px;padding:0 10px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:9px;background:var(--bg-sunken,rgba(0,0,0,.18));color:var(--text,#eef1ff);font:12px/1.4 var(--font-ui,"Segoe UI",system-ui,sans-serif);outline:none;box-sizing:border-box}
.luci-ks-filter:focus{border-color:var(--accent,#a493ec);box-shadow:0 0 0 3px var(--accent-soft,rgba(164,147,236,.22))}
.luci-ks-filter::placeholder{color:var(--text-3,#727aa4)}
.luci-ks-body{flex:1;min-height:0;overflow:auto;padding:12px 16px 16px}
.luci-ks-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
.luci-ks-group{border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:12px;background:var(--luci-soft,rgba(255,255,255,.035));padding:9px 10px;min-width:0}
.luci-ks-group[hidden]{display:none}
.luci-ks-group-title{margin:0 0 6px 2px;font-size:10px;font-weight:650;letter-spacing:.09em;text-transform:uppercase;color:var(--accent,#a493ec)}
.luci-ks-row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:5px 2px}
.luci-ks-row[hidden]{display:none}
.luci-ks-row+.luci-ks-row{border-top:1px solid var(--luci-line,rgba(148,163,255,.12))}
.luci-ks-action{font-size:11.5px;line-height:1.45;color:var(--text-2,#aab2d6);min-width:0}
.luci-ks-keys{display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-wrap:wrap;flex-shrink:0;max-width:56%}
.luci-ks-kbd{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-bottom-width:2px;border-radius:6px;background:var(--bg-sunken,rgba(0,0,0,.22));color:var(--text,#eef1ff);font:10px/1 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);white-space:nowrap;box-sizing:border-box}
.luci-ks-or{font-size:9px;color:var(--text-3,#727aa4);padding:0 1px}
.luci-ks-empty{padding:28px 12px;text-align:center;font-size:11.5px;line-height:1.5;color:var(--text-3,#727aa4)}
.luci-ks-empty[hidden]{display:none}
.luci-ks-settings{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;margin:4px 0 10px;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:12px;background:linear-gradient(145deg,var(--accent-soft,rgba(164,147,236,.16)),var(--luci-glass,rgba(255,255,255,.03)))}
.luci-ks-settings-text{flex:1;min-width:180px;margin:0;font-size:11.5px;line-height:1.45;color:var(--text-2,#aab2d6)}
@media (max-width:680px){.luci-ks-overlay{padding:12px}.luci-ks-panel{max-height:88vh}.luci-ks-grid{grid-template-columns:1fr}}
`;
    document.head.appendChild(style);
  }
  function keyTitle(token){
    if(token==='↑')return 'Up arrow';
    if(token==='↓')return 'Down arrow';
    if(token==='Esc')return 'Escape';
    if(token==='Enter')return 'Enter';
    if(token==='Space')return 'Space';
    return token;
  }
  function keyText(keys){
    return keys.map(combo=>combo.join(' ')).join(' / ');
  }
  function applyFilter(){
    if(!filterInput||!countEl||!emptyEl)return;
    const raw=String(filterInput.value||'').trim();
    const q=raw.toLowerCase();
    let shown=0;
    for(const group of groups){
      let groupShown=0;
      for(const row of group.rows){
        const ok=!q||row.search.includes(q);
        row.el.hidden=!ok;
        if(ok)groupShown++;
      }
      group.el.hidden=groupShown===0;
      shown+=groupShown;
    }
    emptyEl.hidden=shown>0;
    emptyEl.textContent=shown>0?'':'No shortcuts match “'+raw+'”.';
    countEl.textContent=q?shown+' of '+total+' shortcuts':total+' shortcuts';
  }
  function ensureOverlay(){
    if(overlay&&overlay.isConnected)return overlay;
    ensureStyle();
    overlay=document.createElement('div');
    overlay.className='luci-ks-overlay';
    overlay.hidden=true;
    const panel=document.createElement('div');
    panel.className='luci-ks-panel';
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label','Keyboard shortcuts');
    const head=document.createElement('div');
    head.className='luci-ks-head';
    const top=document.createElement('div');
    top.className='luci-ks-top';
    const title=document.createElement('h2');
    title.className='luci-ks-title';
    title.textContent='Keyboard shortcuts';
    const modLabel=document.createElement('span');
    modLabel.className='luci-ks-mod';
    modLabel.textContent='Modifier: '+(isMac?'⌘ Command':'Ctrl');
    modLabel.title=isMac?'Command modifier is shown as ⌘':'Control modifier is shown as Ctrl';
    countEl=document.createElement('span');
    countEl.className='luci-ks-count';
    countEl.textContent='0 shortcuts';
    closeBtn=document.createElement('button');
    closeBtn.type='button';
    closeBtn.className='btn sm luci-ks-close';
    closeBtn.textContent='Close';
    closeBtn.title='Close keyboard shortcuts (Esc)';
    closeBtn.addEventListener('click',()=>{try{closeOverlay(true)}catch{}});
    top.append(title,modLabel,countEl,closeBtn);
    filterInput=document.createElement('input');
    filterInput.type='text';
    filterInput.className='luci-ks-filter';
    filterInput.placeholder='Filter shortcuts';
    filterInput.setAttribute('aria-label','Filter shortcuts');
    filterInput.setAttribute('autocomplete','off');
    filterInput.setAttribute('autocapitalize','off');
    filterInput.setAttribute('spellcheck','false');
    filterInput.addEventListener('input',()=>{try{applyFilter()}catch{}});
    head.append(top,filterInput);
    const body=document.createElement('div');
    body.className='luci-ks-body';
    gridEl=document.createElement('div');
    gridEl.className='luci-ks-grid';
    groups=[];
    const groupMap=new Map();
    total=0;
    for(const item of SHORTCUTS){
      const groupName=GROUP_LABELS[item.group]||item.group;
      let group=groupMap.get(groupName);
      if(!group){
        const groupEl=document.createElement('section');
        groupEl.className='luci-ks-group';
        const groupTitle=document.createElement('h3');
        groupTitle.className='luci-ks-group-title';
        groupTitle.textContent=groupName;
        groupEl.appendChild(groupTitle);
        gridEl.appendChild(groupEl);
        group={name:groupName,el:groupEl,rows:[]};
        groupMap.set(groupName,group);
        groups.push(group);
      }
      const rowEl=document.createElement('div');
      rowEl.className='luci-ks-row';
      const action=document.createElement('span');
      action.className='luci-ks-action';
      action.textContent=item.title;
      const keysEl=document.createElement('span');
      keysEl.className='luci-ks-keys';
      item.keys.forEach((combo,index)=>{
        if(index>0){
          const or=document.createElement('span');
          or.className='luci-ks-or';
          or.textContent='/';
          keysEl.appendChild(or);
        }
        for(const token of combo){
          const kbd=document.createElement('kbd');
          kbd.className='luci-ks-kbd';
          kbd.textContent=token;
          kbd.title=keyTitle(token);
          keysEl.appendChild(kbd);
        }
      });
      rowEl.append(action,keysEl);
      group.el.appendChild(rowEl);
      const generic=(isMac?'cmd command ':'ctrl control ')+keyText(item.keys).replace(/↑/g,'up arrow ').replace(/↓/g,'down arrow ').replace(/Esc/g,'escape ').replace(/Enter/g,'return ');
      group.rows.push({el:rowEl,search:(item.title+' '+groupName+' '+generic).toLowerCase()});
      total++;
    }
    emptyEl=document.createElement('div');
    emptyEl.className='luci-ks-empty';
    emptyEl.hidden=true;
    body.append(gridEl,emptyEl);
    panel.append(head,body);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    overlay.addEventListener('mousedown',ev=>{if(ev.target===overlay)try{closeOverlay(true)}catch{}});
    panel.addEventListener('mousedown',ev=>ev.stopPropagation());
    applyFilter();
    return overlay;
  }
  function openOverlay(){
    ensureOverlay();
    if(!overlay||!overlay.hidden)return false;
    previousFocus=document.activeElement;
    if(filterInput)filterInput.value='';
    applyFilter();
    overlay.hidden=false;
    try{filterInput.focus();filterInput.select()}catch{}
    return true;
  }
  function closeOverlay(restoreFocus){
    if(!overlay||overlay.hidden)return;
    overlay.hidden=true;
    if(filterInput)filterInput.value='';
    applyFilter();
    if(restoreFocus&&previousFocus&&previousFocus!==document.body&&previousFocus.isConnected&&typeof previousFocus.focus==='function'){
      try{previousFocus.focus()}catch{}
    }
    previousFocus=null;
  }
  function ensureSettingsButton(){
    const modal=document.querySelector('.settings[role="dialog"][aria-label="Settings"]');
    const existing=document.querySelector('.luci-ks-settings');
    if(!modal){
      if(existing&&existing.parentNode)existing.parentNode.removeChild(existing);
      return;
    }
    const body=modal.querySelector('.body');
    if(!body){
      if(existing&&existing.parentNode)existing.parentNode.removeChild(existing);
      return;
    }
    const active=modal.querySelector('nav button.on');
    const navLabel=active?(active.textContent||'').trim():'';
    const heading=body.querySelector('h3');
    const headingText=heading?(heading.textContent||'').trim():'';
    const onShortcuts=/^shortcuts$/i.test(navLabel)||/^shortcuts$/i.test(headingText);
    if(!onShortcuts){
      if(existing&&existing.parentNode)existing.parentNode.removeChild(existing);
      return;
    }
    if(existing&&existing.parentNode===body)return;
    if(existing&&existing.parentNode)existing.parentNode.removeChild(existing);
    const box=document.createElement('div');
    box.className='luci-ks-settings';
    const text=document.createElement('p');
    text.className='luci-ks-settings-text';
    text.textContent='View every shortcut on one searchable cheat sheet.';
    const button=document.createElement('button');
    button.type='button';
    button.className='btn primary sm luci-ks-open';
    button.textContent='Open keyboard shortcuts';
    button.title='Open the keyboard shortcuts cheat sheet ('+(isMac?'⌘/':'Ctrl+/')+')';
    button.addEventListener('click',()=>{try{openOverlay()}catch{}});
    box.append(text,button);
    const firstRow=body.firstElementChild;
    if(firstRow&&firstRow.classList&&firstRow.classList.contains('row'))body.insertBefore(box,firstRow.nextSibling);
    else body.insertBefore(box,body.firstChild);
  }
  function scheduleSettings(){
    if(settingsScheduled)return;
    settingsScheduled=true;
    setTimeout(()=>{settingsScheduled=false;try{ensureSettingsButton()}catch{}},0);
  }
  window.addEventListener('keydown',ev=>{
    if(ev.isComposing)return;
    const modifier=ev.ctrlKey||ev.metaKey;
    const slash=ev.key==='/'||ev.code==='Slash';
    if(modifier&&!ev.altKey&&slash){
      if(overlay&&!overlay.hidden){
        ev.preventDefault();ev.stopPropagation();try{ev.stopImmediatePropagation()}catch{}
        if(document.activeElement!==filterInput){try{filterInput.focus();filterInput.select()}catch{}}
        return;
      }
      if(ev.repeat)return;
      ev.preventDefault();ev.stopPropagation();try{ev.stopImmediatePropagation()}catch{}
      openOverlay();
      return;
    }
    if(!overlay||overlay.hidden)return;
    if(ev.key==='Escape'){
      ev.preventDefault();ev.stopPropagation();try{ev.stopImmediatePropagation()}catch{}
      closeOverlay(true);
      return;
    }
  },true);
  const boot=()=>{
    ensureStyle();
    new MutationObserver(()=>{
      const modal=document.querySelector('.settings[role="dialog"][aria-label="Settings"]');
      const box=document.querySelector('.luci-ks-settings');
      if(!modal&&!box)return;
      scheduleSettings();
    }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
    ensureSettingsButton();
    setTimeout(ensureSettingsButton,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciThreadArchives)return;
  window.__luciThreadArchives=true;
  const ARCHIVE_KEY='luci.archivedThreads';
  const archived=new Set(loadArchived());
  let scheduled=false,suppressed=false,cleanupBusy=false;
  let section=null,lastSectionSig='',archiveOpen=false,lastActiveId='';
  function loadArchived(){
    try{
      const raw=localStorage.getItem(ARCHIVE_KEY);
      const list=raw?JSON.parse(raw):[];
      if(!Array.isArray(list))return [];
      return [...new Set(list.filter(id=>typeof id==='string'&&id.trim()).map(id=>id.trim()))];
    }catch{return []}
  }
  function saveArchived(){
    try{localStorage.setItem(ARCHIVE_KEY,JSON.stringify([...archived]))}catch{}
  }
  function hasTauri(){
    return !!(window.__TAURI_INTERNALS__&&typeof window.__TAURI_INTERNALS__.invoke==='function');
  }
  function tauriInvoke(command,args){
    if(!hasTauri())return Promise.reject(Error('Desktop app required.'));
    try{return window.__TAURI_INTERNALS__.invoke(command,args||{});}catch(error){return Promise.reject(error);}
  }
  function ensureStyle(){
    if(document.getElementById('luci-arch-style'))return;
    const style=document.createElement('style');
    style.id='luci-arch-style';
    style.textContent=`
.luci-arch-hidden{display:none!important}
.luci-arch-empty-group{display:none!important}
.luci-arch-btn{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
.luci-arch-btn svg{width:12px;height:12px;display:block}
.luci-arch-btn.on{color:var(--accent,#a493ec)!important}
.luci-arch-section{margin-top:8px;padding-top:6px;border-top:1px solid var(--luci-line,rgba(148,163,255,.14))}
.luci-arch-toggle{display:flex;align-items:center;gap:6px;width:100%;padding:6px 8px;border:0;border-radius:9px;background:transparent;color:var(--text-3,#727aa4);font:10px/1.3 var(--font-ui,"Segoe UI",system-ui,sans-serif);letter-spacing:.08em;text-transform:uppercase;cursor:pointer;text-align:left}
.luci-arch-toggle:hover{background:var(--luci-soft,rgba(255,255,255,.06));color:var(--text-2,#aab2d6)}
.luci-arch-caret{font-size:9px;width:10px;display:inline-flex;justify-content:center;flex-shrink:0}
.luci-arch-label{flex:1;min-width:0}
.luci-arch-count{font:9.5px/1 var(--font-mono,ui-monospace,monospace);color:var(--text-3,#727aa4);padding:1px 5px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:999px}
.luci-arch-list{display:flex;flex-direction:column;gap:4px;margin-top:4px;padding:0 2px 2px}
.luci-arch-list[hidden]{display:none}
.luci-arch-row{display:flex;align-items:center;gap:6px;padding:6px 7px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:10px;background:var(--bg-sunken,rgba(0,0,0,.18));min-width:0}
.luci-arch-row.on{border-color:var(--accent,#a493ec);background:var(--accent-soft,rgba(164,147,236,.16))}
.luci-arch-open{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;border:0;background:transparent;padding:0;text-align:left;color:var(--text-2,#aab2d6);font:inherit;cursor:pointer}
.luci-arch-open:hover{color:var(--text,#eef1ff)}
.luci-arch-title{font-size:11.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-arch-meta{font-size:9.5px;color:var(--text-3,#727aa4);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-arch-actions{display:flex;align-items:center;gap:3px;flex-shrink:0}
.luci-arch-actions .btn{height:22px!important;padding:0 6px!important;font-size:9.5px!important}
.luci-arch-delete:hover{color:var(--err,#e06c75)!important;border-color:var(--err,#e06c75)!important}
`;
    document.head.appendChild(style);
  }
  function escapeId(value){
    try{return window.CSS&&typeof CSS.escape==='function'?CSS.escape(String(value)):String(value).replace(/["\\]/g,'\\$&')}catch{return String(value).replace(/["\\]/g,'\\$&')}
  }
  function archiveIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','12');
    svg.setAttribute('height','12');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','1.7');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="M4 5h16v4H4z"/><path d="M6 9v10h12V9"/><path d="M10 13h4"/>';
    return svg;
  }
  function findOriginalRow(id){
    return document.querySelector('.sb-list .th-row[data-thread-id="'+escapeId(id)+'"]:not(.luci-pin-clone)');
  }
  function findConfirmRow(id){
    const row=findOriginalRow(id);
    if(row&&row.classList.contains('confirm'))return row;
    const matches=[...document.querySelectorAll('.sb-list .th-row.confirm:not(.luci-pin-clone)')];
    if(matches.length===1)return matches[0];
    return null;
  }
  function allRows(){
    return [...document.querySelectorAll('.sb-list .th-row[data-thread-id]')];
  }
  function rowTitle(row){
    const el=row.querySelector('.th-title');
    const text=el?(el.textContent||'').trim():'';
    if(text)return text;
    const raw=row.getAttribute('title')||'';
    return raw.split('\n')[0].trim()||'Untitled thread';
  }
  function rowMeta(row){
    const parts=[];
    const place=row.querySelector('.th-place');
    const placeText=place?(place.textContent||'').trim():'';
    if(placeText)parts.push(placeText);
    const time=row.querySelector('.th-time');
    const timeText=time?(time.textContent||'').trim():'';
    if(timeText)parts.push(timeText);
    return parts.join(' · ');
  }
  function cleanupDeleted(liveIds){
    let changed=false;
    for(const id of [...archived])if(!liveIds.has(id)){archived.delete(id);changed=true}
    if(changed)saveArchived();
  }
  async function cleanupArchivedFromStore(){
    if(!archived.size||cleanupBusy||!hasTauri())return;
    cleanupBusy=true;
    try{
      const rows=await tauriInvoke('threads_list',{});
      if(Array.isArray(rows)){
        const live=new Set(rows.map(row=>row&&typeof row.id==='string'?row.id:'').filter(Boolean));
        let changed=false;
        for(const id of [...archived])if(!live.has(id)){archived.delete(id);changed=true}
        if(changed){saveArchived();scheduleSync();}
      }
    }catch{}
    finally{cleanupBusy=false}
  }
  function syncArchiveButton(button,id){
    const isArchived=archived.has(id);
    const title=isArchived?'Unarchive thread':'Archive thread';
    if(button.title!==title){
      button.title=title;
      button.setAttribute('aria-label',title);
      button.setAttribute('aria-pressed',isArchived?'true':'false');
    }
    button.classList.toggle('on',isArchived);
  }
  function makeArchiveButton(id){
    const button=document.createElement('button');
    button.type='button';
    button.className='icon-btn sm luci-arch-btn';
    button.appendChild(archiveIcon());
    syncArchiveButton(button,id);
    button.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      toggleArchive(id);
    });
    button.addEventListener('dblclick',event=>event.stopPropagation());
    return button;
  }
  function ensureRowButton(row,id){
    const actions=row.querySelector('.th-actions');
    if(!actions)return;
    let button=actions.querySelector('.luci-arch-btn');
    if(!button){
      button=makeArchiveButton(id);
      actions.appendChild(button);
    }else syncArchiveButton(button,id);
  }
  function toggleArchive(id){
    if(!id)return;
    if(archived.has(id)){
      archived.delete(id);
    }else{
      archived.add(id);
      archiveOpen=true;
    }
    saveArchived();
    scheduleSync();
  }
  function restoreArchived(id){
    if(!id)return;
    if(archived.delete(id)){
      saveArchived();
      scheduleSync();
    }
  }
  function deleteArchivedThread(id,trigger){
    if(!id)return;
    if(trigger)trigger.disabled=true;
    const row=findOriginalRow(id);
    if(!row){
      if(hasTauri()){
        Promise.resolve(tauriInvoke('thread_delete',{id})).catch(()=>{}).then(()=>{
          if(archived.delete(id)){saveArchived();scheduleSync();}
        });
      }else if(archived.delete(id)){saveArchived();scheduleSync();}
      return;
    }
    const delButton=row.querySelector('.th-actions button[title="Delete"]');
    if(!delButton){
      if(trigger&&trigger.isConnected)trigger.disabled=false;
      return;
    }
    try{delButton.click()}catch{
      if(trigger&&trigger.isConnected)trigger.disabled=false;
      return;
    }
    let tries=0;
    const waitConfirm=()=>{
      const confirmRow=findConfirmRow(id);
      if(confirmRow){
        const confirm=confirmRow.querySelector('button[title="Delete"]');
        if(confirm){try{confirm.click()}catch{} return;}
      }
      if(tries++<40){setTimeout(waitConfirm,50);return}
      if(trigger&&trigger.isConnected)trigger.disabled=false;
    };
    setTimeout(waitConfirm,30);
  }
  function renderArchiveSection(sbList,originals){
    const entries=originals.filter(row=>!row.classList.contains('confirm')&&archived.has(row.getAttribute('data-thread-id')||''));
    if(!entries.length){
      if(section&&section.parentNode)section.parentNode.removeChild(section);
      section=null;
      lastSectionSig='';
      return;
    }
    if(!section||!section.isConnected||section.parentNode!==sbList){
      if(section&&section.parentNode)section.parentNode.removeChild(section);
      section=document.createElement('div');
      section.className='luci-arch-section';
      sbList.appendChild(section);
      lastSectionSig='';
    }
    if(sbList.lastElementChild!==section)sbList.appendChild(section);
    const sig=entries.map(row=>{
      const id=row.getAttribute('data-thread-id')||'';
      return id+'\t'+rowTitle(row)+'\t'+rowMeta(row)+'\t'+(row.classList.contains('on')?'1':'0');
    }).join('\n')+'\n'+(archiveOpen?'open':'closed');
    if(sig===lastSectionSig)return;
    lastSectionSig=sig;
    section.textContent='';
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='luci-arch-toggle';
    toggle.setAttribute('aria-expanded',archiveOpen?'true':'false');
    toggle.title=archiveOpen?'Hide archived threads':'Show archived threads';
    const caret=document.createElement('span');
    caret.className='luci-arch-caret';
    caret.textContent=archiveOpen?'▾':'▸';
    const label=document.createElement('span');
    label.className='luci-arch-label';
    label.textContent='Archived';
    const count=document.createElement('span');
    count.className='luci-arch-count';
    count.textContent=String(entries.length);
    toggle.append(caret,label,count);
    toggle.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      archiveOpen=!archiveOpen;
      lastSectionSig='';
      scheduleSync();
    });
    section.appendChild(toggle);
    const list=document.createElement('div');
    list.className='luci-arch-list';
    list.hidden=!archiveOpen;
    if(archiveOpen){
      for(const row of entries){
        const id=row.getAttribute('data-thread-id')||'';
        if(!id)continue;
        const item=document.createElement('div');
        item.className='luci-arch-row'+(row.classList.contains('on')?' on':'');
        const open=document.createElement('button');
        open.type='button';
        open.className='luci-arch-open';
        open.title='Open archived thread';
        const title=document.createElement('span');
        title.className='luci-arch-title';
        title.textContent=rowTitle(row);
        open.appendChild(title);
        const metaText=rowMeta(row);
        if(metaText){
          const meta=document.createElement('span');
          meta.className='luci-arch-meta';
          meta.textContent=metaText;
          open.appendChild(meta);
        }
        open.addEventListener('click',event=>{
          event.preventDefault();
          event.stopPropagation();
          const original=findOriginalRow(id);
          if(original&&!original.classList.contains('confirm'))original.click();
        });
        const actions=document.createElement('div');
        actions.className='luci-arch-actions';
        const restore=document.createElement('button');
        restore.type='button';
        restore.className='btn ghost sm luci-arch-restore';
        restore.textContent='Restore';
        restore.title='Restore this thread to the list';
        restore.addEventListener('click',event=>{
          event.preventDefault();
          event.stopPropagation();
          restoreArchived(id);
        });
        const del=document.createElement('button');
        del.type='button';
        del.className='btn ghost sm luci-arch-delete';
        del.textContent='Delete';
        del.title='Delete this thread';
        del.addEventListener('click',event=>{
          event.preventDefault();
          event.stopPropagation();
          deleteArchivedThread(id,del);
        });
        actions.append(restore,del);
        item.append(open,actions);
        list.appendChild(item);
      }
    }
    section.appendChild(list);
  }
  function syncArchive(){
    if(suppressed)return;
    suppressed=true;
    try{
      ensureStyle();
      const sidebar=document.querySelector('.sidebar:not(.collapsed)');
      const sbList=sidebar?sidebar.querySelector('.sb-list'):null;
      if(!sbList){section=null;lastSectionSig='';return;}
      const rows=allRows();
      const originals=rows.filter(row=>!row.classList.contains('luci-pin-clone'));
      const liveIds=new Set(originals.map(row=>row.getAttribute('data-thread-id')).filter(Boolean));
      let activeId='';
      for(const row of originals){
        if(row.classList.contains('on')){activeId=row.getAttribute('data-thread-id')||'';if(activeId)break;}
      }
      if(activeId)lastActiveId=activeId;
      const search=sidebar.querySelector('.sb-search input');
      const filtering=!!(search&&search.value.trim());
      if(!filtering&&originals.length)cleanupDeleted(liveIds);
      for(const row of rows){
        const id=row.getAttribute('data-thread-id');
        if(!id)continue;
        if(row.classList.contains('luci-pin-clone')){
          row.classList.remove('luci-arch-hidden');
        }else{
          const active=row.classList.contains('on')||(row.classList.contains('confirm')&&id===lastActiveId);
          const hide=archived.has(id)&&!active;
          row.classList.toggle('luci-arch-hidden',hide);
        }
        ensureRowButton(row,id);
      }
      for(const group of [...sbList.children]){
        if(!group.classList||!group.classList.contains('sb-group')||group.classList.contains('luci-pinned-group'))continue;
        const groupRows=[...group.querySelectorAll('.th-row[data-thread-id]:not(.luci-pin-clone)')];
        const allHidden=groupRows.length>0&&groupRows.every(row=>row.classList.contains('luci-pin-hidden')||row.classList.contains('luci-arch-hidden'));
        group.classList.toggle('luci-arch-empty-group',allHidden);
      }
      renderArchiveSection(sbList,originals);
    }finally{
      setTimeout(()=>{suppressed=false},0);
    }
  }
  function scheduleSync(){
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{scheduled=false;try{syncArchive()}catch{}},0);
  }
  document.addEventListener('click',event=>{
    const target=event.target;
    const button=target&&target.closest?target.closest('.th-row.confirm button[title="Delete"]'):null;
    if(!button)return;
    const row=button.closest('.th-row');
    const id=row&&row.getAttribute('data-thread-id');
    if(id&&archived.delete(id)){saveArchived();scheduleSync();}
  },true);
  const boot=()=>{
    ensureStyle();
    new MutationObserver(scheduleSync).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','title']});
    scheduleSync();
    setTimeout(cleanupArchivedFromStore,900);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciJumpLatest)return;
  window.__luciJumpLatest=true;
  let button=null,badgeEl=null,labelEl=null;
  let currentThread=null,observedInner=null,currentKey='';
  let tracking=false,seenItems=new Set(),newCount=0,streamingChanged=false;
  let styleAdded=false;
  let composerObserver=null,observedComposer=null;
  let resetTimer=null;
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-jump-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-jump-style';
    style.textContent=`
.luci-jump{position:fixed;z-index:110;transform:translateX(-50%);display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:999px;background:var(--luci-glass2,rgba(20,23,38,.92));color:var(--text-2,#aab2d6);font:11px/1.2 var(--font-ui,"Segoe UI",system-ui,sans-serif);box-shadow:0 10px 28px rgba(0,0,0,.35);backdrop-filter:blur(18px) saturate(1.25);-webkit-backdrop-filter:blur(18px) saturate(1.25);cursor:pointer;white-space:nowrap}
.luci-jump[hidden]{display:none!important}
.luci-jump:hover{color:var(--text,#eef1ff);border-color:var(--accent,#a493ec)}
.luci-jump svg{width:12px;height:12px;display:block;flex-shrink:0}
.luci-jump-label{line-height:1.2}
.luci-jump-badge{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--accent,#a493ec);color:#0b1020;font:9.5px/1 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-weight:600;box-sizing:border-box}
.luci-jump-badge[hidden]{display:none!important}
[data-theme=light] .luci-jump{box-shadow:0 10px 28px rgba(30,40,90,.18)}
@media (prefers-reduced-motion:reduce){.luci-jump{transition:none}}
`;
    document.head.appendChild(style);
  }
  function jumpIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','12');
    svg.setAttribute('height','12');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>';
    return svg;
  }
  function ensureButton(){
    ensureStyle();
    if(button&&button.isConnected)return button;
    button=document.createElement('button');
    button.type='button';
    button.className='luci-jump';
    button.hidden=true;
    button.appendChild(jumpIcon());
    labelEl=document.createElement('span');
    labelEl.className='luci-jump-label';
    labelEl.textContent='Jump to latest';
    badgeEl=document.createElement('span');
    badgeEl.className='luci-jump-badge';
    badgeEl.hidden=true;
    button.append(labelEl,badgeEl);
    button.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      try{jumpToLatest()}catch{}
    });
    document.body.appendChild(button);
    updateBadge();
    return button;
  }
  function positionButton(){
    if(!button||button.hidden)return;
    const composer=document.querySelector('.composer');
    const rect=composer?composer.getBoundingClientRect():null;
    if(rect&&(rect.width||rect.height)){
      const left=Math.max(16,Math.min(window.innerWidth-16,rect.left+rect.width/2));
      button.style.left=left+'px';
      button.style.bottom=Math.max(12,window.innerHeight-rect.top+10)+'px';
    }else{
      button.style.left='50%';
      button.style.bottom='110px';
    }
  }
  function observeComposer(){
    const composer=document.querySelector('.composer');
    if(composer===observedComposer)return;
    if(composerObserver){composerObserver.disconnect();composerObserver=null;}
    observedComposer=composer;
    if(composer&&typeof ResizeObserver==='function'){
      composerObserver=new ResizeObserver(()=>{if(button&&!button.hidden){try{positionButton()}catch{}}});
      composerObserver.observe(composer);
    }
  }
  function isBusy(){
    try{
      if(document.querySelector('.composer button.send.stop'))return true;
      if(document.querySelector('.sidebar .th-row.on .dot.busy'))return true;
      if(document.querySelector('.thread .dot.busy,.thread .tl-working,.thread .live'))return true;
    }catch{}
    return false;
  }
  function updateBadge(){
    if(!button||!badgeEl)return;
    const count=newCount>0?newCount:(streamingChanged?1:0);
    if(count>0){
      badgeEl.hidden=false;
      badgeEl.textContent=count>99?'99+':String(count);
    }else{
      badgeEl.hidden=true;
      badgeEl.textContent='';
    }
    const label=count>0?'Jump to latest message, '+count+' new':'Jump to latest message';
    button.title=label;
    button.setAttribute('aria-label',label);
  }
  function resetTracking(){
    tracking=false;
    seenItems=new Set();
    newCount=0;
    streamingChanged=false;
    updateBadge();
  }
  function hideButton(){
    if(button)button.hidden=true;
    resetTracking();
  }
  function messageItems(inner){
    if(!inner)return [];
    return [...inner.children].filter(el=>el&&el.nodeType===1&&(el.matches('.msg-user,.msg-agent')||!!(el.querySelector&&el.querySelector('.msg-user,.msg-agent'))));
  }
  function startTracking(thread){
    const inner=thread.querySelector('.thread-inner');
    observedInner=inner;
    seenItems=new Set(messageItems(inner));
    tracking=true;
    newCount=0;
    streamingChanged=false;
    updateBadge();
  }
  function updateFromScroll(){
    const thread=currentThread&&currentThread.isConnected?currentThread:document.querySelector('.thread');
    if(thread!==currentThread){attachThread();return;}
    ensureButton();
    if(!thread){hideButton();return;}
    const overflow=thread.scrollHeight-thread.clientHeight;
    const distance=overflow-thread.scrollTop;
    const shouldShow=overflow>80&&distance>80;
    if(shouldShow){
      if(button.hidden||!tracking){
        button.hidden=false;
        positionButton();
        startTracking(thread);
      }
    }else{
      if(!button.hidden)hideButton();
      else if(tracking)resetTracking();
    }
  }
  function processThreadRecords(records,thread){
    if(!tracking)return;
    const inner=thread.querySelector('.thread-inner');
    if(inner!==observedInner){
      observedInner=inner;
      startTracking(thread);
      return;
    }
    const items=messageItems(inner);
    let firstSeen=Infinity,lastSeen=-1;
    for(let i=0;i<items.length;i++){
      if(seenItems.has(items[i])){
        if(i<firstSeen)firstSeen=i;
        if(i>lastSeen)lastSeen=i;
      }
    }
    let counted=0;
    for(let i=0;i<items.length;i++){
      const el=items[i];
      if(seenItems.has(el))continue;
      seenItems.add(el);
      if(firstSeen===Infinity||i>lastSeen)counted++;
    }
    if(counted>0)newCount+=counted;
    if(!counted&&isBusy()){
      const last=items[items.length-1];
      if(last){
        for(const record of records){
          const target=record.target;
          const el=target&&target.nodeType===1?target:(target&&target.parentElement);
          if(el&&(el===last||last.contains(el))){streamingChanged=true;break;}
        }
      }
    }
    updateBadge();
  }
  function onThreadScroll(){
    try{updateFromScroll()}catch{}
  }
  function threadKey(){
    const row=document.querySelector('.th-row.on[data-thread-id]');
    if(row){const id=row.getAttribute('data-thread-id');if(id)return id}
    const heading=document.querySelector('.thread-head h1');
    const title=heading?(heading.textContent||'').trim():'';
    if(title)return 'title:'+title;
    return '';
  }
  function attachThread(){
    const thread=document.querySelector('.thread');
    if(thread===currentThread)return;
    if(currentThread){try{currentThread.removeEventListener('scroll',onThreadScroll)}catch{}}
    currentThread=thread;
    currentKey=threadKey();
    observedInner=thread?thread.querySelector('.thread-inner'):null;
    resetTracking();
    if(button)button.hidden=true;
    if(thread){
      try{thread.addEventListener('scroll',onThreadScroll,{passive:true})}catch{try{thread.addEventListener('scroll',onThreadScroll)}catch{}}
    }
    if(!thread)return;
    if(resetTimer)clearTimeout(resetTimer);
    resetTimer=setTimeout(()=>{resetTimer=null;try{updateFromScroll()}catch{}},60);
  }
  function jumpToLatest(){
    const thread=currentThread&&currentThread.isConnected?currentThread:document.querySelector('.thread');
    if(!thread)return;
    const top=thread.scrollHeight;
    try{thread.scrollTop=top}catch{}
    hideButton();
    updateFromScroll();
    setTimeout(()=>{
      try{
        const active=currentThread&&currentThread.isConnected?currentThread:document.querySelector('.thread');
        if(active&&active===thread)active.scrollTop=active.scrollHeight;
      }catch{}
    },0);
  }
  function onBodyMutations(records){
    try{
      ensureButton();
      observeComposer();
      const thread=document.querySelector('.thread');
      if(thread!==currentThread){attachThread();return;}
      if(!thread)return;
      const key=threadKey();
      if(key!==currentKey){
        currentKey=key;
        resetTracking();
        if(button)button.hidden=true;
        if(resetTimer)clearTimeout(resetTimer);
        resetTimer=setTimeout(()=>{resetTimer=null;try{updateFromScroll()}catch{}},80);
        return;
      }
      const inner=thread.querySelector('.thread-inner');
      if(inner!==observedInner){
        observedInner=inner;
        if(button&&!button.hidden)hideButton();
        if(resetTimer)clearTimeout(resetTimer);
        resetTimer=setTimeout(()=>{resetTimer=null;try{updateFromScroll()}catch{}},90);
        return;
      }
      if(!button||button.hidden||!tracking)return;
      let relevant=false;
      for(const record of records){
        const target=record.target;
        const el=target&&target.nodeType===1?target:(target&&target.parentElement);
        if(el&&(el===thread||thread.contains(el))){relevant=true;break;}
      }
      if(relevant)processThreadRecords(records,thread);
    }catch{}
  }
  window.addEventListener('resize',()=>{
    if(button&&!button.hidden){try{positionButton()}catch{}}
    try{updateFromScroll()}catch{}
  });
  const boot=()=>{
    ensureStyle();
    ensureButton();
    observeComposer();
    attachThread();
    new MutationObserver(onBodyMutations).observe(document.body,{childList:true,subtree:true,characterData:true});
    updateFromScroll();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciMultiSyntax)return;
  window.__luciMultiSyntax=true;
  const JS_KEYWORDS=new Set('break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new return static super switch this throw try typeof var void while with yield async await from as of get set constructor'.split(' '));
  const TS_KEYWORDS=new Set('interface type enum namespace module declare abstract implements private protected public readonly override satisfies keyof infer is asserts'.split(' '));
  const JS_BOOLS=new Set(['true','false','null','undefined','NaN','Infinity']);
  const JS_BUILTINS=new Set('console window document globalThis Math JSON Object Array String Number Boolean Promise Symbol BigInt Date RegExp Map Set WeakMap WeakSet Error TypeError RangeError SyntaxError ReferenceError EvalError URIError parseInt parseFloat isNaN isFinite setTimeout setInterval clearTimeout clearInterval fetch require module exports process Buffer URL URLSearchParams TextEncoder TextDecoder AbortController AbortSignal Intl Reflect Proxy'.split(' '));
  const PY_KEYWORDS=new Set('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case'.split(' '));
  const PY_BOOLS=new Set(['True','False','None']);
  const PY_BUILTINS=new Set('print len range str int float bool list dict set tuple sum min max abs open input enumerate zip map filter sorted reversed any all isinstance issubclass type super object Exception ValueError TypeError KeyError IndexError RuntimeError AttributeError ImportError OSError FileNotFoundError StopIteration'.split(' '));
  const PY_GLOBALS=new Set(['self','cls','__name__','__main__','__init__','__file__']);
  const SH_KEYWORDS=new Set('if then else elif fi for while until do done case esac in function select time coproc return break continue exit export local readonly declare typeset unset shift source alias unalias trap set eval exec'.split(' '));
  const SH_BOOLS=new Set(['true','false']);
  const SH_BUILTINS=new Set('echo printf cd pwd read mapfile readarray let getopts wait jobs bg fg kill command builtin type hash dirs pushd popd test'.split(' '));
  const SQL_KEYWORDS=new Set('select from where insert into values update set delete create table alter drop index view join inner left right full outer cross on group by order having limit offset distinct as and or not is in like between exists case when then else end union all primary key foreign references default unique check constraint auto_increment identity transaction begin commit rollback grant revoke with returning if replace truncate database schema procedure function trigger returns declare cursor over partition window asc desc using natural except intersect cast convert'.split(' '));
  const SQL_BOOLS=new Set(['true','false','null']);
  const SQL_BUILTINS=new Set('count sum avg min max coalesce nullif now current_date current_time current_timestamp cast convert lower upper trim length substring round floor ceil abs'.split(' '));
  const RUST_KEYWORDS=new Set('as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while abstract become box do final macro override priv typeof unsized virtual yield try union'.split(' '));
  const RUST_BOOLS=new Set(['true','false']);
  const RUST_BUILTINS=new Set('i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Some None Ok Err Box Rc Arc HashMap HashSet BTreeMap VecDeque Cell RefCell Mutex RwLock Cow Path PathBuf OsStr OsString fmt io env process thread sync collections iter traits Copy Clone Debug Display Default Eq PartialEq Ord PartialOrd Hash Send Sync Sized Drop Fn FnMut FnOnce println eprintln print format vec panic assert dbg'.split(' '));
  const CS_KEYWORDS=new Set('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while async await var dynamic get set value nameof when where yield partial record init required global alias ascending descending from select group into let orderby join equals on by'.split(' '));
  const CS_BOOLS=new Set(['true','false','null']);
  const CS_BUILTINS=new Set('Console Math String Int32 Int64 Boolean Double Decimal Object Array List Dictionary HashSet Task Thread DateTime TimeSpan Guid Exception InvalidOperationException ArgumentException StringBuilder Environment Convert IEnumerable IQueryable IList ICollection KeyValuePair Nullable'.split(' '));
  const YAML_BOOLS=new Set(['true','false','yes','no','on','off','null','~']);
  let scheduled=false;
  function ensureStyle(){
    if(document.getElementById('luci-multi-hl-style'))return;
    const style=document.createElement('style');
    style.id='luci-multi-hl-style';
    style.textContent=`
.luci-hl-tag{color:#5eb7e7}
.luci-hl-attr{color:#d98cc4}
.luci-hl-key{color:#5eb7e7}
.luci-hl-heading{color:var(--accent,#a493ec);font-weight:600}
.luci-hl-link{color:#5eb7e7;text-decoration:underline}
.luci-hl-code{color:#7ec8a2}
[data-theme=light] .luci-hl-tag,[data-theme=light] .luci-hl-key,[data-theme=light] .luci-hl-link{color:#1d6fa5}
[data-theme=light] .luci-hl-attr{color:#9a3e86}
[data-theme=light] .luci-hl-code{color:#1f7a52}
`;
    document.head.appendChild(style);
  }
  function makeEmitter(){
    const tokens=[];
    let plain='';
    return {
      push(text,cls){
        if(!text)return;
        if(!cls){plain+=text;return}
        if(plain){tokens.push([plain,'']);plain=''}
        tokens.push([text,cls]);
      },
      done(){
        if(plain)tokens.push([plain,'']);
        return tokens;
      }
    };
  }
  function isDigit(ch){return ch>='0'&&ch<='9'}
  function findClose(line,pos,close,escape){
    for(let i=pos;i<=line.length-close.length;i++){
      if(escape&&line[i]==='\\'){i++;continue}
      if(line.startsWith(close,i))return i;
    }
    return -1;
  }
  function scanQuoted(line,pos,quote,escape){
    let end=pos+1;
    while(end<line.length){
      const c=line[end];
      if(escape&&c==='\\'){end+=2;continue}
      end++;
      if(c===quote)break;
    }
    return Math.min(end,line.length);
  }
  function scanQuotedDoubled(line,pos,quote,backslash){
    let end=pos+1;
    while(end<line.length){
      const c=line[end];
      if(backslash&&c==='\\'){end+=2;continue}
      if(c===quote){
        if(line[end+1]===quote){end+=2;continue}
        end++;break;
      }
      end++;
    }
    return Math.min(end,line.length);
  }
  function scanNumber(line,pos){
    let end=pos;
    if(line[end]==='0'&&/[xXbBoO]/.test(line[end+1]||'')){
      const prefix=line[end+1].toLowerCase();
      end+=2;
      if(prefix==='x')while(end<line.length&&/[0-9a-fA-F_]/.test(line[end]))end++;
      else if(prefix==='b')while(end<line.length&&/[01_]/.test(line[end]))end++;
      else while(end<line.length&&/[0-7_]/.test(line[end]))end++;
      return end;
    }
    while(end<line.length&&/[0-9_]/.test(line[end]))end++;
    if(line[end]==='.'){
      end++;
      while(end<line.length&&/[0-9_]/.test(line[end]))end++;
    }
    if(/[eE]/.test(line[end]||'')){
      let exp=end+1;
      if(/[+-]/.test(line[exp]||''))exp++;
      if(isDigit(line[exp]||'')){
        end=exp;
        while(end<line.length&&/[0-9_]/.test(line[end]))end++;
      }
    }
    return end;
  }
  function pendingStep(line,pos,state,emit){
    const p=state.pending;
    const closeAt=findClose(line,pos,p.close,!!p.escape);
    if(closeAt<0){emit.push(line.slice(pos),p.cls);return -1}
    const stop=closeAt+p.close.length;
    emit.push(line.slice(pos,stop),p.cls);
    state.pending=null;
    return stop;
  }
  function tokenizeJs(line,state,emit){
    let pos=0;
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      const rest=line.slice(pos),ch=line[pos];
      if(rest.startsWith('//')){emit.push(rest,'com');break}
      if(rest.startsWith('/*')){
        const closeAt=line.indexOf('*/',pos+2);
        if(closeAt<0){emit.push(rest,'com');state.pending={close:'*/',cls:'com'};break}
        const stop=closeAt+2;
        emit.push(line.slice(pos,stop),'com');
        pos=stop;continue;
      }
      if(ch==='"'||ch==="'"){
        const end=scanQuoted(line,pos,ch,true);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='`'){
        const closeAt=findClose(line,pos+1,'`',true);
        if(closeAt<0){emit.push(rest,'str');state.pending={close:'`',cls:'str',escape:true};break}
        const stop=closeAt+1;
        emit.push(line.slice(pos,stop),'str');
        pos=stop;continue;
      }
      if(/[A-Za-z_$]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_$]/.test(line[end]))end++;
        const word=line.slice(pos,end);
        const cls=JS_BOOLS.has(word)?'bool':(JS_KEYWORDS.has(word)||TS_KEYWORDS.has(word))?'kw':JS_BUILTINS.has(word)?'bi':'';
        emit.push(word,cls);
        pos=end;continue;
      }
      if(isDigit(ch)||(ch==='.'&&isDigit(line[pos+1]||''))){
        let end=scanNumber(line,pos);
        if(line[end]==='n')end++;
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function tokenizeJson(line,state,emit){
    let pos=0;
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      const rest=line.slice(pos),ch=line[pos];
      if(rest.startsWith('//')){emit.push(rest,'com');break}
      if(rest.startsWith('/*')){
        const closeAt=line.indexOf('*/',pos+2);
        if(closeAt<0){emit.push(rest,'com');state.pending={close:'*/',cls:'com'};break}
        const stop=closeAt+2;
        emit.push(line.slice(pos,stop),'com');
        pos=stop;continue;
      }
      if(ch==='"'||ch==="'"){
        const end=scanQuoted(line,pos,ch,true);
        const raw=line.slice(pos,end);
        let next=end;
        while(next<line.length&&/\s/.test(line[next]))next++;
        emit.push(raw,line[next]===':'?'key':'str');
        pos=end;continue;
      }
      if((ch==='-'&&isDigit(line[pos+1]||''))||isDigit(ch)){
        const end=ch==='-'?scanNumber(line,pos+1):scanNumber(line,pos);
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      if(/[A-Za-z]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_]/.test(line[end]))end++;
        const word=line.slice(pos,end);
        emit.push(word,(word==='true'||word==='false'||word==='null')?'bool':'');
        pos=end;continue;
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function tokenizePython(line,state,emit){
    let pos=0;
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      const rest=line.slice(pos),ch=line[pos];
      if(ch==='#'){emit.push(rest,'com');break}
      if(rest.startsWith('"""')||rest.startsWith("'''")){
        const quote=rest.slice(0,3);
        const closeAt=findClose(line,pos+3,quote,true);
        if(closeAt<0){emit.push(rest,'str');state.pending={close:quote,cls:'str',escape:true};break}
        const stop=closeAt+3;
        emit.push(line.slice(pos,stop),'str');
        pos=stop;continue;
      }
      if(ch==='"'||ch==="'"){
        const end=scanQuoted(line,pos,ch,true);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='@'&&/[A-Za-z_]/.test(line[pos+1]||'')){
        let end=pos+2;
        while(end<line.length&&/[A-Za-z0-9_.]/.test(line[end]))end++;
        emit.push(line.slice(pos,end),'attr');
        pos=end;continue;
      }
      if(/[A-Za-z_]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_]/.test(line[end]))end++;
        const word=line.slice(pos,end);
        const cls=PY_BOOLS.has(word)?'bool':PY_KEYWORDS.has(word)?'kw':PY_BUILTINS.has(word)?'bi':PY_GLOBALS.has(word)?'global':'';
        emit.push(word,cls);
        pos=end;continue;
      }
      if(isDigit(ch)||(ch==='.'&&isDigit(line[pos+1]||''))){
        let end=scanNumber(line,pos);
        if(line[end]==='j'||line[end]==='J')end++;
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function tokenizeShell(line,state,emit){
    let pos=0;
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      const rest=line.slice(pos),ch=line[pos];
      if(ch==='#'&&(pos===0||/[\s;|&(){}]/.test(line[pos-1]))){emit.push(rest,'com');break}
      if(ch==="'"||ch==='"'||ch==='`'){
        const escape=ch!=="'";
        const end=scanQuoted(line,pos,ch,escape);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='$'){
        const m=/^\$\{[^}]*\}/.exec(rest)||/^\$[A-Za-z_][A-Za-z0-9_]*/.exec(rest)||/^\$[0-9?$!#@*-]/.exec(rest);
        if(m){emit.push(m[0],'global');pos+=m[0].length;continue}
        emit.push('$','global');pos++;continue;
      }
      if(/[A-Za-z_]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_-]/.test(line[end]))end++;
        const word=line.slice(pos,end);
        const cls=SH_BOOLS.has(word)?'bool':SH_KEYWORDS.has(word)?'kw':SH_BUILTINS.has(word)?'bi':'';
        emit.push(word,cls);
        pos=end;continue;
      }
      if(ch==='-'&&/[A-Za-z]/.test(line[pos+1]||'')&&(pos===0||/\s/.test(line[pos-1]))){
        let end=pos+2;
        while(end<line.length&&/[A-Za-z0-9_-]/.test(line[end]))end++;
        emit.push(line.slice(pos,end),'attr');
        pos=end;continue;
      }
      if(isDigit(ch)){
        const end=scanNumber(line,pos);
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function scanHtmlTagRest(line,pos,emit,state){
    while(pos<line.length){
      const ch=line[pos];
      if(/\s/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/\s/.test(line[end]))end++;
        emit.push(line.slice(pos,end),'');
        pos=end;continue;
      }
      if(ch==='>'){
        emit.push('>','tag');
        pos++;
        if(!state.tagClosing&&(state.tagName==='script'||state.tagName==='style'))state.rawTag=state.tagName;
        state.htmlTag=false;
        state.tagName='';
        state.tagClosing=false;
        return pos;
      }
      if(ch==='/'&&line[pos+1]==='>'){
        emit.push('/>','tag');
        pos+=2;
        state.htmlTag=false;
        state.tagName='';
        state.tagClosing=false;
        return pos;
      }
      if(ch==='"'||ch==="'"){
        const end=scanQuoted(line,pos,ch,false);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='='){emit.push('=','');pos++;continue}
      if(ch==='/'||ch==='?'){emit.push(ch,'tag');pos++;continue}
      const m=/^[^\s"'=<>`]+/.exec(line.slice(pos));
      if(m){
        const word=m[0];
        let back=pos-1;
        while(back>=0&&/\s/.test(line[back]))back--;
        const isValue=back>=0&&line[back]==='=';
        emit.push(word,isValue?'str':'attr');
        pos+=word.length;continue;
      }
      emit.push(ch,'');
      pos++;
    }
    return pos;
  }
  function tokenizeHtml(line,state,emit){
    let pos=0;
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      if(state.rawTag){
        const lower=line.toLowerCase();
        const close=lower.indexOf('</'+state.rawTag,pos);
        if(close<0){emit.push(line.slice(pos),'');break}
        if(close>pos)emit.push(line.slice(pos,close),'');
        pos=close;
        state.rawTag='';
        continue;
      }
      if(state.htmlTag){
        pos=scanHtmlTagRest(line,pos,emit,state);
        continue;
      }
      const rest=line.slice(pos),ch=line[pos];
      if(rest.startsWith('<!--')){
        const closeAt=line.indexOf('-->',pos+4);
        if(closeAt<0){emit.push(rest,'com');state.pending={close:'-->',cls:'com'};break}
        const stop=closeAt+3;
        emit.push(line.slice(pos,stop),'com');
        pos=stop;continue;
      }
      if(ch==='<'&&/[A-Za-z\/!?]/.test(line[pos+1]||'')){
        if(line.startsWith('<!',pos)||line.startsWith('<?',pos)){
          const closeAt=line.indexOf('>',pos+2);
          if(closeAt<0){emit.push(rest,'tag');state.pending={close:'>',cls:'tag'};break}
          emit.push(line.slice(pos,closeAt+1),'tag');
          pos=closeAt+1;continue;
        }
        let closing=false;
        if(line[pos+1]==='/'){closing=true;emit.push('</','tag');pos+=2}
        else{emit.push('<','tag');pos+=1}
        const m=/^[A-Za-z][A-Za-z0-9:-]*/.exec(line.slice(pos));
        let name='';
        if(m){name=m[0].toLowerCase();emit.push(m[0],'tag');pos+=m[0].length}
        state.htmlTag=true;
        state.tagName=name;
        state.tagClosing=closing;
        continue;
      }
      const next=line.indexOf('<',pos+1);
      if(next<0){emit.push(rest,'');break}
      emit.push(line.slice(pos,next),'');
      pos=next;
    }
  }
  function tokenizeCss(line,state,emit){
    let pos=0;
    if(!state.pending&&(state.braceDepth||0)>0){
      const m=/^(\s*)(--[A-Za-z0-9_-]+|[-A-Za-z][A-Za-z0-9-]*)(\s*:)(?![^{}]*\{)/.exec(line);
      if(m){
        emit.push(m[1],'');
        emit.push(m[2],'key');
        emit.push(m[3],'');
        pos=m[0].length;
      }
    }
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      const rest=line.slice(pos),ch=line[pos];
      if(rest.startsWith('/*')){
        const closeAt=line.indexOf('*/',pos+2);
        if(closeAt<0){emit.push(rest,'com');state.pending={close:'*/',cls:'com'};break}
        const stop=closeAt+2;
        emit.push(line.slice(pos,stop),'com');
        pos=stop;continue;
      }
      if(ch==='"'||ch==="'"){
        const end=scanQuoted(line,pos,ch,true);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      const at=/^@[A-Za-z-]+/.exec(rest);
      if(at){emit.push(at[0],'kw');pos+=at[0].length;continue}
      const important=/^!\s*important\b/i.exec(rest);
      if(important){emit.push(important[0],'kw');pos+=important[0].length;continue}
      const hex=/^#[0-9A-Fa-f]{3,8}\b/.exec(rest);
      if(hex){emit.push(hex[0],'num');pos+=hex[0].length;continue}
      if(((ch==='-'||ch==='+')&&/[0-9.]/.test(line[pos+1]||''))||isDigit(ch)||(ch==='.'&&isDigit(line[pos+1]||''))){
        let end=pos;
        if(ch==='-'||ch==='+')end++;
        end=scanNumber(line,end);
        while(end<line.length&&/[A-Za-z%]/.test(line[end]))end++;
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      if(/[-A-Za-z]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_-]/.test(line[end]))end++;
        emit.push(line.slice(pos,end),'');
        pos=end;continue;
      }
      if(ch==='{'){state.braceDepth=(state.braceDepth||0)+1;emit.push(ch,'');pos++;continue}
      if(ch==='}'){state.braceDepth=Math.max(0,(state.braceDepth||0)-1);emit.push(ch,'');pos++;continue}
      emit.push(ch,'');
      pos++;
    }
  }
  function emitInlineMarkdown(text,state,emit){
    let pos=0;
    while(pos<text.length){
      const ch=text[pos];
      if(ch==='\\'&&pos+1<text.length){emit.push(text.slice(pos,pos+2),'');pos+=2;continue}
      if(ch==='`'){
        let run=1;
        while(text[pos+run]==='`')run++;
        const marker='`'.repeat(run);
        const close=text.indexOf(marker,pos+run);
        if(close>=0){emit.push(text.slice(pos,close+run),'code');pos=close+run;continue}
        emit.push(marker,'code');
        pos+=run;continue;
      }
      if((ch==='!'&&text[pos+1]==='[')||ch==='['){
        const link=/^!?\[[^\]]*\]\([^)]+\)/.exec(text.slice(pos));
        if(link){emit.push(link[0],'link');pos+=link[0].length;continue}
      }
      if(text.startsWith('**',pos)||text.startsWith('__',pos)){
        const marker=text.slice(pos,pos+2);
        const close=text.indexOf(marker,pos+2);
        if(close>pos+2){emit.push(text.slice(pos,close+2),'heading');pos=close+2;continue}
      }
      if(ch==='<'&&text.startsWith('<!--',pos)){
        const close=text.indexOf('-->',pos+4);
        if(close>=0){emit.push(text.slice(pos,close+3),'com');pos=close+3;continue}
        emit.push(text.slice(pos),'com');
        state.pending={close:'-->',cls:'com'};
        return;
      }
      if((ch==='h'||ch==='H')&&(pos===0||/[\s(]/.test(text[pos-1]||''))){
        const url=/^https?:\/\/[^\s)<>]+/i.exec(text.slice(pos));
        if(url){emit.push(url[0],'link');pos+=url[0].length;continue}
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function tokenizeMarkdown(line,state,emit){
    if(state.pending){
      const p=state.pending;
      const closeAt=line.indexOf(p.close,0);
      if(closeAt<0){emit.push(line,p.cls);return}
      const stop=closeAt+p.close.length;
      emit.push(line.slice(0,stop),p.cls);
      state.pending=null;
      if(stop<line.length)emitInlineMarkdown(line.slice(stop),state,emit);
      return;
    }
    if(state.fence){
      const cm=/^\s*(`{3,}|~{3,})\s*$/.exec(line);
      if(cm&&cm[1][0]===state.fence.char&&cm[1].length>=state.fence.len){
        emit.push(line,'com');
        state.fence=null;
        return;
      }
      emit.push(line,'code');
      return;
    }
    const fence=/^\s*(`{3,}|~{3,})/.exec(line);
    if(fence){
      emit.push(line,'com');
      state.fence={char:fence[1][0],len:fence[1].length};
      return;
    }
    if(/^\s*#{1,6}(?:\s|$)/.test(line)){emit.push(line,'heading');return}
    if(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)){emit.push(line,'com');return}
    const quote=/^(\s*>+\s?)/.exec(line);
    if(quote){emit.push(quote[1],'com');emitInlineMarkdown(line.slice(quote[1].length),state,emit);return}
    const list=/^(\s*(?:[-*+]|\d+\.)\s+)/.exec(line);
    if(list){emit.push(list[1],'kw');emitInlineMarkdown(line.slice(list[1].length),state,emit);return}
    emitInlineMarkdown(line,state,emit);
  }
  function tokenizeSql(line,state,emit){
    let pos=0;
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      const rest=line.slice(pos),ch=line[pos];
      if(rest.startsWith('--')){emit.push(rest,'com');break}
      if(rest.startsWith('/*')){
        const closeAt=line.indexOf('*/',pos+2);
        if(closeAt<0){emit.push(rest,'com');state.pending={close:'*/',cls:'com'};break}
        const stop=closeAt+2;
        emit.push(line.slice(pos,stop),'com');
        pos=stop;continue;
      }
      if(ch==="'"){
        const end=scanQuotedDoubled(line,pos,"'",true);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='"'||ch==='`'){
        const end=scanQuotedDoubled(line,pos,ch,false);
        emit.push(line.slice(pos,end),'attr');
        pos=end;continue;
      }
      if(/[A-Za-z_]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_$]/.test(line[end]))end++;
        const word=line.slice(pos,end),lower=word.toLowerCase();
        const cls=SQL_BOOLS.has(lower)?'bool':SQL_KEYWORDS.has(lower)?'kw':SQL_BUILTINS.has(lower)?'bi':'';
        emit.push(word,cls);
        pos=end;continue;
      }
      if(ch==='@'||(ch===':'&&/[A-Za-z_]/.test(line[pos+1]||''))){
        const m=/^[@:][A-Za-z_][A-Za-z0-9_]*/.exec(rest);
        if(m){emit.push(m[0],'global');pos+=m[0].length;continue}
      }
      if(isDigit(ch)||(ch==='.'&&isDigit(line[pos+1]||''))){
        const end=scanNumber(line,pos);
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function tokenizeRust(line,state,emit){
    let pos=0;
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      const rest=line.slice(pos),ch=line[pos];
      if(rest.startsWith('//')){emit.push(rest,'com');break}
      if(rest.startsWith('/*')){
        const closeAt=line.indexOf('*/',pos+2);
        if(closeAt<0){emit.push(rest,'com');state.pending={close:'*/',cls:'com'};break}
        const stop=closeAt+2;
        emit.push(line.slice(pos,stop),'com');
        pos=stop;continue;
      }
      if(ch==='"'){
        const end=scanQuoted(line,pos,'"',true);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==="'"){
        const charLit=/^'(?:\\.|[^'\\])'/.exec(rest);
        if(charLit){emit.push(charLit[0],'str');pos+=charLit[0].length;continue}
        const lifetime=/^'[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
        if(lifetime){emit.push(lifetime[0],'attr');pos+=lifetime[0].length;continue}
        emit.push(ch,'');
        pos++;continue;
      }
      if(/[A-Za-z_]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_]/.test(line[end]))end++;
        const word=line.slice(pos,end);
        const cls=RUST_BOOLS.has(word)?'bool':RUST_KEYWORDS.has(word)?'kw':RUST_BUILTINS.has(word)?'bi':'';
        emit.push(word,cls);
        pos=end;continue;
      }
      if(isDigit(ch)){
        let end=scanNumber(line,pos);
        const suffix=/^(?:[iu](?:8|16|32|64|128|size)|f(?:32|64))/.exec(line.slice(end));
        if(suffix)end+=suffix[0].length;
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function tokenizeCSharp(line,state,emit){
    let pos=0;
    while(pos<line.length){
      if(state.pending){const next=pendingStep(line,pos,state,emit);if(next<0)break;pos=next;continue}
      const rest=line.slice(pos),ch=line[pos];
      if(rest.startsWith('//')){emit.push(rest,'com');break}
      if(rest.startsWith('/*')){
        const closeAt=line.indexOf('*/',pos+2);
        if(closeAt<0){emit.push(rest,'com');state.pending={close:'*/',cls:'com'};break}
        const stop=closeAt+2;
        emit.push(line.slice(pos,stop),'com');
        pos=stop;continue;
      }
      if(ch==='$'&&line[pos+1]==='@'&&line[pos+2]==='"'){
        const end=scanQuotedDoubled(line,pos+2,'"',false);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='@'&&line[pos+1]==='"'){
        const end=scanQuotedDoubled(line,pos+1,'"',false);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='$'&&line[pos+1]==='"'){
        const end=scanQuoted(line,pos+1,'"',true);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='"'){
        const end=scanQuoted(line,pos,'"',true);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==="'"){
        const charLit=/^'(?:\\.|[^'\\])'/.exec(rest);
        if(charLit){emit.push(charLit[0],'str');pos+=charLit[0].length;continue}
        emit.push(ch,'');
        pos++;continue;
      }
      if(/[A-Za-z_]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_]/.test(line[end]))end++;
        const word=line.slice(pos,end);
        const cls=CS_BOOLS.has(word)?'bool':CS_KEYWORDS.has(word)?'kw':CS_BUILTINS.has(word)?'bi':'';
        emit.push(word,cls);
        pos=end;continue;
      }
      if(isDigit(ch)||(ch==='.'&&isDigit(line[pos+1]||''))){
        let end=scanNumber(line,pos);
        while(end<line.length&&/[uUlLfFdDmM]/.test(line[end]))end++;
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function findYamlColon(text){
    if(!text||text[0]==='#')return -1;
    let quote=null;
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(quote){
        if(ch===quote){
          if(quote==="'"&&text[i+1]==="'"){i++;continue}
          quote=null;
        }else if(ch==='\\'&&quote==='"'){i++}
        continue;
      }
      if(ch==='"'||ch==="'"){quote=ch;continue}
      if(ch==='#'&&(i===0||/\s/.test(text[i-1])))return -1;
      if(ch===':'&&(i+1>=text.length||/\s/.test(text[i+1])))return i;
    }
    return -1;
  }
  function emitYamlKey(keyText,emit){
    if(!keyText)return;
    const m=/^([\s\S]*?)(\s*)$/.exec(keyText);
    if(m&&m[1])emit.push(m[1],'key');
    if(m&&m[2])emit.push(m[2],'');
  }
  function tokenizeYaml(line,state,emit){
    let pos=0;
    let indentEnd=0;
    while(indentEnd<line.length&&/[ \t]/.test(line[indentEnd]))indentEnd++;
    if(indentEnd){emit.push(line.slice(0,indentEnd),'');pos=indentEnd;}
    if(pos>=line.length)return;
    if(line.startsWith('---',pos)||line.startsWith('...',pos)){emit.push(line.slice(pos),'com');return}
    if(line[pos]==='-'&&(pos+1>=line.length||line[pos+1]===' '||line[pos+1]==='\t')){
      emit.push('-','kw');
      pos++;
      while(pos<line.length&&/[ \t]/.test(line[pos])){emit.push(line[pos],'');pos++;}
    }
    if(pos>=line.length)return;
    const restLine=line.slice(pos);
    const colon=findYamlColon(restLine);
    if(colon>0){
      emitYamlKey(restLine.slice(0,colon),emit);
      emit.push(':','');
      pos+=colon+1;
    }
    while(pos<line.length){
      const rest=line.slice(pos),ch=line[pos];
      if(ch==='#'&&(pos===0||/\s/.test(line[pos-1]))){emit.push(rest,'com');break}
      if(ch==='"'||ch==="'"){
        const end=ch==="'"?scanQuotedDoubled(line,pos,"'",false):scanQuoted(line,pos,'"',true);
        emit.push(line.slice(pos,end),'str');
        pos=end;continue;
      }
      if(ch==='&'||ch==='*'||ch==='!'){
        const m=/^[&*!][A-Za-z0-9_.\/-]+/.exec(rest);
        if(m){emit.push(m[0],'attr');pos+=m[0].length;continue}
        emit.push(ch,'attr');
        pos++;continue;
      }
      if(((ch==='-'||ch==='+')&&/[0-9.]/.test(line[pos+1]||''))||isDigit(ch)||(ch==='.'&&isDigit(line[pos+1]||''))){
        let end=pos;
        if(ch==='-'||ch==='+')end++;
        end=scanNumber(line,end);
        emit.push(line.slice(pos,end),'num');
        pos=end;continue;
      }
      if(/[A-Za-z_~]/.test(ch)){
        let end=pos+1;
        while(end<line.length&&/[A-Za-z0-9_.-]/.test(line[end]))end++;
        const word=line.slice(pos,end);
        const cls=YAML_BOOLS.has(word.toLowerCase())?'bool':'';
        emit.push(word,cls);
        pos=end;continue;
      }
      if((ch==='|'||ch==='>')&&(pos+1>=line.length||/[\s#]/.test(line[pos+1]||''))){
        emit.push(ch,'kw');
        pos++;continue;
      }
      emit.push(ch,'');
      pos++;
    }
  }
  function extensionOf(path){
    const clean=String(path||'').split(/[?#]/)[0];
    const base=clean.split(/[\\/]/).pop()||'';
    const dot=base.lastIndexOf('.');
    return dot>0?base.slice(dot+1).toLowerCase():'';
  }
  function languageForExtension(ext){
    if(!ext)return null;
    if(ext==='lua'||ext==='luau')return null;
    if(['js','jsx','mjs','cjs','ts','tsx','mts','cts'].includes(ext))return 'js';
    if(ext==='json'||ext==='jsonc')return 'json';
    if(ext==='py'||ext==='pyw')return 'python';
    if(ext==='html'||ext==='htm'||ext==='xhtml')return 'html';
    if(ext==='css')return 'css';
    if(ext==='md'||ext==='markdown')return 'markdown';
    if(['sh','bash','zsh','ksh'].includes(ext))return 'shell';
    if(ext==='sql')return 'sql';
    if(ext==='rs')return 'rust';
    if(ext==='cs')return 'csharp';
    if(ext==='yaml'||ext==='yml')return 'yaml';
    return null;
  }
  function initialState(){
    return {pending:null,braceDepth:0,rawTag:'',htmlTag:false,tagName:'',tagClosing:false,fence:null};
  }
  function tokenizeLine(line,state,lang){
    const emit=makeEmitter();
    if(lang==='js')tokenizeJs(line,state,emit);
    else if(lang==='json')tokenizeJson(line,state,emit);
    else if(lang==='python')tokenizePython(line,state,emit);
    else if(lang==='html')tokenizeHtml(line,state,emit);
    else if(lang==='css')tokenizeCss(line,state,emit);
    else if(lang==='markdown')tokenizeMarkdown(line,state,emit);
    else if(lang==='shell')tokenizeShell(line,state,emit);
    else if(lang==='sql')tokenizeSql(line,state,emit);
    else if(lang==='rust')tokenizeRust(line,state,emit);
    else if(lang==='csharp')tokenizeCSharp(line,state,emit);
    else if(lang==='yaml')tokenizeYaml(line,state,emit);
    return emit.done();
  }
  function applyTokens(el,tokens){
    el.textContent='';
    const frag=document.createDocumentFragment();
    for(const [text,cls] of tokens){
      if(!text)continue;
      if(!cls){frag.appendChild(document.createTextNode(text));continue}
      const span=document.createElement('span');
      span.className='luci-hl-'+cls;
      span.textContent=text;
      frag.appendChild(span);
    }
    el.appendChild(frag);
  }
  function highlightFiles(){
    ensureStyle();
    const previews=document.querySelectorAll('.luci-wf-preview');
    for(const preview of previews){
      const name=preview.querySelector('.luci-wf-preview-name');
      const path=name?(name.getAttribute('title')||name.textContent||'').trim():'';
      const wrap=preview.querySelector('.luci-wf-codewrap');
      if(!wrap)continue;
      const rows=[...wrap.querySelectorAll('.luci-wf-coderow')];
      if(!rows.length)continue;
      const ext=extensionOf(path);
      let lang=languageForExtension(ext);
      if(!lang&&!ext){
        const firstRow=rows[0].querySelector('.luci-wf-codetext');
        const first=firstRow?(firstRow.textContent||''):'';
        const shebang=/^#!\s*(.*)$/.exec(first);
        if(shebang){
          const parts=shebang[1].trim().split(/\s+/);
          let exe=parts[0]||'';
          if(/(^|\/)env$/.test(exe)&&parts[1])exe=parts[1];
          const base=exe.split('/').pop()||'';
          if(/^(?:ba|z|k|da|a)?sh$/.test(base))lang='shell';
        }
      }
      if(!lang)continue;
      if(wrap.dataset.luciHlPath===path&&wrap.dataset.luciHlLang===lang&&wrap.dataset.luciHlRows===String(rows.length))continue;
      const state=initialState();
      for(const row of rows){
        const code=row.querySelector('.luci-wf-codetext');
        if(!code)continue;
        const text=code.textContent||'';
        const tokens=tokenizeLine(text,state,lang);
        applyTokens(code,tokens);
        code.dataset.luciHlPath=path;
      }
      wrap.dataset.luciHlPath=path;
      wrap.dataset.luciHlLang=lang;
      wrap.dataset.luciHlRows=String(rows.length);
    }
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{scheduled=false;try{highlightFiles()}catch{}},0);
  }
  const boot=()=>{
    ensureStyle();
    new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['title']});
    schedule();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciComposerCount)return;
  window.__luciComposerCount=true;
  let scheduled=false;
  let styleAdded=false;
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-count-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-count-style';
    style.textContent=`
.luci-composer-count{display:inline-flex;align-items:center;gap:4px;padding:1px 4px;font:10px/1.5 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--text-3,#727aa4);white-space:nowrap;cursor:default;user-select:none;opacity:.92}
.luci-composer-count[hidden]{display:none!important}
.luci-composer-count.near{color:#d9a441}
.luci-composer-count.over{color:var(--err,#e06c75);font-weight:600}
[data-theme=light] .luci-composer-count.near{color:#9a6a12}
`;
    document.head.appendChild(style);
  }
  function composerTextarea(){
    return document.querySelector('.composer textarea');
  }
  function isLocalNoteMode(ta){
    try{
      const bar=ta&&ta.closest?ta.closest('.composer-bar'):null;
      const pill=bar?bar.querySelector('.pill'):null;
      if(pill&&/^note$/i.test((pill.textContent||'').trim()))return true;
      const placeholder=ta?(ta.getAttribute('placeholder')||''):'';
      if(/^write a note\b/i.test(placeholder))return true;
    }catch{}
    return false;
  }
  function ensureCounter(){
    const wrap=document.querySelector('.composer-wrap');
    if(!wrap)return null;
    let tools=null;
    for(const ch of wrap.children){
      if(ch.classList&&ch.classList.contains('luci-template-tools')){tools=ch;break}
    }
    if(!tools){
      tools=document.createElement('div');
      tools.className='luci-template-tools';
      const composer=wrap.querySelector('.composer');
      if(composer)wrap.insertBefore(tools,composer);else wrap.insertBefore(tools,wrap.firstChild);
    }
    let bar=tools.querySelector('.luci-template-bar');
    if(!bar){
      bar=document.createElement('div');
      bar.className='luci-template-bar';
      tools.appendChild(bar);
    }
    let counter=bar.querySelector('.luci-composer-count');
    if(!counter){
      counter=document.createElement('span');
      counter.className='luci-composer-count';
      counter.hidden=true;
      counter.setAttribute('aria-live','off');
      bar.appendChild(counter);
    }
    return counter;
  }
  function paintCounter(counter,text,title,hidden,near,over){
    if(counter.hidden!==hidden)counter.hidden=hidden;
    if(text!==undefined&&counter.textContent!==text)counter.textContent=text;
    if(title!==undefined&&counter.title!==title)counter.title=title;
    counter.classList.toggle('near',!!near);
    counter.classList.toggle('over',!!over);
  }
  function hideCounter(){
    const counter=document.querySelector('.luci-composer-count');
    if(!counter)return;
    paintCounter(counter,'','',true,false,false);
  }
  function updateCounter(){
    ensureStyle();
    const ta=composerTextarea();
    if(!ta){hideCounter();return;}
    const counter=ensureCounter();
    if(!counter)return;
    const value=String(ta.value||'');
    if(!value){
      paintCounter(counter,'','',true,false,false);
      return;
    }
    const chars=value.length;
    const trimmed=value.trim();
    const words=trimmed?trimmed.split(/\s+/).length:0;
    const limit=isLocalNoteMode(ta)?4000:20000;
    const nearLimit=Math.floor(limit*0.9);
    const over=chars>limit;
    const near=!over&&chars>=nearLimit;
    const wordPart=words+(words===1?' word':' words');
    if(near||over){
      paintCounter(counter,wordPart+' · '+chars+' / '+limit+' chars',
        over
          ?'Over the '+(limit===4000?'4,000-character limit for Local AI notes':'20,000-character limit for agent and CLI prompts')+'.'
          :'Approaching the '+(limit===4000?'4,000-character Local AI note limit':'20,000-character agent and CLI prompt limit')+'.',
        false,near,over);
    }else{
      paintCounter(counter,wordPart+' · '+chars+(chars===1?' char':' chars'),
        'Prompt limit: '+(limit===4000?'4,000 characters for Local AI notes':'20,000 characters for agent and CLI prompts')+'.',
        false,false,false);
    }
  }
  function scheduleUpdate(){
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{scheduled=false;try{updateCounter()}catch{}},0);
  }
  document.addEventListener('input',ev=>{
    const target=ev.target;
    if(!target||target.tagName!=='TEXTAREA')return;
    if(!target.closest||!target.closest('.composer'))return;
    try{updateCounter()}catch{}
  },true);
  document.addEventListener('change',ev=>{
    const target=ev.target;
    if(!target||target.tagName!=='TEXTAREA')return;
    if(!target.closest||!target.closest('.composer'))return;
    scheduleUpdate();
  },true);
  let sendWatch=null;
  function startSendWatch(){
    if(sendWatch){clearTimeout(sendWatch);sendWatch=null;}
    const started=Date.now();
    const tick=()=>{
      updateCounter();
      const ta=composerTextarea();
      const value=ta?String(ta.value||''):'';
      if(!value){sendWatch=null;return;}
      const busy=!!document.querySelector('.composer button.send.stop,.sidebar .th-row.on .dot.busy');
      const elapsed=Date.now()-started;
      if(elapsed>=4500&&!busy){sendWatch=null;return;}
      if(elapsed>=8000){sendWatch=null;return;}
      sendWatch=setTimeout(tick,180);
    };
    sendWatch=setTimeout(tick,0);
  }
  window.addEventListener('luci-prompt-sent',()=>{
    setTimeout(()=>{try{updateCounter()}catch{}},0);
    startSendWatch();
  });
  document.addEventListener('click',ev=>{
    const target=ev.target;
    const button=target&&target.closest?target.closest('.composer button'):null;
    if(!button)return;
    setTimeout(()=>{try{updateCounter()}catch{}},0);
    setTimeout(()=>{try{updateCounter()}catch{}},120);
    const text=(button.textContent||'').trim();
    const isSend=(button.classList.contains('send')&&!button.classList.contains('stop'))||button.classList.contains('queue-btn')||/^Ask\b/i.test(text);
    if(isSend)startSendWatch();
  },true);
  window.addEventListener('luci-workspace-changed',scheduleUpdate);
  const boot=()=>{
    ensureStyle();
    new MutationObserver(()=>{
      const wrap=document.querySelector('.composer-wrap');
      if(!wrap){hideCounter();return;}
      scheduleUpdate();
    }).observe(document.body,{childList:true,subtree:true});
    scheduleUpdate();
    setTimeout(scheduleUpdate,250);
    setTimeout(scheduleUpdate,900);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


(function(){
  if(window.__luciHtmlExport)return;
  window.__luciHtmlExport=true;
  const escapeHtml=value=>String(value==null?'':value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  function renderInline(raw){
    const codes=[];
    let out=escapeHtml(raw).replace(/`([^`\n]+)`/g,(match,code)=>{
      codes.push(code);
      return '\uE000'+(codes.length-1)+'\uE000';
    });
    out=out
      .replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<em>$2</em>');
    out=out.replace(/\uE000(\d+)\uE000/g,(match,index)=>'<code>'+codes[Number(index)]+'</code>');
    return out;
  }
  function renderMessageText(text){
    const lines=String(text||'').replace(/\r\n?/g,'\n').split('\n');
    let html='';
    let paragraph=[];
    let inCode=false;
    let codeLang='';
    let codeLines=[];
    const flushParagraph=()=>{
      if(!paragraph.length)return;
      html+='<p>'+paragraph.map(renderInline).join('<br>')+'</p>';
      paragraph=[];
    };
    const flushCode=()=>{
      if(!inCode)return;
      const lang=codeLang.replace(/[^A-Za-z0-9_+#.-]/g,'');
      const cls=lang?' class="language-'+escapeHtml(lang)+'"':'';
      html+='<pre><code'+cls+'>'+escapeHtml(codeLines.join('\n'))+'</code></pre>';
      inCode=false;
      codeLang='';
      codeLines=[];
    };
    for(const line of lines){
      if(inCode){
        if(/^\s*```/.test(line)){flushCode();continue}
        codeLines.push(line);
        continue;
      }
      const fence=/^\s*```([^\s`]*)\s*$/.exec(line);
      if(fence){
        flushParagraph();
        inCode=true;
        codeLang=fence[1]||'';
        codeLines=[];
        continue;
      }
      if(!line.trim()){flushParagraph();continue}
      paragraph.push(line);
    }
    flushCode();
    flushParagraph();
    return html||'<p></p>';
  }
  function buildHtml(clean){
    const data=clean&&typeof clean==='object'?clean:{};
    const thread=data.thread&&typeof data.thread==='object'?data.thread:{};
    const title=String(thread.title||'Untitled thread');
    const exportedAt=String(data.exportedAt||new Date().toISOString());
    const messages=Array.isArray(data.messages)?data.messages:[];
    const labels={user:'User',assistant:'Assistant',thought:'Thought'};
    const meta=[];
    if(thread.createdAt)meta.push('Created: '+String(thread.createdAt));
    if(thread.updatedAt)meta.push('Updated: '+String(thread.updatedAt));
    if(thread.studio&&thread.studio.name)meta.push('Studio: '+String(thread.studio.name));
    meta.push('Exported: '+exportedAt);
    const body=messages.length
      ?messages.map(m=>{
        const item=m&&typeof m==='object'?m:{};
        const role=String(item.role||'assistant');
        const cls=role==='user'?'user':role==='assistant'?'assistant':'thought';
        let extras='';
        if(role==='user'){
          if(Array.isArray(item.skills)&&item.skills.length)extras+='<div class="msg-meta">Skills: '+escapeHtml(item.skills.join(', '))+'</div>';
          if(Array.isArray(item.files)&&item.files.length)extras+='<div class="msg-meta">Files: '+escapeHtml(item.files.join(', '))+'</div>';
        }
        return '<article class="msg '+cls+'"><div class="role">'+escapeHtml(labels[role]||role)+'</div>'+extras+renderMessageText(item.text)+'</article>';
      }).join('\n')
      :'<p class="empty">No messages in this thread.</p>';
    return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<meta name="color-scheme" content="light dark">\n<title>'+escapeHtml(title)+'</title>\n<style>\n:root{color-scheme:light dark;--bg:#f6f7fb;--panel:#ffffff;--text:#1b2234;--muted:#63708f;--border:#dce2ef;--code-bg:#eef1f8;--accent:#5b54c9;--assistant:#2f9b70;--thought:#7b6bb5}\n@media (prefers-color-scheme:dark){:root{--bg:#0d1020;--panel:#151a2e;--text:#e9edf9;--muted:#9aa5c8;--border:#2a3150;--code-bg:#090c17;--accent:#a493ec;--assistant:#63c99a;--thought:#b3a6e8}}\n*{box-sizing:border-box}\nhtml,body{margin:0;padding:0}\nbody{background:var(--bg);color:var(--text);font:15px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}\nmain{max-width:860px;margin:0 auto;padding:32px 18px 48px}\nheader{border-bottom:1px solid var(--border);padding-bottom:16px;margin-bottom:22px}\nh1{margin:0 0 8px;font-size:24px;line-height:1.25;overflow-wrap:anywhere}\n.meta{color:var(--muted);font-size:12px;line-height:1.5;overflow-wrap:anywhere}\n.meta span+span:before{content:" · "}\n.msg{margin:0 0 16px;padding:14px 16px;border:1px solid var(--border);border-radius:14px;background:var(--panel);overflow-wrap:anywhere}\n.msg.user{border-left:3px solid var(--accent)}\n.msg.assistant{border-left:3px solid var(--assistant)}\n.msg.thought{border-left:3px solid var(--thought);color:var(--muted);font-size:13.5px}\n.role{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:6px}\n.msg-meta{font-size:11.5px;color:var(--muted);margin:0 0 6px;overflow-wrap:anywhere}\n.msg p{margin:0 0 10px;overflow-wrap:anywhere}\n.msg p:last-child{margin-bottom:0}\npre{margin:10px 0;padding:12px 14px;overflow:auto;border:1px solid var(--border);border-radius:10px;background:var(--code-bg);font:12.5px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre}\ncode{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em}\np code{background:var(--code-bg);padding:1px 5px;border-radius:5px}\nstrong{font-weight:650}\n.empty{color:var(--muted)}\nfooter{margin-top:28px;color:var(--muted);font-size:11px}\n</style>\n</head>\n<body>\n<main>\n<header>\n<h1>'+escapeHtml(title)+'</h1>\n<div class="meta">'+meta.map(item=>'<span>'+escapeHtml(item)+'</span>').join('')+'</div>\n</header>\n<section class="messages">\n'+body+'\n</section>\n<footer>Exported from LuciStudio</footer>\n</main>\n</body>\n</html>\n';
  }
  function downloadHtml(filename,html){
    const blob=new Blob([html],{type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');
    anchor.href=url;
    anchor.download=filename;
    anchor.style.display='none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(()=>{try{anchor.remove()}catch{};try{URL.revokeObjectURL(url)}catch{}},1000);
  }
  function luciScrubExport(value,secrets){
    if(typeof value==='string'){let out=value;for(const s of secrets){if(s)out=out.split(s).join('[redacted]')}return out}
    if(Array.isArray(value))return value.map(v=>luciScrubExport(v,secrets));
    if(value&&typeof value==='object'){const out={};for(const [k,v] of Object.entries(value)){if(k==='sessionId'||k==='apiKey')continue;out[k]=luciScrubExport(v,secrets)}return out}
    return value;
  }
  function luciBuildExportMarkdown(d){
    const lines=[],nl=String.fromCharCode(10),add=t=>lines.push(String(t==null?'':t));
    add('# '+d.thread.title);add('');
    add('- Exported: '+d.exportedAt);
    if(d.thread.createdAt)add('- Created: '+d.thread.createdAt);
    if(d.thread.updatedAt)add('- Updated: '+d.thread.updatedAt);
    if(d.thread.studio&&d.thread.studio.name)add('- Studio: '+d.thread.studio.name);
    add('');add('## Context');
    add('');add('### Workspace');
    add(d.context.workspace?String(d.context.workspace):'- None');
    add('');add('### Active skills');
    if(d.context.activeSkills.length)for(const s of d.context.activeSkills)add('- '+(s.name||s.id)+' ('+s.id+')');else add('- None');
    add('');add('### Project instruction files');
    if(d.context.projectInstructionFiles.length)for(const f of d.context.projectInstructionFiles)add('- '+f.name+' ('+f.chars+' chars)');else add('- None');
    add('');add('### Remembered Studio MCP tools');
    if(d.context.rememberedMcpTools.length)for(const t of d.context.rememberedMcpTools)add('- '+(t.label||t.tool));else add('- None');
    add('');add('### Mentioned files');
    if(d.context.mentionedFiles&&d.context.mentionedFiles.length)for(const f of d.context.mentionedFiles)add('- @'+f);else add('- None');
    add('');add('## Messages');
    if(!d.messages.length)add('- None');
    for(const m of d.messages){
      const heading=m.role==='user'?'User':m.role==='assistant'?'Assistant':'Thought';
      add('');add('### '+heading);
      if(m.role==='user'&&m.skills&&m.skills.length)add('- Skills: '+m.skills.join(', '));
      if(m.role==='user'&&m.files&&m.files.length)add('- Files: '+m.files.join(', '));
      add('');add(m.text||'');
    }
    add('');add('## Tool calls');
    if(!d.toolCalls.length)add('- None');
    else for(const tc of d.toolCalls){
      add('');add('### '+(tc.title||'tool')+' ('+(tc.kind||'tool')+', '+(tc.status||'unknown')+(tc.auto?', auto-approved':'')+')');
      if(tc.input!=null){add('');add('Input:');add('~~~json');add(typeof tc.input==='string'?tc.input:JSON.stringify(tc.input,null,2));add('~~~')}
      if(tc.output!=null){add('');add('Output:');add('~~~');add(typeof tc.output==='string'?tc.output:JSON.stringify(tc.output,null,2));add('~~~')}
    }
    add('');add('## Audit decisions');
    if(!d.auditDecisions.length)add('- None');
    else for(const a of d.auditDecisions)add('- '+(a.title||'tool')+' — '+(a.decision||'unknown')+(a.remembered?' (remembered)':'')+(a.reason?' · '+a.reason:''));
    add('');add('## Studio MCP approvals');
    if(!d.studioMcpApprovals.length)add('- None');
    else for(const a of d.studioMcpApprovals)add('- '+(a.title||'Studio MCP')+' — '+(a.decision||'unknown')+(a.remembered?' (remembered)':'')+(a.reason?' · '+a.reason:''));
    add('');add('## Checkpoints');
    if(!d.checkpoints.length)add('- None');
    else for(const cp of d.checkpoints){
      const state=cp.rolledBackAt?('rolled back at '+cp.rolledBackAt):cp.partialRestoredAt?('partially restored at '+cp.partialRestoredAt):'not rolled back';
      add('');add('### '+cp.createdAt+' · '+cp.filesChanged+' file(s) (+'+cp.additions+' −'+cp.deletions+')');add('- State: '+state);
      for(const f of cp.files)add('  - '+f.path+' ('+f.status+', +'+f.additions+' −'+f.deletions+')'+(f.binary?' binary':'')+(f.restoredAt?' · restored '+f.restoredAt:''));
    }
    return lines.join(nl)+nl;
  }
  window.__luciScrubExport=luciScrubExport;
  window.__luciBuildExportMarkdown=luciBuildExportMarkdown;
  function downloadTextFile(filename,content,mime){
    const blob=new Blob([content],{type:mime+';charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');
    anchor.href=url;
    anchor.download=filename;
    anchor.style.display='none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(()=>{try{anchor.remove()}catch{};try{URL.revokeObjectURL(url)}catch{}},1000);
  }
  window.__luciSaveExports=function(clean,markdown,base){
    try{
      downloadTextFile(base+'.md',String(markdown||''),'text/markdown');
      downloadTextFile(base+'.json',JSON.stringify(clean,null,2),'application/json');
      return true;
    }catch{return false}
  };
  window.__luciBuildHtmlExport=function(clean,filename){
    try{
      const html=buildHtml(clean);
      downloadHtml(String(filename||'luci-thread.html'),html);
      return true;
    }catch{return false}
  };
  window.__luciExtra=async function(clean,base,copyOnly,markdown){
    if(copyOnly){
      if(typeof window.__luciCopyMarkdown==='function')await window.__luciCopyMarkdown(markdown||'');
      return;
    }
    const htmlName=String(base||'luci-thread')+'.html';
    if(typeof window.__luciBuildHtmlExport==='function'&&window.__luciBuildHtmlExport(clean,htmlName))showCopyToast('Exported '+htmlName,'ok');
  };
  function ensureCopyStyle(){
    if(document.getElementById('luci-copy-toast-style'))return;
    const style=document.createElement('style');
    style.id='luci-copy-toast-style';
    style.textContent='.luci-copy-toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,12px);background:#1b2234;color:#f4f6ff;font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:10px 16px;border-radius:999px;box-shadow:0 10px 28px rgba(6,10,24,.35);opacity:0;pointer-events:none;transition:opacity .16s ease,transform .16s ease;z-index:13100;max-width:80vw;text-align:center}.luci-copy-toast.on{opacity:1;transform:translate(-50%,0)}.luci-copy-toast.err{background:#7c1d2b}';
    document.head.appendChild(style);
  }
  let copyToast=null;
  let copyToastTimer=0;
  function showCopyToast(message,tone){
    try{
      ensureCopyStyle();
      if(!copyToast||!copyToast.isConnected){
        copyToast=document.createElement('div');
        copyToast.className='luci-copy-toast';
        copyToast.setAttribute('role','status');
        copyToast.setAttribute('aria-live','polite');
        document.body.appendChild(copyToast);
      }
      copyToast.textContent=message;
      copyToast.classList.toggle('err',tone==='err');
      copyToast.classList.add('on');
      clearTimeout(copyToastTimer);
      copyToastTimer=setTimeout(()=>{try{if(copyToast)copyToast.classList.remove('on')}catch{}},1500);
    }catch{}
  }
  function fallbackCopy(text){
    try{
      const area=document.createElement('textarea');
      area.value=text;
      area.setAttribute('readonly','');
      area.style.position='fixed';
      area.style.top='-1000px';
      area.style.left='-1000px';
      area.style.opacity='0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      try{area.setSelectionRange(0,area.value.length)}catch{}
      const ok=document.execCommand('copy');
      area.remove();
      return !!ok;
    }catch{return false}
  }
  window.__luciCopyMarkdown=async function(markdown){
    const text=String(markdown==null?'':markdown);
    let ok=false;
    try{
      if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
        await navigator.clipboard.writeText(text);
        ok=true;
      }
    }catch{ok=false}
    if(!ok)ok=fallbackCopy(text);
    showCopyToast(ok?'Copied Markdown':'Could not copy Markdown',ok?'ok':'err');
    return ok;
  };
  function findExportButton(){
    const buttons=[...document.querySelectorAll('.thread-head button')];
    return buttons.find(btn=>/^Export thread\b/i.test(btn.getAttribute('title')||''))||buttons.find(btn=>/^Export$/i.test((btn.textContent||'').trim()))||null;
  }
  function makeHeaderButton(cls,text,title,onClick){
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='btn ghost sm '+cls;
    btn.textContent=text;
    btn.title=title;
    btn.setAttribute('aria-label',title);
    btn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      try{onClick()}catch{}
    });
    return btn;
  }
  function ensureHeaderButtons(){
    const exportBtn=findExportButton();
    let copyBtn=document.querySelector('.luci-copy-md-btn');
    let htmlBtn=document.querySelector('.luci-export-html-btn');
    if(!exportBtn){
      if(copyBtn&&copyBtn.parentNode)copyBtn.parentNode.removeChild(copyBtn);
      if(htmlBtn&&htmlBtn.parentNode)htmlBtn.parentNode.removeChild(htmlBtn);
      return;
    }
    if(!copyBtn||!copyBtn.isConnected){
      if(copyBtn&&copyBtn.parentNode)copyBtn.parentNode.removeChild(copyBtn);
      copyBtn=makeHeaderButton('luci-copy-md-btn','Copy Markdown','Copy thread as Markdown report',()=>{
        if(typeof window.__luciExportThread==='function')window.__luciExportThread(undefined,false,true);
      });
    }
    if(exportBtn.nextElementSibling!==copyBtn)exportBtn.insertAdjacentElement('afterend',copyBtn);
    if(!htmlBtn||!htmlBtn.isConnected){
      if(htmlBtn&&htmlBtn.parentNode)htmlBtn.parentNode.removeChild(htmlBtn);
      htmlBtn=makeHeaderButton('luci-export-html-btn','Export HTML','Export thread as standalone HTML',()=>{
        if(typeof window.__luciExportThread==='function')window.__luciExportThread(undefined,true);
      });
    }
    if(copyBtn.nextElementSibling!==htmlBtn)copyBtn.insertAdjacentElement('afterend',htmlBtn);
  }
  let scheduled=false;
  function scheduleEnsure(){
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{scheduled=false;try{ensureHeaderButtons()}catch{}},0);
  }
  const boot=()=>{
    new MutationObserver(scheduleEnsure).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['title']});
    scheduleEnsure();
    setTimeout(scheduleEnsure,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();



(function(){
  if(window.__luciScrollTop)return;
  window.__luciScrollTop=true;
  let button=null,styleAdded=false,scheduled=false;
  let composerObserver=null,observedComposer=null;
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-top-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-top-style';
    style.textContent=`
.luci-top{position:fixed;z-index:110;display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:999px;background:var(--luci-glass2,rgba(20,23,38,.92));color:var(--text-2,#aab2d6);font:11px/1.2 var(--font-ui,"Segoe UI",system-ui,sans-serif);box-shadow:0 10px 28px rgba(0,0,0,.35);backdrop-filter:blur(18px) saturate(1.25);-webkit-backdrop-filter:blur(18px) saturate(1.25);cursor:pointer;white-space:nowrap}
.luci-top[hidden]{display:none!important}
.luci-top:hover{color:var(--text,#eef1ff);border-color:var(--accent,#a493ec)}
.luci-top svg{width:12px;height:12px;display:block;flex-shrink:0}
.luci-top-label{line-height:1.2}
[data-theme=light] .luci-top{box-shadow:0 10px 28px rgba(30,40,90,.18)}
@media (prefers-reduced-motion:reduce){.luci-top{transition:none}}
`;
    document.head.appendChild(style);
  }
  function topIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','12');
    svg.setAttribute('height','12');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>';
    return svg;
  }
  function ensureButton(){
    ensureStyle();
    if(button&&button.isConnected)return button;
    button=document.createElement('button');
    button.type='button';
    button.className='luci-top';
    button.hidden=true;
    button.title='Scroll to top';
    button.setAttribute('aria-label','Scroll to top');
    button.appendChild(topIcon());
    const label=document.createElement('span');
    label.className='luci-top-label';
    label.textContent='Top';
    button.appendChild(label);
    button.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      try{scrollToTop()}catch{}
    });
    document.body.appendChild(button);
    return button;
  }
  function positionButton(){
    if(!button||button.hidden)return;
    const composer=document.querySelector('.composer');
    const rect=composer?composer.getBoundingClientRect():null;
    if(rect&&(rect.width||rect.height)){
      button.style.right=Math.max(10,window.innerWidth-rect.right)+'px';
      button.style.bottom=Math.max(12,window.innerHeight-rect.top+10)+'px';
    }else{
      button.style.right='16px';
      button.style.bottom='110px';
    }
  }
  function observeComposer(){
    const composer=document.querySelector('.composer');
    if(composer===observedComposer)return;
    if(composerObserver){composerObserver.disconnect();composerObserver=null;}
    observedComposer=composer;
    if(composer&&typeof ResizeObserver==='function'){
      composerObserver=new ResizeObserver(()=>{if(button&&!button.hidden){try{positionButton()}catch{}}});
      composerObserver.observe(composer);
    }
  }
  function update(){
    ensureButton();
    observeComposer();
    const thread=document.querySelector('.thread');
    if(!thread){button.hidden=true;return;}
    const overflow=thread.scrollHeight-thread.clientHeight;
    const show=overflow>240&&thread.scrollTop>400;
    if(show){
      if(button.hidden){
        button.hidden=false;
        positionButton();
      }
    }else if(!button.hidden){
      button.hidden=true;
    }
  }
  function scheduleUpdate(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{update()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  function scrollToTop(){
    const thread=document.querySelector('.thread');
    if(!thread)return;
    let reduce=false;
    try{reduce=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}catch{}
    try{
      if(!reduce&&typeof thread.scrollTo==='function')thread.scrollTo({top:0,behavior:'smooth'});
      else thread.scrollTop=0;
    }catch{try{thread.scrollTop=0}catch{}}
    scheduleUpdate();
  }
  window.addEventListener('resize',()=>{
    if(button&&!button.hidden){try{positionButton()}catch{}}
    scheduleUpdate();
  });
  document.addEventListener('scroll',scheduleUpdate,true);
  new MutationObserver(scheduleUpdate).observe(document.body,{childList:true,subtree:true});
  const boot=()=>{
    ensureStyle();
    ensureButton();
    observeComposer();
    update();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();



(function(){
  if(window.__luciToolsToggle)return;
  window.__luciToolsToggle=true;
  let scheduled=false;
  function threadTools(){
    const thread=document.querySelector('.thread');
    if(!thread)return [];
    return [...thread.querySelectorAll('.tool')];
  }
  function removeButton(){
    const btn=document.querySelector('.luci-tools-toggle-btn');
    if(btn&&btn.parentNode)btn.parentNode.removeChild(btn);
  }
  function update(){
    const tools=threadTools();
    if(!tools.length){removeButton();return;}
    const head=document.querySelector('.thread-head');
    if(!head){removeButton();return;}
    const allOpen=tools.every(el=>el.classList.contains('open'));
    const label=allOpen?'Collapse all tools':'Expand all tools';
    let btn=head.querySelector('.luci-tools-toggle-btn');
    if(!btn||!btn.isConnected){
      btn=document.createElement('button');
      btn.type='button';
      btn.className='btn ghost sm luci-tools-toggle-btn';
      btn.addEventListener('click',event=>{
        event.preventDefault();
        event.stopPropagation();
        try{
          const list=threadTools();
          if(!list.length)return;
          const collapse=list.every(el=>el.classList.contains('open'));
          for(const tool of list){
            const isOpen=tool.classList.contains('open');
            if(collapse?isOpen:!isOpen){
              const toolHead=tool.querySelector('.tool-head');
              if(toolHead)toolHead.click();
            }
          }
          scheduleUpdate();
        }catch{}
      });
    }
    if(btn.textContent!==label)btn.textContent=label;
    const title=allOpen?'Collapse every tool call in this thread':'Expand every tool call in this thread';
    if(btn.title!==title){
      btn.title=title;
      btn.setAttribute('aria-label',title);
    }
    const seg=head.querySelector('.seg');
    if(seg){
      if(btn.previousElementSibling!==seg)seg.insertAdjacentElement('afterend',btn);
    }else if(btn.parentNode!==head){
      head.appendChild(btn);
    }
  }
  function scheduleUpdate(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{update()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  new MutationObserver(scheduleUpdate).observe(document.body,{childList:true,subtree:true});
  const boot=()=>{
    update();
    setTimeout(scheduleUpdate,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();



(function(){
  if(window.__luciMessageCopy)return;
  window.__luciMessageCopy=true;
  let scheduled=false,styleAdded=false;
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-msg-copy-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-msg-copy-style';
    style.textContent=`
.luci-msg-actions{display:flex;justify-content:flex-end;margin-top:5px;gap:4px}
.msg-user .luci-msg-actions{margin-bottom:-2px}
.luci-msg-copy-btn,.luci-msg-quote-btn,.luci-msg-note-btn{display:inline-flex;align-items:center;gap:4px;border:1px solid transparent;background:transparent;color:inherit;font:10.5px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);padding:3px 6px;border-radius:7px;cursor:pointer;opacity:.55;transition:opacity .15s,background .15s,border-color .15s}
.luci-msg-copy-btn:hover,.luci-msg-copy-btn:focus-visible,.luci-msg-quote-btn:hover,.luci-msg-quote-btn:focus-visible,.luci-msg-note-btn:hover,.luci-msg-note-btn:focus-visible{opacity:.95;background:var(--luci-soft,rgba(255,255,255,.06));border-color:var(--luci-line,rgba(148,163,255,.14))}
.luci-msg-copy-btn:active,.luci-msg-quote-btn:active,.luci-msg-note-btn:active{transform:translateY(1px)}
.luci-msg-copy-btn svg,.luci-msg-quote-btn svg,.luci-msg-note-btn svg{width:11px;height:11px;display:block;flex-shrink:0}
[data-theme=light] .luci-msg-copy-btn:hover,[data-theme=light] .luci-msg-copy-btn:focus-visible,[data-theme=light] .luci-msg-quote-btn:hover,[data-theme=light] .luci-msg-quote-btn:focus-visible,[data-theme=light] .luci-msg-note-btn:hover,[data-theme=light] .luci-msg-note-btn:focus-visible{background:rgba(30,40,90,.06)}
@media (prefers-reduced-motion:reduce){.luci-msg-copy-btn,.luci-msg-quote-btn,.luci-msg-note-btn{transition:none}}
`;
    document.head.appendChild(style);
  }
  function reactKey(el,prefix){
    try{return Object.keys(el).find(k=>k.indexOf(prefix)===0)||null}catch{return null}
  }
  function userMessageText(el){
    try{
      const key=reactKey(el,'__reactProps$');
      const props=key?el[key]:null;
      if(props&&props.children!=null){
        const parts=[];
        const visit=value=>{
          if(typeof value==='string'||typeof value==='number')parts.push(String(value));
          else if(Array.isArray(value))value.forEach(visit);
        };
        visit(props.children);
        const text=parts.join('');
        if(text.trim())return text;
      }
    }catch{}
    const clone=el.cloneNode(true);
    clone.querySelectorAll('.luci-msg-actions,.skills,.user-shots,.meta').forEach(node=>node.remove());
    return (clone.textContent||'').trim();
  }
  function domToMarkdown(root){
    const walk=node=>{
      if(!node)return '';
      if(node.nodeType===3)return node.nodeValue||'';
      if(node.nodeType!==1)return '';
      const el=node;
      if(el.classList&&el.classList.contains('luci-msg-actions'))return '';
      const tag=el.tagName.toLowerCase();
      if(tag==='br')return '\n';
      if(tag==='pre'){
        const code=el.querySelector('code');
        const cls=code?String(code.className||''):'';
        const match=/language-([\w+#.-]+)/.exec(cls);
        const lang=match?match[1]:'';
        const text=((code||el).textContent||'').replace(/\n$/,'');
        return '\n```'+lang+'\n'+text+'\n```\n\n';
      }
      const inner=[...el.childNodes].map(walk).join('');
      if(tag==='p')return inner.replace(/\s+$/,'')+'\n\n';
      if(/^h[1-6]$/.test(tag))return '#'.repeat(Number(tag[1]))+' '+inner.trim()+'\n\n';
      if(tag==='strong'||tag==='b')return inner?'**'+inner+'**':'';
      if(tag==='em'||tag==='i')return inner?'*'+inner+'*':'';
      if(tag==='code')return inner?'`'+inner.replace(/`/g,'\\`')+'`':'';
      if(tag==='a'){
        const href=el.getAttribute('href')||'';
        if(!inner)return href;
        return href?'['+inner+']('+href+')':inner;
      }
      if(tag==='blockquote')return inner.trim().split('\n').map(line=>'> '+line).join('\n')+'\n\n';
      if(tag==='ul'||tag==='ol'){
        const items=[...el.children].filter(child=>child.tagName&&child.tagName.toLowerCase()==='li').map((li,index)=>{
          const prefix=tag==='ol'?(index+1)+'. ':'- ';
          return prefix+walk(li).trim().replace(/\n+/g,' ');
        });
        return items.length?items.join('\n')+'\n\n':inner;
      }
      if(tag==='hr')return '\n---\n\n';
      return inner;
    };
    return walk(root).replace(/\n{3,}/g,'\n\n').trim();
  }
  function assistantMessageText(el){
    const md=el.querySelector('.md')||el;
    try{
      const key=reactKey(md,'__reactFiber$');
      let fiber=key?md[key]:null;
      for(let depth=0;fiber&&depth<8;depth++,fiber=fiber.return){
        const props=fiber.memoizedProps;
        if(props&&typeof props.text==='string')return props.text;
      }
    }catch{}
    return domToMarkdown(md);
  }
  window.__luciMessageText=function(el,kind){
    if(!el)return '';
    try{
      const role=kind||(el.classList&&el.classList.contains('msg-user')?'user':'assistant');
      return role==='user'?userMessageText(el):assistantMessageText(el);
    }catch{return ''}
  };
  function copyIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','11');
    svg.setAttribute('height','11');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>';
    return svg;
  }
  function quoteIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','11');
    svg.setAttribute('height','11');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="M9 11H5.5A1.5 1.5 0 0 1 4 9.5v-3A1.5 1.5 0 0 1 5.5 5H8a1.5 1.5 0 0 1 1.5 1.5V9c0 3.2-1.4 5.4-4 6.5"/><path d="M19 11h-3.5A1.5 1.5 0 0 1 14 9.5v-3A1.5 1.5 0 0 1 15.5 5H18a1.5 1.5 0 0 1 1.5 1.5V9c0 3.2-1.4 5.4-4 6.5"/>';
    return svg;
  }
  function quoteMarkdown(text){
    const value=String(text||'').replace(/\r\n?/g,'\n').replace(/\s+$/,'');
    if(!value)return '';
    return value.split('\n').map(line=>line?'> '+line:'>').join('\n');
  }
  function insertQuote(host){
    const quote=quoteMarkdown(host.classList.contains('msg-user')?userMessageText(host):assistantMessageText(host));
    if(!quote)return;
    const ta=document.querySelector('.composer textarea');
    if(!ta)return;
    const current=String(ta.value||'');
    const hasText=current.trim().length>0;
    const separator=hasText?(/\n\n$/.test(current)?'':/\n$/.test(current)?'\n':'\n\n'):'';
    const next=current+separator+quote;
    const prevStart=typeof ta.selectionStart==='number'?ta.selectionStart:null;
    const prevEnd=typeof ta.selectionEnd==='number'?ta.selectionEnd:null;
    try{
      const desc=window.HTMLTextAreaElement?Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value'):null;
      if(desc&&desc.set)desc.set.call(ta,next);else ta.value=next;
    }catch{ta.value=next;}
    ta.dispatchEvent(new Event('input',{bubbles:true}));
    const start=hasText&&prevStart!=null?Math.min(prevStart,next.length):next.length;
    const end=hasText&&prevEnd!=null?Math.min(prevEnd,next.length):start;
    try{ta.focus();ta.setSelectionRange(start,end)}catch{}
    setTimeout(()=>{try{if(document.activeElement===ta&&ta.value===next)ta.setSelectionRange(start,end)}catch{}},0);
    try{
      const api=window.__luciPromptHistoryApi;
      if(api&&typeof api.resetNav==='function')api.resetNav();
    }catch{}
  }
  function createQuoteButton(){
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='luci-msg-quote-btn';
    btn.title='Quote message into composer';
    btn.setAttribute('aria-label','Quote message into composer');
    btn.appendChild(quoteIcon());
    const label=document.createElement('span');
    label.textContent='Quote';
    btn.appendChild(label);
    btn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      try{
        const host=btn.closest('.msg-user,.msg-agent');
        if(host)insertQuote(host);
      }catch{}
    });
    return btn;
  }
  function createNoteButton(){
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='luci-msg-note-btn';
    btn.title='Append message to thread notes';
    btn.setAttribute('aria-label','Append message to thread notes');
    const label=document.createElement('span');
    label.textContent='Note';
    btn.appendChild(label);
    btn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      try{
        const host=btn.closest('.msg-user,.msg-agent');
        if(!host)return;
        const text=host.classList.contains('msg-user')?userMessageText(host):assistantMessageText(host);
        const clean=String(text||'').replace(/\r\n?/g,'\n').replace(/^\s+|\s+$/g,'');
        if(!clean)return;
        const role=host.classList.contains('msg-user')?'User':'Assistant';
        if(typeof window.__luciAppendNote==='function')window.__luciAppendNote(role,clean);
      }catch{}
    });
    return btn;
  }
  function createActions(kind){
    const wrap=document.createElement('div');
    wrap.className='luci-msg-actions';
    wrap.setAttribute('data-luci-msg-kind',kind);
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='luci-msg-copy-btn';
    btn.title='Copy message as Markdown';
    btn.setAttribute('aria-label','Copy message as Markdown');
    btn.appendChild(copyIcon());
    const label=document.createElement('span');
    label.textContent='Copy';
    btn.appendChild(label);
    btn.addEventListener('click',async event=>{
      event.preventDefault();
      event.stopPropagation();
      try{
        const host=btn.closest('.msg-user,.msg-agent');
        if(!host)return;
        const text=host.classList.contains('msg-user')?userMessageText(host):assistantMessageText(host);
        if(typeof window.__luciCopyMarkdown==='function')await window.__luciCopyMarkdown(text);
      }catch{}
    });
    wrap.appendChild(btn);
    wrap.appendChild(createQuoteButton());
    wrap.appendChild(createNoteButton());
    return wrap;
  }
  function ensureActions(host,kind){
    let wrap=null;
    for(const child of host.children){
      if(child&&child.classList&&child.classList.contains('luci-msg-actions')){wrap=child;break}
    }
    if(!wrap){
      wrap=createActions(kind);
      host.appendChild(wrap);
      return;
    }
    if(wrap.getAttribute('data-luci-msg-kind')!==kind)wrap.setAttribute('data-luci-msg-kind',kind);
    if(!wrap.querySelector('.luci-msg-quote-btn'))wrap.appendChild(createQuoteButton());
    if(!wrap.querySelector('.luci-msg-note-btn'))wrap.appendChild(createNoteButton());
    if(host.lastElementChild!==wrap)host.appendChild(wrap);
  }
  function process(){
    ensureStyle();
    const thread=document.querySelector('.thread');
    if(!thread)return;
    for(const el of thread.querySelectorAll('.msg-user')){
      if(el.closest('.luci-msg-actions'))continue;
      ensureActions(el,'user');
    }
    for(const el of thread.querySelectorAll('.msg-agent')){
      if(el.closest('.msg-user')||el.closest('.luci-msg-actions'))continue;
      ensureActions(el,'assistant');
    }
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{process()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
  const boot=()=>{
    ensureStyle();
    process();
    setTimeout(schedule,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();



(function(){
  if(window.__luciThreadNavKeys)return;
  window.__luciThreadNavKeys=true;
  function isTypingTarget(el){
    if(!el||el.nodeType!==1)return false;
    const tag=el.tagName?el.tagName.toLowerCase():'';
    if(tag==='input'||tag==='textarea'||tag==='select')return true;
    try{if(el.isContentEditable)return true}catch{}
    try{if(el.closest&&el.closest('input,textarea,select,[contenteditable="true"],[contenteditable=""]'))return true}catch{}
    return false;
  }
  function isVisible(el){
    if(!el||el.hidden)return false;
    try{
      const style=window.getComputedStyle(el);
      if(style.display==='none'||style.visibility==='hidden')return false;
    }catch{}
    const rect=el.getBoundingClientRect();
    return rect.width>0||rect.height>0||el.offsetParent!==null;
  }
  function overlayOpen(){
    const selectors=[
      '.settings[role="dialog"]',
      '.luci-cp-scrim',
      '.luci-find',
      '.luci-ph-overlay',
      '.luci-ks-overlay',
      '.luci-ai-setup-scrim',
      '.lightbox',
      '[role="dialog"][aria-modal="true"]'
    ];
    for(const selector of selectors){
      const nodes=document.querySelectorAll(selector);
      for(const node of nodes){
        if(isVisible(node))return true;
      }
    }
    return false;
  }
  window.addEventListener('keydown',event=>{
    try{
      if(event.defaultPrevented||event.isComposing)return;
      if(!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey)return;
      const key=event.key;
      if(key!=='Home'&&key!=='End')return;
      if(isTypingTarget(event.target)||isTypingTarget(document.activeElement))return;
      if(overlayOpen())return;
      const thread=document.querySelector('.thread');
      if(!thread)return;
      event.preventDefault();
      event.stopPropagation();
      if(key==='Home')thread.scrollTop=0;
      else thread.scrollTop=thread.scrollHeight;
    }catch{}
  },true);
})();



(function(){
  if(window.__luciMessageBookmarks)return;
  window.__luciMessageBookmarks=true;
  const STORAGE_KEY='luci.threadBookmarks.v1';
  let store={};
  let popover=null,popoverOpen=false,popoverThread='';
  let titleEl=null,searchEl=null,countEl=null,listEl=null,footEl=null;
  let bookmarkQuery='';
  let clearConfirm=false;
  let flashTimer=0,lastTid='';
  let scheduled=false,styleAdded=false;
  try{
    const raw=localStorage.getItem(STORAGE_KEY);
    if(raw){
      const parsed=JSON.parse(raw);
      if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
        const clean={};
        for(const [tid,list] of Object.entries(parsed)){
          if(!Array.isArray(list))continue;
          const entries=[];
          for(const entry of list){
            if(!entry||typeof entry.id!=='string'||!entry.id)continue;
            if(entry.role!=='user'&&entry.role!=='assistant')continue;
            entries.push({
              id:entry.id,
              role:entry.role,
              text:typeof entry.text==='string'?entry.text.slice(0,240):'',
              ts:Number(entry.ts)||0
            });
          }
          if(entries.length)clean[tid]=entries;
        }
        store=clean;
      }
    }
  }catch{store={}}
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-bookmark-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-bookmark-style';
    style.textContent=`
.luci-msg-bookmark-btn{display:inline-flex;align-items:center;gap:4px;border:1px solid transparent;background:transparent;color:inherit;font:10.5px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);padding:3px 6px;border-radius:7px;cursor:pointer;opacity:.55;transition:opacity .15s,background .15s,border-color .15s,color .15s}
.luci-msg-bookmark-btn:hover,.luci-msg-bookmark-btn:focus-visible{opacity:.95;background:var(--luci-soft,rgba(255,255,255,.06));border-color:var(--luci-line,rgba(148,163,255,.14))}
.luci-msg-bookmark-btn:active{transform:translateY(1px)}
.luci-msg-bookmark-btn.on{color:var(--accent,#a493ec);opacity:.95}
.luci-msg-bookmark-btn.on svg{fill:currentColor}
.luci-msg-bookmark-btn svg{width:11px;height:11px;display:block;flex-shrink:0}
[data-theme=light] .luci-msg-bookmark-btn:hover,[data-theme=light] .luci-msg-bookmark-btn:focus-visible{background:rgba(30,40,90,.06)}
.luci-bookmarks-btn{position:relative}
.luci-bookmarks-count{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--accent-soft,rgba(164,147,236,.22));color:var(--accent,#a493ec);font:9.5px/1 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-weight:600;box-sizing:border-box}
.luci-bm-panel{position:fixed;z-index:11500;width:min(360px,calc(100vw - 24px));max-height:min(440px,64vh);display:flex;flex-direction:column;border:1px solid var(--luci-line2,rgba(148,163,255,.26));border-radius:16px;background:var(--luci-glass2,rgba(20,23,38,.96));color:var(--text,#eef1ff);box-shadow:0 24px 64px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.06);backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3);font-family:var(--font-ui,"Segoe UI",system-ui,sans-serif);overflow:hidden}
[data-theme=light] .luci-bm-panel{box-shadow:0 24px 64px rgba(30,40,90,.22),inset 0 1px 0 #fff}
.luci-bm-panel[hidden]{display:none!important}
.luci-bm-head{display:flex;align-items:center;gap:10px;padding:12px 12px 10px 14px;border-bottom:1px solid var(--luci-line,rgba(148,163,255,.14));flex-shrink:0}
.luci-bm-headtext{flex:1;min-width:0}
.luci-bm-kicker{font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-3,#727aa4);margin-bottom:2px}
.luci-bm-title{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-bm-close{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--text-2,#aab2d6);font:16px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);cursor:pointer;flex-shrink:0}
.luci-bm-close:hover{color:var(--text,#eef1ff);background:var(--luci-soft,rgba(255,255,255,.07))}
.luci-bm-searchbar{display:flex;align-items:center;gap:8px;padding:8px 10px 8px 12px;border-bottom:1px solid var(--luci-line,rgba(148,163,255,.14));flex-shrink:0}
.luci-bm-search{flex:1;min-width:0;height:26px;padding:0 8px;border:1px solid var(--luci-line,rgba(148,163,255,.18));border-radius:8px;background:var(--bg-sunken,rgba(0,0,0,.18));color:var(--text,#eef1ff);font:11.5px/1.4 var(--font-ui,"Segoe UI",system-ui,sans-serif);outline:none}
.luci-bm-search:focus{border-color:var(--accent,#a493ec);box-shadow:0 0 0 3px var(--accent-soft,rgba(164,147,236,.22))}
.luci-bm-search::placeholder{color:var(--text-3,#727aa4)}
.luci-bm-matchcount{font:10px/1 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--text-3,#727aa4);white-space:nowrap;flex-shrink:0}
.luci-bm-list{flex:1;padding:6px;overflow:auto;display:flex;flex-direction:column;gap:2px;min-height:0}
.luci-bm-row{display:flex;align-items:stretch;gap:4px;border-radius:11px;border:1px solid transparent;transition:background .15s,border-color .15s}
.luci-bm-row:hover{background:var(--luci-soft,rgba(255,255,255,.06));border-color:var(--luci-line,rgba(148,163,255,.14))}
.luci-bm-open{flex:1;min-width:0;display:flex;gap:9px;align-items:flex-start;text-align:left;border:0;background:transparent;color:inherit;padding:9px 8px;cursor:pointer;font:inherit}
.luci-bm-open svg{width:14px;height:14px;flex-shrink:0;margin-top:2px;color:var(--accent,#a493ec)}
.luci-bm-body{flex:1;min-width:0}
.luci-bm-meta{display:flex;align-items:center;gap:6px;margin-bottom:3px}
.luci-bm-role{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text-2,#aab2d6)}
.luci-bm-ts{font:10px/1 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--text-3,#727aa4)}
.luci-bm-snippet{font-size:11.5px;line-height:1.45;color:var(--text-2,#aab2d6);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.luci-bm-remove{width:28px;border:0;background:transparent;color:var(--text-3,#727aa4);font-size:15px;line-height:1;cursor:pointer;border-radius:8px;flex-shrink:0}
.luci-bm-remove:hover{color:var(--err,#e5716a);background:var(--luci-soft,rgba(255,255,255,.06))}
.luci-bm-foot{display:flex;align-items:center;gap:6px;justify-content:flex-end;padding:8px 10px;border-top:1px solid var(--luci-line,rgba(148,163,255,.14));flex-shrink:0}
.luci-bm-foot[hidden]{display:none!important}
.luci-bm-confirm{display:flex;align-items:center;gap:6px;flex:1;min-width:0;font-size:11px;color:var(--text-2,#aab2d6)}
.luci-bm-confirm-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.luci-bm-confirm-actions{display:flex;align-items:center;gap:5px;flex-shrink:0}
.luci-bm-clear:hover,.luci-bm-clear-confirm:hover{color:var(--err,#e5716a)}
.luci-bm-empty{padding:26px 16px;text-align:center;font-size:12px;color:var(--text-3,#727aa4)}
.luci-bookmark-flash{animation:luciBookmarkFlash 1.5s ease}
@keyframes luciBookmarkFlash{0%{box-shadow:0 0 0 0 transparent}18%{box-shadow:0 0 0 2px var(--accent,#a493ec),0 0 24px 4px var(--accent-soft,rgba(164,147,236,.35))}62%{box-shadow:0 0 0 2px var(--accent,#a493ec),0 0 18px 2px var(--accent-soft,rgba(164,147,236,.24))}100%{box-shadow:0 0 0 0 transparent}}
@media (max-width:520px){.luci-bm-panel{width:calc(100vw - 16px);max-height:60vh}}
@media (prefers-reduced-motion:reduce){.luci-bookmark-flash{animation-duration:.01s}.luci-msg-bookmark-btn,.luci-bm-row{transition:none}}
@media (prefers-reduced-motion:reduce){.luci-msg-bookmark-btn{transition:none}}
`;
    document.head.appendChild(style);
  }
  function saveStore(){
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(store))}catch{}
  }
  function threadBookmarks(tid){
    if(!tid)return [];
    const list=store[tid];
    return Array.isArray(list)?list:[];
  }
  function setThreadBookmarks(tid,list){
    if(!tid)return;
    if(Array.isArray(list)&&list.length)store[tid]=list;
    else delete store[tid];
    saveStore();
  }
  function mk(tag,cls,text){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  }
  function ribbonIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','11');
    svg.setAttribute('height','11');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>';
    return svg;
  }
  function reactKey(el,prefix){
    try{return Object.keys(el).find(k=>k.indexOf(prefix)===0)||null}catch{return null}
  }
  function hashText(text){
    const s=String(text||'');
    let h=5381;
    for(let i=0;i<s.length;i++)h=((h<<5)+h)^s.charCodeAt(i);
    return (h>>>0).toString(36);
  }
  function messageReactId(el){
    try{
      const key=reactKey(el,'__reactFiber$');
      let fiber=key?el[key]:null;
      for(let depth=0;fiber&&depth<6;depth++,fiber=fiber.return){
        const k=fiber.key;
        if(typeof k==='string'&&k&&k.charAt(0)!=='.'&&k.charAt(0)!=='$'&&k.length>=2)return k;
        const props=fiber.memoizedProps;
        if(props){
          if(typeof props.id==='string'&&props.id)return props.id;
          if(props.item&&typeof props.item.id==='string'&&props.item.id)return props.item.id;
          if(props.it&&typeof props.it.id==='string'&&props.it.id)return props.it.id;
        }
      }
    }catch{}
    return '';
  }
  function snippetOf(text){
    const clean=String(text||'').replace(/\s+/g,' ').trim();
    if(!clean)return '(empty message)';
    return clean.length>220?clean.slice(0,219)+'…':clean;
  }
  function activeThreadId(){
    const row=document.querySelector('.th-row.on[data-thread-id]:not(.luci-pin-clone)')||document.querySelector('.th-row.on[data-thread-id]');
    if(row){const id=row.getAttribute('data-thread-id');if(id)return id;}
    const heading=document.querySelector('.thread-head h1');
    const title=heading?(heading.getAttribute('title')||heading.textContent||'').trim():'';
    return title?'title:'+title:'';
  }
  function threadTitle(){
    const heading=document.querySelector('.thread-head h1');
    if(!heading)return 'Untitled thread';
    return (heading.getAttribute('title')||heading.textContent||'').trim()||'Untitled thread';
  }
  function formatTs(ts){
    const n=Number(ts)||0;
    if(!n)return '';
    const d=new Date(n);
    if(isNaN(d.getTime()))return '';
    try{
      return d.toLocaleDateString(undefined,{month:'short',day:'numeric'})+' · '+d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
    }catch{return d.toISOString().slice(0,16).replace('T',' ')}
  }
  function collectMessages(thread){
    thread=thread||document.querySelector('.thread');
    if(!thread)return [];
    const hosts=[...thread.querySelectorAll('.msg-user,.msg-agent')].filter(host=>{
      if(!host||!host.classList)return false;
      if(host.closest&&host.closest('.luci-msg-actions'))return false;
      if(host.classList.contains('msg-agent')&&host.closest&&host.closest('.msg-user'))return false;
      return true;
    });
    const occ={};
    const list=[];
    for(const host of hosts){
      const role=host.classList.contains('msg-user')?'user':'assistant';
      const text=typeof window.__luciMessageText==='function'?window.__luciMessageText(host,role):((host.textContent||'').trim());
      let id=messageReactId(host);
      if(!id){
        const base=role+':h'+hashText(text);
        occ[base]=(occ[base]||0)+1;
        id=base+':'+occ[base];
      }
      if(list.some(item=>item.id===id)){
        let n=2;
        while(list.some(item=>item.id===id+':'+n))n++;
        id=id+':'+n;
      }
      list.push({host,role,text,id});
    }
    return list;
  }
  function syncBookmarks(tid,records,list){
    if(!tid)return Array.isArray(list)?list:[];
    const byId=new Map(records.map(r=>[r.id,r]));
    const hasEarlier=!!document.querySelector('.thread .show-earlier');
    let changed=false;
    const next=[];
    for(const entry of list){
      if(!entry||typeof entry.id!=='string'){changed=true;continue;}
      const rec=byId.get(entry.id);
      if(rec){
        const role=rec.role;
        const text=snippetOf(rec.text);
        if(entry.role!==role||entry.text!==text){
          next.push({...entry,role,text});
          changed=true;
        }else next.push(entry);
      }else if(hasEarlier||records.length===0){
        next.push(entry);
      }else{
        changed=true;
      }
    }
    if(changed)setThreadBookmarks(tid,next);
    return next;
  }
  function directActions(host){
    for(const child of host.children){
      if(child&&child.classList&&child.classList.contains('luci-msg-actions'))return child;
    }
    return null;
  }
  function ensureBookmarkButton(wrap){
    let btn=wrap.querySelector('.luci-msg-bookmark-btn');
    if(btn)return btn;
    btn=document.createElement('button');
    btn.type='button';
    btn.className='luci-msg-bookmark-btn';
    btn.title='Bookmark message';
    btn.setAttribute('aria-label','Bookmark message');
    btn.appendChild(ribbonIcon());
    btn.appendChild(mk('span',null,'Bookmark'));
    btn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      const host=btn.closest('.msg-user,.msg-agent');
      if(host)try{toggleBookmarkForHost(host)}catch{}
    });
    const copy=wrap.querySelector('.luci-msg-copy-btn');
    if(copy)wrap.insertBefore(btn,copy);
    else wrap.appendChild(btn);
    return btn;
  }
  function toggleBookmarkForHost(host){
    const tid=activeThreadId();
    if(!tid)return;
    const rec=collectMessages().find(item=>item.host===host);
    if(!rec)return;
    const list=threadBookmarks(tid);
    const exists=list.some(entry=>entry.id===rec.id);
    const next=exists
      ?list.filter(entry=>entry.id!==rec.id)
      :list.concat([{id:rec.id,role:rec.role,text:snippetOf(rec.text),ts:Date.now()}]);
    setThreadBookmarks(tid,next);
    if(popoverOpen&&tid===popoverThread)renderPopover(tid,collectMessages(),next);
    schedule();
  }
  function ensurePopover(){
    if(popover&&popover.isConnected)return popover;
    popover=mk('div','luci-bm-panel');
    popover.id='luci-bm-panel';
    popover.setAttribute('role','dialog');
    popover.setAttribute('aria-label','Bookmarked messages');
    popover.hidden=true;
    const head=mk('div','luci-bm-head');
    const headText=mk('div','luci-bm-headtext');
    headText.appendChild(mk('div','luci-bm-kicker','Bookmarks'));
    titleEl=mk('div','luci-bm-title',threadTitle());
    headText.appendChild(titleEl);
    const closeBtn=mk('button','luci-bm-close','×');
    closeBtn.type='button';
    closeBtn.title='Close bookmarks';
    closeBtn.setAttribute('aria-label','Close bookmarks');
    closeBtn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      closePopover();
    });
    head.append(headText,closeBtn);
    const searchBar=mk('div','luci-bm-searchbar');
    searchEl=document.createElement('input');
    searchEl.type='text';
    searchEl.className='luci-bm-search';
    searchEl.placeholder='Search bookmarks';
    searchEl.setAttribute('aria-label','Search bookmarks');
    searchEl.setAttribute('autocomplete','off');
    searchEl.setAttribute('spellcheck','false');
    searchEl.value=bookmarkQuery;
    searchEl.addEventListener('input',()=>{
      bookmarkQuery=String(searchEl.value||'');
      if(popoverOpen&&popoverThread){
        try{
          const records=collectMessages();
          const list=syncBookmarks(popoverThread,records,threadBookmarks(popoverThread));
          renderPopover(popoverThread,records,list);
        }catch{}
      }
    });
    countEl=mk('span','luci-bm-matchcount');
    countEl.setAttribute('aria-live','polite');
    searchBar.append(searchEl,countEl);
    listEl=mk('div','luci-bm-list');
    footEl=mk('div','luci-bm-foot');
    footEl.hidden=true;
    popover.append(head,searchBar,listEl,footEl);
    document.body.appendChild(popover);
    return popover;
  }
  function positionPopover(btn){
    if(!popover||popover.hidden)return;
    const anchor=btn||document.querySelector('.luci-bookmarks-btn');
    if(!anchor||!anchor.getBoundingClientRect)return;
    const rect=anchor.getBoundingClientRect();
    const width=popover.offsetWidth||Math.min(360,window.innerWidth-24);
    let left=rect.left;
    if(left+width>window.innerWidth-12)left=window.innerWidth-width-12;
    if(left<8)left=8;
    const top=Math.min(window.innerHeight-80,rect.bottom+8);
    popover.style.left=Math.round(left)+'px';
    popover.style.top=Math.max(8,Math.round(top))+'px';
  }
  function buildRow(tid,entry){
    const row=mk('div','luci-bm-row');
    const open=mk('button','luci-bm-open');
    open.type='button';
    open.title='Jump to bookmarked message';
    open.appendChild(ribbonIcon());
    const body=mk('div','luci-bm-body');
    const meta=mk('div','luci-bm-meta');
    meta.appendChild(mk('span','luci-bm-role',entry.role==='user'?'User':'Assistant'));
    const ts=formatTs(entry.ts);
    if(ts)meta.appendChild(mk('span','luci-bm-ts',ts));
    body.appendChild(meta);
    body.appendChild(mk('div','luci-bm-snippet',entry.text||'(empty message)'));
    open.appendChild(body);
    open.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      try{jumpToBookmark(entry,tid)}catch{}
    });
    const remove=mk('button','luci-bm-remove','×');
    remove.type='button';
    remove.title='Remove bookmark';
    remove.setAttribute('aria-label','Remove bookmark');
    remove.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      try{removeBookmark(tid,entry.id)}catch{}
    });
    row.append(open,remove);
    return row;
  }
  function orderedEntries(bookmarks,records){
    const pos=new Map();
    records.forEach((record,index)=>pos.set(record.id,index));
    return [...bookmarks].sort((a,b)=>{
      const pa=pos.has(a.id)?pos.get(a.id):-1;
      const pb=pos.has(b.id)?pos.get(b.id):-1;
      if(pa===-1&&pb===-1)return (a.ts||0)-(b.ts||0);
      if(pa===-1)return -1;
      if(pb===-1)return 1;
      return pa-pb;
    });
  }
  function renderPopover(tid,records,list){
    if(!popover||!popoverOpen)return;
    ensurePopover();
    const titleText=threadTitle();
    if(titleEl){
      if(titleEl.textContent!==titleText){
        titleEl.textContent=titleText;
        titleEl.title=titleText;
      }
    }
    const entries=orderedEntries(list,records);
    const query=bookmarkQuery.trim().toLowerCase();
    const filtered=query?entries.filter(entry=>{
      const roleLabel=entry.role==='user'?'User':'Assistant';
      return String(entry.text||'').toLowerCase().includes(query)||roleLabel.toLowerCase().includes(query)||String(entry.role||'').toLowerCase().includes(query);
    }):entries;
    if(countEl)countEl.textContent=query?(filtered.length+' of '+entries.length):(entries.length?String(entries.length):'');
    if(!listEl)return;
    listEl.textContent='';
    if(!entries.length){
      listEl.appendChild(mk('div','luci-bm-empty','No bookmarked messages'));
    }else if(!filtered.length){
      listEl.appendChild(mk('div','luci-bm-empty','No bookmarks match "'+bookmarkQuery.trim()+'"'));
    }else{
      for(const entry of filtered)listEl.appendChild(buildRow(tid,entry));
    }
    renderFooter(tid,records,list,entries.length);
  }
  function refreshPopover(){
    if(!popoverOpen||!popoverThread)return;
    const records=collectMessages();
    const list=syncBookmarks(popoverThread,records,threadBookmarks(popoverThread));
    renderPopover(popoverThread,records,list);
  }
  function renderFooter(tid,records,list,count){
    if(!footEl)return;
    footEl.textContent='';
    if(!count){
      footEl.hidden=true;
      clearConfirm=false;
      return;
    }
    footEl.hidden=false;
    if(clearConfirm){
      const box=mk('div','luci-bm-confirm');
      box.appendChild(mk('span','luci-bm-confirm-text','Clear all bookmarks for this thread?'));
      const actions=mk('div','luci-bm-confirm-actions');
      const cancel=mk('button','btn ghost sm luci-bm-cancel','Cancel');
      cancel.type='button';
      cancel.title='Keep all bookmarks';
      cancel.addEventListener('click',event=>{
        event.preventDefault();
        event.stopPropagation();
        clearConfirm=false;
        refreshPopover();
      });
      const confirm=mk('button','btn ghost sm luci-bm-clear-confirm','Clear all');
      confirm.type='button';
      confirm.title='Remove every bookmark in this thread';
      confirm.addEventListener('click',event=>{
        event.preventDefault();
        event.stopPropagation();
        clearConfirm=false;
        setThreadBookmarks(tid,[]);
        if(popoverOpen&&popoverThread===tid){
          const nowRecords=collectMessages();
          renderPopover(tid,nowRecords,[]);
        }
        schedule();
      });
      actions.append(cancel,confirm);
      box.appendChild(actions);
      footEl.appendChild(box);
    }else{
      const clear=mk('button','btn ghost sm luci-bm-clear','Clear all');
      clear.type='button';
      clear.title='Remove every bookmark in this thread';
      clear.addEventListener('click',event=>{
        event.preventDefault();
        event.stopPropagation();
        clearConfirm=true;
        refreshPopover();
      });
      footEl.appendChild(clear);
    }
  }
  function openPopover(btn){
    const tid=activeThreadId();
    if(!tid)return;
    ensurePopover();
    popoverThread=tid;
    popoverOpen=true;
    bookmarkQuery='';
    clearConfirm=false;
    if(searchEl)searchEl.value='';
    const records=collectMessages();
    const list=syncBookmarks(tid,records,threadBookmarks(tid));
    popover.hidden=false;
    renderPopover(tid,records,list);
    positionPopover(btn);
    if(btn)btn.setAttribute('aria-expanded','true');
    schedule();
  }
  function closePopover(){
    if(!popover)return;
    popover.hidden=true;
    popoverOpen=false;
    popoverThread='';
    bookmarkQuery='';
    clearConfirm=false;
    if(searchEl)searchEl.value='';
    const btn=document.querySelector('.luci-bookmarks-btn');
    if(btn)btn.setAttribute('aria-expanded','false');
  }
  function removeBookmark(tid,id){
    const next=threadBookmarks(tid).filter(entry=>entry.id!==id);
    setThreadBookmarks(tid,next);
    if(popoverOpen){
      const records=collectMessages();
      const synced=syncBookmarks(tid,records,next);
      renderPopover(tid,records,synced);
    }
    schedule();
  }
  function scrollToRecord(rec){
    const thread=document.querySelector('.thread');
    if(!thread||!rec.host||!rec.host.isConnected)return;
    const target=rec.host.closest('.tl-card.tl-reply')||rec.host.closest('.tl-card')||rec.host;
    const threadRect=thread.getBoundingClientRect();
    const targetRect=target.getBoundingClientRect();
    const offset=Math.max(16,Math.min(120,thread.clientHeight*0.18));
    const top=Math.max(0,thread.scrollTop+(targetRect.top-threadRect.top)-offset);
    let reduce=false;
    try{reduce=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}catch{}
    try{
      if(!reduce&&typeof thread.scrollTo==='function')thread.scrollTo({top,behavior:'smooth'});
      else thread.scrollTop=top;
    }catch{try{thread.scrollTop=top}catch{}}
    document.querySelectorAll('.luci-bookmark-flash').forEach(el=>el.classList.remove('luci-bookmark-flash'));
    void target.offsetWidth;
    target.classList.add('luci-bookmark-flash');
    clearTimeout(flashTimer);
    flashTimer=setTimeout(()=>{try{target.classList.remove('luci-bookmark-flash')}catch{}},1700);
  }
  async function jumpToBookmark(entry,tid){
    let rec=collectMessages().find(item=>item.id===entry.id);
    let tries=0;
    while(!rec&&tries<12){
      const earlier=document.querySelector('.thread .show-earlier');
      if(!earlier)break;
      earlier.click();
      tries++;
      await new Promise(resolve=>setTimeout(resolve,60));
      rec=collectMessages().find(item=>item.id===entry.id);
    }
    if(!rec){
      const records=collectMessages();
      const list=syncBookmarks(tid,records,threadBookmarks(tid));
      if(popoverOpen)renderPopover(tid,records,list);
      schedule();
      return;
    }
    closePopover();
    scrollToRecord(rec);
  }
  function ensureHeaderButton(tid,count){
    const head=document.querySelector('.thread-head');
    let btn=head?head.querySelector('.luci-bookmarks-btn'):document.querySelector('.luci-bookmarks-btn');
    if(!head||!tid){
      if(btn&&btn.parentNode)btn.parentNode.removeChild(btn);
      return;
    }
    if(!btn||!btn.isConnected){
      btn=document.createElement('button');
      btn.type='button';
      btn.className='btn ghost sm luci-bookmarks-btn';
      btn.appendChild(ribbonIcon());
      btn.appendChild(mk('span',null,'Bookmarks'));
      btn.appendChild(mk('span','luci-bookmarks-count','0'));
      btn.addEventListener('click',event=>{
        event.preventDefault();
        event.stopPropagation();
        try{
          if(popoverOpen)closePopover();
          else openPopover(btn);
        }catch{}
      });
    }
    const label=count>999?'999+':String(count);
    const countEl=btn.querySelector('.luci-bookmarks-count');
    if(countEl&&countEl.textContent!==label)countEl.textContent=label;
    const title='Bookmarked messages ('+count+')';
    if(btn.title!==title){
      btn.title=title;
      btn.setAttribute('aria-label','Bookmarks, '+count+' bookmarked message'+(count===1?'':'s'));
    }
    btn.setAttribute('aria-expanded',popoverOpen?'true':'false');
    const reasoning=head.querySelector('.luci-reasoning-toggle-btn');
    const tools=head.querySelector('.luci-tools-toggle-btn');
    const anchor=reasoning&&reasoning.isConnected?reasoning:(tools&&tools.isConnected?tools:null);
    if(anchor){
      if(btn.previousElementSibling!==anchor)anchor.insertAdjacentElement('afterend',btn);
    }else{
      const seg=head.querySelector('.seg');
      if(seg){
        if(btn.previousElementSibling!==seg)seg.insertAdjacentElement('afterend',btn);
      }else if(btn.parentNode!==head)head.appendChild(btn);
    }
  }
  function process(){
    ensureStyle();
    const thread=document.querySelector('.thread');
    const head=document.querySelector('.thread-head');
    if(!thread||!head){
      if(popoverOpen)closePopover();
      lastTid='';
      ensureHeaderButton('',0);
      return;
    }
    const tid=activeThreadId();
    if(tid!==lastTid){
      lastTid=tid;
      if(popoverOpen)closePopover();
    }
    const records=collectMessages(thread);
    let list=tid?threadBookmarks(tid):[];
    if(popoverOpen&&tid)list=syncBookmarks(tid,records,list);
    const ids=new Set(list.map(entry=>entry.id));
    for(const rec of records){
      const wrap=directActions(rec.host);
      if(!wrap)continue;
      const btn=ensureBookmarkButton(wrap);
      const on=ids.has(rec.id);
      if(btn.classList.contains('on')!==on)btn.classList.toggle('on',on);
      const label=btn.querySelector('span');
      const labelText=on?'Bookmarked':'Bookmark';
      if(label&&label.textContent!==labelText)label.textContent=labelText;
      const title=on?'Remove bookmark':'Bookmark message';
      if(btn.title!==title){
        btn.title=title;
        btn.setAttribute('aria-label',title);
      }
    }
    ensureHeaderButton(tid,list.length);
    if(popoverOpen&&tid)renderPopover(tid,records,list);
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{process()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  document.addEventListener('pointerdown',event=>{
    if(!popoverOpen)return;
    const target=event.target;
    if(!target||!target.closest)return;
    if(target.closest('.luci-bm-panel')||target.closest('.luci-bookmarks-btn'))return;
    closePopover();
  },true);
  document.addEventListener('keydown',event=>{
    if(!popoverOpen||event.key!=='Escape')return;
    event.preventDefault();
    event.stopPropagation();
    try{event.stopImmediatePropagation()}catch{}
    closePopover();
  },true);
  window.addEventListener('resize',()=>{
    if(popoverOpen)try{positionPopover()}catch{}
  });
  new MutationObserver(records=>{
    let relevant=false;
    for(const record of records){
      const target=record.target;
      const node=target&&target.nodeType===1?target:(target&&target.parentElement);
      if(!node||!node.closest||!node.closest('.luci-bm-panel')){relevant=true;break;}
    }
    if(relevant)schedule();
  }).observe(document.body,{childList:true,subtree:true});
  const boot=()=>{
    ensureStyle();
    ensureHeaderButton(activeThreadId(),0);
    process();
    setTimeout(schedule,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();



(function(){
  if(window.__luciThreadScrollMemory)return;
  window.__luciThreadScrollMemory=true;
  const STORAGE_KEY='luci.threadScroll.v1';
  const BOTTOM_GAP=80;
  let positions={};
  try{
    const raw=localStorage.getItem(STORAGE_KEY);
    if(raw){
      const parsed=JSON.parse(raw);
      if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
        const clean={};
        for(const [id,entry] of Object.entries(parsed)){
          if(!entry||typeof entry!=='object')continue;
          const top=Number(entry.top);
          const ratio=Number(entry.ratio);
          const max=Number(entry.max);
          const bottom=!!entry.bottom;
          if(!bottom&&!Number.isFinite(top)&&!Number.isFinite(ratio))continue;
          clean[id]={
            top:Number.isFinite(top)&&top>=0?top:0,
            max:Number.isFinite(max)&&max>=0?max:0,
            ratio:Number.isFinite(ratio)?Math.max(0,Math.min(1,ratio)):0,
            bottom,
            ts:Number(entry.ts)||0
          };
        }
        positions=clean;
      }
    }
  }catch{positions={}}
  let activeId='';
  let switching=false;
  let pendingRestore=null;
  let restoreToken=0;
  let recentRestoreUntil=0;
  let suppressRestoreUntil=0;
  let lastSwitchClickAt=0;
  let lastSwitchClickSig='';
  let writeTimer=0;
  let scheduled=false;
  let lastPruneAt=0;
  let pendingSwitchId='';
  let switchTimer=0;
  function writeStore(){
    if(writeTimer){clearTimeout(writeTimer);writeTimer=0;}
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(positions))}catch{}
  }
  function scheduleWrite(){
    if(writeTimer)return;
    writeTimer=setTimeout(()=>{writeTimer=0;try{localStorage.setItem(STORAGE_KEY,JSON.stringify(positions))}catch{}},120);
  }
  function currentRow(){
    return document.querySelector('.th-row.on[data-thread-id]:not(.luci-pin-clone)')||document.querySelector('.th-row.on[data-thread-id]');
  }
  function currentRowId(){
    const row=currentRow();
    if(!row)return '';
    return row.getAttribute('data-thread-id')||'';
  }
  function activeThreadId(){
    const id=currentRowId();
    if(id)return id;
    const heading=document.querySelector('.thread-head h1');
    const title=heading?(heading.getAttribute('title')||heading.textContent||'').trim():'';
    return title?'title:'+title:'';
  }
  function threadSignature(){
    const thread=document.querySelector('.thread');
    if(!thread)return '';
    const inner=thread.querySelector('.thread-inner');
    if(!inner)return 'empty';
    const first=inner.firstElementChild;
    const last=inner.lastElementChild;
    return [
      inner.childElementCount,
      thread.scrollHeight,
      first?first.className:'',
      first?(first.textContent||'').slice(0,60):'',
      last?(last.textContent||'').slice(-60):''
    ].join('|');
  }
  function saveCurrent(threadArg){
    if(switching)return;
    if(!activeId)return;
    const thread=threadArg||document.querySelector('.thread');
    if(!thread||!thread.isConnected)return;
    const domId=currentRowId();
    if(domId&&activeId&&domId!==activeId)return;
    const max=Math.max(0,thread.scrollHeight-thread.clientHeight);
    const top=Math.max(0,Math.min(max,thread.scrollTop));
    const prev=positions[activeId];
    if(max<=BOTTOM_GAP||max-top<=BOTTOM_GAP){
      if(prev&&prev.bottom)return;
      positions[activeId]={top:0,max:0,ratio:0,bottom:true,ts:Date.now()};
      scheduleWrite();
      return;
    }
    const rounded=Math.round(top);
    if(prev&&!prev.bottom&&Math.abs(prev.top-rounded)<1)return;
    positions[activeId]={
      top:rounded,
      max:Math.round(max),
      ratio:max>0?Number((top/max).toFixed(4)):0,
      bottom:false,
      ts:Date.now()
    };
    scheduleWrite();
  }
  function pruneDeleted(){
    const rows=[...document.querySelectorAll('.sb-list .th-row[data-thread-id]:not(.luci-pin-clone)')];
    if(!rows.length)return;
    const sidebar=document.querySelector('.sidebar');
    const search=sidebar?sidebar.querySelector('.sb-search input'):null;
    if(search&&search.value.trim())return;
    const live=new Set(rows.map(row=>row.getAttribute('data-thread-id')).filter(Boolean));
    if(!live.size)return;
    let changed=false;
    for(const id of Object.keys(positions)){
      if(!live.has(id)){delete positions[id];changed=true;}
    }
    if(changed)writeStore();
  }
  function cancelRestore(){
    restoreToken++;
    pendingRestore=null;
    switching=false;
  }
  function applySaved(thread,saved,token){
    const max=Math.max(0,thread.scrollHeight-thread.clientHeight);
    let top=0;
    if(saved.bottom){
      top=max;
    }else if(Number.isFinite(saved.top)&&saved.top>=0){
      top=Math.min(saved.top,max);
    }else if(Number.isFinite(saved.ratio)){
      top=Math.round(Math.max(0,Math.min(1,saved.ratio))*max);
    }
    try{thread.scrollTop=top}catch{}
    if(saved.bottom&&token===restoreToken){
      const recheck=()=>{
        if(token!==restoreToken)return;
        const threadNow=document.querySelector('.thread');
        if(!threadNow)return;
        const maxNow=Math.max(0,threadNow.scrollHeight-threadNow.clientHeight);
        if(maxNow>0&&maxNow-threadNow.scrollTop>BOTTOM_GAP){
          try{threadNow.scrollTop=maxNow}catch{}
        }
      };
      setTimeout(recheck,100);
      setTimeout(recheck,320);
    }
  }
  function beginRestore(id){
    restoreToken++;
    const token=restoreToken;
    const saved=positions[id];
    const started=Date.now();
    const startSig=(Date.now()-lastSwitchClickAt<1200?lastSwitchClickSig:threadSignature())||threadSignature();
    if(!id){pendingRestore=null;switching=false;return;}
    if(Date.now()<suppressRestoreUntil){
      suppressRestoreUntil=0;
      pendingRestore=null;
      switching=false;
      return;
    }
    if(!saved){
      pendingRestore=null;
      switching=false;
      return;
    }
    pendingRestore={id,token};
    let lastSig=startSig;
    let changedAt=0;
    const attempt=()=>{
      if(token!==restoreToken||!pendingRestore)return;
      const domId=currentRowId();
      if(domId&&domId!==id){
        if(Date.now()-started<1500){setTimeout(attempt,40);return;}
        pendingRestore=null;
        switching=false;
        return;
      }
      const thread=document.querySelector('.thread');
      if(!thread){
        if(Date.now()-started<1500){setTimeout(attempt,40);return;}
        pendingRestore=null;
        switching=false;
        return;
      }
      const sig=threadSignature();
      if(sig!==lastSig){lastSig=sig;changedAt=Date.now();}
      const changed=sig!==startSig;
      const elapsed=Date.now()-started;
      if(changed&&Date.now()-changedAt<70&&elapsed<1000){
        setTimeout(attempt,40);
        return;
      }
      if(!changed&&elapsed<420){
        setTimeout(attempt,40);
        return;
      }
      const idNow=currentRowId();
      if(idNow&&idNow!==id){
        pendingRestore=null;
        switching=false;
        return;
      }
      applySaved(thread,saved,token);
      pendingRestore=null;
      switching=false;
      recentRestoreUntil=Date.now()+500;
    };
    attempt();
  }
  function checkThread(){
    if(Date.now()-lastPruneAt>900){
      lastPruneAt=Date.now();
      pruneDeleted();
    }
    const id=activeThreadId();
    if(id===activeId)return;
    saveCurrent();
    const previous=activeId;
    activeId=id;
    if(!id){
      restoreToken++;
      pendingRestore=null;
      switching=false;
      return;
    }
    if(previous&&!positions[id]&&id!==previous){
      pendingRestore=null;
      switching=false;
    }
    beginRestore(id);
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{checkThread()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  document.addEventListener('scroll',event=>{
    const target=event.target;
    if(!target||target.nodeType!==1||!target.classList||!target.classList.contains('thread'))return;
    if(switching)return;
    const domId=currentRowId();
    if(domId&&activeId&&domId!==activeId)return;
    saveCurrent(target);
  },true);
  document.addEventListener('click',event=>{
    const target=event.target;
    if(target&&target.closest&&target.closest('.th-row,.luci-arch-open,.luci-tsr-row,.luci-cp-row,.luci-palette-row')){
      lastSwitchClickAt=Date.now();
      lastSwitchClickSig=threadSignature();
    }
    if(!switching)saveCurrent();
    if(!target||!target.closest)return;
    if(target.closest('.luci-tsr-row')){
      suppressRestoreUntil=Date.now()+2500;
      return;
    }
    if(target.closest('.luci-jump,.luci-top')){
      cancelRestore();
      recentRestoreUntil=0;
      return;
    }
    const row=target.closest('.th-row[data-thread-id]:not(.luci-pin-clone)');
    if(row&&!target.closest('button')){
      const id=row.getAttribute('data-thread-id')||'';
      if(id&&id!==activeId){
        switching=true;
        pendingSwitchId=id;
        if(switchTimer)clearTimeout(switchTimer);
        switchTimer=setTimeout(()=>{
          switchTimer=0;
          if(pendingSwitchId===id&&!pendingRestore)switching=false;
          pendingSwitchId='';
        },700);
      }
    }
  },true);
  document.addEventListener('wheel',event=>{
    if(!pendingRestore&&Date.now()>=recentRestoreUntil)return;
    const target=event.target;
    if(!target||!target.closest||!target.closest('.thread'))return;
    cancelRestore();
  },{capture:true,passive:true});
  document.addEventListener('touchstart',event=>{
    if(!pendingRestore&&Date.now()>=recentRestoreUntil)return;
    const target=event.target;
    if(!target||!target.closest||!target.closest('.thread'))return;
    cancelRestore();
  },{capture:true,passive:true});
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.isComposing)return;
    if(!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey)return;
    if(event.key!=='Home'&&event.key!=='End')return;
    const active=document.activeElement;
    const tag=active&&active.tagName?active.tagName.toLowerCase():'';
    if(tag==='input'||tag==='textarea'||tag==='select')return;
    try{if(active&&active.isContentEditable)return}catch{}
    cancelRestore();
    recentRestoreUntil=0;
  },true);
  window.addEventListener('pagehide',()=>{try{saveCurrent();writeStore()}catch{}});
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden'){try{saveCurrent();writeStore()}catch{}}
  });
  window.addEventListener('resize',()=>{try{saveCurrent()}catch{}});
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','data-thread-id']});
  const boot=()=>{
    try{pruneDeleted()}catch{}
    checkThread();
    setTimeout(schedule,250);
    setTimeout(schedule,900);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();



(function(){
  if(window.__luciToolCopy)return;
  window.__luciToolCopy=true;
  let scheduled=false,styleAdded=false;
  let toastEl=null,toastTimer=0;
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-tool-copy-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-tool-copy-style';
    style.textContent=`
.luci-tool-copy-btn{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;margin-left:2px;border:1px solid transparent;border-radius:7px;background:transparent;color:inherit;opacity:.45;cursor:pointer;flex-shrink:0;transition:opacity .15s,background .15s,border-color .15s}
.luci-tool-copy-btn:hover,.luci-tool-copy-btn:focus-visible{opacity:.95;background:var(--luci-soft,rgba(255,255,255,.07));border-color:var(--luci-line,rgba(148,163,255,.14))}
.luci-tool-copy-btn:active{transform:translateY(1px)}
.luci-tool-copy-btn svg{width:11px;height:11px;display:block;flex-shrink:0}
[data-theme=light] .luci-tool-copy-btn:hover,[data-theme=light] .luci-tool-copy-btn:focus-visible{background:rgba(30,40,90,.06)}
.luci-tool-toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,12px);background:#1b2234;color:#f4f6ff;font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:10px 16px;border-radius:999px;box-shadow:0 10px 28px rgba(6,10,24,.35);opacity:0;pointer-events:none;transition:opacity .16s ease,transform .16s ease;z-index:13100;max-width:80vw;text-align:center}
.luci-tool-toast.on{opacity:1;transform:translate(-50%,0)}
.luci-tool-toast.err{background:#7c1d2b}
@media (prefers-reduced-motion:reduce){.luci-tool-copy-btn,.luci-tool-toast{transition:none}}
`;
    document.head.appendChild(style);
  }
  function showToast(message,tone){
    try{
      ensureStyle();
      if(!toastEl||!toastEl.isConnected){
        toastEl=document.createElement('div');
        toastEl.className='luci-tool-toast';
        toastEl.setAttribute('role','status');
        toastEl.setAttribute('aria-live','polite');
        document.body.appendChild(toastEl);
      }
      toastEl.textContent=message;
      toastEl.classList.toggle('err',tone==='err');
      toastEl.classList.add('on');
      clearTimeout(toastTimer);
      toastTimer=setTimeout(()=>{try{if(toastEl)toastEl.classList.remove('on')}catch{}},1500);
    }catch{}
  }
  function fallbackCopy(text){
    try{
      const area=document.createElement('textarea');
      area.value=text;
      area.setAttribute('readonly','');
      area.style.position='fixed';
      area.style.top='-1000px';
      area.style.left='-1000px';
      area.style.opacity='0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      try{area.setSelectionRange(0,area.value.length)}catch{}
      const ok=document.execCommand('copy');
      area.remove();
      return !!ok;
    }catch{return false}
  }
  async function copyText(text){
    let ok=false;
    try{
      if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
        await navigator.clipboard.writeText(text);
        ok=true;
      }
    }catch{ok=false}
    if(!ok)ok=fallbackCopy(text);
    showToast(ok?'Copied tool call':'Could not copy tool call',ok?'ok':'err');
    return ok;
  }
  function collectSecrets(){
    const secrets=new Set();
    try{
      for(let i=0;i<localStorage.length;i++){
        const key=localStorage.key(i)||'';
        if(key==='lu.cli.agent.sessions'){
          try{
            const map=JSON.parse(localStorage.getItem(key)||'{}');
            for(const value of Object.values(map||{})){
              if(typeof value==='string'&&value.length>=4)secrets.add(value);
            }
          }catch{}
        }else if(key.indexOf('lu.cli.profile.')===0){
          try{
            const profile=JSON.parse(localStorage.getItem(key)||'{}');
            if(profile&&typeof profile.apiKey==='string'&&profile.apiKey.length>=4)secrets.add(profile.apiKey);
            if(profile&&typeof profile.sessionId==='string'&&profile.sessionId.length>=4)secrets.add(profile.sessionId);
          }catch{}
        }else if(key==='lu.bridge.token'){
          const token=localStorage.getItem(key);
          if(token&&token.length>=4)secrets.add(token);
        }
      }
    }catch{}
    return [...secrets].sort((a,b)=>b.length-a.length);
  }
  function scrubText(value){
    let out=String(value==null?'':value);
    out=out.replace(/("?(?:apiKey|api_key|sessionId|session_id)"?\s*[:=]\s*"?)([^"\n,}\s]+)/gi,'$1[redacted]');
    try{
      for(const secret of collectSecrets()){
        if(secret)out=out.split(secret).join('[redacted]');
      }
    }catch{}
    out=out.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g,'[redacted]');
    return out;
  }
  function formatAny(value){
    if(value==null)return '';
    if(typeof value==='string')return value;
    if(typeof value==='object'){
      if(typeof value.text==='string')return value.text;
      if(typeof value.content==='string')return value.content;
      if(Array.isArray(value.content))return formatContent(value.content);
      try{return JSON.stringify(value,null,2)}catch{return String(value)}
    }
    return String(value);
  }
  function formatContentEntry(entry){
    if(entry==null)return '';
    if(typeof entry==='string')return entry;
    if(typeof entry!=='object')return String(entry);
    if(entry.type==='content')return formatContent(entry.content);
    if(entry.type==='diff')return '--- '+String(entry.path||'')+'\n'+String(entry.newText==null?'':entry.newText);
    if(typeof entry.text==='string')return entry.text;
    if(entry.type==='image')return '[image]';
    return formatAny(entry.content!=null?entry.content:entry);
  }
  function formatContent(value){
    if(value==null)return '';
    if(typeof value==='string')return value;
    if(Array.isArray(value))return value.map(formatContentEntry).filter(part=>part!=='').join('\n');
    return formatAny(value);
  }
  function formatToolInput(raw){
    if(raw==null)return '';
    if(typeof raw==='string')return raw;
    if(typeof raw==='object'&&!Array.isArray(raw)&&typeof raw.code==='string'){
      const rest={};
      for(const [key,value] of Object.entries(raw))if(key!=='code')rest[key]=value;
      let out=raw.code;
      if(Object.keys(rest).length)out+='\n\n'+formatAny(rest);
      return out;
    }
    return formatAny(raw);
  }
  function formatToolOutput(call){
    if(!call)return '';
    const content=formatContent(call.content);
    if(content.trim())return content;
    return call.rawOutput!=null?formatAny(call.rawOutput):'';
  }
  function toolName(call){
    const title=String(call&&call.title||'').trim();
    const match=/^mcp__([^_]+(?:_[^_]+)*?)__(.+)$/.exec(title);
    if(match){
      const server=match[1]==='Roblox_Studio'?'Studio':match[1].replace(/_/g,' ');
      return server+'/'+match[2];
    }
    if(title)return title;
    const kind=String(call&&call.kind||'').trim();
    if(kind&&kind!=='other')return kind;
    return 'tool';
  }
  function reactKey(el,prefix){
    try{return Object.keys(el).find(k=>k.indexOf(prefix)===0)||null}catch{return null}
  }
  function toolCallData(tool){
    try{
      const key=reactKey(tool,'__reactFiber$');
      let fiber=key?tool[key]:null;
      for(let depth=0;fiber&&depth<7;depth++,fiber=fiber.return){
        const props=fiber.memoizedProps;
        if(props&&props.call&&typeof props.call==='object')return props.call;
      }
    }catch{}
    return null;
  }
  function scrapeToolDom(tool){
    const head=tool.querySelector('.tool-head');
    const nameEl=head?head.querySelector('.name,.tl-tool-name'):null;
    let name=nameEl?(nameEl.getAttribute('title')||nameEl.textContent||'').trim():'';
    if(!name&&head)name=(head.textContent||'').replace(/\s+/g,' ').trim();
    let status='unknown';
    const card=tool.closest('.tl-card.tl-tool');
    if(card){
      if(card.classList.contains('failed'))status='failed';
      else if(card.classList.contains('completed'))status='completed';
      else if(card.classList.contains('live'))status='in progress';
    }
    let input='',output='';
    const body=tool.querySelector('.tool-body');
    if(body){
      const children=[...body.children];
      for(let i=0;i<children.length;i++){
        const el=children[i];
        if(el.tagName&&el.tagName.toLowerCase()==='div'&&el.classList.contains('label')){
          const label=(el.textContent||'').trim().toLowerCase();
          const next=children[i+1];
          const pre=next&&next.tagName&&next.tagName.toLowerCase()==='pre'?next:el.nextElementSibling;
          const text=pre?(pre.textContent||''):'';
          if(label==='output')output=output?output+'\n'+text:text;
          else input=input?input+'\n'+text:text;
          i++;
        }
      }
    }
    return {name:name||'tool',status,input,output};
  }
  function summaryForTool(tool){
    const call=toolCallData(tool);
    let info;
    if(call){
      info={
        name:toolName(call),
        status:String(call.status||'unknown').replace(/_/g,' '),
        input:formatToolInput(call.rawInput),
        output:formatToolOutput(call)
      };
    }else{
      info=scrapeToolDom(tool);
    }
    const lines=[];
    lines.push('Tool: '+scrubText(info.name||'tool'));
    lines.push('Status: '+scrubText(info.status||'unknown'));
    const input=scrubText(info.input||'').trim();
    const output=scrubText(info.output||'').trim();
    if(input){lines.push('');lines.push('Input:');lines.push(input);}
    if(output){lines.push('');lines.push('Output:');lines.push(output);}
    return lines.join('\n');
  }
  function copyIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','11');
    svg.setAttribute('height','11');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>';
    return svg;
  }
  function createButton(){
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='luci-tool-copy-btn';
    btn.title='Copy tool call details';
    btn.setAttribute('aria-label','Copy tool call details');
    btn.appendChild(copyIcon());
    btn.addEventListener('click',async event=>{
      event.preventDefault();
      event.stopPropagation();
      try{
        const tool=btn.closest('.tool');
        if(!tool)return;
        const text=summaryForTool(tool);
        if(!text)return;
        await copyText(text);
      }catch{showToast('Could not copy tool call','err');}
    });
    return btn;
  }
  function process(){
    ensureStyle();
    const thread=document.querySelector('.thread');
    if(!thread)return;
    for(const tool of thread.querySelectorAll('.tool')){
      if(tool.closest('.luci-msg-actions'))continue;
      const head=tool.querySelector('.tool-head');
      if(!head)continue;
      let btn=head.querySelector('.luci-tool-copy-btn');
      if(!btn){
        btn=createButton();
        head.appendChild(btn);
      }else if(head.lastElementChild!==btn){
        head.appendChild(btn);
      }
    }
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{process()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  new MutationObserver(records=>{
    let relevant=false;
    for(const record of records){
      const target=record.target;
      const node=target&&target.nodeType===1?target:(target&&target.parentElement);
      if(!node||!node.closest||(!node.closest('.luci-tool-toast')&&!node.closest('.luci-tool-copy-btn'))){
        relevant=true;
        break;
      }
    }
    if(relevant)schedule();
  }).observe(document.body,{childList:true,subtree:true});
  const boot=()=>{
    ensureStyle();
    process();
    setTimeout(schedule,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();



(function(){
  if(window.__luciReasoningToggle)return;
  window.__luciReasoningToggle=true;
  let scheduled=false;
  function reasoningBlocks(){
    const thread=document.querySelector('.thread');
    if(!thread)return [];
    const blocks=[];
    for(const btn of thread.querySelectorAll('button.tl-reason')){
      const card=btn.closest('.tl-card.tl-reply')||btn.parentElement;
      blocks.push({kind:'timeline',control:btn,expanded:!!(card&&card.querySelector('.tl-thought'))});
    }
    for(const details of thread.querySelectorAll('details.thought')){
      const summary=details.querySelector('summary');
      if(!summary)continue;
      blocks.push({kind:'details',control:summary,expanded:details.hasAttribute('open')});
    }
    return blocks;
  }
  function removeButton(){
    const btn=document.querySelector('.luci-reasoning-toggle-btn');
    if(btn&&btn.parentNode)btn.parentNode.removeChild(btn);
  }
  function update(){
    const blocks=reasoningBlocks();
    if(!blocks.length){removeButton();return;}
    const head=document.querySelector('.thread-head');
    if(!head){removeButton();return;}
    const allOpen=blocks.every(block=>block.expanded);
    const label=allOpen?'Hide all reasoning':'Show all reasoning';
    let btn=head.querySelector('.luci-reasoning-toggle-btn');
    if(!btn||!btn.isConnected){
      btn=document.createElement('button');
      btn.type='button';
      btn.className='btn ghost sm luci-reasoning-toggle-btn';
      btn.addEventListener('click',event=>{
        event.preventDefault();
        event.stopPropagation();
        try{
          const list=reasoningBlocks();
          if(!list.length)return;
          const hide=list.every(block=>block.expanded);
          for(const block of list){
            if(hide?block.expanded:!block.expanded){
              try{block.control.click()}catch{}
            }
          }
          schedule();
          setTimeout(schedule,0);
          setTimeout(schedule,80);
        }catch{}
      });
    }
    if(btn.textContent!==label)btn.textContent=label;
    const title=allOpen?'Hide every reasoning block in this thread':'Show every reasoning block in this thread';
    if(btn.title!==title){
      btn.title=title;
      btn.setAttribute('aria-label',title);
    }
    const tools=head.querySelector('.luci-tools-toggle-btn');
    if(tools&&tools.isConnected){
      if(btn.previousElementSibling!==tools)tools.insertAdjacentElement('afterend',btn);
    }else{
      const seg=head.querySelector('.seg');
      if(seg){
        if(btn.previousElementSibling!==seg)seg.insertAdjacentElement('afterend',btn);
      }else if(btn.parentNode!==head)head.appendChild(btn);
    }
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{update()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
  const boot=()=>{
    update();
    setTimeout(schedule,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();




(function(){
  if(window.__luciCodeBlockCopy)return;
  window.__luciCodeBlockCopy=true;
  let scheduled=false,styleAdded=false,toastEl=null,toastTimer=0;
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-code-toast-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-code-toast-style';
    style.textContent=`
.luci-code-toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,12px);background:#1b2234;color:#f4f6ff;font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:10px 16px;border-radius:999px;box-shadow:0 10px 28px rgba(6,10,24,.35);opacity:0;pointer-events:none;transition:opacity .16s ease,transform .16s ease;z-index:13100;max-width:80vw;text-align:center}
.luci-code-toast.on{opacity:1;transform:translate(-50%,0)}
.luci-code-toast.err{background:#7c1d2b}
@media (prefers-reduced-motion:reduce){.luci-code-toast{transition:none}}
`;
    document.head.appendChild(style);
  }
  function showToast(message,tone){
    try{
      ensureStyle();
      if(!toastEl||!toastEl.isConnected){
        toastEl=document.createElement('div');
        toastEl.className='luci-code-toast';
        toastEl.setAttribute('role','status');
        toastEl.setAttribute('aria-live','polite');
        document.body.appendChild(toastEl);
      }
      toastEl.textContent=message;
      toastEl.classList.toggle('err',tone==='err');
      toastEl.classList.add('on');
      clearTimeout(toastTimer);
      toastTimer=setTimeout(()=>{try{if(toastEl)toastEl.classList.remove('on')}catch{}},1500);
    }catch{}
  }
  function fallbackCopy(text){
    try{
      const area=document.createElement('textarea');
      area.value=text;
      area.setAttribute('readonly','');
      area.style.position='fixed';
      area.style.top='-1000px';
      area.style.left='-1000px';
      area.style.opacity='0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      try{area.setSelectionRange(0,area.value.length)}catch{}
      const ok=document.execCommand('copy');
      area.remove();
      return !!ok;
    }catch{return false}
  }
  async function copyCode(text){
    let ok=false;
    try{
      if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
        await navigator.clipboard.writeText(text);
        ok=true;
      }
    }catch{ok=false}
    if(!ok)ok=fallbackCopy(text);
    showToast(ok?'Copied code':'Could not copy code',ok?'ok':'err');
    return ok;
  }
  function assistantCodeBlocks(){
    const thread=document.querySelector('.thread');
    if(!thread)return [];
    return [...thread.querySelectorAll('.msg-agent .md .codeblock')];
  }
  function ensureButton(block){
    const head=block.querySelector('.codeblock-head');
    if(!head)return;
    let btn=head.querySelector('button');
    if(!btn){
      btn=document.createElement('button');
      btn.type='button';
      btn.className='icon-btn sm';
      btn.title='Copy code block';
      btn.setAttribute('aria-label','Copy code block');
      btn.innerHTML='<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
      head.appendChild(btn);
    }
    if(!btn.classList.contains('luci-code-copy-btn'))btn.classList.add('luci-code-copy-btn');
    if(!btn.getAttribute('aria-label'))btn.setAttribute('aria-label','Copy code block');
  }
  function process(){
    for(const block of assistantCodeBlocks())ensureButton(block);
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{process()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  document.addEventListener('click',event=>{
    try{
      const target=event.target&&event.target.closest?event.target.closest('.thread .msg-agent .md .codeblock .codeblock-head button'):null;
      if(!target)return;
      event.preventDefault();
      event.stopPropagation();
      if(event.stopImmediatePropagation)event.stopImmediatePropagation();
      const block=target.closest('.codeblock');
      if(!block)return;
      const code=block.querySelector('pre code')||block.querySelector('pre');
      copyCode(code?String(code.textContent||''):'');
    }catch{}
  },true);
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
  const boot=()=>{
    process();
    setTimeout(schedule,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();




(function(){
  if(window.__luciThreadNotes)return;
  window.__luciThreadNotes=true;
  const STORAGE_KEY='luci.threadNotes.v1';
  const MODE_KEY='luci.threadNotes.mode.v1';
  let mode='edit';
  try{if(localStorage.getItem(MODE_KEY)==='preview')mode='preview'}catch{}
  let store={};
  try{
    const raw=localStorage.getItem(STORAGE_KEY);
    if(raw){
      const parsed=JSON.parse(raw);
      if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
        const clean={};
        for(const [tid,note] of Object.entries(parsed)){
          if(typeof note==='string'&&note)clean[tid]=note;
        }
        store=clean;
      }
    }
  }catch{store={}}
  let scheduled=false,styleAdded=false,open=false,currentTid='',savedTimer=0;
  let drawer=null,editor=null,previewEl=null,titleEl=null,savedEl=null,clearBtn=null,confirmBox=null,exportBtn=null,copyBtn=null;
  let editModeBtn=null,previewModeBtn=null;
  let editCaret={tid:'',start:0,end:0};
  function saveStore(){
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(store));return true}catch{return false}
  }
  function getNote(tid){
    return tid&&typeof store[tid]==='string'?store[tid]:'';
  }
  function setNote(tid,text){
    if(!tid)return false;
    const value=String(text==null?'':text);
    const had=!!String(store[tid]||'').trim();
    if(value)store[tid]=value;
    else delete store[tid];
    const ok=saveStore();
    if(had!==!!value.trim())try{syncSidebarIndicators()}catch{}
    return ok;
  }
  function slugForTitle(title){
    return String(title||'thread').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40)||'thread';
  }
  function collectSecrets(){
    const secrets=new Set();
    try{
      for(let i=0;i<localStorage.length;i++){
        const key=localStorage.key(i)||'';
        if(key==='lu.cli.agent.sessions'){
          try{
            const map=JSON.parse(localStorage.getItem(key)||'{}');
            for(const value of Object.values(map||{})){
              if(typeof value==='string'&&value.length>=4)secrets.add(value);
            }
          }catch{}
        }else if(key.indexOf('lu.cli.profile.')===0){
          try{
            const profile=JSON.parse(localStorage.getItem(key)||'{}');
            if(profile&&typeof profile.apiKey==='string'&&profile.apiKey.length>=4)secrets.add(profile.apiKey);
            if(profile&&typeof profile.sessionId==='string'&&profile.sessionId.length>=4)secrets.add(profile.sessionId);
          }catch{}
        }else if(key==='lu.bridge.token'){
          const token=localStorage.getItem(key);
          if(token&&token.length>=4)secrets.add(token);
        }
      }
    }catch{}
    return [...secrets].sort((a,b)=>b.length-a.length);
  }
  function scrubSecrets(value){
    let out=String(value==null?'':value);
    out=out.replace(/("?(?:apiKey|api_key|sessionId|session_id)"?\s*[:=]\s*"?)([^"\n,}\s]+)/gi,'$1[redacted]');
    try{
      const secrets=collectSecrets();
      if(typeof window.__luciScrubExport==='function')out=window.__luciScrubExport(out,secrets);
      else for(const secret of secrets)if(secret)out=out.split(secret).join('[redacted]');
    }catch{}
    out=out.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g,'[redacted]');
    return out;
  }
  function downloadMarkdown(filename,content){
    const blob=new Blob([content],{type:'text/markdown;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');
    anchor.href=url;
    anchor.download=filename;
    anchor.style.display='none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(()=>{try{anchor.remove()}catch{};try{URL.revokeObjectURL(url)}catch{}},1000);
  }
  function fallbackCopyText(text){
    try{
      const area=document.createElement('textarea');
      area.value=text;
      area.setAttribute('readonly','');
      area.style.position='fixed';
      area.style.top='-1000px';
      area.style.left='-1000px';
      area.style.opacity='0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      try{area.setSelectionRange(0,area.value.length)}catch{}
      const ok=document.execCommand('copy');
      area.remove();
      return !!ok;
    }catch{return false}
  }
  async function copyTextToClipboard(text){
    let ok=false;
    try{
      if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
        await navigator.clipboard.writeText(text);
        ok=true;
      }
    }catch{ok=false}
    if(!ok)ok=fallbackCopyText(text);
    return ok;
  }
  function syncExportButton(){
    if(!exportBtn&&!copyBtn)return;
    const tid=currentTid||activeThreadId();
    const has=!!(tid&&String(getNote(tid)||'').trim());
    if(exportBtn){
      exportBtn.disabled=!has;
      const title=has?'Download notes as Markdown':'No notes to export';
      if(exportBtn.title!==title){
        exportBtn.title=title;
        exportBtn.setAttribute('aria-label',has?'Export notes as Markdown':'No notes to export');
      }
    }
    if(copyBtn){
      copyBtn.disabled=!has;
      const title=has?'Copy notes as Markdown to clipboard':'No notes to copy';
      if(copyBtn.title!==title){
        copyBtn.title=title;
        copyBtn.setAttribute('aria-label',has?'Copy notes as Markdown to clipboard':'No notes to copy');
      }
    }
  }
  function activeThreadId(){
    const row=document.querySelector('.th-row.on[data-thread-id]:not(.luci-pin-clone)')||document.querySelector('.th-row.on[data-thread-id]');
    if(row){const id=row.getAttribute('data-thread-id');if(id)return id;}
    const heading=document.querySelector('.thread-head h1');
    const title=heading?(heading.getAttribute('title')||heading.textContent||'').trim():'';
    return title?'title:'+title:'';
  }
  function threadTitle(){
    const heading=document.querySelector('.thread-head h1');
    if(!heading)return 'Untitled thread';
    return (heading.getAttribute('title')||heading.textContent||'').trim()||'Untitled thread';
  }
  function mk(tag,cls,text){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  }
  function notesIcon(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','12');
    svg.setAttribute('height','12');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="M5 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5z"/><path d="M5 8H3M5 12H3M5 16H3M9 8h5M9 12h5"/>';
    return svg;
  }
  function syncSidebarIndicators(){
    const rows=document.querySelectorAll('.th-row[data-thread-id]');
    for(const row of rows){
      const tid=row.getAttribute('data-thread-id')||'';
      const has=!!(tid&&String(getNote(tid)||'').trim());
      let mark=null;
      for(const child of row.children){
        if(child&&child.classList&&child.classList.contains('luci-row-notes')){mark=child;break}
      }
      if(!has){
        if(mark&&mark.parentNode)mark.parentNode.removeChild(mark);
        continue;
      }
      if(!mark){
        mark=document.createElement('span');
        mark.className='luci-row-notes';
        mark.title='This thread has notes';
        mark.setAttribute('aria-label','This thread has notes');
        mark.setAttribute('role','img');
        mark.appendChild(notesIcon());
      }
      const title=row.querySelector('.th-title,.th-input');
      if(title){
        if(mark.parentNode!==row||mark.nextElementSibling!==title)row.insertBefore(mark,title);
      }else if(mark.parentNode!==row){
        row.appendChild(mark);
      }
    }
  }
  function ensureStyle(){
    if(styleAdded||document.getElementById('luci-notes-style'))return;
    styleAdded=true;
    const style=document.createElement('style');
    style.id='luci-notes-style';
    style.textContent=`
.luci-notes-btn{display:inline-flex;align-items:center;gap:4px}
.luci-notes-btn.on{color:var(--accent,#a493ec)}
.luci-notes-btn svg{width:12px;height:12px;display:block;flex-shrink:0}
.luci-row-notes{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--text-3,#727aa4);opacity:.72;pointer-events:none}
.luci-row-notes svg{width:10px;height:10px;display:block}
.th-row.on .luci-row-notes{color:var(--accent,#a493ec);opacity:.9}
.luci-notes-drawer{position:fixed;right:0;z-index:11300;width:360px;max-width:100vw;display:flex;flex-direction:column;border-left:1px solid var(--luci-line2,rgba(148,163,255,.26));background:var(--luci-glass2,rgba(20,23,38,.96));color:var(--text,#eef1ff);box-shadow:-18px 0 48px rgba(0,0,0,.42),inset 1px 0 0 rgba(255,255,255,.05);backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3);font-family:var(--font-ui,"Segoe UI",system-ui,sans-serif);overflow:hidden}
.luci-notes-drawer[hidden]{display:none!important}
[data-theme=light] .luci-notes-drawer{background:var(--surface,#ffffff);color:var(--text,#1c2138);border-left-color:var(--line,rgba(30,40,90,.15));box-shadow:-18px 0 48px rgba(30,40,90,.18),inset 1px 0 0 #fff}
.luci-notes-head{display:flex;align-items:center;gap:10px;padding:12px 12px 10px 14px;border-bottom:1px solid var(--luci-line,rgba(148,163,255,.14));flex-shrink:0}
.luci-notes-headtext{flex:1;min-width:0}
.luci-notes-kicker{font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-3,#727aa4);margin-bottom:2px}
.luci-notes-title{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-notes-close{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--text-2,#aab2d6);font:16px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);cursor:pointer;flex-shrink:0}
.luci-notes-close:hover{color:var(--text,#eef1ff);background:var(--luci-soft,rgba(255,255,255,.07))}
.luci-notes-editor{flex:1;min-height:0;width:100%;box-sizing:border-box;border:0;outline:none;resize:none;background:transparent;color:inherit;padding:14px 16px;font:12.5px/1.6 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);caret-color:var(--accent,#a493ec)}
.luci-notes-editor::placeholder{color:var(--text-3,#727aa4)}
.luci-notes-editor[hidden],.luci-notes-preview[hidden]{display:none!important}
.luci-notes-mode{display:inline-flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--luci-line,rgba(148,163,255,.14));border-radius:8px;background:var(--bg-sunken,rgba(0,0,0,.18));flex-shrink:0}
.luci-notes-mode button{height:22px;padding:0 7px;border:0;border-radius:6px;background:transparent;color:var(--text-2,#aab2d6);font:10.5px/1 var(--font-ui,"Segoe UI",system-ui,sans-serif);cursor:pointer}
.luci-notes-mode button:hover{color:var(--text,#eef1ff)}
.luci-notes-mode button.on{background:var(--accent-soft,rgba(164,147,236,.22));color:var(--accent,#a493ec)}
.luci-notes-preview{flex:1;min-height:0;overflow:auto;padding:14px 16px;font:13px/1.6 var(--font-ui,"Segoe UI",system-ui,sans-serif);color:inherit;outline:none}
.luci-notes-preview h1,.luci-notes-preview h2,.luci-notes-preview h3,.luci-notes-preview h4,.luci-notes-preview h5,.luci-notes-preview h6{margin:0 0 8px;font-weight:600;line-height:1.3;color:inherit}
.luci-notes-preview h1{font-size:1.35em}
.luci-notes-preview h2{font-size:1.22em}
.luci-notes-preview h3{font-size:1.1em}
.luci-notes-preview h4,.luci-notes-preview h5,.luci-notes-preview h6{font-size:1em}
.luci-notes-preview p{margin:0 0 10px;white-space:normal;word-break:break-word}
.luci-notes-preview strong{font-weight:700}
.luci-notes-preview em{font-style:italic}
.luci-notes-preview code{font:11.5px/1.5 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);background:var(--luci-soft,rgba(255,255,255,.07));border:1px solid var(--luci-line,rgba(148,163,255,.14));border-radius:5px;padding:1px 4px}
.luci-notes-preview pre{margin:0 0 10px;padding:10px 12px;border:1px solid var(--luci-line,rgba(148,163,255,.14));border-radius:10px;background:var(--bg-sunken,rgba(0,0,0,.18));overflow:auto}
.luci-notes-preview pre code{background:transparent;border:0;padding:0;font:11.5px/1.55 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);white-space:pre}
.luci-notes-preview ul,.luci-notes-preview ol{margin:0 0 10px;padding-left:20px}
.luci-notes-preview li{margin:2px 0}
.luci-notes-preview li.luci-notes-task-item{list-style:none;margin-left:-16px}
.luci-notes-task{width:13px;height:13px;margin:0 6px 0 0;vertical-align:-2px;accent-color:var(--accent,#a493ec);cursor:pointer}
.luci-notes-preview blockquote{margin:0 0 10px;padding:2px 0 2px 10px;border-left:2px solid var(--line-strong,var(--luci-line2,rgba(148,163,255,.26)));color:var(--text-2,#aab2d6)}
.luci-notes-preview blockquote p{margin:0}
.luci-notes-preview a{color:var(--accent,#a493ec);text-decoration:none}
.luci-notes-preview a:hover{text-decoration:underline}
.luci-notes-foot{display:flex;align-items:center;gap:8px;justify-content:space-between;padding:10px 12px 10px 14px;border-top:1px solid var(--luci-line,rgba(148,163,255,.14));flex-shrink:0}
.luci-notes-saved{font-size:11px;color:var(--text-3,#727aa4);opacity:0;transition:opacity .18s ease;min-width:0;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.luci-notes-saved.on{opacity:1}
.luci-notes-saved.err{color:var(--err,#e5716a)}
.luci-notes-actions{display:flex;align-items:center;gap:5px;margin-left:auto}
.luci-notes-confirm{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--text-2,#aab2d6);white-space:nowrap}
.luci-notes-confirm[hidden],.luci-notes-clear[hidden]{display:none!important}
.luci-notes-clear{color:var(--text-2,#aab2d6)!important}
.luci-notes-clear:hover{color:var(--err,#e5716a)!important}
.luci-notes-export:disabled,.luci-notes-copy:disabled{opacity:.4;cursor:default}
@media (max-width:640px){.luci-notes-drawer{left:0;right:0;width:100%;border-left:0}}
@media (prefers-reduced-motion:reduce){.luci-notes-saved{transition:none}}
`;
    document.head.appendChild(style);
  }
  function hideSaved(){
    if(savedTimer){clearTimeout(savedTimer);savedTimer=0}
    if(savedEl){savedEl.classList.remove('on');savedEl.textContent='';savedEl.title=''}
  }
  function showSaved(text,err){
    if(!savedEl)return;
    savedEl.textContent=text||'Saved';
    savedEl.title=text||'';
    savedEl.classList.toggle('err',!!err);
    savedEl.classList.add('on');
    if(savedTimer)clearTimeout(savedTimer);
    savedTimer=setTimeout(()=>{try{if(savedEl){savedEl.classList.remove('on');savedEl.title=''}}catch{}},1500);
  }
  function cancelConfirm(){
    if(confirmBox)confirmBox.hidden=true;
    if(clearBtn)clearBtn.hidden=false;
  }
  function appendInline(parent,text){
    const str=String(text==null?'':text);
    let i=0;
    while(i<str.length){
      const ch=str[i];
      if(ch==='`'){
        const end=str.indexOf('`',i+1);
        if(end>i+1){
          parent.appendChild(mk('code',null,str.slice(i+1,end)));
          i=end+1;
          continue;
        }
      }
      if(ch==='*'||ch==='_'){
        const double=str[i+1]===ch;
        const inWord=ch==='_'&&!double&&i>0&&i+1<str.length&&/[A-Za-z0-9]/.test(str[i-1])&&/[A-Za-z0-9]/.test(str[i+1]);
        if(!inWord){
          const marker=double?ch+ch:ch;
          const end=str.indexOf(marker,i+marker.length);
          if(end>i+marker.length){
            const el=mk(double?'strong':'em');
            appendInline(el,str.slice(i+marker.length,end));
            parent.appendChild(el);
            i=end+marker.length;
            continue;
          }
        }
      }
      if(ch==='['){
        const match=/^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(str.slice(i));
        if(match&&!/^\s*(?:javascript|data|vbscript|file):/i.test(match[2])){
          const link=mk('a');
          link.href=match[2];
          link.target='_blank';
          link.rel='noopener noreferrer';
          appendInline(link,match[1]);
          parent.appendChild(link);
          i+=match[0].length;
          continue;
        }
      }
      parent.appendChild(document.createTextNode(ch));
      i++;
    }
  }
  function toggleTaskLine(lineIndex,checked){
    const tid=currentTid||activeThreadId();
    if(!tid)return;
    const source=editor?editor.value:getNote(tid);
    const lines=String(source==null?'':source).replace(/\r\n?/g,'\n').split('\n');
    if(lineIndex<0||lineIndex>=lines.length)return;
    const line=lines[lineIndex];
    const updated=line.replace(/^(\s*[-*+]\s+\[)([ xX])(\])/,(_match,prefix,_mark,suffix)=>prefix+(checked?'x':' ')+suffix);
    if(updated===line){
      showSaved();
      return;
    }
    lines[lineIndex]=updated;
    const next=lines.join('\n');
    if(editor)editor.value=next;
    const ok=setNote(tid,next);
    syncExportButton();
    showSaved(ok?'Saved':'Not saved',!ok);
  }
  function renderMarkdown(container,text){
    container.textContent='';
    const lines=String(text==null?'':text).replace(/\r\n?/g,'\n').split('\n');
    let i=0;
    while(i<lines.length){
      const line=lines[i];
      if(!line.trim()){i++;continue;}
      const fence=/^\s*```(.*)$/.exec(line);
      if(fence){
        const info=(fence[1]||'').trim().split(/\s+/)[0];
        const codeLines=[];
        i++;
        while(i<lines.length&&!/^\s*```\s*$/.test(lines[i]))codeLines.push(lines[i++]);
        if(i<lines.length)i++;
        const pre=mk('pre');
        const code=mk('code',info?'language-'+info.replace(/[^\w+#.-]/g,''):'');
        code.textContent=codeLines.join('\n');
        pre.appendChild(code);
        container.appendChild(pre);
        continue;
      }
      const heading=/^(#{1,6})\s+(.*)$/.exec(line);
      if(heading){
        const el=mk('h'+Math.min(6,heading[1].length));
        appendInline(el,heading[2].replace(/\s+#+\s*$/,''));
        container.appendChild(el);
        i++;
        continue;
      }
      if(/^\s*>\s?/.test(line)){
        const quoteLines=[];
        while(i<lines.length&&/^\s*>\s?/.test(lines[i]))quoteLines.push(lines[i++].replace(/^\s*>\s?/,''));
        const quote=mk('blockquote');
        const para=mk('p');
        quoteLines.forEach((quoteLine,index)=>{
          if(index)para.appendChild(mk('br'));
          appendInline(para,quoteLine);
        });
        quote.appendChild(para);
        container.appendChild(quote);
        continue;
      }
      const listItem=/^\s*(?:([-*+])|(\d+)\.)\s+(.*)$/.exec(line);
      if(listItem){
        const ordered=!!listItem[2];
        const list=mk(ordered?'ol':'ul');
        while(i<lines.length){
          const item=/^\s*(?:([-*+])|(\d+)\.)\s+(.*)$/.exec(lines[i]);
          if(!item||!!item[2]!==ordered)break;
          const lineIndex=i;
          const li=mk('li');
          const task=!ordered?/^\[([ xX])\](?:\s+(.*))?$/.exec(item[3]):null;
          if(task){
            li.className='luci-notes-task-item';
            const box=document.createElement('input');
            box.type='checkbox';
            box.className='luci-notes-task';
            box.checked=task[1].toLowerCase()==='x';
            box.setAttribute('aria-label',box.checked?'Mark task as not done':'Mark task as done');
            box.addEventListener('change',()=>{
              try{
                box.setAttribute('aria-label',box.checked?'Mark task as not done':'Mark task as done');
                toggleTaskLine(lineIndex,box.checked);
              }catch{}
            });
            li.appendChild(box);
            appendInline(li,task[2]||'');
          }else{
            appendInline(li,item[3]);
          }
          list.appendChild(li);
          i++;
        }
        container.appendChild(list);
        continue;
      }
      const paraLines=[];
      while(i<lines.length){
        const plain=lines[i];
        if(!plain.trim())break;
        if(/^\s*```/.test(plain))break;
        if(/^(#{1,6})\s+/.test(plain))break;
        if(/^\s*>\s?/.test(plain))break;
        if(/^\s*(?:[-*+]|\d+\.)\s+/.test(plain))break;
        paraLines.push(plain);
        i++;
      }
      if(!paraLines.length){paraLines.push(line);i++;}
      const para=mk('p');
      paraLines.forEach((paraLine,index)=>{
        if(index)para.appendChild(mk('br'));
        appendInline(para,paraLine);
      });
      container.appendChild(para);
    }
  }
  function saveMode(){
    try{localStorage.setItem(MODE_KEY,mode)}catch{}
  }
  function renderPreview(text){
    if(!previewEl)return;
    renderMarkdown(previewEl,text||'');
  }
  function syncModeUI(){
    if(editModeBtn){
      editModeBtn.classList.toggle('on',mode==='edit');
      editModeBtn.setAttribute('aria-pressed',mode==='edit'?'true':'false');
    }
    if(previewModeBtn){
      previewModeBtn.classList.toggle('on',mode==='preview');
      previewModeBtn.setAttribute('aria-pressed',mode==='preview'?'true':'false');
    }
    if(editor)editor.hidden=mode==='preview';
    if(previewEl){
      previewEl.hidden=mode!=='preview';
      if(mode==='preview')renderPreview(editor?editor.value:'');
    }
  }
  function setMode(next){
    const target=next==='preview'?'preview':'edit';
    if(target===mode){syncModeUI();return;}
    if(mode==='edit'&&editor){
      const max=editor.value.length;
      const start=typeof editor.selectionStart==='number'?editor.selectionStart:max;
      const end=typeof editor.selectionEnd==='number'?editor.selectionEnd:max;
      editCaret={tid:currentTid,start:Math.min(start,max),end:Math.min(end,max)};
    }
    mode=target;
    saveMode();
    syncModeUI();
    if(mode==='edit'&&editor){
      let start=editor.value.length,end=start;
      if(editCaret.tid===currentTid){
        const max=editor.value.length;
        start=Math.min(editCaret.start,max);
        end=Math.min(editCaret.end,max);
      }
      try{editor.focus();editor.setSelectionRange(start,end)}catch{}
    }else if(mode==='preview'&&previewEl){
      try{previewEl.focus()}catch{}
    }
  }
  function ensureDrawer(){
    if(drawer&&drawer.isConnected)return drawer;
    drawer=mk('aside','luci-notes-drawer');
    drawer.id='luci-notes-drawer';
    drawer.setAttribute('aria-label','Thread notes');
    drawer.hidden=true;
    const head=mk('div','luci-notes-head');
    const headText=mk('div','luci-notes-headtext');
    headText.appendChild(mk('div','luci-notes-kicker','Notes'));
    titleEl=mk('div','luci-notes-title','Untitled thread');
    headText.appendChild(titleEl);
    const closeBtn=mk('button','luci-notes-close','×');
    closeBtn.type='button';
    closeBtn.title='Close notes';
    closeBtn.setAttribute('aria-label','Close notes');
    closeBtn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      closeDrawer();
    });
    const modeWrap=mk('div','luci-notes-mode');
    modeWrap.setAttribute('role','group');
    modeWrap.setAttribute('aria-label','Notes view mode');
    editModeBtn=mk('button',null,'Edit');
    editModeBtn.type='button';
    editModeBtn.title='Edit notes';
    editModeBtn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      setMode('edit');
    });
    previewModeBtn=mk('button',null,'Preview');
    previewModeBtn.type='button';
    previewModeBtn.title='Preview notes as Markdown';
    previewModeBtn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      setMode('preview');
    });
    modeWrap.append(editModeBtn,previewModeBtn);
    head.append(headText,modeWrap,closeBtn);
    editor=mk('textarea','luci-notes-editor');
    editor.placeholder='Notes for this thread…';
    editor.spellcheck=false;
    editor.setAttribute('aria-label','Notes for this thread');
    editor.addEventListener('input',()=>{
      const tid=currentTid||activeThreadId();
      if(!tid)return;
      const ok=setNote(tid,editor.value);
      syncExportButton();
      showSaved(ok?'Saved':'Not saved',!ok);
    });
    previewEl=mk('div','luci-notes-preview');
    previewEl.tabIndex=0;
    previewEl.setAttribute('aria-label','Notes preview');
    previewEl.addEventListener('keydown',event=>{event.stopPropagation();},true);
    const foot=mk('div','luci-notes-foot');
    savedEl=mk('span','luci-notes-saved');
    savedEl.setAttribute('role','status');
    savedEl.setAttribute('aria-live','polite');
    const actions=mk('div','luci-notes-actions');
    confirmBox=mk('div','luci-notes-confirm');
    confirmBox.hidden=true;
    const confirmText=mk('span',null,'Clear notes?');
    const confirmClear=mk('button','btn ghost sm luci-notes-confirm-clear','Clear');
    confirmClear.type='button';
    confirmClear.title='Confirm clearing these notes';
    confirmClear.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      const tid=currentTid||activeThreadId();
      if(editor)editor.value='';
      editCaret={tid:currentTid||tid,start:0,end:0};
      if(tid)setNote(tid,'');
      cancelConfirm();
      syncModeUI();
      syncExportButton();
      showSaved('Cleared');
      if(mode==='preview'&&previewEl){try{previewEl.focus()}catch{}}
      else if(editor){try{editor.focus()}catch{}}
    });
    const confirmCancel=mk('button','btn ghost sm luci-notes-cancel','Cancel');
    confirmCancel.type='button';
    confirmCancel.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      cancelConfirm();
      if(mode==='preview'&&previewEl){try{previewEl.focus()}catch{}}
      else if(editor){try{editor.focus()}catch{}}
    });
    confirmBox.append(confirmText,confirmClear,confirmCancel);
    copyBtn=mk('button','btn ghost sm luci-notes-copy','Copy');
    copyBtn.type='button';
    copyBtn.disabled=true;
    copyBtn.title='Copy notes as Markdown to clipboard';
    copyBtn.setAttribute('aria-label','Copy notes as Markdown to clipboard');
    copyBtn.addEventListener('click',async event=>{
      event.preventDefault();
      event.stopPropagation();
      if(copyBtn&&copyBtn.disabled)return;
      try{
        const tid=currentTid||activeThreadId();
        if(!tid)return;
        const note=getNote(tid)||(editor&&tid===currentTid?editor.value:'');
        const plain=String(note||'').trim();
        if(!plain)return;
        const ok=await copyTextToClipboard(scrubSecrets(plain));
        showSaved(ok?'Copied notes':'Copy failed',!ok);
      }catch{showSaved('Copy failed',true)}
    });
    exportBtn=mk('button','btn ghost sm luci-notes-export','Export');
    exportBtn.type='button';
    exportBtn.disabled=true;
    exportBtn.title='Download notes as Markdown';
    exportBtn.setAttribute('aria-label','Export notes as Markdown');
    exportBtn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      if(exportBtn&&exportBtn.disabled)return;
      try{
        const tid=currentTid||activeThreadId();
        if(!tid)return;
        const note=getNote(tid)||(editor&&tid===currentTid?editor.value:'');
        if(!String(note||'').trim())return;
        const title=threadTitle()||'Untitled thread';
        const filename=slugForTitle(title)+'-notes.md';
        const markdown=scrubSecrets('# '+title+'\n\n'+String(note).trim()+'\n');
        downloadMarkdown(filename,markdown);
        showSaved('Exported '+filename);
      }catch{showSaved('Export failed',true)}
    });
    clearBtn=mk('button','btn ghost sm luci-notes-clear','Clear notes');
    clearBtn.type='button';
    clearBtn.title='Clear notes for this thread';
    clearBtn.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      if(!confirmBox||!clearBtn)return;
      clearBtn.hidden=true;
      confirmBox.hidden=false;
    });
    actions.append(confirmBox,copyBtn,exportBtn,clearBtn);
    foot.append(savedEl,actions);
    drawer.append(head,editor,previewEl,foot);
    document.body.appendChild(drawer);
    syncModeUI();
    return drawer;
  }
  function updateTitle(){
    if(!titleEl)return;
    const title=threadTitle();
    if(titleEl.textContent!==title){
      titleEl.textContent=title;
      titleEl.title=title;
    }
  }
  function loadEditor(tid){
    if(!editor)return;
    const note=getNote(tid);
    if(editor.value!==note)editor.value=note;
    cancelConfirm();
    hideSaved();
    syncModeUI();
    syncExportButton();
  }
  function updatePosition(){
    if(!drawer||drawer.hidden)return;
    const head=document.querySelector('.thread-head');
    const main=document.querySelector('.main');
    const headRect=head?head.getBoundingClientRect():null;
    const mainRect=main?main.getBoundingClientRect():null;
    if(headRect)drawer.style.top=Math.max(0,Math.round(headRect.bottom))+'px';
    if(mainRect)drawer.style.bottom=Math.max(0,Math.round(window.innerHeight-mainRect.bottom))+'px';
  }
  function openDrawer(){
    const tid=activeThreadId();
    if(!tid)return;
    ensureStyle();
    ensureDrawer();
    open=true;
    currentTid=tid;
    drawer.hidden=false;
    loadEditor(tid);
    updateTitle();
    updatePosition();
    const btn=document.querySelector('.luci-notes-btn');
    if(btn){
      btn.classList.add('on');
      btn.setAttribute('aria-expanded','true');
      btn.title='Close thread notes';
      btn.setAttribute('aria-label','Close thread notes');
    }
    requestAnimationFrame(()=>{
      if(mode==='preview'&&previewEl){try{previewEl.focus()}catch{}}
      else{try{editor.focus();const len=editor.value.length;editor.setSelectionRange(len,len)}catch{}}
      updatePosition();
    });
  }
  function closeDrawer(){
    open=false;
    if(drawer)drawer.hidden=true;
    cancelConfirm();
    hideSaved();
    const btn=document.querySelector('.luci-notes-btn');
    if(btn){
      btn.classList.remove('on');
      btn.setAttribute('aria-expanded','false');
      btn.title='Open thread notes';
      btn.setAttribute('aria-label','Open thread notes');
    }
  }
  window.__luciAppendNote=function(role,text){
    const clean=String(text==null?'':text).replace(/\r\n?/g,'\n').replace(/^\s+|\s+$/g,'');
    if(!clean)return;
    const tid=activeThreadId();
    if(!tid)return;
    const entry=(role==='User'?'User':'Assistant')+':\n'+clean;
    const existing=getNote(tid).replace(/\s+$/,'');
    const next=existing?existing+'\n\n'+entry:entry;
    setNote(tid,next);
    if(!open)openDrawer();
    if(editor){
      editor.value=next;
      cancelConfirm();
      syncExportButton();
      showSaved();
      if(mode==='preview'){renderPreview(next)}
      else{try{const len=next.length;editor.setSelectionRange(len,len)}catch{}}
    }
  };
  function ensureHeaderButton(tid){
    const head=document.querySelector('.thread-head');
    let btn=head?head.querySelector('.luci-notes-btn'):document.querySelector('.luci-notes-btn');
    if(!head||!tid){
      if(btn&&btn.parentNode)btn.parentNode.removeChild(btn);
      if(open)closeDrawer();
      return;
    }
    if(!btn||!btn.isConnected){
      btn=document.createElement('button');
      btn.type='button';
      btn.className='btn ghost sm luci-notes-btn';
      btn.appendChild(notesIcon());
      btn.appendChild(mk('span',null,'Notes'));
      btn.addEventListener('click',event=>{
        event.preventDefault();
        event.stopPropagation();
        try{
          if(open)closeDrawer();
          else openDrawer();
        }catch{}
      });
    }
    const btnTitle=open?'Close thread notes':'Open thread notes';
    if(btn.title!==btnTitle){
      btn.title=btnTitle;
      btn.setAttribute('aria-label',btnTitle);
    }
    btn.setAttribute('aria-expanded',open?'true':'false');
    btn.classList.toggle('on',open);
    const bookmarks=head.querySelector('.luci-bookmarks-btn');
    const reasoning=head.querySelector('.luci-reasoning-toggle-btn');
    const tools=head.querySelector('.luci-tools-toggle-btn');
    const anchor=bookmarks&&bookmarks.isConnected?bookmarks:(reasoning&&reasoning.isConnected?reasoning:(tools&&tools.isConnected?tools:null));
    if(anchor){
      if(btn.previousElementSibling!==anchor)anchor.insertAdjacentElement('afterend',btn);
    }else{
      const seg=head.querySelector('.seg');
      if(seg){
        if(btn.previousElementSibling!==seg)seg.insertAdjacentElement('afterend',btn);
      }else if(btn.parentNode!==head)head.appendChild(btn);
    }
  }
  function process(){
    ensureStyle();
    try{syncSidebarIndicators()}catch{}
    const thread=document.querySelector('.thread');
    const head=document.querySelector('.thread-head');
    if(!thread||!head){
      if(open)closeDrawer();
      currentTid='';
      ensureHeaderButton('');
      return;
    }
    const tid=activeThreadId();
    if(!tid){
      if(open)closeDrawer();
      currentTid='';
      ensureHeaderButton('');
      return;
    }
    ensureHeaderButton(tid);
    if(open){
      if(tid!==currentTid){
        if(currentTid&&editor)setNote(currentTid,editor.value);
        currentTid=tid;
        loadEditor(tid);
      }
      updateTitle();
      updatePosition();
    }
  }
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    const run=()=>{scheduled=false;try{process()}catch{}};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);
    else setTimeout(run,16);
  }
  window.addEventListener('resize',()=>{if(open)try{updatePosition()}catch{}});
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
  const boot=()=>{
    ensureStyle();
    process();
    setTimeout(schedule,250);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
