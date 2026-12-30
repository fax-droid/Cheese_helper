'use strict';
const create=require('../extension/engine/patricia.js');
const assert=require('node:assert/strict');
const queue=[];let waiter=null,all=[],mod;
const send=s=>waiter?(waiter(s),waiter=null):queue.push(s);
function waitFor(f,limit=15000){return new Promise((resolve,reject)=>{const started=Date.now();const interval=setInterval(()=>{const found=all.find(f);if(found){clearInterval(interval);resolve(found);}else if(Date.now()-started>limit){clearInterval(interval);reject(Error('timeout '+all.slice(-4).join(' / ')));}},10);});}
(async()=>{
 mod=await create({print:s=>{all.push(s);},printErr:s=>{all.push('stderr '+s);},readCommand:()=>queue.length?Promise.resolve(queue.shift()):new Promise(r=>{waiter=r;})});
 mod.callMain([]);send('uci');send('isready');await waitFor(s=>s==='readyok');
 const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 for (const level of [1,2,21]){
  all=[];send('setoption name Skill_Level value '+level);send('position fen '+fen);send('go movetime 120');
  const line=await waitFor(s=>s.startsWith('bestmove '));
  assert(/^bestmove [a-h][1-8][a-h][1-8]/.test(line),line);
  console.log('NATIVE_PATRICIA_LEVEL',level,'MOVE',line.split(' ')[1], 'DEPTH',Math.max(0,...all.map(s=>Number(/\bdepth (\d+)/.exec(s)?.[1])||0)));
 }
 console.log('Native Patricia WASM skill options accepted successfully');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
