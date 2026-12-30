const assert = require('node:assert/strict');
const create = require('../extension/engine/patricia.js');
const q = []; let waiter; let mod; let lines = [];
function send(s) { if (waiter) {const w=waiter;waiter=null;w(s);} else q.push(s); }
function waitFor(predicate, timeout=20000) { return new Promise((resolve,reject)=> { const start=Date.now(); const timer=setInterval(()=> { const found=lines.find(predicate); if(found) {clearInterval(timer);resolve(found);} else if(Date.now()-start>timeout) {clearInterval(timer);reject(Error('Timeout: '+lines.slice(-4)));}},10);}); }
const best=()=>waitFor(x=>x.startsWith('bestmove '));
(async()=>{
 mod=await create({print:s=>{lines.push(s);console.log(s);}, printErr:console.error, readCommand:()=>q.length?Promise.resolve(q.shift()):new Promise(r=>waiter=r)});
 mod.callMain([]);
 send('uci');send('isready');await waitFor(x=>x==='readyok');assert(lines.includes('uciok'));
 lines=[];send('position startpos');send('perft 4');await waitFor(x=>x.startsWith('197281 nodes'));
 lines=[];send('go depth 5');assert.match(await best(),/^bestmove [a-h][1-8][a-h][1-8]/);
 lines=[];send('position startpos moves e2e4 e7e5 g1f3');send('go movetime 300');await best();
 lines=[];send('setoption name MultiPV value 3');send('go depth 4');await best();assert(lines.some(x=>x.includes('multipv 3')));
 lines=[];send('setoption name MultiPV value 1');send('go infinite');await waitFor(x=>x.includes(' depth 5 '));const t=Date.now();mod.shouldStop=true;await best();console.log('STOP_LATENCY_MS',Date.now()-t);
 lines=[];send('ucinewgame');send('go depth 3');await best();
 lines=[];send('position fen 7k/6Q1/6K1/8/8/8/8/8 b - - 0 1');send('go depth 3');assert.equal(await best(),'bestmove 0000');
 console.log('ALL NODE SMOKE TESTS PASSED');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
