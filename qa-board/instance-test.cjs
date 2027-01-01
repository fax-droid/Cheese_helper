const fs=require('node:fs');
const bytes=fs.readFileSync('webext/engines/reckless.wasm');
const mod=new WebAssembly.Module(bytes),init=()=>new WebAssembly.Instance(mod,{env:{monotonic_ms:()=>performance.now()}}).exports;
const fens=['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1','6k1/5ppp/8/8/8/8/4PPPP/2R3K1 w - - 0 20'];
function test(e,i){
 const f=Buffer.from(fens[i%3]);
 new Uint8Array(e.memory.buffer,e.INPUT.value,f.length).set(f);
 const len=e.play(f.length,100,3);
 return Buffer.from(e.memory.buffer,e.OUTPUT.value,len).toString();
}
const start=performance.now(),expected=Array.from({length:6},(_,i)=>test(init(),i)),end=performance.now();
console.log('fresh',expected,(end-start)/6);
const e=init(),base=performance.now();
for(let i=0;i<80;i++){
 let m=test(e,i);
 if(m!==expected[i%6])throw Error('mismatch '+m);
 if(i%20===0)console.log('heap',i,e.memory.buffer.byteLength);
}
console.log('reused',(performance.now()-base)/80);