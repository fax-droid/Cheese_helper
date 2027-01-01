{
 const {key,levels,positions}=JOB;
 pollBusy=true;
 prefs={...prefs,automove:false,bongcloud:false,kingWalk:false,enabled:false};
 state.chess960=false;
 const s=new ChessASearch();
 let w,pat,resolve,reject,id=0,seed=31007;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function send(fn){
  return new Promise((ok,fail)=>{
   const timer=setTimeout(()=>fail(Error('Timeout '+key+' '+id)),25000);
   resolve=x=>{clearTimeout(timer);ok(x)};
   reject=x=>{clearTimeout(timer);fail(Error(JSON.stringify(x)))};
   fn();
  });
 }
 if(key==='built-in'){
  w=new Worker(browser.runtime.getURL('engine.js'));
  w.onmessage=e=>e.data.error?reject(e.data.error):resolve(e.data);
  w.onerror=e=>reject(e.message);
 }
 if(key==='patricia'){
  pat=new PatriciaWasmAdapter(browser.runtime.getURL('engine/patricia-worker.js'),m=>m.error?reject(m.error):resolve(m.move),err=>reject(err),
       Worker,{skill:levels[0],multiPV:1,hash:8,moveOverhead:0});
 }
 try{
  for(const level of levels){
   const moves=[];
   if(pat)pat.setSkill(level);
   for(const fen of positions){
    ++id;
    let entry;
    if(w){
     const result=await send(()=>w.postMessage({id,fen,depth:22,time:100,chess960:false}));
     entry=Array.from({length:21},(_,i)=>Array.from({length:16},()=>selectPlayedMove(result,fen,i===19&&random()<.5?19:i+1,random,false).move));
    }else if(pat){
     entry=await send(()=>pat.search({id,fen,time:100,chess960:false}));
    }else{
     entry=await s.run({key,fen,level,ms:100});
    }
    if(!entry)throw Error('Missing reply '+key+' '+level+' '+id);
    moves.push(entry);
   }
   await report({step:'batch',key,level,moves});
  }
 }finally{s.close();pat?.destroy?.();w?.terminate();}
}