'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../extension'),code=fs.readFileSync(path.join(root,'patricia-adapter.js'),'utf8');
const start='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function adapter(config){
 const instances=[],results=[],errors=[];
 class W{constructor(){this.posts=[];instances.push(this);}postMessage(s){this.posts.push(s);}terminate(){this.dead=true;}emit(s){this.onmessage({data:s});}}
 const ctx=vm.createContext({Worker:W,results,errors});vm.runInContext(code,ctx);
 const s=vm.runInContext(`new PatriciaWasmAdapter('engine/patricia-worker.js', m=>results.push(m), e=>errors.push(e), Worker, ${JSON.stringify(config)})`,ctx);
 return {s,results,errors,worker:instances[0]};
}
for(const level of [1,2,20,21])test('native Patricia level '+level+' sends exact Skill_Level over UCI',()=>{
 const h=adapter({skill:level,multiPV:level===21?5:1});
 h.s.search({id:4,fen:start,time:150});h.worker.emit('readyok');
 assert(h.worker.posts.includes('setoption name Skill_Level value '+level));
 assert(h.worker.posts.includes('setoption name MultiPV value '+(level===21?5:1)));
 assert(h.worker.posts.includes('go movetime 150'));
 h.worker.emit('info multipv 1 depth 3 score cp 35 nodes 100 pv e2e4');
 h.worker.emit('bestmove e2e4');
 assert.equal(h.results.length,1);assert.equal(h.results[0].move,'e2e4');
 assert.deepEqual(h.errors,[]);
});
test('native level 1 and full-strength level 21 are independent worker configurations',()=>{
 const strong=adapter({skill:21,multiPV:5}),weak=adapter({skill:1,multiPV:1});
 for(const h of [strong,weak]){h.s.search({id:1,fen:start,time:500});h.worker.emit('readyok');}
 assert(strong.worker.posts.includes('setoption name Skill_Level value 21'));
 assert(weak.worker.posts.includes('setoption name Skill_Level value 1'));
 assert(strong.worker.posts.includes('go movetime 500'));
 assert(weak.worker.posts.includes('go movetime 500'));
 strong.worker.emit('info multipv 1 depth 7 score cp 50 nodes 450 pv d2d4');strong.worker.emit('bestmove d2d4');
 weak.worker.emit('info multipv 1 depth 5 score cp 2 nodes 200 pv g1f3');weak.worker.emit('bestmove g1f3');
 assert.equal(strong.results[0].cp,50);
 assert.equal(strong.results[0].move,'d2d4');
 assert.equal(weak.results[0].move,'g1f3');
});
