// Run inside the generated controller before identifier minification. No network.
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(0,'utf8');
const event={addListener(){}};
const context={
 domain:process.argv[2],URL,
 browser:{runtime:{onMessage:{addListener:fn=>context.browser.listener=fn}},tabs:{onRemoved:event,onUpdated:event}},
 ChessMoveCheck:{fenRead:()=>({}),legal:()=>['e2e4','g1f3'],uci:m=>m,deadPosition:()=>false,move:x=>x,toPlacement:()=> 'target'},
 ChessClockRules:{budget:x=>x},setInterval(){},setTimeout:cb=>cb,clearTimeout(){}
};
async function regression(){
 await initialized;
 const check=(v,why)=>{if(!v)throw Error(why)};
 const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 const page='http://www.'+domain+'/game';
 function start(key){
  resetEngine();
  prefs={...DEFAULTS,engineType:key,side:'white',skill:12,delayTo:0};
  state.tabId=1;state.tabUrl=page;
  lastFen=state.fen=fen;
  state.lastMethod='';state.attempts=[];
  analysisStartedAt=1000;effectiveThinkForPosition=500;
  queued=state.thinking=true;
  receiveEngineResult({id:seq,move:'e2e4',cp:15,packedKey:key,packedLevel:12,packedChoice:''});
 }
 for(const [key,reply] of [['patricia',null],['patricia',''],['patricia','a1a8'],['maia',null]]){
  start(key);
  const old=seq,tag=key+' '+JSON.stringify(reply);
  if(reply!==null)receivePatriciaMove({id:old,move:reply});
  check(lastCompleted===fen&&!state.suggestion&&!waitingTimer,tag+' unexpected input');
  check(!recoverStalledSearch(1501),tag+' premature restart');
  movePending=true;
  check(!recoverStalledSearch(30000),tag+' interrupted input');
  movePending=false;
  check(recoverStalledSearch(30000)&&seq!==old&&!lastCompleted&&!queued,tag+' no restart');
  receiveEngineResult({id:old,move:'d2d4',cp:0});
  receivePatriciaMove({id:old,move:'g1f3'});
  check(!lastAnalysisResult&&!patriciaMoveResult&&!waitingTimer,tag+' stale reply');
  queued=true;
  check(!recoverStalledSearch(60000),tag+' repeated restart');
 }
 const normal={fen,page,orientation:'white',placement:fen.split(' ')[0]};
 browser.tabs.get=async()=>({id:1,url:page});
 let sent=0;
 browser.scripting={executeScript:async()=>{sent++;return [{result:{ok:true}}]}};
 verifyAttempt=async()=>({ok:true});
 for(const step of [1,2]){
  for(const error of ['Board is incomplete during redraw.','Waiting for reliable side to move','No visible board','interrupted']){
   start('patricia');sent=0;
   let reads=0;
   snapshot=async()=>{
    if(++reads!==step)return normal;
    if(error==='interrupted')throw Error(error);
    return {fen:'',page,error};
   };
   receivePatriciaMove({id:seq,move:'g1f3'});
   check(state.suggestion==='g1f3'&&!recoverStalledSearch(30000),'lost scheduled move');
   await waitingTimer();
   check(!sent&&waitingTimer,error+' failed to retry '+step);
   await waitingTimer();
   for(let i=0;i<30;i++)await Promise.resolve();
   check(sent===1&&state.lastMethod==='DOM click'&&!waitingTimer&&!recoverStalledSearch(60000),'move lost or repeated '+step+' '+state.live);
  }
 }
 state.lastClockEvent=Date.now();state.lastBoardRead=Date.now()-1900;
 check(pollingNeeded(),'clock ticks hid a missed board update');
 prefs.automove=false;
 check(!pollingNeeded(),'unnecessary board read while idle');
 for(const issued of [true,false]){
  for(const saveFirst of [true,false]){
   start('patricia');
   prewarmPatriciaWorkers=()=>{};
   let release,hold,blocked;
   const paused=new Promise(r=>blocked=r);
   const pause=()=>new Promise(r=>{release=r;blocked()});
   snapshot=async()=>{if(!issued)await pause();return normal};
   verifyAttempt=async()=>{await pause();return {ok:false,abort:true,reason:'rollback'}};
   save=async()=>{if(!saveFirst)await new Promise(r=>{hold=r})};
   sent=0;
   receivePatriciaMove({id:seq,move:'g1f3'});
   const task=waitingTimer();
   await paused;
   const changed=browser.listener({type:'UPDATE',prefs:{delayTo:1},changedKeys:['delayTo']},{});
   if(saveFirst)await changed;
   else await Promise.resolve();
   release();await task;
   if(!saveFirst){hold();await changed}
   check(sent===Number(issued)&&!!waitingTimer===!issued,'settings race '+issued+' '+saveFirst);
  }
 }
 return 'PASS '+domain+' preflight recovery, lost workers, clock polling, settings races and rollback';
}
const watchdog=setTimeout(()=>{throw Error('controller test hung')},5000);
vm.runInNewContext(source+'\npoll=async()=>{};\n'+regression+'\nregression()',context)
 .then(msg=>{clearTimeout(watchdog);console.log(msg)});
