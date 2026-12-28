(function(){
  if(window.__luciOverhaul)return;
  window.__luciOverhaul=true;
  const css=`
:root{
  --luci-bg:#070810;--luci-bg2:#0b0e1c;--luci-glass:rgba(16,19,34,.72);--luci-glass2:rgba(24,28,48,.9);
  --luci-line:rgba(148,163,255,.14);--luci-line2:rgba(148,163,255,.26);--luci-soft:rgba(255,255,255,.05);--luci-soft2:rgba(255,255,255,.085);
  --luci-ease:cubic-bezier(.16,1,.3,1);--luci-grad:linear-gradient(135deg,var(--accent) 0%,color-mix(in srgb,var(--accent) 55%,#5ee7ff) 52%,color-mix(in srgb,var(--accent) 45%,#ff7ad9) 100%);
  --titlebar:44px;--bg:#070810;--bg-sunken:#080a12;--surface:var(--luci-glass);--raised:var(--luci-glass2);
  --hover:var(--luci-soft);--active:var(--luci-soft2);--line:var(--luci-line);--line-strong:var(--luci-line2);
  --text:#eef1ff;--text-2:#aab2d6;--text-3:#727aa4;--radius:10px;--radius-lg:16px;
  --shadow:0 24px 70px rgba(0,0,0,.55),0 0 0 1px var(--luci-line2);--scrim:rgba(3,5,12,.66);--ease:var(--luci-ease);--dur:.2s;color-scheme:dark
}
[data-theme=light]{
  --luci-bg:#f2f3fb;--luci-bg2:#e9ecf9;--luci-glass:rgba(255,255,255,.72);--luci-glass2:rgba(255,255,255,.9);
  --luci-line:rgba(72,82,140,.14);--luci-line2:rgba(72,82,140,.24);--luci-soft:rgba(30,40,90,.045);--luci-soft2:rgba(30,40,90,.08);
  --bg:#f2f3fb;--bg-sunken:#eef0fa;--surface:var(--luci-glass);--raised:var(--luci-glass2);
  --hover:var(--luci-soft);--active:var(--luci-soft2);--line:var(--luci-line);--line-strong:var(--luci-line2);
  --text:#14172a;--text-2:#4e5678;--text-3:#7d84a6;
  --shadow:0 24px 70px rgba(30,40,90,.16),0 0 0 1px var(--luci-line2);--scrim:rgba(20,24,50,.32);color-scheme:light
}
html,body{margin:0;background:var(--luci-bg)!important;color:var(--text);font-family:var(--font-ui);letter-spacing:.005em;font-feature-settings:"cv02","cv03","cv04","ss01"}
body{overflow:hidden}
body::before{content:"";position:fixed;inset:0;z-index:0;pointer-events:none;background:radial-gradient(650px circle at var(--mx,32%) var(--my,18%),var(--accent-soft),transparent 70%),radial-gradient(900px 520px at 88% 92%,rgba(94,231,255,.09),transparent 65%),linear-gradient(160deg,var(--luci-bg),var(--luci-bg2))}
#luci-aurora{position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;opacity:.85}
#root{position:relative;z-index:1}
.app{grid-template-rows:44px 1fr 28px;background:transparent!important}
*{scrollbar-width:thin;scrollbar-color:var(--line-strong) transparent}
::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-track{background:transparent}
::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--accent-soft),var(--line-strong));border:3px solid transparent;background-clip:padding-box;border-radius:999px}
::-webkit-scrollbar-thumb:hover{background:var(--accent);border:3px solid transparent;background-clip:padding-box}
::selection{background:var(--accent-soft);color:var(--text)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.brand,.thread-head h1,.empty h2,.settings .body h3{font-family:var(--font-display);letter-spacing:-.015em}
.titlebar{background:linear-gradient(180deg,rgba(14,17,32,.85),rgba(9,11,22,.68))!important;border-bottom:1px solid var(--luci-line)!important;backdrop-filter:blur(22px) saturate(1.4);-webkit-backdrop-filter:blur(22px) saturate(1.4);box-shadow:0 1px 0 rgba(255,255,255,.04),0 12px 34px rgba(0,0,0,.2)}
[data-theme=light] .titlebar{background:linear-gradient(180deg,rgba(255,255,255,.82),rgba(244,245,255,.66))!important}
.brand{font-weight:650;gap:9px}
.brand-mark{width:22px;height:22px;border-radius:7px;filter:drop-shadow(0 0 12px var(--accent-soft));animation:luciFloat 6s ease-in-out infinite}
.brand:after{content:"";width:7px;height:7px;border-radius:50%;background:var(--accent);box-shadow:0 0 14px var(--accent);animation:luciPulse 2.8s ease-in-out infinite}
.tb-group{gap:6px}
.tb-place{font-weight:500}
.winctl button{transition:background .18s,color .18s}
.winctl button:hover{background:var(--hover)!important}
.winctl button.close:hover{background:#e5484d!important;color:#fff!important}
.sidebar{background:linear-gradient(180deg,rgba(12,15,28,.82),rgba(8,10,20,.66))!important;border-right:1px solid var(--luci-line)!important;backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3)}
[data-theme=light] .sidebar{background:linear-gradient(180deg,rgba(255,255,255,.78),rgba(244,245,255,.62))!important}
.sb-head{padding:14px 12px 8px}
.sb-title{font-size:11px;text-transform:uppercase;letter-spacing:.16em;color:var(--text-3);font-weight:600}
.sb-search{margin:0 10px 8px}
.sb-search .input{background:var(--luci-soft)!important;border-color:var(--luci-line)!important;border-radius:12px!important;height:34px!important}
.sb-list{padding:0 8px 14px;gap:4px}
.sb-group{margin-top:10px}
.sb-empty{color:var(--text-3);padding:10px 12px}
.th-row{height:38px!important;border-radius:12px!important;padding:0 8px 0 12px!important;border:1px solid transparent!important;margin:1px 0;transform:perspective(900px) rotateX(var(--lu-tx,0deg)) rotateY(var(--lu-ty,0deg)) translateY(var(--lu-lift,0px));transition:transform .35s var(--luci-ease),background .2s,border-color .2s,box-shadow .35s!important}
.th-row:hover{background:var(--hover)!important;border-color:var(--luci-line)!important;--lu-lift:-1px}
.th-row.on{background:linear-gradient(135deg,var(--accent-soft),rgba(94,231,255,.05))!important;border-color:var(--luci-line2)!important;box-shadow:inset 0 0 0 1px var(--accent-soft),0 8px 24px rgba(0,0,0,.18)!important}
.th-row.on:before{width:3px!important;left:2px!important;top:10px!important;bottom:10px!important;border-radius:4px!important;background:var(--accent)!important;box-shadow:0 0 12px var(--accent)}
.th-pip{width:7px;height:7px;border-radius:50%;background:linear-gradient(135deg,var(--accent),#5ee7ff);box-shadow:0 0 10px var(--accent-soft)}
.th-title{font-weight:500}
.th-row.on .th-title{color:var(--text)}
.th-place,.th-time{color:var(--text-3);font-size:11px}
.th-actions{gap:2px}
.thread-head{background:linear-gradient(180deg,rgba(16,19,34,.5),rgba(16,19,34,.15));border-bottom:1px solid var(--luci-line)!important;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
[data-theme=light] .thread-head{background:linear-gradient(180deg,rgba(255,255,255,.6),rgba(255,255,255,.2))}
.thread-head h1{font-weight:650;letter-spacing:-.02em;background:linear-gradient(90deg,var(--text),var(--text-2));-webkit-background-clip:text;background-clip:text;color:transparent}
.thread{padding:26px 0 48px}
.thread-inner{gap:16px;max-width:820px}
.thread-inner.tl{gap:14px}
.thread-inner.tl:before{background:linear-gradient(180deg,var(--accent),rgba(94,231,255,.35),transparent)!important;width:2px!important;opacity:.55}
.empty{position:relative;isolation:isolate;max-width:600px!important;margin:6vh auto 0!important;padding:0 28px}
.empty:before{content:"";position:absolute;z-index:-1;left:50%;top:-90px;width:380px;height:380px;transform:translateX(-50%);background:radial-gradient(circle,var(--accent-soft),transparent 68%);filter:blur(28px);animation:luciFloat 9s ease-in-out infinite;pointer-events:none}
.empty h2{font-size:clamp(24px,3vw,34px)!important;line-height:1.1!important;letter-spacing:-.03em!important;background:linear-gradient(100deg,var(--text) 10%,var(--accent) 55%,#5ee7ff 90%);-webkit-background-clip:text;background-clip:text;color:transparent;margin-bottom:10px!important}
.empty p{color:var(--text-2)!important;font-size:14px;line-height:1.6;max-width:520px}
.checklist{border-radius:16px!important;border:1px solid var(--luci-line)!important;background:var(--luci-glass)!important;backdrop-filter:blur(18px);box-shadow:0 18px 50px rgba(0,0,0,.25)}
.check-row{background:transparent!important;padding:12px 14px!important;transition:background .2s}
.check-row:hover{background:var(--hover)!important}
.starters{gap:10px!important}
.starter{border-radius:14px!important;border:1px solid var(--luci-line)!important;background:linear-gradient(145deg,var(--luci-soft),transparent)!important;backdrop-filter:blur(14px);padding:12px 14px!important;transform:perspective(900px) rotateX(var(--lu-tx,0deg)) rotateY(var(--lu-ty,0deg)) translateY(var(--lu-lift,0px));transition:transform .35s var(--luci-ease),border-color .2s,background .2s,box-shadow .35s!important}
.starter:hover{--lu-lift:-2px;border-color:var(--luci-line2)!important;background:linear-gradient(145deg,var(--accent-soft),rgba(94,231,255,.05))!important;box-shadow:0 12px 34px rgba(0,0,0,.22)!important}
.composer-wrap{padding:0 28px 18px!important}
.composer{border-radius:20px!important;background:var(--luci-glass2)!important;border:1px solid var(--luci-line2)!important;box-shadow:0 18px 50px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.06)!important;backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);transition:border-color .2s,box-shadow .35s,transform .35s var(--luci-ease)!important}
.composer:focus-within{border-color:var(--accent)!important;box-shadow:0 22px 60px rgba(0,0,0,.4),0 0 0 4px var(--accent-soft),inset 0 1px 0 rgba(255,255,255,.08)!important;transform:translateY(-1px)}
.composer textarea{font-size:13.5px!important;line-height:1.6!important;caret-color:var(--accent);padding:14px 16px 6px!important;color:var(--text)}
.composer textarea::placeholder{color:var(--text-3)}
.composer-bar{padding:6px 10px 10px 12px!important;gap:7px!important}
.send{width:34px!important;height:34px!important;border-radius:12px!important;background:var(--luci-grad)!important;color:#fff!important;box-shadow:0 8px 24px var(--accent-soft),inset 0 1px 0 rgba(255,255,255,.35)!important;transition:transform .2s var(--luci-ease),box-shadow .2s,opacity .2s!important}
.send:not(:disabled):hover{transform:translateY(-1px) scale(1.04);box-shadow:0 10px 30px var(--accent),inset 0 1px 0 rgba(255,255,255,.45)!important}
.send:not(:disabled):active{transform:scale(.96)}
.send.stop{background:var(--text)!important;color:var(--bg)!important;box-shadow:0 8px 22px rgba(0,0,0,.25)!important}
.chip{border:1px solid var(--luci-line)!important;background:var(--luci-soft)!important;border-radius:999px!important;backdrop-filter:blur(10px)}
.chip:hover{border-color:var(--luci-line2)!important;background:var(--hover)!important}
.btn{height:30px!important;border-radius:10px!important;border-color:var(--luci-line2)!important;background:var(--luci-soft)!important;backdrop-filter:blur(10px);transition:transform .2s var(--luci-ease),background .2s,border-color .2s,box-shadow .2s!important}
.btn:hover{background:var(--luci-soft2)!important;border-color:var(--accent-soft)!important;transform:translateY(-1px);box-shadow:0 8px 20px rgba(0,0,0,.18)}
.btn:active{transform:translateY(0) scale(.98)}
.btn.primary{background:var(--luci-grad)!important;border-color:transparent!important;color:#fff!important;box-shadow:0 8px 24px var(--accent-soft)!important}
.btn.primary:hover{box-shadow:0 10px 30px var(--accent-soft),0 0 0 1px rgba(255,255,255,.18)!important}
.btn.sm{height:26px!important;padding:0 9px!important;font-size:12px}
.icon-btn{border-radius:10px!important;transition:background .2s,color .2s,transform .2s!important}
.icon-btn:hover{background:var(--hover)!important;color:var(--text);transform:translateY(-1px)}
.input,.select{background:var(--bg-sunken)!important;border-color:var(--luci-line2)!important;border-radius:10px!important;color:var(--text)!important;transition:border-color .2s,box-shadow .2s,background .2s!important}
.input:focus,.select:focus{border-color:var(--accent)!important;box-shadow:0 0 0 3px var(--accent-soft)!important;background:var(--surface)!important}
.select{height:30px!important}
.switch{background:var(--line-strong)!important;transition:background .2s,box-shadow .2s!important}
.switch.on{background:var(--luci-grad)!important;box-shadow:0 0 14px var(--accent-soft)}
.switch:after{box-shadow:0 2px 6px rgba(0,0,0,.35)}
.seg{background:var(--luci-soft)!important;border-color:var(--luci-line)!important;border-radius:12px!important;padding:3px!important;gap:2px}
.seg button{border-radius:9px!important;padding:0 11px!important;transition:background .2s,color .2s,box-shadow .2s!important}
.seg button.on{background:var(--accent-soft)!important;color:var(--text)!important;box-shadow:inset 0 0 0 1px var(--luci-line2),0 4px 12px rgba(0,0,0,.15)}
.pill{background:var(--luci-soft)!important;border:1px solid var(--luci-line)!important;border-radius:999px!important;backdrop-filter:blur(12px);padding:3px 9px}
.tag{background:var(--accent-soft)!important;border:1px solid var(--luci-line)!important;border-radius:999px!important;padding:1px 7px!important}
.tl-card{border:1px solid var(--luci-line)!important;border-radius:16px!important;background:var(--luci-glass)!important;backdrop-filter:blur(16px) saturate(1.25);-webkit-backdrop-filter:blur(16px) saturate(1.25);box-shadow:0 10px 30px rgba(0,0,0,.16);transform:perspective(900px) rotateX(var(--lu-tx,0deg)) rotateY(var(--lu-ty,0deg)) translateY(var(--lu-lift,0px));transition:transform .35s var(--luci-ease),border-color .2s,box-shadow .35s!important}
.tl-card:hover{--lu-lift:-1px;border-color:var(--luci-line2)!important;box-shadow:0 16px 44px rgba(0,0,0,.24),0 0 0 1px var(--accent-soft)!important}
.tl-head{font-size:11.5px!important;letter-spacing:.04em;text-transform:uppercase;color:var(--text-3)!important;border-bottom:1px solid var(--luci-line)!important;background:linear-gradient(180deg,var(--luci-soft),transparent)}
.tl-reply{border-left:2px solid var(--accent)!important}
.tl-tool{border-left:2px solid color-mix(in srgb,var(--accent) 45%,#5ee7ff)!important}
.tl-tool.failed{border-left-color:var(--err)!important}
.tl-tool.completed{border-left-color:var(--ok)!important}
.tl-dot{box-shadow:0 0 10px currentColor}
.tl-node.live:before{box-shadow:0 0 0 4px var(--accent-soft),0 0 18px var(--accent)!important}
.tool{border-radius:14px!important;border-color:var(--luci-line)!important;background:var(--luci-glass)!important;backdrop-filter:blur(14px)}
.tool-head:hover{background:var(--luci-soft)}
.tool-body{border-top-color:var(--luci-line)!important;background:var(--bg-sunken)}
.tool-body pre{background:rgba(0,0,0,.18);border:1px solid var(--luci-line);border-radius:10px;padding:10px!important}
[data-theme=light] .tool-body pre{background:rgba(30,40,90,.04)}
.msg-user{background:linear-gradient(135deg,var(--accent-soft),color-mix(in srgb,var(--accent) 12%,transparent))!important;border:1px solid var(--luci-line2)!important;border-radius:18px 18px 6px 18px!important;box-shadow:0 10px 28px rgba(0,0,0,.16),inset 0 1px 0 rgba(255,255,255,.08);padding:11px 15px!important;max-width:82%}
[data-theme=light] .msg-user{box-shadow:0 10px 28px rgba(30,40,90,.1),inset 0 1px 0 #fff}
.msg-agent{line-height:1.65}
.thought{border:1px solid var(--luci-line)!important;border-radius:12px!important;background:var(--luci-soft)!important;padding:6px 10px!important}
.thought summary{color:var(--text-3);cursor:pointer}
.perm{border-radius:16px!important;background:linear-gradient(145deg,var(--accent-soft),var(--luci-glass))!important;border-color:var(--accent-soft)!important;box-shadow:0 12px 34px rgba(0,0,0,.18)}
.plan{border-radius:14px!important;background:var(--luci-glass)!important;border-color:var(--luci-line)!important}
.tl-working{background:linear-gradient(90deg,var(--luci-soft),var(--accent-soft),var(--luci-soft));background-size:200% 100%;animation:luciShimmer 2.2s linear infinite!important;border-radius:14px!important;border:1px solid var(--luci-line)!important}
.statusbar{background:linear-gradient(180deg,rgba(10,12,24,.72),rgba(8,10,20,.88))!important;border-top:1px solid var(--luci-line)!important;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);color:var(--text-2)!important;font-size:11px!important;gap:14px!important}
[data-theme=light] .statusbar{background:linear-gradient(180deg,rgba(255,255,255,.72),rgba(244,245,255,.86))!important}
.statusbar .dot{box-shadow:0 0 8px currentColor}
.settings{background:var(--luci-glass2)!important;backdrop-filter:blur(30px) saturate(1.5);-webkit-backdrop-filter:blur(30px) saturate(1.5);border:1px solid var(--luci-line2);border-radius:20px!important;box-shadow:0 40px 100px rgba(0,0,0,.6)!important}
[data-theme=light] .settings{box-shadow:0 40px 100px rgba(30,40,90,.2)!important}
.settings nav{background:var(--luci-soft)!important;border-right:1px solid var(--luci-line)!important;padding:16px 10px!important}
.settings nav button{border-radius:10px!important;height:34px!important}
.settings nav button.on{background:var(--accent-soft)!important;box-shadow:inset 0 0 0 1px var(--luci-line2);color:var(--text)!important}
.settings .body{padding:24px 30px 30px!important}
.field{border-top-color:var(--luci-line)!important;padding:15px 0!important}
.popover{background:var(--luci-glass2)!important;backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);border:1px solid var(--luci-line2);border-radius:16px!important;box-shadow:0 24px 60px rgba(0,0,0,.5)!important}
[data-theme=light] .popover{box-shadow:0 24px 60px rgba(30,40,90,.16)!important}
.menu-item{border-radius:10px!important;padding:7px 10px!important;transition:background .2s,color .2s}
.menu-item:hover{background:var(--hover)!important}
.menu-item.on{background:var(--accent-soft)!important}
.menu-label{color:var(--text-3);font-size:11px;text-transform:uppercase;letter-spacing:.1em}
.toast{background:var(--luci-glass2)!important;backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);border:1px solid var(--luci-line2)!important;border-radius:14px!important;box-shadow:0 20px 60px rgba(0,0,0,.45)!important;padding:10px 15px 10px 13px!important}
.scrim{background:radial-gradient(circle at 50% 38%,rgba(3,5,12,.52),rgba(3,5,12,.8))!important;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
[data-theme=light] .scrim{background:radial-gradient(circle at 50% 38%,rgba(20,24,50,.22),rgba(20,24,50,.44))!important}
.lightbox{background:rgba(3,5,12,.86)!important;backdrop-filter:blur(10px)}
.lightbox img{border-radius:14px;box-shadow:0 30px 90px rgba(0,0,0,.6)}
.luci-approval{margin:0 auto 10px;max-width:780px;padding:12px 14px;border:1px solid var(--accent);border-radius:16px;background:var(--luci-glass2);backdrop-filter:blur(20px) saturate(1.4);-webkit-backdrop-filter:blur(20px) saturate(1.4);box-shadow:0 16px 44px rgba(0,0,0,.35),0 0 0 4px var(--accent-soft);display:flex;flex-direction:column;gap:8px}
.luci-approval[hidden]{display:none}
.luci-approval-head{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-2)}
.luci-approval-head b{color:var(--text);font-weight:650}
.luci-approval-head .mono{margin-left:4px;color:var(--accent)}
.luci-approval-input{margin:0;max-height:140px;overflow:auto;border:1px solid var(--luci-line);border-radius:10px;background:var(--bg-sunken);padding:8px 10px;font:11.5px/1.5 var(--font-mono);white-space:pre-wrap;word-break:break-word;color:var(--text-2)}
.luci-approval-actions{display:flex;gap:8px;justify-content:flex-end}
.luci-checkpoints{margin:0 auto 10px;max-width:780px;padding:10px 12px;border:1px solid var(--luci-line2);border-radius:16px;background:var(--luci-glass);backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);box-shadow:0 14px 38px rgba(0,0,0,.28);display:flex;flex-direction:column;gap:8px}
.luci-checkpoints[hidden]{display:none}
.luci-cp-head{display:flex;align-items:baseline;gap:8px;font-size:12px;color:var(--text-2)}
.luci-cp-head b{color:var(--text);font-weight:650;font-size:12px}
.luci-cp-sub{font-size:11px;color:var(--text-3)}
.luci-cp-list{display:flex;flex-direction:column;gap:6px;max-height:260px;overflow:auto;padding-right:2px}
.luci-cp-card{border:1px solid var(--luci-line);border-radius:12px;background:var(--luci-soft);padding:7px 9px;display:flex;flex-direction:column;gap:6px}
.luci-cp-card.rolled{opacity:.78}
.luci-cp-top{display:flex;align-items:center;gap:8px}
.luci-cp-toggle{flex:1;min-width:0;display:flex;align-items:center;gap:8px;background:none;border:0;color:var(--text-2);font:inherit;font-size:11.5px;cursor:pointer;text-align:left;padding:0}
.luci-cp-toggle:hover{color:var(--text)}
.luci-cp-time{color:var(--text-3);white-space:nowrap}
.luci-cp-sum{color:var(--text-2);white-space:nowrap}
.luci-cp-add{color:var(--ok);font-family:var(--font-mono);font-size:11px;white-space:nowrap}
.luci-cp-del{color:var(--err);font-family:var(--font-mono);font-size:11px;white-space:nowrap}
.luci-cp-pill{font-size:10.5px}
.luci-cp-rb{flex-shrink:0}
.luci-cp-files{display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--luci-line);padding-top:6px}
.luci-cp-files[hidden]{display:none}
.luci-cp-file summary{list-style:none;display:flex;align-items:center;gap:6px;cursor:pointer;font-size:11.5px;color:var(--text-2);padding:2px 0}
.luci-cp-file summary::-webkit-details-marker{display:none}
.luci-cp-file summary:hover{color:var(--text)}
.luci-cp-file .mono{min-width:0}
.luci-cp-status{font-size:10px;padding:1px 6px}
.luci-cp-status.added{color:var(--ok)}
.luci-cp-status.deleted{color:var(--err)}
.luci-cp-preview{margin:4px 0 2px;max-height:160px;overflow:auto;border:1px solid var(--luci-line);border-radius:8px;background:var(--bg-sunken);padding:7px 8px;font:10.5px/1.5 var(--font-mono);white-space:pre;color:var(--text-2)}
.luci-cp-rolled{font-size:10.5px;color:var(--text-3)}
.luci-cp-err{font-size:11px;color:var(--err)}
.luci-cp-card.partial{border-color:var(--accent-soft)}
.luci-cp-file-rb{flex-shrink:0;height:22px!important;padding:0 7px!important;font-size:11px}
.luci-cp-restored{font-size:10px;color:var(--ok);white-space:nowrap}
.luci-context{margin:0 auto 10px;max-width:780px;padding:10px 12px;border:1px solid var(--luci-line);border-radius:16px;background:var(--luci-glass);backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);box-shadow:0 14px 38px rgba(0,0,0,.24);display:flex;flex-direction:column;gap:6px}
.luci-context[hidden]{display:none}
.luci-ctx-head{display:flex;align-items:baseline;gap:8px;font-size:12px;color:var(--text-2)}
.luci-ctx-head b{color:var(--text);font-weight:650;font-size:12px}
.luci-ctx-sub{font-size:11px;color:var(--text-3)}
.luci-ctx-row{display:grid;grid-template-columns:74px 1fr;align-items:start;gap:8px;font-size:11.5px}
.luci-ctx-label{color:var(--text-3);text-transform:uppercase;letter-spacing:.08em;font-size:10px;padding-top:3px}
.luci-ctx-val{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.luci-ctx-text{color:var(--text-2)}
.luci-ctx-empty{color:var(--text-3)}
.luci-ctx-note{color:var(--text-3);font-size:11px}
.luci-ctx-mcp.on{color:var(--ok)}
.luci-ctx-tools{width:100%}
.luci-ctx-tools summary{cursor:pointer;color:var(--text-3);font-size:11px}
.luci-ctx-tool-list{margin-top:4px;max-height:110px;overflow:auto;border:1px solid var(--luci-line);border-radius:8px;background:var(--bg-sunken);padding:6px 8px;font:10.5px/1.5 var(--font-mono);color:var(--text-2);white-space:normal;word-break:break-word}
.luci-ctx-workspace{flex-direction:column;align-items:stretch;gap:6px}
.luci-ctx-ws-info{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.luci-ctx-ws-path{font-family:var(--font-mono);font-size:11px;color:var(--text);word-break:break-all;line-height:1.45}
.luci-ctx-ws-src{font-size:10px}
.luci-ctx-ws-form{display:flex;flex-wrap:wrap;align-items:center;gap:5px;width:100%}
.luci-ctx-ws-input{flex:1;min-width:160px;height:28px!important;padding:4px 8px!important;font-size:11px}
.luci-ctx-ws-form .btn{padding:3px 8px;font-size:11px}
.luci-ctx-ws-err{font-size:11px;color:var(--err)}
.luci-ctx-ws-err[hidden]{display:none}
.luci-mention-bar{margin:0 auto 8px;max-width:780px;display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:2px 2px 0}
.luci-mention-bar[hidden]{display:none}
.luci-mention-label{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--text-3);margin-right:2px}
.luci-mention-chip{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.luci-mention-chip button{border:0;background:none;color:var(--text-3);cursor:pointer;padding:0 0 0 4px;font-size:12px;line-height:1}
.luci-mention-chip button:hover{color:var(--text)}
.luci-mention-menu{position:fixed;z-index:10000;max-height:240px;overflow:auto;padding:6px;border:1px solid var(--luci-line2);border-radius:14px;background:var(--luci-glass2);backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 20px 60px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:2px}
.luci-mention-menu[hidden]{display:none}
.luci-mention-item{display:flex;align-items:center;gap:8px;width:100%;min-width:0;padding:7px 9px;border:0;border-radius:9px;background:none;color:var(--text-2);font:11.5px/1.4 var(--font-mono);text-align:left;cursor:pointer}
.luci-mention-item:hover,.luci-mention-item.on{background:var(--accent-soft);color:var(--text)}
.luci-mention-at{color:var(--accent);font-weight:650}
.luci-mention-empty{padding:8px 10px;font-size:11.5px;color:var(--text-3)}
.luci-ctx-file{font-family:var(--font-mono);font-size:11px}
.luci-ctx-remembered{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.luci-ctx-mcp-tool button{border:0;background:none;color:var(--text-3);cursor:pointer;padding:0 0 0 4px;font-size:12px;line-height:1}
.luci-ctx-mcp-tool button:hover{color:var(--text)}
.luci-template-tools{margin:0 auto 6px;max-width:780px;display:flex;flex-direction:column;gap:6px}
.luci-template-bar{display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap}
.luci-template-bar .btn{padding:3px 8px;font-size:11px}
.luci-tpl-editor{padding:10px 12px;border:1px solid var(--luci-line);border-radius:16px;background:var(--luci-glass);backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);box-shadow:0 14px 38px rgba(0,0,0,.24);display:flex;flex-direction:column;gap:8px}
.luci-tpl-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--text-2)}
.luci-tpl-head b{color:var(--text);font-weight:650;font-size:12px}
.luci-tpl-list{display:flex;flex-direction:column;gap:6px;max-height:230px;overflow:auto}
.luci-tpl-row{display:flex;align-items:center;gap:8px;padding:7px 8px;border:1px solid var(--luci-line);border-radius:10px;background:var(--bg-sunken)}
.luci-tpl-info{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}
.luci-tpl-name-row{display:flex;align-items:baseline;gap:6px;min-width:0}
.luci-tpl-name-row b{font-size:11.5px;color:var(--text);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-tpl-id{font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.luci-tpl-preview{font-size:11px;color:var(--text-3)}
.luci-tpl-actions{display:flex;gap:5px;flex-wrap:wrap;align-items:center}
.luci-tpl-actions .btn{padding:3px 7px;font-size:11px}
.luci-tpl-form{display:flex;flex-direction:column;gap:7px;border-top:1px solid var(--luci-line);padding-top:8px}
.luci-tpl-field{display:flex;flex-direction:column;gap:3px;font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--text-3)}
.luci-tpl-field .input{font-size:11.5px;padding:6px 8px;border-radius:9px;text-transform:none;letter-spacing:normal}
.luci-tpl-prompt{min-height:62px;resize:vertical;font-family:inherit}
.luci-tpl-err{font-size:11px;color:var(--err)}
.luci-tpl-saved{font-size:11px;color:var(--ok)}
.luci-tpl-sub{font-size:11px;color:var(--text-3)}
.luci-wf-host{height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.luci-wf-pane{height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.luci-wf-searchbar{padding:8px 10px;border-bottom:1px solid var(--line);flex-shrink:0}
.luci-wf-search{width:100%;height:30px!important;font-size:11px!important;padding:4px 9px!important}
.luci-wf-body{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.luci-wf-state{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:24px 18px;text-align:center;color:var(--text-3)}
.luci-wf-state-title{font-size:12px;color:var(--text-2);font-weight:600}
.luci-wf-state-hint{font-size:11px;line-height:1.5;color:var(--text-3);max-width:280px}
.luci-wf-split{flex:1;min-height:0;display:grid;grid-template-columns:minmax(120px,34%) minmax(0,1fr);overflow:hidden}
.luci-wf-tree{min-width:0;min-height:0;overflow:auto;padding:6px 4px;border-right:1px solid var(--line);display:flex;flex-direction:column;gap:1px}
.luci-wf-dir,.luci-wf-file{display:flex;align-items:center;gap:5px;width:100%;min-width:0;border:0;background:none;color:var(--text-2);font:11px/1.4 var(--font-mono);text-align:left;padding:4px 6px;border-radius:7px;cursor:pointer;flex-shrink:0}
.luci-wf-dir:hover,.luci-wf-file:hover{background:var(--accent-soft);color:var(--text)}
.luci-wf-file.on{background:var(--accent-soft);color:var(--text);box-shadow:inset 0 0 0 1px var(--luci-line2)}
.luci-wf-chev{width:10px;color:var(--text-3);font-size:10px;line-height:1;flex-shrink:0;display:inline-block;transition:transform .15s}
.luci-wf-chev.open{transform:rotate(90deg)}
.luci-wf-ico{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;flex-shrink:0;color:var(--text-3)}
.luci-wf-name{min-width:0;flex:1}
.luci-wf-tag{font-size:8.5px;text-transform:uppercase;letter-spacing:.04em;border:1px solid var(--luci-line);border-radius:999px;padding:0 4px;line-height:1.5;color:var(--text-3);flex-shrink:0}
.luci-wf-tag.bin{color:var(--accent)}
.luci-wf-tag.big{color:var(--err)}
.luci-wf-tree-empty,.luci-wf-tree-note{padding:8px;font-size:11px;color:var(--text-3);line-height:1.5}
.luci-wf-preview{min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.luci-wf-preview-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--line);flex-shrink:0}
.luci-wf-preview-info{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}
.luci-wf-preview-name{font-size:11.5px;color:var(--text);font-weight:600}
.luci-wf-preview-meta{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.luci-wf-size{font-size:10px;color:var(--text-3)}
.luci-wf-mention{flex-shrink:0;height:26px!important;padding:0 10px!important;font-size:11px}
.luci-wf-trunc{font-size:10.5px;color:var(--text-3);padding:5px 10px;border-bottom:1px solid var(--line);flex-shrink:0}
.luci-wf-codewrap{flex:1;min-height:0;overflow:auto;position:relative;background:var(--bg-sunken);color:var(--text-2);font:11px/1.5 var(--font-mono)}
.luci-wf-coderow{display:flex;align-items:flex-start;min-width:max-content;min-height:16.5px}
.luci-wf-codewrap.wrap .luci-wf-coderow{min-width:0;width:100%}
.luci-wf-codeln{position:sticky;left:0;z-index:1;flex:0 0 auto;min-width:34px;padding:0 8px 0 4px;text-align:right;color:var(--text-3);background:var(--bg-sunken);border-right:1px solid var(--line);user-select:none;-webkit-user-select:none;font:11px/1.5 var(--font-mono);box-sizing:border-box}
.luci-wf-codetext{flex:1;min-width:0;padding:0 10px;white-space:pre;font:11px/1.5 var(--font-mono);tab-size:2;color:var(--text-2)}
.luci-wf-codewrap.wrap .luci-wf-codetext{white-space:pre-wrap;overflow-wrap:break-word;word-break:break-word}
.luci-wf-preview-empty{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:18px;text-align:center;font-size:11px;color:var(--text-3)}
.luci-wf-preview-empty-title{font-size:11.5px;font-weight:600;color:var(--text-2)}
.luci-wf-preview-empty-hint{font-size:10.5px;line-height:1.5;max-width:240px}
.luci-wf-search-row{display:flex;align-items:center;gap:6px}
.luci-wf-search-row .luci-wf-search{width:auto;flex:1;min-width:0}
.luci-wf-modes{display:flex;gap:2px;flex-shrink:0;border:1px solid var(--luci-line);border-radius:9px;padding:2px;background:var(--bg-sunken)}
.luci-wf-mode-btn{border:0;background:none;color:var(--text-3);font:10.5px/1 var(--font-mono);padding:4px 6px;border-radius:7px;cursor:pointer}
.luci-wf-mode-btn:hover{color:var(--text)}
.luci-wf-mode-btn.on{background:var(--accent-soft);color:var(--text)}
.luci-wf-mode-btn:disabled{opacity:.5;cursor:default}
.luci-wf-results{gap:2px}
.luci-wf-result-file{font-size:10px;color:var(--text-3);padding:6px 6px 2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.luci-wf-result{display:flex;align-items:flex-start;gap:7px;width:100%;min-width:0;border:0;background:none;color:var(--text-2);text-align:left;padding:4px 6px;border-radius:7px;cursor:pointer;flex-shrink:0}
.luci-wf-result:hover,.luci-wf-result.on{background:var(--accent-soft);color:var(--text)}
.luci-wf-line{font-size:10px;color:var(--text-3);min-width:26px;text-align:right;flex-shrink:0;line-height:1.5}
.luci-wf-snippet{font-size:10.5px;line-height:1.45;min-width:0;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.luci-wf-mark{background:var(--accent-soft);color:var(--text);border-radius:3px;padding:0 1px}
.luci-wf-left-state{padding:14px 10px;text-align:center;font-size:11px;color:var(--text-3);line-height:1.5}
.luci-wf-left-state b{display:block;color:var(--text-2);font-weight:600;font-size:11.5px;margin-bottom:3px}
.luci-wf-left-state.error b{color:var(--err)}
.luci-wf-tag.line{color:var(--accent)}
.luci-wf-actions{display:flex;align-items:center;gap:5px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end}
.luci-wf-actions .btn{height:26px!important;padding:0 9px!important;font-size:11px}
.luci-wf-editorwrap{flex:1;min-height:0;display:flex;overflow:hidden;position:relative;background:var(--bg-sunken)}
.luci-wf-gutter{flex:0 0 auto;min-width:34px;padding:10px 8px 10px 4px;border-right:1px solid var(--line);color:var(--text-3);background:var(--bg-sunken);font:11px/1.5 var(--font-mono);text-align:right;white-space:pre;overflow:hidden;user-select:none;-webkit-user-select:none;box-sizing:border-box}
.luci-wf-editorwrap .luci-wf-editor{flex:1;min-width:0;min-height:0;width:auto;padding:10px;border:0;border-radius:0;background:var(--bg-sunken);color:var(--text);font:11px/1.5 var(--font-mono);resize:none;outline:none;white-space:pre;overflow:auto;tab-size:2}
.luci-wf-editorwrap.wrap .luci-wf-editor{white-space:pre-wrap;overflow-wrap:break-word;word-break:break-word}
.luci-wf-editorwrap .luci-wf-editor:focus{box-shadow:inset 0 0 0 1px var(--accent)}
.luci-wf-measure{position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none;box-sizing:content-box;white-space:pre-wrap;overflow-wrap:break-word;word-break:break-word;font:11px/1.5 var(--font-mono);tab-size:2}
.luci-wf-save-err{font-size:10.5px;color:var(--err);padding:5px 10px;border-bottom:1px solid var(--line);flex-shrink:0}
.luci-wf-save-err[hidden]{display:none}
.luci-wf-tag.dirty{color:var(--err);border-color:var(--err)}
.luci-wf-tag.dirty[hidden]{display:none}
.luci-wf-left{min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden;border-right:1px solid var(--line)}
.luci-wf-left .luci-wf-tree{flex:1;min-height:0;border-right:0}
.luci-wf-pinned{flex-shrink:0;max-height:40%;overflow:auto;padding:6px 4px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:3px}
.luci-wf-pinned[hidden]{display:none}
.luci-wf-pinned-head{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:2px 6px;font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--text-3)}
.luci-wf-pinned-count{font-size:10px;color:var(--text-3)}
.luci-wf-pinned-list{display:flex;flex-direction:column;gap:3px}
.luci-wf-pinned-row{display:flex;flex-wrap:wrap;align-items:center;gap:3px;min-width:0}
.luci-wf-pinned-file{flex:1 1 80px;min-width:0;border:0;background:none;color:var(--text-2);font:11px/1.4 var(--font-mono);text-align:left;padding:4px 6px;border-radius:7px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.luci-wf-pinned-file:hover,.luci-wf-pinned-file.on{background:var(--accent-soft);color:var(--text)}
.luci-wf-pinned-actions{display:flex;gap:3px;flex-shrink:0}
.luci-wf-pinned-actions .btn{height:22px!important;padding:0 6px!important;font-size:10px!important}
.luci-wf-pin.on{box-shadow:inset 0 0 0 1px var(--accent);color:var(--text)}
.luci-wf-delete{color:var(--err)!important}
.luci-tpl-head-actions{display:flex;align-items:center;gap:5px}
.luci-tpl-head-actions .btn{height:24px!important;padding:0 7px!important;font-size:10.5px}
.luci-tpl-notice{font-size:11px;color:var(--ok);border:1px solid var(--luci-line);border-radius:9px;padding:6px 8px;background:var(--bg-sunken)}
.luci-tpl-notice.err{color:var(--err);border-color:var(--err)}
.luci-tpl-import-choice{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:7px 8px;border:1px solid var(--luci-line);border-radius:10px;background:var(--bg-sunken);font-size:11px;color:var(--text-2)}
.luci-tpl-import-choice .btn{height:24px!important;padding:0 8px!important;font-size:10.5px}
.luci-wf-findbar{display:flex;flex-direction:column;gap:4px;padding:6px 8px;border-bottom:1px solid var(--line);flex-shrink:0;background:var(--surface)}
.luci-wf-find-row{display:flex;align-items:center;gap:4px;min-width:0}
.luci-wf-find-row .input{flex:1;min-width:0;height:24px!important;padding:2px 6px!important;font-size:10.5px!important}
.luci-wf-find-row .btn{height:22px!important;padding:0 6px!important;font-size:10px!important;flex-shrink:0}
.luci-wf-find-count{font-size:10px;color:var(--text-3);min-width:52px;text-align:right;white-space:nowrap;flex-shrink:0}
.luci-wf-find-count.none{color:var(--err)}
.luci-wf-wrap-btn{border:1px solid var(--luci-line);background:var(--luci-soft);color:var(--text-3);font:9px/1 var(--font-mono);text-transform:uppercase;letter-spacing:.04em;padding:2px 5px;border-radius:999px;cursor:pointer;flex-shrink:0}
.luci-wf-wrap-btn.on{background:var(--accent-soft);color:var(--text);border-color:var(--line-strong)}
.luci-in{animation:luciEnter .62s var(--luci-ease) backwards;animation-delay:calc(var(--lu-i,0)*45ms)}
.luci-scene{animation:luciScene .5s var(--luci-ease)}
.luci-ripple{position:fixed;z-index:9999;pointer-events:none;border-radius:50%;background:radial-gradient(circle,var(--accent-soft),transparent 68%);transform:translate(-50%,-50%) scale(0);animation:luciRipple .6s var(--luci-ease) forwards;mix-blend-mode:screen}
@keyframes luciEnter{from{opacity:0;transform:translateY(10px) scale(.985);filter:blur(6px)}to{opacity:1;transform:none;filter:blur(0)}}
@keyframes luciScene{from{opacity:.35;transform:translateY(6px) scale(.995)}to{opacity:1;transform:none}}
@keyframes luciRipple{to{transform:translate(-50%,-50%) scale(1);opacity:0}}
@keyframes luciFloat{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-3px) rotate(2deg)}}
@keyframes luciPulse{0%,100%{opacity:.55;transform:scale(.85)}50%{opacity:1;transform:scale(1.12)}}
@keyframes luciShimmer{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}
  #luci-aurora{display:none}
  .empty:before{animation:none}
}`;
  const start=()=>{
    if(!document.getElementById('luci-overhaul-style')){
      const s=document.createElement('style');s.id='luci-overhaul-style';s.textContent=css;document.head.appendChild(s);
    }
    const reduce=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const root=document.documentElement;
    let raf=0,lx=innerWidth*.3,ly=innerHeight*.2,tiltEl=null;
    const reset=el=>{if(!el)return;el.style.removeProperty('--lu-tx');el.style.removeProperty('--lu-ty');el.style.removeProperty('--lu-lift')};
    const frame=()=>{raf=0;const w=innerWidth||1,h=innerHeight||1;root.style.setProperty('--mx',(lx/w*100).toFixed(1)+'%');root.style.setProperty('--my',(ly/h*100).toFixed(1)+'%');if(tiltEl&&!reduce){const r=tiltEl.getBoundingClientRect();if(r.width&&r.height){const x=(lx-r.left)/r.width-.5,y=(ly-r.top)/r.height-.5;tiltEl.style.setProperty('--lu-ty',(x*3.2).toFixed(2)+'deg');tiltEl.style.setProperty('--lu-tx',(-y*2.6).toFixed(2)+'deg')}}};
    const schedule=()=>{if(!raf)raf=requestAnimationFrame(frame)};
    document.addEventListener('pointermove',e=>{lx=e.clientX;ly=e.clientY;const el=e.target&&e.target.closest?e.target.closest('.tl-card,.starter,.th-row'):null;if(el!==tiltEl){reset(tiltEl);tiltEl=el}schedule()},{passive:true});
    document.addEventListener('pointerout',e=>{if(tiltEl&&(!e.relatedTarget||!tiltEl.contains(e.relatedTarget))){reset(tiltEl);tiltEl=null}},true);
    document.addEventListener('pointerdown',e=>{
      if(reduce)return;const t=e.target&&e.target.closest?e.target.closest('.btn,.icon-btn,.send,.starter,.th-row,.tab,.seg button,.winctl button'):null;if(!t)return;
      const r=t.getBoundingClientRect(),d=Math.max(r.width,r.height)*1.9,s=document.createElement('span');s.className='luci-ripple';s.style.left=e.clientX+'px';s.style.top=e.clientY+'px';s.style.width=d+'px';s.style.height=d+'px';document.body.appendChild(s);setTimeout(()=>s.remove(),680);
    },{passive:true});
    document.addEventListener('click',e=>{
      if(reduce)return;const t=e.target&&e.target.closest?e.target.closest('.th-row,.seg button,.tab'):null;if(!t)return;
      const target=t.closest('.th-row')?document.querySelector('.center'):document.querySelector('.thread');if(!target)return;
      target.classList.remove('luci-scene');void target.offsetWidth;target.classList.add('luci-scene');setTimeout(()=>target.classList.remove('luci-scene'),540);
    },{passive:true});
    const sel='.tl-node,.msg-user,.msg-agent,.toast,.th-row,.popover,.settings,.starter,.check-row',seen=new WeakSet();
    const enter=list=>{if(reduce)return;let i=0;for(const el of list){if(seen.has(el))continue;seen.add(el);el.classList.add('luci-in');el.style.setProperty('--lu-i',Math.min(i++,8));setTimeout(()=>el.classList.remove('luci-in'),720)}};
    const rootEl=document.getElementById('root')||document.body;
    new MutationObserver(records=>{
      if(reduce)return;const added=[];
      for(const r of records)for(const n of r.addedNodes){if(n.nodeType!==1)continue;if(n.matches&&n.matches(sel))added.push(n);if(n.querySelectorAll)for(const x of n.querySelectorAll(sel))added.push(x)}
      if(added.length)enter(added);
    }).observe(rootEl,{childList:true,subtree:true});
    if(!reduce)enter(Array.from(document.querySelectorAll(sel)));
    if(reduce)return;
    const cv=document.createElement('canvas');cv.id='luci-aurora';cv.setAttribute('aria-hidden','true');document.body.prepend(cv);
    const ctx=cv.getContext('2d'),cache=new Map();
    const rgb=h=>{if(cache.has(h))return cache.get(h);let v=String(h||'').trim().replace('#','');if(v.length===3)v=v.split('').map(c=>c+c).join('');const n=parseInt(v,16),out=Number.isNaN(n)?'164,147,236':`${n>>16&255},${n>>8&255},${n&255}`;cache.set(h,out);return out};
    const rand=(a,b)=>a+Math.random()*(b-a);
    let W=0,H=0,dpr=1,colors=['#a493ec','#5ee7ff','#ff7ad9'];
    const refresh=()=>{const a=getComputedStyle(root).getPropertyValue('--accent').trim();colors[0]=a.startsWith('#')?a:'#a493ec';cv.style.opacity=root.getAttribute('data-theme')==='light'?'.45':'.85'};
    refresh();new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['data-theme','data-accent']});
    const resize=()=>{dpr=Math.min(window.devicePixelRatio||1,1.5);W=innerWidth;H=innerHeight;cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';ctx.setTransform(dpr,0,0,dpr,0,0)};
    resize();addEventListener('resize',resize);
    const pts=Array.from({length:20},()=>({x:rand(0,innerWidth),y:rand(0,innerHeight),vx:rand(-.11,.11),vy:rand(-.09,.09),r:rand(.7,2.1),p:rand(0,6.28)}));
    const blobs=[[.2,.24,.45,0],[.82,.18,.38,1],[.56,.86,.5,2]];
    const draw=t=>{
      if(!W||!H)return;ctx.clearRect(0,0,W,H);const light=root.getAttribute('data-theme')==='light';
      for(const b of blobs){const x=(b[0]+Math.sin(t*.00007+b[3])*.06)*W,y=(b[1]+Math.cos(t*.00009+b[3])*.06)*H,r=b[2]*Math.max(W,H),g=ctx.createRadialGradient(x,y,0,x,y,r),c=rgb(colors[b[3]]);g.addColorStop(0,`rgba(${c},${light?.16:.24})`);g.addColorStop(.55,`rgba(${c},${light?.05:.08})`);g.addColorStop(1,`rgba(${c},0)`);ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,6.283);ctx.fill()}
      ctx.globalCompositeOperation=light?'source-over':'lighter';
      for(const p of pts){p.x+=p.vx;p.y+=p.vy;p.p+=.01;if(p.x<-20)p.x=W+20;if(p.x>W+20)p.x=-20;if(p.y<-20)p.y=H+20;if(p.y>H+20)p.y=-20;const a=(.22+.22*Math.sin(p.p))*(light?.55:1),c=rgb(colors[0]);ctx.fillStyle=`rgba(${c},${a})`;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,6.283);ctx.fill()}
      for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){const a=pts[i],b=pts[j],dx=a.x-b.x,dy=a.y-b.y,d=dx*dx+dy*dy;if(d<14400){const al=(1-d/14400)*.13*(light?.5:1);ctx.strokeStyle=`rgba(${rgb(colors[1])},${al})`;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}}
      ctx.globalCompositeOperation='source-over';
    };
    const loop=t=>{if(!document.hidden)draw(t);requestAnimationFrame(loop)};requestAnimationFrame(loop);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
