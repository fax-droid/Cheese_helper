// Optional king walk. The worker is independent of play strength and the eval bar.
let walkWorker=null,walkJob=null;
function walkGoal(orientation=state.boardOrientation){
 if(prefs.giveBack)return 'giveback';
 const q=prefs.kingTarget;
 if(!prefs.kingWalk||!/^[a-h][1-8]$/.test(q))return '';
 if(!prefs.kingRelative)return q;
 if(orientation==='white')return q;
 if(orientation!=='black')return '';
 return 'hgfedcba'['abcdefgh'.indexOf(q[0])] + (9-Number(q[1]));
}
function warmWalk(){
 if(!prefs.enabled||!(prefs.kingWalk||prefs.giveBack)||walkWorker)return;
 try{
  const player=walkWorker=new ChessAPlayer('stockfish');
  state.walkReady=false;
  player.readyTask=player.exchange(['uci'],l=>l.trim()==='uciok'?true:undefined,15000).then(()=>{
   if(walkWorker!==player)return false;
   state.walkReady=true;
   return true;
  }).catch(()=>{
   if(walkWorker===player){state.walkReady=false;state.walkStatus='Safety check unavailable';}
   return false;
  });
 }catch(_err){state.walkReady=false;state.walkStatus='Safety check unavailable';}
}
function clearWalk(dispose=false){
 if(dispose||(walkJob?.busy&&walkJob.searching)){
  walkWorker?.close();walkWorker=null;state.walkReady=false;
 }
 walkJob=null;state.walkStatus='';
}
function walkOptions(fen,frc,goal,round){
 const p=ChessMoveCheck.fenRead(fen,frc),target=(8-Number(goal[1]))*16+'abcdefgh'.indexOf(goal[0]);
 const king=p.t===1?'K':'k',from=p.b.indexOf(king);
 const reached=round.reached??=new Set();
 if(p.b[target]==='K'||p.b[target]==='k')reached.add(p.b[target]+goal);
 if(reached.has(king+goal))return {status:'Reached '+goal};
 if(ChessMoveCheck.inCheck(p))return {status:'In check'};
 const dist=(i,j)=>Math.max(Math.abs((i&7)-(j&7)),Math.abs((i>>4)-(j>>4)));
 const length=dist(from,target),choices=[],legal=ChessMoveCheck.legal(p);
 for(const move of legal){
  if(move.flag==='castle')continue;
  const direct=move.f===from,via=direct?move.t:move.f;
  if(dist(via,from)!==1||dist(via,target)>=length)continue;
  if(!direct){
   // Move an adjacent blocker only if that actually opens a legal next step.
   const after=ChessMoveCheck.move(p,move);
   after.t=p.t;after.ep=-1;
   if(!ChessMoveCheck.legal(after).some(x=>x.f===from&&x.t===via&&x.flag!=='castle'))continue;
  }
  const after=ChessMoveCheck.move(p,move);
  if(!ChessMoveCheck.legal(after).length&&!ChessMoveCheck.inCheck(after))continue;
  if(ChessMoveCheck.deadPosition(after))continue;
  const deviation=Math.abs((via&7)-(target&7))+Math.abs((via>>4)-(target>>4));
  choices.push({move:ChessMoveCheck.uci(move),direct,deviation});
 }
 choices.sort((a,b)=>Number(b.direct)-Number(a.direct)||a.deviation-b.deviation);
 // Give each possible route one slot before spending more on the same blocker.
 const seen=new Set(),first=[],rest=[];
 for(const c of choices){
  const key=c.direct?c.move:c.move.slice(0,2);
  (seen.has(key)?rest:first).push(c);seen.add(key);
 }
 return {choices:first.concat(rest).slice(0,6),legal:legal.map(ChessMoveCheck.uci)};
}
function walkSearch(player,fen,roots,replyTo=''){
 const lines=new Map(),count=roots?.length||1;
 const command=replyTo?'go depth 13 nodes 60000':roots?'go depth 10 nodes 80000 searchmoves '+roots.join(' '):'go depth 10 nodes 30000';
 return player.exchange(['setoption name MultiPV value '+count,'position fen '+fen+(replyTo?' moves '+replyTo:''),command],line=>{
  if(line.startsWith('bestmove ')){
   for(const depth of [...lines.keys()].sort((a,b)=>b-a)){
    const row=lines.get(depth);
    if(depth>=6&&row.size===count&&(!roots||roots.every(m=>row.has(m))))
     return {move:line.split(/\s+/)[1],row,depth};
   }
   throw Error('Incomplete safety search');
  }
  if(!line.startsWith('info ')||/upperbound|lowerbound/.test(line))return;
  const d=Number(line.match(/\bdepth (\d+)/)?.[1]),m=line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)\b/)?.[1];
  const score=line.match(/\bscore (cp|mate) (-?\d+)/);
  if(!m||!score||!d)return;
  if(!lines.has(d))lines.set(d,new Map());
  lines.get(d).set(m,{mate:score[1]==='mate',n:Number(score[2]),pv:line.split(/\bpv /)[1]?.trim().split(/\s+/)});
 },4500);
}
function pickWalk(options,baseline,row,goal){
 // All scores come from the same root (side to move), including for Black.
 const value=x=>x.mate?(x.n>0?100000-x.n:-100000-x.n):x.n;
 const best=[...row.values(),baseline].sort((a,b)=>value(b)-value(a))[0];
 const acceptable=x=>x.mate?x.n>0:!best.mate&&x.n>=-65&&(best.n-x.n<=55||x.n>=350);
 const safe=options.filter(c=>row.has(c.move)&&acceptable(row.get(c.move)));
 safe.sort((a,b)=>Number(b.direct)-Number(a.direct)||value(row.get(b.move))-value(row.get(a.move))||a.deviation-b.deviation);
 const choice=safe[0];
 return choice?{move:choice.move,status:(choice.direct?'Walking to ':'Clearing path to ')+goal}:{status:'Risk too high for '+goal};
}
async function assessWalk(job,fen,frc,goal,round){
 const {choices,legal,status}=walkOptions(fen,frc,goal,round);
 if(status)return {status};
 if(!choices.length)return {status:'No safe route to '+goal};
 if(effectiveThinkForPosition<=0)return {status:'No time for safety check'};
 if(!sideMatches(fen))return {status:'Waiting for turn'};
 if(Number.isFinite(state.clockSeconds)&&state.clockSeconds<=5)return {status:'Low clock'};
 warmWalk();
 const player=walkWorker;
 if(!player||!await player.readyTask)throw Error('Safety worker unavailable');
 if(player!==walkWorker||job!==walkJob)return {};
 job.searching=true;
 await player.exchange(['setoption name Hash value 8','setoption name Skill Level value 20',
  'setoption name UCI_Chess960 value '+String(!!frc),'isready'],l=>l.trim()==='readyok'?true:undefined,4000);
 const ref=await walkSearch(player,fen);
 if(!legal.includes(ref.move)||!ref.row.has(ref.move))throw Error('Missing legal reference');
 const roots=[...new Set([ref.move,...choices.map(c=>c.move)])];
 const plan=roots.length===1?ref:await walkSearch(player,fen,roots);
 if(job!==walkJob)return {};
 return pickWalk(choices,ref.row.get(ref.move),plan.row,goal);
}
function startWalk(){
 clearWalk();
 const goal=walkGoal();
 if(!goal||!playingRound)return;
 const job=walkJob={busy:true,id:seq,fen:state.fen,goal};
 job.result=(prefs.giveBack?assessReturn(job,state.fen,state.chess960):
  assessWalk(job,state.fen,state.chess960,goal,playingRound)).catch(()=>{
  if(job===walkJob){walkWorker?.close();walkWorker=null;state.walkReady=false;}
  return {status:'Safety check unavailable'};
 }).finally(()=>{job.busy=false;});
}
function awaitWalk(msg){
 const job=walkJob;
 if(!job||msg.kingPlan||msg.error||!msg.move||job.id!==msg.id||job.fen!==state.fen)return false;
 // A slow check must never stall normal play. Use only a complete result
 // available by the search deadline or when the engine becomes ready.
 const left=Math.max(0,analysisStartedAt+effectiveThinkForPosition-Date.now());
 let timer;
 const budget=new Promise(resolve=>{
  timer=setTimeout(()=>resolve({status:'Safety check timed out'}),left);
 });
 Promise.race([job.result,budget]).then(plan=>{
  clearTimeout(timer);
  if(job===walkJob&&job.id===seq&&job.fen===state.fen&&walkGoal()===job.goal)
   receiveEngineResult({...msg,kingPlan:{...plan,goal:job.goal}});
 });
 return true;
}
