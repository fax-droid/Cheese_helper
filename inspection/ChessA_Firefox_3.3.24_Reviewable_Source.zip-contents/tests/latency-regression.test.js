'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const ext=path.join(__dirname,'..','extension');
const fen1='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const fen2='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
function harness(){
 let getCalls=0, injectionCalls=0, timerNum=0;
 const timers=new Map(),cleared=[];
 const tab={id:12,url:'https://chess.example/round/1',discarded:false,autoDiscardable:false,hidden:false};
 const browser={
  runtime:{onMessage:{addListener(){}},getURL:v=>v},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  windows:{getLastFocused:async()=>({id:1})},
  tabs:{get:async()=>{getCalls++;return tab;},query:async()=>[tab],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  scripting:{executeScript:async()=>{injectionCalls++;return [{result:{fen:fen2,placement:fen2.split(' ')[0],orientation:'white',bridge:'DOM Chessground',source:'test',postGameResult:'',postGameKey:'/round/1'}}];}},
  alarms:{create(){},onAlarm:{addListener(){}}}
 };
 let now=1000,workers=[];
 class FakeDate extends Date{static now(){return now;}}
 class FakeWorker{constructor(url){this.url=url;this.messages=[];this.terminated=false;workers.push(this);}postMessage(m){this.messages.push(m);}terminate(){this.terminated=true;}}
 const ctx=vm.createContext({browser,console,Math,URL,Date:FakeDate,Worker:FakeWorker,
  setTimeout:(fn,ms)=>{const id=++timerNum;timers.set(id,{fn,ms});return id;},
  clearTimeout:id=>{cleared.push(id);timers.delete(id);},setInterval:()=>0});
 for(const p of ['move-check.js','clock-rules.js','postgame.js','background.js'])vm.runInContext(fs.readFileSync(path.join(ext,p),'utf8'),ctx);
 return {run:s=>vm.runInContext(s,ctx),browser,tab,timers,cleared,workers,
  setNow:n=>{now=n;},getCalls:()=>getCalls,injectionCalls:()=>injectionCalls};
}
test('frequent notifications cannot postpone an already earlier scheduled scan',()=>{
 const h=harness();
 h.run('requestFastPoll(25)');
 assert.equal(h.timers.size,1);
 h.run('requestFastPoll(40);requestFastPoll(60);requestFastPoll(100)');
 assert.equal(h.timers.size,1);
 assert.equal(h.cleared.length,0);
 assert.equal([...h.timers.values()][0].ms,25);
 h.run('requestFastPoll(5)');
 assert.equal(h.cleared.length,1);
 assert.equal([...h.timers.values()][0].ms,5);
});
test('known tab avoids redundant tabs.get during board snapshot',async()=>{
 const h=harness();
 const snap=await h.run("snapshot(12,{id:12,url:'https://chess.example/round/1',discarded:false})");
 assert.equal(snap.fen,fen2);
 assert.equal(h.getCalls(),0);
 assert.equal(h.injectionCalls(),1);
 await h.run('snapshot(12)');
 assert.equal(h.getCalls(),1);
});
test('finished-game check reuses the board scan instead of injecting another page script',async()=>{
 const h=harness();
 h.run('prefs.wpOnWin=true;');
 assert.equal(await h.run("checkPostGame(12,'https://chess.example',{result:'',gameKey:'/round/1'})"),false);
 assert.equal(h.injectionCalls(),0);
});
test('idle built-in worker is reused on the next position',async()=>{
 const h=harness();
 await Promise.resolve();await Promise.resolve();
 h.run(`state.tabId=12;state.tabUrl='https://chess.example/round/1';prefs.enabled=true;prefs.engineType='built-in';
   prefs.side='black';lastFen=${JSON.stringify(fen1)};observedFen=${JSON.stringify(fen2)};observedCount=2;observedAt=900;
   worker=new Worker('existing-worker');state.thinking=false;lastCompleted=${JSON.stringify(fen1)};`);
 assert.equal(h.workers.length,1);
 await h.run('poll()');
 assert.equal(h.workers.length,1,'idle worker must not be recreated');
 assert.equal(h.workers[0].terminated,false);
 assert.equal(h.workers[0].messages.length,1);
 assert.equal(h.workers[0].messages[0].fen,fen2);
 assert.equal(h.injectionCalls(),1,'postgame checks should not add a separate injection');
});
test('in-progress built-in worker is canceled on changed position',async()=>{
 const h=harness();await Promise.resolve();await Promise.resolve();
 h.run(`state.tabId=12;state.tabUrl='https://chess.example/round/1';prefs.enabled=true;prefs.engineType='built-in';
   prefs.side='black';lastFen=${JSON.stringify(fen1)};observedFen=${JSON.stringify(fen2)};observedCount=2;observedAt=900;
   worker=new Worker('existing-worker');state.thinking=true;`);
 await h.run('poll()');
 assert.equal(h.workers[0].terminated,true);
 assert.equal(h.workers.length,2);
 assert.equal(h.workers[1].messages[0].fen,fen2);
});
test('board watcher coalesces animations without resetting pending timer',()=>{
 const script=fs.readFileSync(path.join(ext,'board-watch.js'),'utf8');
 const observers=[],timers=[];
 const board={closest:()=>null};
 const doc={addEventListener(){},querySelectorAll:q=>q==='cg-board'?[board]:[],documentElement:{}};
 const window={addEventListener(){}};
 const browser={runtime:{sendMessage:async()=>({})}};
 class MutationObserver{constructor(cb){this.cb=cb;observers.push(this);}observe(){}}
 let lastTime=1000;
 class Clock extends Date{static now(){return lastTime;}}
 const ctx={window,document:doc,browser,MutationObserver,Date:Clock,
   setTimeout:(fn,delay)=>{timers.push({fn,delay});return timers.length;},clearTimeout:()=>{throw Error('timer should not restart on every animation')}};
 vm.runInNewContext(script,ctx);
 assert.equal(timers.length,1);
 for(let n=0;n<100;n++)observers[0].cb([{type:'childList'}]);
 assert.equal(timers.length,1,'100 animation frames should not postpone first notification');
 lastTime+=20;timers[0].fn();
 observers[0].cb([{type:'childList'}]);
 assert.equal(timers.length,2,'a later animation can schedule a follow-up scan');
});

test('Patricia unrestricted evaluator requests only one PV while retaining native skill 21',()=>{
 const source=fs.readFileSync(path.join(ext,'background.js'),'utf8');
 const body=source.slice(source.indexOf('function newPatriciaSession(){'),source.indexOf('function newPatriciaMoveSession('));
 assert.match(body,/skill:21,multiPV:1/);
 assert.doesNotMatch(body,/skill:21,multiPV:5/);
});
