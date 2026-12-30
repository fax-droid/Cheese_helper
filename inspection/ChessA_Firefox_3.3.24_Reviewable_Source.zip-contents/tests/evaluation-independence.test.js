'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../extension');
const W='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const B='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
function harness(){
 let handler;let workerCalls=[];
 class WorkerMock{constructor(){workerCalls.push(this);}postMessage(m){this.message=m;}terminate(){this.terminated=true;}}
 const browser={
  runtime:{getURL:k=>k,onMessage:{addListener:f=>handler=f}},
  tabs:{get:async id=>({id,url:'https://example.test/game',discarded:false,autoDiscardable:false}),query:async()=>[{id:8,url:'https://example.test/game'}],update:async()=>{},onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:3})},
  scripting:{executeScript:async()=>[{result:{result:'',reason:'No result'}}]},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  alarms:{create(){},onAlarm:{addListener(){}}}
 };
 const ctx=vm.createContext({browser,Date,URL,console,Math,setTimeout:()=>42,clearTimeout:()=>{},setInterval:()=>0,Worker:WorkerMock});
 vm.runInContext(fs.readFileSync(path.join(root,'move-check.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'clock-rules.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'background.js'),'utf8'),ctx);
 return {run:js=>vm.runInContext(js,ctx),handler,workerCalls};
}
test('full-strength evaluation score stays constant across all played-move strengths',()=>{
 const h=harness();
 h.run(`prefs.side='white';prefs.automove=false;state.fen=${JSON.stringify(W)};lastFen=state.fen;seq=17;`);
 h.run(`receiveEngineResult({id:17,move:'e2e4',bestMove:'e2e4',cp:142,nodes:4321,depth:8,candidates:[{move:'e2e4',score:142},{move:'d2d4',score:98},{move:'g1f3',score:30}]})`);
 for(const level of [1,2,6,10,15,20]){
  h.run(`prefs.skill=${level};updatePlayedMove()`);
  assert.equal(h.run('state.cp'),142);
  assert.equal(h.run('state.depth'),8);
  assert.equal(h.run('state.engineNodes'),4321);
  assert.equal(h.run('state.evalFen'),W);
  assert.equal(h.run('state.bestMove'),'e2e4');
 }
});
test('evaluation runs for the non-engine side but cannot play its moves',()=>{
 const h=harness();
 h.run(`prefs.side='black';prefs.automove=true;state.fen=${JSON.stringify(W)};lastFen=state.fen;seq=21;`);
 h.run(`receiveEngineResult({id:21,move:'e2e4',bestMove:'e2e4',cp:60,depth:4,nodes:670,candidates:[{move:'e2e4',score:60}]})`);
 assert.equal(h.run('state.cp'),60);
 assert.equal(h.run('state.evalFen'),W);
 assert.equal(h.run('state.suggestion'),'');
 assert.match(h.run('state.live'),/Full-strength evaluation ready/);
 assert.equal(h.run('waitingTimer'),null);
});
test('poll starts a new engine evaluation even if the human side is to move',async()=>{
 const h=harness();
 h.run(`prefs.side='black';prefs.automove=false;state.tabId=8;observedFen=${JSON.stringify(W)};observedCount=3;observedAt=Date.now()-800;`);
 h.run(`snapshot=async()=>({fen:${JSON.stringify(W)},orientation:'white',source:'test',bridge:'DOM',hidden:false})`);
 await h.run('poll()');
 assert.equal(h.workerCalls.length,1,'engine was not started for the opponent position');
 assert.equal(h.workerCalls[0].message.fen,W);
 assert.equal(h.run('state.thinking'),true);
});
test('popup keeps the last confirmed score visible while a new position is being evaluated',()=>{
 const js=fs.readFileSync(path.join(root,'popup.js'),'utf8');
 assert.match(js,/const staleEval=hasEval&&!currentEval/);
 assert.match(js,/updating…/);
 assert.match(js,/Evaluating first position…/);
});

test('new position preserves the last confirmed evaluation until the fresh search finishes',async()=>{
 const h=harness();
 h.run(`prefs.side='both';prefs.automove=false;state.tabId=8;state.fen=${JSON.stringify(W)};lastFen=${JSON.stringify(W)};state.cp=77;state.whiteChance=57.3;state.evalFen=${JSON.stringify(W)};observedFen=${JSON.stringify(B)};observedCount=3;observedAt=Date.now()-800;`);
 h.run(`snapshot=async()=>({fen:${JSON.stringify(B)},orientation:'white',source:'test',bridge:'DOM',hidden:false})`);
 await h.run('poll()');
 assert.equal(h.run('state.fen'),B);
 assert.equal(h.run('state.cp'),77);
 assert.equal(h.run('state.whiteChance'),57.3);
 assert.equal(h.run('state.evalFen'),W);
 assert.equal(h.run('state.thinking'),true);
});
test('full-strength native UCI analysis never passes the opponent slider into the engine request',()=>{
 const js=fs.readFileSync(path.join(root,'clock-rules.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'background.js'),'utf8');
 assert.match(js,/action:'analyze',path:opts\.enginePath,fen,chess960:state\.chess960,depth:MAX_ANALYSIS_DEPTH,\s*time:opts\.think/);
 const py=fs.readFileSync(path.join(__dirname,'../native-host/bridge.py'),'utf8');
 assert.match(py,/set_native_skill_level\(eng, 20\)/);
});
