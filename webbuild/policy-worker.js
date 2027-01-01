// Dedicated network workers. Never fetch any asset outside this add-on.
'use strict';
// Intermediate Maia levels alternate between two models. Keep both warm.
const policies=new Map();
const checked = async file => {
  const r=await fetch(new URL(file, self.location.href));
  if(!r.ok)throw Error('Missing local engine file '+file);
  return new Uint8Array(await r.arrayBuffer());
};
let binary;
self.onmessage=async({data:d})=>{
  try {
    let move;
    if(d.engine==='maia'){
      if(!self.maiaMove)importScripts('maia.js');
      const file='maia-'+(1000+d.level*100)+'.pb.gz';
      let predict=policies.get(file);
      if(!predict)predict=await self.maiaMove.prepare(await checked(file));
      policies.delete(file);policies.set(file,predict);
      if(policies.size>2)policies.delete(policies.keys().next().value);
      move=predict(d.history,d.legal);
    }else if(d.engine==='reckless'){
      if(!binary){importScripts('unpack.js');binary=await WebAssembly.compile(await self.restoreEngine('reckless'));}
      const {exports:e}=await WebAssembly.instantiate(binary,{env:{monotonic_ms:()=>performance.now()}});
      const pos=new TextEncoder().encode(d.fen);
      if(pos.length>160)throw Error('FEN is too long.');
      new Uint8Array(e.memory.buffer,e.INPUT.value,pos.length).set(pos);
      const n=e.play(pos.length,d.moveMs,d.level<=5?d.level:0);
      move=new TextDecoder().decode(new Uint8Array(e.memory.buffer,e.OUTPUT.value,n));
    }else throw Error('Unknown network');
    if(!d.legal.includes(move))throw Error(d.engine+' returned an illegal move '+move);
    self.postMessage({id:d.id,ok:true,move});
  }catch(e){self.postMessage({id:d.id,ok:false,error:String(e?.message||e)});}
};
