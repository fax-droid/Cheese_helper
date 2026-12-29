'use strict';
importScripts('unpack.js');
// The upstream worker expects its own script basename and uses streaming fetch.
// Supply the original module with its verified local model data restored.
self.fetch=async resource=>{
  const url=new URL(resource.url||resource,self.location.href);
  if(url.origin!==self.location.origin||!url.pathname.endsWith('.wasm'))throw Error('Unexpected engine path');
  const data=await self.restoreEngine('stockfish-19-single');
  return new Response(data,{headers:{'Content-Type':'application/wasm','Content-Length':String(data.length)}});
};
importScripts('stockfish-19-single.js');
