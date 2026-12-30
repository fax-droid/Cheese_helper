'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const dir=path.resolve(__dirname,'../extension');
const bg=fs.readFileSync(path.join(dir,'background.js'),'utf8');
function loadBackground(){
 let prefs={};
 const browser={
  tabs:{get:async()=>({id:9,url:'https://example.test/game',discarded:false}),query:async()=>[],update:async()=>{},onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},
  runtime:{getURL:p=>p,sendNativeMessage:async()=>({ok:true}),onMessage:{addListener(){}},connectNative:null},
  storage:{local:{get:async()=>({prefs}),set:async x=>{prefs=x.prefs}}},
  alarms:{create(){},onAlarm:{addListener(){}}},
  scripting:{executeScript:async()=>[{result:{fen:'',error:'No board'}}]}
 };
 const ctx={browser,console,Date,URL,Math,Number,String,Error,Promise,Worker:class{},setTimeout,clearTimeout,setInterval:()=>0};
 vm.createContext(ctx);
 for(const f of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),ctx);
 return {ctx,run:x=>vm.runInContext(x,ctx)};
}
test('estimated castling rights can be lost but never silently re-granted',()=>{
 const b=loadBackground();
 const prev='r3k2r/8/8/8/8/8/8/R3K2R w Kq - 0 1';
 const proposed='r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
 b.ctx.prev=prev;b.ctx.proposed=proposed;
 assert.equal(b.run("clampEstimatedCastling(proposed,prev,'estimated')"),'r3k2r/8/8/8/8/8/8/R3K2R w Kq - 0 1');
 assert.equal(b.run("clampEstimatedCastling(proposed,prev,'exact')"),proposed);
});
test('Patricia Bongcloud keeps native Skill_Level fallback when king advance is illegal',()=>{
 const b=loadBackground();
 const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 b.ctx.fen=fen;
 b.run(`prefs.engineType='patricia';prefs.skill=5;prefs.bongcloud=true;prefs.side='white';
  state.fen=fen;state.engineName='Patricia 5.1 (WASM)';state.depth=5;seq=7;
  lastAnalysisResult={id:7,fen:fen,move:'d2d4',bestMove:'d2d4',cp:10,candidates:[{move:'d2d4',score:10}]};
  patriciaMoveResult={id:7,fen:fen,skill:5,move:'e2e4'};updatePlayedMove();`);
 assert.equal(b.run('state.suggestion'),'e2e4');
 assert.match(b.run('state.strengthMethod'),/Patricia native Skill_Level 5/);
});
test('Patricia Bongcloud overrides native move only when the king move is actually legal',()=>{
 const b=loadBackground();
 const fen='rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
 b.ctx.fen=fen;
 b.run(`prefs.engineType='patricia';prefs.skill=5;prefs.bongcloud=true;prefs.side='white';
  state.fen=fen;state.engineName='Patricia 5.1 (WASM)';state.depth=5;seq=8;
  lastAnalysisResult={id:8,fen:fen,move:'g1f3',bestMove:'g1f3',cp:20,candidates:[{move:'g1f3',score:20}]};
  patriciaMoveResult={id:8,fen:fen,skill:5,move:'d2d3'};updatePlayedMove();`);
 assert.equal(b.run('state.suggestion'),'e1e2');
 assert.match(b.run('state.strengthMethod'),/Bongcloud/);
});
test('DOM input completes the promotion chooser instead of stopping at the back rank',async()=>{
 const start=bg.indexOf('async function putLocalMove('),end=bg.indexOf('// Use the engine\'s own legal move rules');
 const src=bg.slice(start,end)+'\nthis.put=putLocalMove;';
 let promoted=0;
 const rect={left:0,top:0,width:800,height:800};
 const classList={contains(){return false}};
 const square={click(){promoted++}};
 const piece={closest(){return square}};
 const overlay={querySelector(){return piece}};
 const board={getBoundingClientRect(){return rect},querySelector(){return {}},closest(){return {classList}},dispatchEvent(){return true}};
 const document={hidden:false,querySelectorAll(sel){return sel==='cg-board'?[board]:[]},querySelector(sel){return /promotion-choice/.test(sel)?overlay:null},dispatchEvent(){return true}};
 class FakeMouseEvent{constructor(type,opts){this.type=type;Object.assign(this,opts)}}
 const context={location:{origin:'https://example.test'},document,window:{},MouseEvent:FakeMouseEvent,Promise,Object,
  setTimeout(fn){fn();return 0},clearTimeout(){}};
 vm.createContext(context);vm.runInContext(src,context);
 const r=await context.put('a7a8q','DOM click','https://example.test');
 assert.equal(r.ok,true);assert.equal(promoted,1);
});
test('popup version comes from the manifest and mate scores use absolute mate threshold',()=>{
 const html=fs.readFileSync(path.join(dir,'popup.html'),'utf8');
 const js=fs.readFileSync(path.join(dir,'popup.js'),'utf8');
 assert.match(html,/id="versionLabel"/);
 assert.match(js,/getManifest\(\)\.version/);
 assert.match(js,/Math\.abs\(Number\(s\.cp\)\)>=30000/);
});
