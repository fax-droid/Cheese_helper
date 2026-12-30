'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),ext=path.join(root,'extension');
const adapter=fs.readFileSync(path.join(ext,'patricia-adapter.js'),'utf8');
function harness(){let worker;const out=[];class W{constructor(){worker=this;this.messages=[]}postMessage(m){this.messages.push(m);out.push(m)}terminate(){}}const c=vm.createContext({Worker:W,console,Math});vm.runInContext(adapter,c);const svc=vm.runInContext('new PatriciaWasmAdapter("x",()=>{},()=>{},Worker,{skill:21,multiPV:1,hash:32,moveOverhead:0})',c);return{svc,out,get worker(){return worker}}}
test('Patricia hash can retune in place when the effective blitz budget changes',()=>{
 const x=harness();x.worker.onmessage({data:'readyok'});x.svc.setHash(8);assert(x.out.includes('setoption name Hash value 8'));
 x.svc.search({id:1,fen:'8/8/8/8/8/8/K6k/8 w - - 0 1',time:120});x.svc.setHash(16);
 assert.equal(x.out.filter(m=>m==='setoption name Hash value 16').length,0,'must not resize TT during active search');
 x.worker.onmessage({data:'bestmove a2a3'});assert.equal(x.out.filter(m=>m==='setoption name Hash value 16').length,1,'deferred hash applies once engine is idle');
});
test('background chooses Patricia hash from effective per-position budget',()=>{
 const bg=fs.readFileSync(path.join(ext,'background.js'),'utf8');
 assert.match(bg,/patriciaSession\.setHash\(patriciaHashForBudget\(effectiveThinkForPosition\)\)/);
 assert.match(bg,/patriciaMoveSession\.setHash\(patriciaMoveHashForBudget\(effectiveThinkForPosition\)\)/);
});
test('recompile source contains explicit WASM SIMD NNUE path',()=>{
 const simd=fs.readFileSync(path.join(root,'recompile-candidate/engine/src/simd.h'),'utf8');const nnue=fs.readFileSync(path.join(root,'recompile-candidate/engine/src/nnue.h'),'utf8');
 assert.match(simd,/__wasm_simd128__/);assert.match(simd,/wasm_i32x4_dot_i16x8/);assert.match(nnue,/using NnueVec16 = v128_t/);assert.match(nnue,/wasm_i16x8_add_sat/);
});
test('reviewed build profiles keep direct no-Asyncify candidate blocked until parity issues are solved',()=>{
 const build=fs.readFileSync(path.join(root,'build_wasm_profiles.sh'),'utf8');
 assert.match(build,/asyncify-lto/);assert.match(build,/direct\)/);assert.match(build,/Direct profile blocked/);
 assert.equal(fs.existsSync(path.join(ext,'engine/patricia-direct.js')),false,'unbenchmarked direct binary must not ship');
});
