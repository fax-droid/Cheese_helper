/* Candidate worker for the no-Asyncify Patricia build.
 * Not used by the shipping extension until the direct build wins correctness
 * and speed benchmarks.  One worker owns one synchronous Patricia instance.
 */
'use strict';
importScripts('patricia-direct.js');
let mod=null, ready=null;
const lines=[];
function cstr(text){
 const n=mod.lengthBytesUTF8(text)+1, p=mod._malloc(n);
 mod.stringToUTF8(text,p,n);return [p,n];
}
ready=createPatriciaDirect({
 locateFile:name=>new URL(name,self.location.href).href,
 print:line=>{lines.push(String(line));postMessage({type:'line',line:String(line)});},
 printErr:line=>postMessage({type:'stderr',line:String(line)}),
 onRuntimeInitialized(){}
}).then(m=>{mod=m;mod._patricia_init();postMessage({type:'ready'});return m;});
self.onmessage=async({data})=>{
 await ready;
 if(!data||typeof data!=='object')return;
 try{
  if(data.type==='config'){
   if(Number.isFinite(data.hash))mod._patricia_set_hash(data.hash|0);
   if(Number.isFinite(data.skill))mod._patricia_set_skill(data.skill|0);
   if(Number.isFinite(data.multiPV))mod._patricia_set_multipv(data.multiPV|0);
   return;
  }
  if(data.type==='newgame'){mod._patricia_new_game();return;}
  if(data.type==='search'){
   lines.length=0;
   const [p]=cstr(String(data.fen||''));
   const ok=mod._patricia_set_fen(p);mod._free(p);
   if(!ok){postMessage({type:'error',id:data.id,error:'Invalid FEN'});return;}
   mod._patricia_search(Math.max(0,Number(data.time)||0)|0);
   const best=[...lines].reverse().find(x=>x.startsWith('bestmove '))||'';
   postMessage({type:'done',id:data.id,bestmove:best.split(/\s+/)[1]||'',nodes:Number(mod._patricia_last_nodes()),depth:Number(mod._patricia_last_depth())});
  }
 }catch(e){postMessage({type:'error',id:data?.id,error:String(e?.message||e)});}
};
