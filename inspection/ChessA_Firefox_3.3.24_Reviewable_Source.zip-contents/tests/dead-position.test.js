'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ext=path.join(__dirname,'../extension');
const E=require('../extension/engine.js');
const C=require('../extension/move-check.js');
const KINGS='4k3/8/8/8/8/8/8/4K3 w - - 0 1';
const caseTable=[
 [KINGS,true,'bare kings'],
 ['4k3/8/8/8/8/8/8/1B2K3 w - - 0 1',true,'single bishop'],
 ['4k3/8/8/8/8/8/8/1N2K3 w - - 0 1',true,'single knight'],
 ['2b1k3/8/8/8/8/8/8/1B2K3 w - - 0 1',true,'same-color bishops'],
 ['4kb2/8/8/8/8/8/8/1B2K3 w - - 0 1',false,'opposite-color bishops'],
 ['4k3/8/8/8/8/8/8/1BN1K3 w - - 0 1',false,'bishop plus knight'],
 ['4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1',false,'two knights'],
 ['4k3/8/8/8/8/8/8/1P2K3 w - - 0 1',false,'pawn still present'],
 ['4k2n/8/8/8/8/8/8/1N2K3 w - - 0 1',false,'knights on both sides'],
 ['4k3/8/8/8/8/8/8/1R2K3 w - - 0 1',false,'rook'],
 ['4k3/8/8/8/8/8/8/1Q2K3 w - - 0 1',false,'queen']
];
for(const [fen,expected,label] of caseTable){
 test('dead position — '+label,()=>{
  assert.equal(C.deadPosition(C.fenRead(fen)),expected,'move validator');
  assert.equal(E.deadPosition(E.fenRead(fen)),expected,'built-in engine');
  if(expected){assert.equal(E.analyze(fen,4,0).move,null,'no move from engine');}
 });
}
function load(){
 let handler,seenArgs,workerMessages=[];
 const browser={
  runtime:{onMessage:{addListener(fn){handler=fn;}},getURL:p=>p,sendNativeMessage:async()=>({ok:true}),connectNative:null},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async id=>({id,url:'https://game.example/round/A',discarded:false,autoDiscardable:false}),query:async()=>[],update:async()=>{},onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}},
  scripting:{executeScript:async req=>{seenArgs=req.args;return [{result:{fen:KINGS,placement:KINGS.split(' ')[0],confidence:'exact',gameFinished:false,postGameResult:'',orientation:'white',variant:'standard',postGameKey:'/round/A'}}]}}
 };
 class Worker{postMessage(m){workerMessages.push(m);}terminate(){}}
 const ctx=vm.createContext({browser,console,Date,URL,Math,Number,String,Error,Promise,Worker,setTimeout,clearTimeout,setInterval:()=>0});
 for(const f of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(ext,f),'utf8'),ctx,{filename:f});
 return {browser,ctx,run:s=>vm.runInContext(s,ctx),get handler(){return handler;},get seenArgs(){return seenArgs;},workerMessages};
}
test('snapshot reads game result even without chat/new game/clock options',async()=>{
 const h=load();await h.run('snapshot(3)');assert.equal(h.seenArgs[1],true);
});
test('poll stops at dead material and clears stale suggestion without launching a worker',async()=>{
 const h=load();h.run(`state.tabId=1;state.tabUrl='https://game.example/round/A';
  prefs.engineType='built-in';state.suggestion='e1e2';
  autoSelectTab=async()=>true;observedFen=${JSON.stringify(KINGS)};observedCount=2;observedAt=Date.now()-100;`);
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),true);
 assert.equal(h.run('state.suggestion'),'');
 assert.match(h.run('state.live'),/insufficient|dead|mate/i);
 assert.equal(h.workerMessages.length,0);
});
test('poll stops on displayed draw even when post-game options are disabled',async()=>{
 const h=load();h.run(`state.tabId=1;state.tabUrl='https://game.example/round/A';
  prefs.engineType='built-in';autoSelectTab=async()=>true;
  snapshot=async()=>({fen:'4k3/8/8/8/8/8/8/R3K3 w - - 0 1',placement:'4k3/8/8/8/8/8/8/R3K3',confidence:'exact',gameFinished:true,postGameResult:'draw',orientation:'white',variant:'standard',postGameKey:'/round/A'});
  observedFen='4k3/8/8/8/8/8/8/R3K3 w - - 0 1';observedCount=2;observedAt=Date.now()-100;`);
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),true);
 assert.equal(h.workerMessages.length,0);
});

test('terminal handler cancels queued move and invalidates older worker output',()=>{
 const h=load();
 h.run(`state.tabId=1;state.fen=${JSON.stringify(KINGS)};state.suggestion='e1e2';seq=21;
  state.thinking=true;queued=true;waitingTimer=setTimeout(()=>{throw Error('stale move fired')},100000);
  stopForTerminal(${JSON.stringify(KINGS)},'Draw — insufficient mating material.');`);
 assert.equal(h.run('waitingTimer'),null);
 assert.equal(h.run('state.thinking'),false);
 assert.equal(h.run('queued'),false);
 assert.equal(h.run('seq'),22);
 assert.equal(h.run('state.suggestion'),'');
 assert.equal(h.run('state.clockRapid'),false);
 h.run("receiveEngineResult({id:21,move:'e1e2',cp:13})");
 assert.equal(h.run('state.suggestion'),'');
});
test('manual move is rejected for a dead position before any input is injected',async()=>{
 const h=load();h.run('state.tabId=1;state.fen='+JSON.stringify(KINGS));
 const result=await h.run("commit(1,state.fen,'e1e2',false)");
 assert.equal(result.ok,false);
 assert.match(result.error,/finished|material/i);
 assert.equal(h.workerMessages.length,0);
});
test('a changed live game resumes analysis after a terminated board',async()=>{
 const h=load();
 const starting=E.STANDARD;
 h.run(`state.tabId=1;state.tabUrl='https://game.example/round/A';prefs.engineType='built-in';autoSelectTab=async()=>true;
  observedFen=${JSON.stringify(KINGS)};observedCount=2;observedAt=Date.now()-100;`);
 await h.run('poll()');assert.equal(h.run('state.gameFinished'),true);
 h.run(`snapshot=async()=>({fen:${JSON.stringify(starting)},placement:${JSON.stringify(starting.split(' ')[0])},confidence:'exact',gameFinished:false,postGameResult:'',orientation:'white',variant:'standard',postGameKey:'/round/B'});
  observedFen=${JSON.stringify(starting)};observedCount=2;observedAt=Date.now()-100;`);
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),false);
 assert.equal(h.workerMessages.length,1);
});
test('displayed result cannot restart the same finished position when badge disappears',async()=>{
 const h=load();
 const playable='4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
 h.run(`state.tabId=1;state.tabUrl='https://game.example/round/A';prefs.engineType='built-in';autoSelectTab=async()=>true;
 snapshot=async()=>({fen:${JSON.stringify(playable)},placement:${JSON.stringify(playable.split(' ')[0])},confidence:'exact',gameFinished:true,postGameResult:'draw',orientation:'white',variant:'standard',postGameKey:'/round/A'});
 observedFen=${JSON.stringify(playable)};observedCount=2;observedAt=Date.now()-100;`);
 await h.run('poll()');assert.equal(h.run('state.gameFinished'),true);
 h.run('snapshot=async()=>({fen:'+JSON.stringify(playable)+',placement:'+JSON.stringify(playable.split(' ')[0])+',confidence:"exact",gameFinished:false,postGameResult:"",orientation:"white",variant:"standard",postGameKey:"/round/A"})');
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),true);
 assert.equal(h.workerMessages.length,0);
});
