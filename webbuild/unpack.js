'use strict';
importScripts('weights-rans.js');
const readAsset=self.fetch.bind(self);
self.restoreEngine=async name=>{
  const load=async file=>{
    const r=await readAsset(new URL(file,self.location.href));
    if(!r.ok)throw Error('Missing local file '+file);
    return new Uint8Array(await r.arrayBuffer());
  };
  const meta=JSON.parse(new TextDecoder().decode(await load(name+'.json')));
  const short=await load(name+'.wasm');
  const weights=new Uint8Array(meta.length);
  for(const [file,offset,size,stride] of meta.blocks){
    const block=await load(file);
    if(stride===1)self.decodeWeightsRans(block,weights.subarray(offset,offset+size));
    else{
      const data=self.decodeWeightsRans(block);
      for(let i=0;i<size;i++)weights[offset+i*stride]=data[i];
    }
  }
  const bytes=new Uint8Array(meta.size);
  let src=0,dst=0;
  for(const [p,n,offset] of meta.cuts){
    bytes.set(short.subarray(src,src+p-dst),dst);
    src+=p-dst;
    bytes.set(weights.subarray(offset,offset+n),p);
    dst=p+n;
  }
  bytes.set(short.subarray(src),dst);
  for(const [offset,original] of meta.patches)bytes.set(original,offset);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==meta.digest)
    throw Error(name+' failed local integrity check');
  return bytes;
};
