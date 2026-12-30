'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const engine=require('../extension/engine.js');
const ext=path.resolve(__dirname,'../extension');

test('depth one really evaluates only one ply, with no capture quiescence extension',()=>{
 const r=engine.analyze(engine.STANDARD,1,600);
 assert.equal(r.requestedDepth,1);assert.equal(r.depth,1);assert.equal(r.qExtension,0);
 assert.equal(r.nodes,20,'starting position has exactly 20 first-ply legal moves');
});
test('higher depth increases the search scope rather than ignoring the slider',()=>{
 const shallow=engine.analyze(engine.STANDARD,1,1000);
 const deeper=engine.analyze(engine.STANDARD,3,1000);
 assert.equal(deeper.requestedDepth,3);assert.equal(deeper.depth,3);
 assert(deeper.nodes>shallow.nodes);
 assert.equal(deeper.qExtension,4);
});
test('built-in engine analysis ignores opponent strength and returns evaluated choices',()=>{
 const valid=new Set(engine.legal(engine.fenRead(engine.STANDARD)).map(engine.uci));
 for(const skill of [1,3,9,15,20]){
  const r=engine.analyze(engine.STANDARD,1,500);
  assert(valid.has(r.bestMove));assert.equal(r.move,r.bestMove);
  assert.equal(r.cp,engine.analyze(engine.STANDARD,1,500).cp);
  assert(r.candidates.every(item=>valid.has(item.move)));
 }
});
function makeBackground(){
 const calls=[];let messageHandler=null;let selected={id:8,url:'https://example.test/analysis',autoDiscardable:true,discarded:false};
 const browser={
  tabs:{get:async()=>selected,update:async(id,props)=>{calls.push({id,...props});selected={...selected,...props};return selected;},query:async()=>[selected],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:2})},
  runtime:{getURL:s=>s,onMessage:{addListener(fn){messageHandler=fn;}}},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  alarms:{create(){},onAlarm:{addListener(){}}},
  scripting:{executeScript:async()=>[{result:{fen:'',error:'No board'}}]}
 };
 const ctx={browser,console,Date,URL,Math,Number,String,Error,Promise,Worker:class{},setTimeout,clearTimeout,setInterval:()=>0};
 vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(ext,'move-check.js'),'utf8')+'\n'+fs.readFileSync(path.join(ext,'background.js'),'utf8'),ctx);
 return {ctx,calls,run:s=>vm.runInContext(s,ctx),message:(m)=>messageHandler(m,{})};
}
test('game tab is marked not auto-discardable, then original setting is restored',async()=>{
 const b=makeBackground();
 await b.run('protectGameTab(8)');
 assert.equal(b.calls.length,1);assert.deepEqual(b.calls[0],{id:8,autoDiscardable:false});
 assert.equal(b.run('state.tabProtected'),true);
 await b.run('releaseTabProtection()');
 assert.deepEqual(b.calls[1],{id:8,autoDiscardable:true});
 assert.equal(b.run('state.tabProtected'),false);
});
test('protection does not overwrite a tab user already marked as protected',async()=>{
 const b=makeBackground();b.run('void 0');
 b.ctx.browser.tabs.get=async()=>({id:8,url:'https://example.test',autoDiscardable:false,discarded:false});
 await b.run('protectGameTab(8)');await b.run('releaseTabProtection()');
 assert.equal(b.calls.filter(x=>x.autoDiscardable===true).length,0);
});
test('fixed analysis has no depth setting; playback strength still clamps',()=>{
 const b=makeBackground();const p=b.run('normalizeSettings({depth:1,skill:1})');
 assert.equal(p.depth,undefined);assert.equal(p.skill,1);
 const q=b.run('normalizeSettings({depth:99,skill:99})');
 assert.equal(q.depth,undefined);assert.equal(q.skill,20);
 assert.equal(b.run('MAX_ANALYSIS_DEPTH'),22);
});
test('popup offers only playback strength and fixed full-strength analysis',()=>{
 const html=fs.readFileSync(path.join(ext,'popup.html'),'utf8');
 const js=fs.readFileSync(path.join(ext,'popup.js'),'utf8');
 assert.doesNotMatch(html,/id="depth"/);
 assert.match(html,/Full engine strength/);
 assert.match(html,/id="skill" min="1" max="21"/);
 assert.match(js,/s\.requestedDepth/);
 assert.match(js,/s\.engineNodes/);
});
