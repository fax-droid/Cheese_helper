'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const E=path.join(__dirname,'../extension');
const adapterSource=fs.readFileSync(path.join(E,'patricia-adapter.js'),'utf8');
const start='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const black='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
function harness(){
 const outbound=[],results=[],errors=[];let worker;
 class MockWorker{
  constructor(url){this.url=url;worker=this;this.messages=[];}
  postMessage(s){this.messages.push(s);outbound.push(s);}
  terminate(){this.dead=true;}
  emit(s){this.onmessage({data:s});}
 }
 const cx=vm.createContext({Worker:MockWorker,console,Math});
 vm.runInContext(adapterSource,cx);
 const service=vm.runInContext('new PatriciaWasmAdapter("engine/patricia-worker.js",r=>globalResults.push(r),e=>globalErrors.push(e))', Object.assign(cx,{globalResults:results,globalErrors:errors}));
 return {service,outbound,results,errors,get worker(){return worker;}};
}
test('bundle includes genuine Patricia WASM and unchanged license notices',()=>{
 const p=fs.readFileSync(path.join(E,'engine/patricia.wasm'));
 assert.equal(p.subarray(0,4).toString('hex'),'0061736d');
 assert(p.length>4e6);
 for(const name of ['LICENSE-Patricia.txt','LICENSE-Fathom.txt','LICENSE-Emscripten.txt','patricia-worker.js','patricia.js']) assert(fs.existsSync(path.join(E,'engine',name)));
});
test('Patricia initializes once, uses maximum skill and reports full strength evaluation',()=>{
 const h=harness();
 assert.deepEqual(h.outbound,['uci','isready']);
 h.service.search({id:1,fen:start,time:50});
 assert(!h.outbound.some(c=>c.startsWith('position')));
 h.worker.emit('uciok');h.worker.emit('readyok');
 assert(h.outbound.includes('setoption name Skill_Level value 21'));
 assert(h.outbound.includes('setoption name MultiPV value 5'));
 assert(h.outbound.includes('position fen '+start));
 assert(h.outbound.includes('go movetime 50'));
 h.worker.emit('info multipv 1 depth 4 score cp 35 nodes 100 time 20 pv e2e4 e7e5');
 h.worker.emit('info multipv 2 depth 4 score cp 10 nodes 200 time 25 pv d2d4 d7d5');
 h.worker.emit('bestmove e2e4');
 assert.equal(h.results.length,1);
 assert.equal(h.results[0].cp,35);
 assert.equal(h.results[0].depth,4);
 assert.equal(h.results[0].candidates[1].move,'d2d4');
 assert.equal(h.results[0].engineName,'Patricia 5.1 (WASM)');
 assert.equal(h.errors.length,0);
});
test('queued board changes interrupt stale search instead of playing old moves',()=>{
 const h=harness();h.worker.emit('readyok');
 h.service.search({id:1,fen:start,time:5000});
 h.service.search({id:2,fen:black,time:100});
 assert.equal(h.outbound.filter(s=>s==='stop').length,1);
 h.worker.emit('bestmove e2e4');
 assert.equal(h.results.length,0,'stale search must never report an engine move');
 assert(h.outbound.includes('position fen '+black));
 h.worker.emit('info multipv 1 depth 2 score cp 50 nodes 70 pv e7e5');
 h.worker.emit('bestmove e7e5');
 assert.equal(h.results[0].id,2);
 assert.equal(h.results[0].cp,-50,'black-side UCI eval converted to white-centric score');
 h.service.destroy();assert.equal(h.worker.dead,true);
});
test('zero time chooses a bounded depth-one search',()=>{
 const h=harness();h.worker.emit('readyok');
 h.service.search({id:7,fen:start,time:0});
 assert(h.outbound.includes('go depth 1'));
 assert(!h.outbound.includes('go movetime 0'));
});
test('engine setting and popup offer Patricia without external helper',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(E,'manifest.json'),'utf8'));
 assert.match(manifest.content_security_policy,/wasm-unsafe-eval/);
 assert(manifest.background.scripts.includes('patricia-adapter.js'));
 const bg=fs.readFileSync(path.join(E,'background.js'),'utf8');
 assert.match(bg,/\['built-in','custom','patricia'\]/);
 assert.match(bg,/patriciaSession\.search\(\{id:seq,fen:lastFen,time:effectiveThinkForPosition,chess960:state\.chess960\}\)/);
 assert(!/setoption name Skill_Level value \$\{prefs.skill/.test(bg));
 const popup=fs.readFileSync(path.join(E,'popup.html'),'utf8');
 assert.match(popup,/<option value="patricia">Patricia 5\.1 \(WASM\)<\/option>/);
});
