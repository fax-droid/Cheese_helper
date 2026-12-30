'use strict';
const create=require('../extension/engine/patricia.js');
const check=require('../extension/move-check.js');
const assert=require('node:assert/strict');
let waiting=null,q=[],lines=[];
function send(x){if(waiting){const cb=waiting;waiting=null;cb(x);}else q.push(x);}
function until(fn,timeout=20000){return new Promise((resolve,reject)=>{const t0=Date.now();const t=setInterval(()=>{const f=lines.find(fn);if(f){clearInterval(t);resolve(f);}else if(Date.now()-t0>timeout){clearInterval(t);reject(Error('Timeout: '+lines.slice(-12).join(' | ')));}},20);});}
(async()=>{
 const m=await create({print:x=>lines.push(x),printErr:x=>lines.push('ERR '+x),readCommand:()=>q.length?Promise.resolve(q.shift()):new Promise(cb=>waiting=cb)});
 m.callMain([]);send('uci');send('isready');await until(x=>x==='readyok');
 assert(lines.some(x=>/option name UCI_Chess960 type check/.test(x)),'Patricia must advertise Chess960');
 const fixtures=[
  '4k3/8/8/8/8/8/8/RK5R w HA - 0 1',
  '4k3/8/8/8/8/8/8/2RK1R2 w FC - 0 1',
  '4k3/8/8/8/8/8/8/R5KR w HA - 0 1',
  '4k3/8/8/8/8/8/8/R4KR1 w GA - 0 1'
 ];
 send('setoption name UCI_Chess960 value true');
 for(const fen of fixtures){
  lines=[];send('position fen '+fen);send('perft 1');
  const output=await until(x=>/\d+ nodes/.test(x));
  const got=Number(/(\d+) nodes/.exec(output)[1]);
  const expected=check.legal(check.fenRead(fen)).length;
  console.log(fen,'Patricia',got,'ChessA',expected);
  assert.equal(got,expected,'ChessA and Patricia must agree on legal move count');
  lines=[];send('go depth 2');const best=await until(x=>/^bestmove /.test(x));
  const move=best.split(' ')[1];assert(check.legal(check.fenRead(fen)).map(check.uci).includes(move),'legal engine move '+move+' for '+fen);
 }
 send('quit');console.log('CHESS960 PATRICIA CHECKS PASSED');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
