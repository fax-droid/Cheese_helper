'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const base=path.resolve(__dirname,'../extension');
const adapterCode=fs.readFileSync(path.join(base,'patricia-adapter.js'),'utf8');
const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function create(){
 const workers=[],results=[],errors=[];
 class FakeWorker{
  constructor(){this.commands=[];workers.push(this);}
  postMessage(s){this.commands.push(s);}
  terminate(){this.terminated=true;}
  emit(s){this.onmessage({data:s});}
 }
 const ctx=vm.createContext({Worker:FakeWorker,results,errors});vm.runInContext(adapterCode,ctx);
 const adapter=vm.runInContext("new PatriciaWasmAdapter('patricia-worker.js', m=>results.push(m), e=>errors.push(e),Worker,{skill:1,multiPV:1})",ctx);
 return {adapter,worker:workers[0],workers,results,errors};
}
test('initial Patricia options use latest level even if changed before engine initialized',()=>{
 const h=create();
 h.adapter.setSkill(7);
 assert.deepEqual(h.worker.commands,['uci','isready']);
 h.worker.emit('readyok');
 assert.equal(h.worker.commands.filter(s=>s.startsWith('setoption name Skill_Level')).join(','),'setoption name Skill_Level value 7');
 assert.equal(h.workers.length,1);
});
test('slider change reuses worker while idle and does not restart WASM',()=>{
 const h=create();h.worker.emit('readyok');
 h.adapter.setSkill(2);h.adapter.setSkill(8);h.adapter.search({id:4,fen,time:1000});
 assert(h.worker.commands.includes('setoption name Skill_Level value 2'));
 assert(h.worker.commands.includes('setoption name Skill_Level value 8'));
 assert(h.worker.commands.includes('go movetime 1000'));
 assert.equal(h.worker.terminated,undefined);
 assert.equal(h.workers.length,1);
});
test('changing strength mid-search only configures after stopped bestmove',()=>{
 const h=create();h.worker.emit('readyok');
 h.adapter.search({id:1,fen,time:1000});
 h.adapter.cancel();h.adapter.setSkill(2);h.adapter.search({id:2,fen,time:1000});
 assert.equal(h.worker.commands.at(-1),'stop');
 assert(!h.worker.commands.includes('setoption name Skill_Level value 2'),'never change skill during an active UCI search');
 h.worker.emit('bestmove e2e4');
 const i=h.worker.commands.indexOf('setoption name Skill_Level value 2');
 assert(i>0);
 assert.deepEqual(h.worker.commands.slice(i,i+3),[
  'setoption name Skill_Level value 2','position fen '+fen,'go movetime 1000'
 ]);
 assert.equal(h.results.length,0,'old search must not affect result');
 h.worker.emit('info depth 4 score cp 11 nodes 100 pv d2d4');h.worker.emit('bestmove d2d4');
 assert.equal(h.results.length,1);assert.equal(h.results[0].id,2);assert.equal(h.results[0].move,'d2d4');
 assert.equal(h.workers.length,1);
});
test('WASM warmup does not alter analysis skill 21 or thinking budget',()=>{
 const e=create();e.adapter.setSkill(21);e.worker.emit('readyok');
 e.adapter.search({id:9,fen,time:850});
 assert(e.worker.commands.includes('setoption name Skill_Level value 21'));
 assert(e.worker.commands.includes('go movetime 850'));
});
