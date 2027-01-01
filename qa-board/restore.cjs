const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve('webext/engines');
global.self=global;global.location={href:'https://example.invalid/'};
global.importScripts=name=>require(path.resolve('webbuild',name));
global.fetch=async url=>{
 const bytes=fs.readFileSync(path.join(dir,path.basename(url.pathname)));
 return {ok:true,arrayBuffer:()=>bytes};
};
require(path.resolve('webbuild/unpack.js'));
(async()=>{
 for(const name of ['stockfish-19-single','reckless']){
  const meta=JSON.parse(fs.readFileSync(path.join(dir,name+'.json')));
  const t=performance.now(),bytes=await restoreEngine(name);
  console.log('Restored exact WASM',name,bytes.length,meta.digest,'ms',Math.round(performance.now()-t),'cuts',meta.cuts.length,'in-place',new Set(meta.cuts.map(([p,n,k])=>p-k)).size===1);
 }
})().catch(err=>{console.error(err);process.exit(1)});
