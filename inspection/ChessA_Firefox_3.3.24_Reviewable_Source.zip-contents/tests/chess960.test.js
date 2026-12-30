'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const E=require('../extension/engine.js');
const C=require('../extension/move-check.js');
const P='4k3/8/8/8/8/8/8/';
const moves=(lib,fen,forced=false)=>lib.legal(lib.fenRead(fen,forced)).map(lib.uci);
const position=(lib,fen,move,force=false)=>{const s=lib.fenRead(fen,force),m=lib.legal(s).find(m=>lib.uci(m)===move);assert(m,'legal '+move+' in '+fen);return lib.toPlacement?lib.toPlacement(lib.move(s,m)):C.toPlacement(lib.move(s,m));};
for(const lib of [E,C]){
 const label=lib===E?'built-in':'verification';
 test(label+' recognizes Shredder-FEN castling, king on b1',()=>{
  const fen=P+'RK5R w HA - 0 1';
  const set=new Set(moves(lib,fen));
  assert(set.has('b1h1'));assert(set.has('b1a1'));
  assert.equal(position(lib,fen,'b1h1'), '4k3/8/8/8/8/8/8/R4RK1');
  assert.equal(position(lib,fen,'b1a1'), '4k3/8/8/8/8/8/8/2KR3R');
 });
 test(label+' handles rook occupying king destination and vice versa',()=>{
  const fen=P+'2RK1R2 w FC - 0 1';
  assert(moves(lib,fen).includes('d1c1'));
  assert(moves(lib,fen).includes('d1f1'));
  assert.equal(position(lib,fen,'d1c1'),'4k3/8/8/8/8/8/8/2KR1R2');
  assert.equal(position(lib,fen,'d1f1'),'4k3/8/8/8/8/8/8/2R2RK1');
 });
 test(label+' accepts king already on g1, rook moves only',()=>{
  const fen=P+'R5KR w HA - 0 1';
  assert(moves(lib,fen).includes('g1h1'));
  assert.equal(position(lib,fen,'g1h1'),'4k3/8/8/8/8/8/8/R4RK1');
 });
 test(label+' handles king/rook swap f1/g1',()=>{
  const fen=P+'R4KR1 w GA - 0 1';
  assert(moves(lib,fen).includes('f1g1'));
  assert.equal(position(lib,fen,'f1g1'),'4k3/8/8/8/8/8/8/R4RK1');
 });
 test(label+' supports X-FEN KQ with nonstandard king square',()=>{
  const fen=P+'RK5R w KQ - 0 1';
  assert.equal(lib.fenRead(fen).chess960,true);
  assert(moves(lib,fen).includes('b1h1'));
 });
 test(label+' standard UCI remains e1g1, e1c1',()=>{
  const fen=P+'R3K2R w KQ - 0 1';
  assert.equal(lib.fenRead(fen).chess960,false);
  assert(moves(lib,fen).includes('e1g1'));
  assert(moves(lib,fen).includes('e1c1'));
  assert(!moves(lib,fen).includes('e1h1'));
  assert(moves(lib,fen,true).includes('e1h1'));
 });
 test(label+' cannot castle through attacked transit',()=>{
  const fen='4kr2/8/8/8/8/8/8/RK5R w HA - 0 1';
  assert(!moves(lib,fen).includes('b1h1'));
  assert(moves(lib,fen).includes('b1a1'));
 });
 test(label+' clears castling rights when participating rook or king moves',()=>{
  const fen=P+'RK5R w HA - 0 1';
  const s=lib.fenRead(fen);const a=lib.legal(s).find(m=>lib.uci(m)==='h1h2');assert(a);
  assert.equal(lib.move(s,a).c&1,0);assert.equal(lib.move(s,a).c&2,2);
  const king=lib.legal(s).find(m=>lib.uci(m)==='b1b2');assert(king);
  assert.equal(lib.move(s,king).c&3,0);
 });
}
test('Patricia adapter switches Chess960 on and back off between idle searches',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../extension/patricia-adapter.js'),'utf8');
 const sent=[];class W{postMessage(x){sent.push(x);}terminate(){}emit(x){this.onmessage({data:x});}}
 const ctx=vm.createContext({W,results:[]});vm.runInContext(src,ctx);
 const a=vm.runInContext('new PatriciaWasmAdapter("patricia-worker.js",x=>results.push(x),()=>{},W)',ctx);
 a.worker.emit('readyok');a.search({id:1,fen:P+'RK5R w HA - 0 1',time:20,chess960:true});
 const a1=sent.indexOf('setoption name UCI_Chess960 value true'),b1=sent.indexOf('position fen '+P+'RK5R w HA - 0 1');
 assert(a1>=0&&a1<b1);
 a.worker.emit('bestmove b1h1');
 a.search({id:2,fen:E.STANDARD,time:20,chess960:false});
 const a2=sent.indexOf('setoption name UCI_Chess960 value false'),b2=sent.indexOf('position fen '+E.STANDARD);
 assert(a2>=0&&a2<b2);
});
test('built-in engine can search Chess960 root',()=>{
 const fen=P+'RK5R w HA - 0 1';
 const result=E.analyze(fen,3,0,true);
 assert(moves(E,fen,true).includes(result.move));
});
