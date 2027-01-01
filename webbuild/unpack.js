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
  const bytes=new Uint8Array(meta.size);
  // When the cut positions have one common offset, restore in place.
  const bias=meta.cuts[0][0]-meta.cuts[0][2];
  const direct=bias>=0&&bias+meta.length<=meta.size&&meta.cuts.every(([p,n,k])=>p-k===bias);
  const weights=direct?bytes.subarray(bias,bias+meta.length):new Uint8Array(meta.length);
  for(const [file,offset,size,stride] of meta.blocks){
    const block=await load(file);
    if(stride===0){
      const cut=4+new DataView(block.buffer,block.byteOffset,4).getUint32(0,true);
      const lo=self.decodeWeightsRans(block.subarray(4,cut)),hi=self.decodeWeightsRans(block.subarray(cut));
      if(lo.length!==hi.length)throw Error('Mismatched weight planes');
      let p=offset;
      for(let i=0;i<lo.length;i++){
        const z=lo[i]|(hi[i]<<8);
        let x=(z>>>1)^-(z&1);
        for(;;){
          const b=x&127;
          x>>=7;
          if(x===-(b>>6)){weights[p++]=b;break;}
          weights[p++]=b|128;
        }
      }
      if(p!==offset+size)throw Error('Restored plane size mismatch');
    }else if(stride===-1)weights.set(self.decodeWeightsRans(block).subarray(0,size),offset);
    else if(stride===1)self.decodeWeightsRans(block,weights.subarray(offset,offset+size));
    else{
      const data=self.decodeWeightsRans(block);
      for(let i=0;i<size;i++)weights[offset+i*stride]=data[i];
    }
  }
  let src=0,dst=0;
  for(const [p,n,offset] of meta.cuts){
    bytes.set(short.subarray(src,src+p-dst),dst);
    src+=p-dst;
    if(!direct)bytes.set(weights.subarray(offset,offset+n),p);
    dst=p+n;
  }
  bytes.set(short.subarray(src),dst);
  for(const [offset,original] of meta.patches)bytes.set(original,offset);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==meta.digest)
    throw Error(name+' failed local integrity check');
  return bytes;
};
