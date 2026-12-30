'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ext=path.join(__dirname,'..','extension');
function load(){
 let handler;
 const browser={
  runtime:{onMessage:{addListener(fn){handler=fn;}},getURL:p=>p,sendNativeMessage:async()=>({ok:true}),connectNative:null},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async id=>({id,url:'https://game.example/'+id,discarded:false,autoDiscardable:false}),query:async()=>[],update:async()=>{},onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}},
  scripting:{executeScript:async()=>[{result:{ok:true,mode:'new-game',label:'New game'}}]}
 };
 const ctx=vm.createContext({browser,console,Date,URL,Math,Number,String,Error,Promise,Worker:class{terminate(){}postMessage(){}},setTimeout,clearTimeout,setInterval:()=>0});
 for(const f of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(ext,f),'utf8'),ctx,{filename:f});
 return {browser,run:s=>vm.runInContext(s,ctx),get handler(){return handler;}};
}

test('older autoSelectTab scan cannot reclaim a newer tracked game tab',async()=>{
 const h=load();
 let resolveOld;
 const oldPromise=new Promise(r=>{resolveOld=r;});
 h.browser.tabs.get=async id=>id===8?oldPromise:{id,url:'https://game.example/'+id,discarded:false,autoDiscardable:false};
 h.run('state.tabId=8');
 const pending=h.run('autoSelectTab()');
 h.run('state.tabId=15');
 resolveOld({id:8,url:'https://game.example/8',discarded:false,autoDiscardable:false});
 assert.equal(await pending,true);
 assert.equal(h.run('state.tabId'),15);
 assert.match(h.run('state.tabUrl'),/\/15$/);
});

test('stale tab scan aborts if tracking changes again during recovery lookup',async()=>{
 const h=load();
 let resolve8,resolve15,signal15;
 const p8=new Promise(r=>{resolve8=r;}),p15=new Promise(r=>{resolve15=r;});
 const requested15=new Promise(r=>{signal15=r;});
 h.browser.tabs.get=async id=>{
  if(id===8)return p8;
  if(id===15){signal15();return p15;}
  return {id,url:'https://game.example/'+id,discarded:false,autoDiscardable:false};
 };
 h.run('state.tabId=8');
 const pending=h.run('autoSelectTab()');
 h.run('state.tabId=15');
 resolve8({id:8,url:'https://game.example/8',discarded:false,autoDiscardable:false});
 await requested15;
 h.run('state.tabId=21');
 resolve15({id:15,url:'https://game.example/15',discarded:false,autoDiscardable:false});
 assert.equal(await pending,false);
 assert.equal(h.run('state.tabId'),21);
});

test('limit-reached diagnostic survives completion of its post-game batch',async()=>{
 const h=load();
 h.run("prefs.autoNewGame=true;prefs.autoNewGameLimitEnabled=true;prefs.autoNewGameLimit=1;state.tabId=7;activeGameKey='7|https://game.example|/round/A';endCandidate='7|https://game.example|/round/A|white';endSeenAt=Date.now()-1000;");
 await h.run("checkPostGame(7,'https://game.example',{result:'white',gameKey:'/round/A'})");
 assert.match(h.run('state.postGame'),/disabled at its limit/i);
});

test('popup accepts normalized settings response without overwriting newer pending edits',()=>{
 const popup=fs.readFileSync(path.join(ext,'popup.js'),'utf8');
 assert.match(popup,/if\(!changed\)displaySettings\(res\.prefs\);displayState\(res\.state\)/);
});
