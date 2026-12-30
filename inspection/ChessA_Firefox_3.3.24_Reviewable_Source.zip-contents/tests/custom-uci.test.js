'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const dir=path.resolve(__dirname,'../extension');
function load(){
 const calls=[];
 let prefs={},handler;
 const browser={
  tabs:{get:async()=>({id:9,url:'https://example.test/game',discarded:false}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},
  runtime:{getURL:p=>p,sendNativeMessage:async(name,req)=>{calls.push({name,req});return {ok:true,move:'e2e4',depth:1,nodes:20,cp:45,engineName:'Test UCI',skillApplied:'Skill Level'};},onMessage:{addListener(h){handler=h;}}},
  storage:{local:{get:async()=>({prefs}),set:async(data)=>{prefs=data.prefs;}}},
  alarms:{create(){},onAlarm:{addListener(){}}},
  scripting:{executeScript:async()=>[{result:{fen:'',error:'No board'}}]}
 };
 const ctx={browser,console,Date,URL,Math,Number,String,Error,Promise,Worker:class{},setTimeout,clearTimeout,setInterval:()=>0};
 vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(dir,'move-check.js'),'utf8')+'\n'+fs.readFileSync(path.join(dir,'clock-rules.js'),'utf8')+'\n'+fs.readFileSync(path.join(dir,'background.js'),'utf8'),ctx);
 return {ctx,calls,run:expr=>vm.runInContext(expr,ctx),handler};
}
test('custom engine and delay settings clamp properly',()=>{
 const b=load();const s=b.run("normalizeSettings({engineType:'custom',enginePath:'  C:\\\\Chess\\\\engine.exe  ',delayFrom:-12,delayTo:900})");
 assert.equal(s.engineType,'custom');assert.equal(s.delayFrom,0);assert.equal(s.delayTo,600);
 assert(s.enginePath.endsWith('engine.exe'));
 const q=b.run("normalizeSettings({engineType:'custom',delayFrom:3,delayTo:1})");assert.equal(q.delayTo,3);
});
test('random delay always falls within requested interval',()=>{
 const b=load();assert.equal(b.run('randomDelayMs(2,5,()=>0)'),2000);
 assert.equal(b.run('randomDelayMs(2,5,()=>0.5)'),3500);
 assert.equal(b.run('randomDelayMs(2,5,()=>1)'),5000);
 assert.equal(b.run('randomDelayMs(0,0,()=>0.123)'),0);
});
test('custom UCI result reaches extension through native messaging',async()=>{
 const b=load();b.run("prefs.automove=false;prefs.side='white';seq=7;lastFen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';state.fen=lastFen;state.tabId=9;");
 await b.run("analyzeCustom(7,lastFen,{enginePath:'C:\\\\Chess\\\\stockfish.exe',depth:1,skill:2,think:750})");
 assert.equal(b.calls.length,1);assert.equal(b.calls[0].name,'chesspro_uci_bridge');
 assert.equal(b.calls[0].req.depth,22);assert.equal(b.calls[0].req.skill,undefined);
 assert.equal(b.calls[0].req.time,750);
 assert.equal(b.run('state.suggestion'),'e2e4');assert.equal(b.run('state.engineName'),'Test UCI');
});
test('stale custom engine results are ignored',async()=>{
 const b=load();b.run("prefs.automove=false;seq=8;lastFen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';");
 await b.run("analyzeCustom(7,lastFen,{enginePath:'C:\\\\Chess\\\\stockfish.exe',depth:1,skill:2,think:750})");
 assert.equal(b.calls.length,1);assert.equal(b.run('state.suggestion'),'');
});
test('difficulty selection after full-strength analysis is always legal',()=>{
 const b=load(),fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 b.ctx.fen=fen;
 const raw={bestMove:'e2e4',move:'e2e4',cp:72,candidates:[{move:'e2e4',score:50},{move:'d2d4',score:20}]};
 b.ctx.raw=raw;
 assert.equal(b.run('selectPlayedMove(raw,fen,20,()=>0.99).move'),'e2e4');
 const lower=b.run('selectPlayedMove(raw,fen,1,()=>0.99999)');
 assert.equal(lower.move,'d2d4');
 assert.equal(raw.cp,72);
 const valid=b.run('ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen)).map(ChessMoveCheck.uci)');
 assert(valid.includes(lower.move));
});
test('minimal popup offers custom UCI and delay range without extra page',()=>{
 const html=fs.readFileSync(path.join(dir,'popup.html'),'utf8');
 for(const id of ['engineType','enginePath','delayFrom','delayTo','skill'])assert(html.includes(`id="${id}"`));
 assert(!html.includes('Connect private server'));assert(!html.includes('Play offline'));
 assert(!html.includes('id="maxWait"'));
});

test('strength change affects selected move without changing full analysis data',()=>{
 const b=load();const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 b.ctx.fen=fen;
 b.run(`prefs.skill=20;prefs.side='white';state.fen=fen;state.tabId=9;state.engineName='Patricia';
   state.depth=5;seq=5;lastFen=fen;`);
 b.run("receiveEngineResult({id:5,engineName:'Patricia',move:'e2e4',bestMove:'e2e4',cp:55,depth:5,nodes:100,candidates:[{move:'e2e4',score:55},{move:'d2d4',score:20}]});");
 assert.equal(b.run('state.cp'),55);
 assert.equal(b.run('state.bestMove'),'e2e4');
 assert.equal(b.run('state.suggestion'),'e2e4');
 // Updating playback strength reuses the completed analysis.
 b.run('prefs.skill=1;');
 b.run('updatePlayedMove()');
 assert.equal(b.run('state.cp'),55);
 assert.equal(b.run('state.depth'),5);
 assert.equal(b.run('state.requestedDepth'),22);
 assert.equal(b.run('lastAnalysisResult.cp'),55);
 assert.equal(b.run('state.bestMove'),'e2e4');
 assert.equal(b.run('state.skill'),1);
 assert.equal(b.run('state.engineName'),'Patricia');
});

test('Bongcloud changes the played move but not the best-move evaluation',()=>{
 const b=load(),fen='rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
 b.ctx.fen=fen;
 const raw={move:'g1f3',bestMove:'g1f3',cp:42,candidates:[{move:'g1f3',score:42}]};
 b.ctx.raw=raw;
 const out=b.run('selectPlayedMove(raw,fen,20,()=>0.7,true)');
 assert.equal(out.move,'e1e2');assert.equal(raw.cp,42);
});
