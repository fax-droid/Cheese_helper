'use strict';
const create=require('../extension/engine/patricia.js');
const C=require('../extension/move-check.js');
const assert=require('node:assert/strict');
let callback=null,commands=[],lines=[];
function send(x){if(callback){const f=callback;callback=null;f(x);}else commands.push(x);}
function waitFor(pred,timeout=25000){return new Promise((resolve,reject)=>{const from=Date.now();const t=setInterval(()=>{const hit=lines.find(pred);if(hit){clearInterval(t);resolve(hit);}else if(Date.now()-from>timeout){clearInterval(t);reject(Error('Patricia timeout after '+lines.slice(-6).join(' | ')));}},6);});}
function make(side,k,q,r){
 const rank=Array(8).fill('1');rank[k]='K';rank[q]='R';rank[r]='R';
 const white=rank.join('').replace(/1+/g,s=>String(s.length));
 const lone=Array(8).fill('1');lone[[0,1,2,3,4,5,6,7].find(i=>i!==q&&i!==r)]='K';
 const black=lone.join('').replace(/1+/g,s=>String(s.length)).toLowerCase();
 if(side==='w')return `${black}/8/8/8/8/8/8/${white} w ${'ABCDEFGH'[r]+ 'ABCDEFGH'[q]} - 0 1`;
 return `${white.toLowerCase()}/8/8/8/8/8/8/${lone.join('').replace(/1+/g,s=>String(s.length))} b ${'abcdefgh'[r]+ 'abcdefgh'[q]} - 0 1`;
}
(async()=>{
 const mod=await create({print:s=>lines.push(s),printErr:s=>lines.push('error '+s),readCommand:()=>commands.length?Promise.resolve(commands.shift()):new Promise(done=>callback=done)});
 mod.callMain([]);send('uci');send('isready');await waitFor(x=>x==='readyok');
 send('setoption name UCI_Chess960 value true');
 let seen=0;
 for(const side of ['w','b'])for(let k=1;k<=6;k++)for(let q=0;q<k;q++)for(let r=k+1;r<8;r++){
  const fen=make(side,k,q,r);
  const expected=C.legal(C.fenRead(fen)).length;
  lines=[];send('position fen '+fen);send('perft 1');
  const output=await waitFor(x=>/\b\d+ nodes\b/.test(x));
  const actual=Number(/(\d+) nodes/.exec(output)[1]);
  if(expected!==actual){console.log('FAIL',fen,'C',expected,C.legal(C.fenRead(fen)).map(C.uci).join(' '),'Patricia',actual,lines.slice(-80));throw Error('Mismatch');}
  seen++;
 }
 console.log(`PASS: ${seen} distinct castling layouts cross-checked against Patricia WASM`);
 send('quit');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
