
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const E=path.join(__dirname,'../extension');
const adapter=fs.readFileSync(path.join(E,'patricia-adapter.js'),'utf8');
function h(options={}){let worker;const out=[];class W{constructor(){worker=this;this.messages=[];}postMessage(m){this.messages.push(m);out.push(m)}terminate(){}};const c=vm.createContext({Worker:W,console,Math});vm.runInContext(adapter,c);const svc=vm.runInContext('new PatriciaWasmAdapter("x",()=>{},()=>{},Worker,'+JSON.stringify(options)+')',c);return{svc,out,get worker(){return worker}}}
test('Patricia uses complete movetime budget with no hidden move overhead',()=>{const x=h({skill:21,multiPV:1,hash:64,moveOverhead:0});x.worker.onmessage({data:'readyok'});assert(x.out.includes('setoption name Move_Overhead value 0'));assert(x.out.includes('setoption name Hash value 64'));x.svc.search({id:1,fen:'8/8/8/8/8/8/K6k/8 w - - 0 1',time:100});assert(x.out.includes('go movetime 100'));});
test('background uses adaptive browser-WASM hash sizing',()=>{const bg=fs.readFileSync(path.join(E,'background.js'),'utf8');assert.match(bg,/function patriciaHashForBudget/);assert.match(bg,/if\(t<=250\)return 8/);assert.match(bg,/if\(t<=1000\)return 16/);assert.match(bg,/return 32/);assert.match(bg,/function patriciaMoveHashForBudget/);assert.match(bg,/const hash=patriciaHashForBudget\(prefs.think\)/);assert.match(bg,/const hash=patriciaMoveHashForBudget\(prefs.think\)/);});
