'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ext=path.join(__dirname,'../extension');
const engine=require('../extension/engine.js');
const fen=engine.STANDARD;
function harness(){
 const timers=[];
 let onMessage;
 const browser={
  runtime:{getURL:x=>x,onMessage:{addListener:f=>onMessage=f}},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async()=>({id:12,url:'https://chess.example/play',discarded:false}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}}
 };
 const context=vm.createContext({browser,console,URL,Math,Date,Worker:class{},
  setInterval:()=>0,
  setTimeout:(fn,ms)=>{const item={fn,ms};timers.push(item);return item;},clearTimeout:()=>{}});
 vm.runInContext(fs.readFileSync(path.join(ext,'move-check.js'),'utf8')+'\n'+fs.readFileSync(path.join(ext,'background.js'),'utf8'),context);
 return {run:code=>vm.runInContext(code,context),browser,timers,onMessage};
}
test('0 ms means immediate one-ply legal response with no 150-ms forced search',()=>{
 const start=Date.now();const x=engine.analyze(fen,22,0);
 const moves=new Set(engine.legal(engine.fenRead(fen)).map(engine.uci));
 assert(moves.has(x.move));assert.equal(x.fastResponse,true);assert.equal(x.depth,1);
 assert.equal(x.nodes,20);assert(Date.now()-start<1000);
});
test('nonzero budget still targets high-depth analysis, independent of played strength',()=>{
 const a=engine.analyze(fen,22,200,false,1);
 const b=engine.analyze(fen,22,200,false,20);
 assert.equal(a.requestedDepth,22);assert.equal(b.requestedDepth,22);
 assert.equal(a.fastResponse,undefined);assert.equal(b.fastResponse,undefined);
});
test('settings permit real zero analysis time',()=>{
 const h=harness();assert.equal(h.run('normalizeSettings({think:0,delayFrom:0,delayTo:0}).think'),0);
 const html=fs.readFileSync(path.join(ext,'popup.html'),'utf8');
 assert.match(html,/id="think"[^>]+min="0"/);
 assert.match(html,/id="latencyStats"/);
});
test('board notification requests a near-immediate scan of the tracked tab',async()=>{
 const h=harness();h.run('state.tabId=12;');
 const result=await h.onMessage({type:'BOARD_CHANGED'},{tab:{id:12}});
 assert.equal(result.ok,true);
 assert(h.timers.some(t=>t.ms===25));
 const blocked=await h.onMessage({type:'BOARD_CHANGED'},{tab:{id:13}});
 assert.equal(blocked.ok,false);
});
test('when a poll is busy, notifications are queued instead of lost',async()=>{
 const h=harness();h.run('state.tabId=12;pollBusy=true;');
 await h.onMessage({type:'BOARD_CHANGED'},{tab:{id:12}});
 assert(h.timers.some(t=>t.ms===25));
 await h.run('poll()');
 assert.equal(h.run('urgentScanRequested'),true);
});
test('persistent native messenger reuses the Firefox port',async()=>{
 const h=harness();let connections=0,posts=[],reply;
 h.browser.runtime.connectNative=()=>{
  connections++;
  const port={postMessage:message=>{posts.push(message);queueMicrotask(()=>reply({...message,ok:true,move:'e2e4'}));},
   onMessage:{addListener(fn){reply=fn}},onDisconnect:{addListener(){}}};
  return port;
 };
 const r1=await h.run("nativeAnalysis({action:'analyze',fen:'first'})");
 const r2=await h.run("nativeAnalysis({action:'analyze',fen:'second'})");
 assert.equal(connections,1);assert.equal(posts.length,2);assert.equal(r1.move,'e2e4');assert.equal(r2.move,'e2e4');
 assert.notEqual(posts[0].id,posts[1].id);
});
test('content watcher uses MutationObserver and is included as an isolated script',()=>{
 const text=fs.readFileSync(path.join(ext,'board-watch.js'),'utf8');
 const mf=JSON.parse(fs.readFileSync(path.join(ext,'manifest.json')));
 assert.match(text,/MutationObserver/);
 assert(mf.content_scripts.some(s=>s.js.includes('board-watch.js')&&s.run_at==='document_idle'));
});
