'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const env={assert,console,setTimeout,clearTimeout};
const exercise=async()=>{
 const V=ChessMoveCheck;
 const white='k7/1RK5/8/8/8/8/8/8 w - - 0 1';
 const black='8/8/8/8/8/8/1rk5/K7 b - - 0 1';
 const poisoned='k7/1RK5/8/8/8/8/7p/8 w - - 0 1';
 const rich='7k/8/8/8/8/8/4PPP1/1Q3RK1 w - - 0 1';
 const prefs={enabled:true,giveBack:true},state={clockSeconds:300,fen:white};
 let seq=1,analysisStartedAt=Date.now(),effectiveThinkForPosition=5000;
 const movesAllowed=()=>true,sideMatches=()=>true;
 let lastAnalysisResult;
 const start=fen=>{state.fen=fen;walkJob={id:++seq,fen};return assessReturn(walkJob,fen,false);};
 for(const [fen,move] of [[white,'b7a7'],[black,'b2a2']]){
  assert.equal(materialFor(V.fenRead(fen)),5);
  const plan=await start(fen);
  assert.equal(plan.move,move);assert(plan.offer);
  assert.equal((await start(fen)).move,move);
 }
 assert(!returnOptions(V.fenRead(poisoned)).some(c=>c.forced));
 assert.equal(materialFor(V.fenRead(poisoned)),4);
 const row=(n,pv,mate=false)=>({n,pv,mate});
 const line=(m,n,pv,d=11)=>({move:m,row:new Map([[m,row(n,pv)]]),depth:d});
 const normal=walkSearch;
 let responses=[];
 walkWorker={readyTask:Promise.resolve(true),exchange:async()=>true};
 walkSearch=async()=>responses.shift();
 const proof=(a,b,d=11,pv=['h8h7','f1d1'])=>{
  responses=[line('b1a1',350,['b1a1']),line('b1h7',a,['b1h7','h8h7','f1d1']),line(pv[0],b,pv,d)];
  return start(rich);
 };
 assert.equal((await proof(0,0)).move,'b1h7');
 assert.equal((await proof(114,-83)).move,'b1h7');
 assert(!(await proof(-1,-30)).offer);
 assert(!(await proof(120,1)).offer);
 assert(!(await proof(120,0,6)).offer);
 assert(!(await proof(120,0,11,['h8g8','f1d1'])).offer);
 assert(!(await proof(120,0,11,['h8h7'])).offer);
 assert(scoreForMover(row(-2,[],true))<0);
 const old=start(rich);seq++;assert(!(await old).offer);
 state.clockSeconds=2;assert(!(await start(white)).offer);
 state.clockSeconds=300;
 state.fen=rich;state.suggestion='b1h7';state.bestMove='b1a1';
 lastAnalysisResult={kingPlan:{status:'Unverified'}};assert(applyReturn());
 assert.equal(state.suggestion,'b1a1');
 const startFen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 state.fen=startFen;state.cp=30;
 assert.equal(applyReturn(),false);
 state.cp=350;state.bestMove='e2e4';assert(applyReturn());assert.equal(state.suggestion,'e2e4');
 walkSearch=normal;
 const uut={exchange:async(cmds,fn)=>{
  assert(cmds.includes('position fen '+rich+' moves b1h7'));
  fn('info depth 11 score cp -120 pv h8h7 f1d1');
  fn('info depth 12 score cp 80 lowerbound pv h8h7 f1d1');
  return fn('bestmove h8h7');
 }};
 const v=await walkSearch(uut,rich,null,'b1h7');
 assert.equal(v.depth,11);assert.equal(v.row.get('h8h7').n,-120);
 console.log('PASS material return, both colors, exact draw, losing/declined/unproven replies, clocks, stale jobs and full-strength fallback');
};
const files=['extension/move-check.js','../../chessa/king-walk.js','../../chessa/give-back.js'];
vm.runInNewContext('(async()=>{\n'+files.map(f=>fs.readFileSync(f,'utf8')).join('\n')+'\n'+exercise.toString().split('{').slice(1).join('{').slice(0,-1)+'\n})()',env)
 .catch(e=>{console.error(e);process.exitCode=1;});
