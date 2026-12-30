'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ext=path.join(__dirname,'..','extension');

function harness(initialStorage={}){
 let handler=null;
 let stored=JSON.parse(JSON.stringify(initialStorage));
 let nextActionResult={ok:true,mode:'new-game',label:'New game'};
 const browser={
  runtime:{onMessage:{addListener(fn){handler=fn;}},getURL:p=>p,sendNativeMessage:async()=>({ok:true}),connectNative:null},
  storage:{local:{get:async keys=>{const out={};for(const k of keys||[])if(Object.hasOwn(stored,k))out[k]=stored[k];return out;},set:async obj=>{stored={...stored,...JSON.parse(JSON.stringify(obj))};}}},
  tabs:{get:async id=>({id,url:'https://game.example/round/A',discarded:false,autoDiscardable:false}),query:async()=>[],update:async()=>{},onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}},
  scripting:{executeScript:async()=>[{result:{...nextActionResult}}]}
 };
 const ctx=vm.createContext({browser,console,Date,URL,Math,Number,String,Error,Promise,Worker:class{terminate(){}postMessage(){}},setTimeout,clearTimeout,setInterval:()=>0});
 for(const f of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(ext,f),'utf8'),ctx,{filename:f});
 const run=code=>vm.runInContext(code,ctx);
 const prefs=()=>JSON.parse(run('JSON.stringify(prefs)'));
 const state=()=>JSON.parse(run('JSON.stringify(state)'));
 async function update(patch,changedKeys=Object.keys(patch)){
  const p={...prefs(),...patch};
  return handler({type:'UPDATE',prefs:p,changedKeys,tabId:null},{});
 }
 async function finish(gameKey,result='white'){
  const tabId=7,origin='https://game.example',fingerprint=`${tabId}|${origin}|${gameKey}|${result}`;
  run(`state.tabId=${tabId};activeGameKey=${JSON.stringify(`${tabId}|${origin}|${gameKey}`)};endCandidate=${JSON.stringify(fingerprint)};endSeenAt=Date.now()-1000;endHandled='';postGameBusy=false;`);
  return run(`checkPostGame(${tabId},${JSON.stringify(origin)},{result:${JSON.stringify(result)},gameKey:${JSON.stringify(gameKey)}})`);
 }
 return {run,update,finish,prefs,state,get stored(){return stored;},setActionResult:r=>{nextActionResult=r;}};
}

test('limiter disabled from the start leaves Auto New Game unlimited and keeps no quota state',async()=>{
 const h=harness();
 await h.update({autoNewGame:true,autoNewGameLimitEnabled:false,autoNewGameLimit:2},['autoNewGame','autoNewGameLimitEnabled','autoNewGameLimit']);
 for(let i=1;i<=5;i++)await h.finish('/round/off-'+i);
 assert.equal(h.prefs().autoNewGame,true);
 assert.equal(h.state().autoNewGameLimitReached,false);
 assert.equal(h.state().autoNewGameCount,0);
 assert.equal(h.stored.autoNewGameCount,0);
});

test('disabling limiter after partial use clears quota without disabling Auto New Game',async()=>{
 const h=harness();
 await h.update({autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:3},['autoNewGame','autoNewGameLimitEnabled','autoNewGameLimit']);
 await h.finish('/round/partial-1');
 assert.equal(h.state().autoNewGameCount,1);
 await h.update({autoNewGameLimitEnabled:false},['autoNewGameLimitEnabled']);
 assert.equal(h.prefs().autoNewGame,true);
 assert.equal(h.state().autoNewGameCount,0);
 for(let i=2;i<=6;i++)await h.finish('/round/partial-'+i);
 assert.equal(h.prefs().autoNewGame,true);
 assert.equal(h.state().autoNewGameCount,0);
});

test('reaching cap disables Auto New Game; disabling limiter alone is not an explicit reactivation',async()=>{
 const h=harness();
 await h.update({autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:2},['autoNewGame','autoNewGameLimitEnabled','autoNewGameLimit']);
 await h.finish('/round/cap-1');
 await h.finish('/round/cap-2');
 assert.equal(h.prefs().autoNewGame,false);
 assert.equal(h.state().autoNewGameLimitReached,true);
 assert.equal(h.state().autoNewGameCount,2);
 assert.match(h.state().postGame,/disabled at its limit/i);
 await h.update({autoNewGameLimitEnabled:false},['autoNewGameLimitEnabled']);
 assert.equal(h.prefs().autoNewGame,false);
 assert.equal(h.state().autoNewGameLimitReached,false);
 assert.equal(h.state().autoNewGameCount,0);
 await h.update({autoNewGame:true},['autoNewGame']);
 assert.equal(h.prefs().autoNewGame,true);
 for(let i=1;i<=4;i++)await h.finish('/round/postcap-'+i);
 assert.equal(h.prefs().autoNewGame,true);
 assert.equal(h.state().autoNewGameCount,0);
});

test('enabling limiter starts a fresh quota',async()=>{
 const h=harness();
 await h.update({autoNewGame:true,autoNewGameLimitEnabled:false,autoNewGameLimit:2},['autoNewGame','autoNewGameLimitEnabled','autoNewGameLimit']);
 for(let i=1;i<=4;i++)await h.finish('/round/pre-'+i);
 await h.update({autoNewGameLimitEnabled:true},['autoNewGameLimitEnabled']);
 assert.equal(h.state().autoNewGameCount,0);
 await h.finish('/round/limited-1');
 assert.equal(h.prefs().autoNewGame,true);
 await h.finish('/round/limited-2');
 assert.equal(h.prefs().autoNewGame,false);
});

test('failed continuation does not consume quota',async()=>{
 const h=harness();
 await h.update({autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:2},['autoNewGame','autoNewGameLimitEnabled','autoNewGameLimit']);
 h.setActionResult({ok:false,error:'button missing'});
 await h.finish('/round/fail');
 assert.equal(h.state().autoNewGameCount,0);
 assert.equal(h.prefs().autoNewGame,true);
});

test('reload ignores and clears old stored quota when limiter is disabled',async()=>{
 const h=harness({prefs:{enabled:true,autoNewGame:true,autoNewGameLimitEnabled:false,autoNewGameLimit:2},autoNewGameCount:9});
 await h.run('load()');
 assert.equal(h.prefs().autoNewGame,true);
 assert.equal(h.state().autoNewGameLimitReached,false);
 assert.equal(h.state().autoNewGameCount,0);
 assert.equal(h.stored.autoNewGameCount,0);
});

test('reload at cap disables Auto New Game only when limiter is enabled',async()=>{
 const h=harness({prefs:{enabled:true,autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:2},autoNewGameCount:2});
 await h.run('load()');
 assert.equal(h.prefs().autoNewGame,false);
 assert.equal(h.state().autoNewGameLimitReached,true);
});

test('invalid zero continuation limit clamps to one, not the default five',()=>{
 const h=harness();
 assert.equal(h.run('normalizeSettings({autoNewGameLimit:0}).autoNewGameLimit'),1);
 assert.equal(h.run('normalizeSettings({autoNewGameLimit:-5}).autoNewGameLimit'),1);
 assert.equal(h.run('normalizeSettings({autoNewGameLimit:1000}).autoNewGameLimit'),999);
});
