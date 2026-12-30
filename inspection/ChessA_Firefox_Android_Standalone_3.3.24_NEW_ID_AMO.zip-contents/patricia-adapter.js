/* Patricia 5.1 WASM adapter — UCI over a packaged Web Worker.
 * The full-strength evaluation worker uses Skill_Level=21; a separate
 * move-selection worker can use native levels 1–20. Neither changes the
 * evaluation worker's skill, score, or search time.
 */
'use strict';
class PatriciaWasmAdapter {
 constructor(url,onResult,onError,WorkerFactory=Worker,options={}){
  this.onResult=onResult; this.onError=onError;
  this.skill=Math.max(1,Math.min(21,Math.round(Number(options.skill)||21)));
  this.multiPV=Math.max(1,Math.min(5,Math.round(Number(options.multiPV)||5)));
  this.hash=Math.max(1,Math.min(256,Math.round(Number(options.hash)||32)));
  this.moveOverhead=Math.max(0,Math.min(5000,Math.round(Number(options.moveOverhead)||0)));
  this.chess960=false;this.ready=false;this.configured=false;this.active=null;this.pending=null;this.stopping=false;this.skillDirty=false;this.hashDirty=false;
  this.closed=false; this.records=new Map();this.lastDepth=0;this.lastNodes=0;
  this.worker=new WorkerFactory(url);
  this.worker.onmessage=e=>this.onLine(String(e.data||''));
  this.worker.onerror=e=>{this.fail('Worker failed: '+(e.message||'unknown error'));};
  this.worker.postMessage('uci');this.worker.postMessage('isready');
 }
 fail(reason){
  if(this.closed)return;
  this.pending=null;this.active=null;this.stopping=false;
  this.onError(String(reason));
 }
 search(req){
  if(this.closed)return;
  this.pending={id:req.id,fen:req.fen,time:Math.max(0,Number(req.time)||0),chess960:!!req.chess960};
  if(this.active){if(!this.stopping){this.stopping=true;this.worker.postMessage('stop');}return;}
  if(this.ready)this.startPending();
 }
 cancel(){
  this.pending=null;
  if(this.active&&!this.stopping){this.stopping=true;this.worker.postMessage('stop');}
 }
 // UCI permits changing a skill option on an idle engine. Keep the expensive
 // WASM module + neural nets in memory when the UI strength slider changes.
 setHash(raw){
  if(this.closed)return;
  const next=Math.max(1,Math.min(256,Math.round(Number(raw)||32)));
  if(next===this.hash)return;
  this.hash=next;
  if(this.configured){
   this.hashDirty=true;
   if(!this.active)this.flushHash();
  }
 }
 flushHash(){
  if(!this.configured||this.closed||this.active||!this.hashDirty)return;
  this.worker.postMessage('setoption name Hash value '+this.hash);
  this.hashDirty=false;
 }
 setSkill(raw){
  if(this.closed)return;
  const next=Math.max(1,Math.min(21,Math.round(Number(raw)||21)));
  if(next===this.skill)return;
  this.skill=next;
  if(this.configured){
   this.skillDirty=true;
   // If a search is running, startPending() applies the option only AFTER
   // stop/bestmove. Do not interleave setoption with an active search.
   if(!this.active)this.flushSkill();
  }
 }
 flushSkill(){
  if(!this.configured||this.closed||this.active||!this.skillDirty)return;
  this.worker.postMessage('setoption name Skill_Level value '+this.skill);
  this.skillDirty=false;
 }
 startPending(){
  if(this.closed||!this.ready||this.active||!this.pending)return;
  this.flushSkill();
  this.flushHash();
  if(this.chess960!==this.pending.chess960){
   this.worker.postMessage('setoption name UCI_Chess960 value '+(this.pending.chess960?'true':'false'));
   this.chess960=this.pending.chess960;
  }
  this.active=this.pending;this.pending=null;this.stopping=false;
  this.records=new Map();this.lastDepth=0;this.lastNodes=0;
  this.worker.postMessage('position fen '+this.active.fen);
  // A 0 ms budget is a depth-one search, not an unbounded go movetime 0.
  this.worker.postMessage(this.active.time===0?'go depth 1':'go movetime '+Math.max(1,Math.round(this.active.time)));
 }
 onLine(line){
  if(this.closed)return;
  if(line.startsWith('info string ERROR:')){this.fail(line);return;}
  if(line==='readyok'){
   if(!this.configured){
    this.configured=true;
    this.worker.postMessage('setoption name Skill_Level value '+this.skill);
    this.worker.postMessage('setoption name MultiPV value '+this.multiPV);
    this.worker.postMessage('setoption name Hash value '+this.hash);
    this.worker.postMessage('setoption name Move_Overhead value '+this.moveOverhead);
   }
   this.ready=true;this.startPending();return;
  }
  if(/^info\s/.test(line)&&this.active){this.collect(line);return;}
  const match=/^bestmove\s+(\S+)/.exec(line);
  if(match&&this.active){
   const req=this.active;
   this.active=null;
   const old=this.stopping;this.stopping=false;
   if(!old){
    const best=match[1],record=this.records.get(1);
    let cp=record?.cp??0;
    // UCI scores are from the current side's perspective.
    if(req.fen.split(/\s+/)[1]==='b')cp=-cp;
    const alternatives=[...this.records.values()].sort((a,b)=>a.rank-b.rank).map(x=>({move:x.move,score:x.cp}));
    if(best!=='0000')this.onResult({id:req.id,move:best,bestMove:best,cp,depth:record?.depth||this.lastDepth,nodes:record?.nodes||this.lastNodes,candidates:alternatives,engineName:'Patricia 5.1 (WASM)'});
    else this.onResult({id:req.id,move:'',mate:true,engineName:'Patricia 5.1 (WASM)'});
   }
   // Apply options deferred while the engine was busy even when there is no
   // replacement search queued. Otherwise a later search can inherit stale
   // Skill_Level/Hash settings.
   this.flushSkill();
   this.flushHash();
   this.startPending();
  }
 }
 collect(line){
  const pv=/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
  const depth=/\bdepth\s+(\d+)/.exec(line);
  const nodes=/\bnodes\s+(\d+)/.exec(line);
  if(nodes)this.lastNodes=Number(nodes[1]);
  if(depth)this.lastDepth=Math.max(this.lastDepth,Number(depth[1]));
  const cp=/\bscore\s+cp\s+(-?\d+)/.exec(line);
  const mate=/\bscore\s+mate\s+(-?\d+)/.exec(line);
  if(!pv||(!cp&&!mate)||!depth||/\b(?:upperbound|lowerbound)\b/.test(line))return;
  const rank=Number(/\bmultipv\s+(\d+)/.exec(line)?.[1]||1);
  const value=cp?Number(cp[1]):(Number(mate[1])>0?31900:-31900);
  const prev=this.records.get(rank);
  if(!prev||Number(depth[1])>=prev.depth)this.records.set(rank,{rank,move:pv[1],cp:value,depth:Number(depth[1]),nodes:this.lastNodes});
 }
 destroy(){
  this.closed=true;this.active=null;this.pending=null;
  this.worker.terminate();
 }
}
