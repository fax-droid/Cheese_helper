// Optional playing policy. Keep the evaluator's score independent from this suggestion.
const returnValues={P:1,N:3,B:3,R:5,Q:9,p:-1,n:-3,b:-3,r:-5,q:-9};
function materialFor(pos,side=pos.t){
 let total=0;
 for(let r=0;r<8;r++)for(let f=0;f<8;f++)total+=returnValues[pos.b[16*r+f]]||0;
 return side*total;
}
function returnOptions(pos){
 const check=ChessMoveCheck,initial=materialFor(pos);
 const choices=[];
 for(const m of check.legal(pos)){
  const after=check.move(pos,m),accept=new Map();
  for(const reply of check.legal(after,true)){
   if(reply.flag!=='ep'&&after.b[reply.t]==='.')continue; // quiet promotion
   const next=check.move(after,reply),remaining=materialFor(next,pos.t);
   if(remaining>=initial)continue; // even trades and winning recaptures are not gifts
   const direct=reply.flag==='ep'?m.t===reply.t+16*after.t:m.t===reply.t;
   const exact=check.deadPosition(next);
   accept.set(check.uci(reply),{remaining,direct,exact,next});
  }
  if(!accept.size)continue;
  const takes=[...accept.values()];
  const forced=takes.some(r=>r.exact)&&check.legal(after).length===1;
  const rank=Math.min(...takes.map(r=>Math.abs(r.remaining)+(r.remaining<0?5:0)+(r.direct?0:1)));
  choices.push({move:check.uci(m),accept,forced,rank});
 }
 choices.sort((a,b)=>Number(b.forced)-Number(a.forced)||a.rank-b.rank);
 return choices;
}
function scoreForMover(row){
 if(!row||!Number.isFinite(row.n))return -Infinity;
 return row.mate?(row.n>0?30000:-30000):row.n;
}
// Confirm that the principal variation includes taking material and that the
// natural following move does not simply win it back. Refusals are legal too.
function acceptedOffer(candidate,pv,lead){
 const take=candidate.accept.get(pv?.[0]);
 if(!take)return null;
 if(take.exact)return take;
 const legal=ChessMoveCheck.legal(take.next);
 if(!legal.length)return ChessMoveCheck.inCheck(take.next)?null:take;
 const follow=legal.find(m=>ChessMoveCheck.uci(m)===pv[1]);
 if(!follow)return null;
 return materialFor(ChessMoveCheck.move(take.next,follow),take.next.t)<lead?take:null;
}
async function assessReturn(job,fen,frc){
 const check=ChessMoveCheck,pos=check.fenRead(fen,frc),lead=materialFor(pos);
 const valid=()=>job===walkJob&&job.id===seq&&state.fen===fen&&prefs.enabled&&prefs.giveBack&&
  !state.gameFinished&&sideMatches(fen)&&movesAllowed();
 const remaining=()=>analysisStartedAt+effectiveThinkForPosition-Date.now();
 const stop=status=>({status});
 if(!valid())return stop('Waiting for turn');
 if(Number.isFinite(state.clockSeconds)&&state.clockSeconds<=5)return stop('Low clock');
 const options=returnOptions(pos);
 const forced=options.find(c=>c.forced);
 if(lead>0&&forced)return {move:forced.move,status:'Forced draw after capture',offer:true};
 if(!options.length)return stop('No material to offer');
 if(remaining()<120)return stop('Too little time to verify');
 warmWalk();
 const player=walkWorker;
 if(!player||!await player.readyTask)throw Error('Safety worker unavailable');
 if(!valid()||player!==walkWorker||remaining()<100)return stop('Safety check still warming up');
 job.searching=true;
 await player.exchange(['setoption name Hash value 8','setoption name Skill Level value 20',
  'setoption name UCI_Chess960 value '+String(!!frc),'isready'],l=>l.trim()==='readyok'?true:undefined,4000);
 if(!valid())return {};
 const ref=await walkSearch(player,fen);
 if(!valid()||!ref.row.has(ref.move)||!check.legal(pos).some(m=>check.uci(m)===ref.move))return {};
 const baseline=scoreForMover(ref.row.get(ref.move));
 if(baseline<0)return stop('Defending a worse position');
 if(lead<=0&&baseline<200)return stop('No material or clear positional lead');
 if(forced)return {move:forced.move,status:'Forced draw after capture',offer:true};
 // Explore the best-looking groups in order, never committing a partial MultiPV.
 // Scores at this root are for the mover, regardless of board orientation.
 for(let start=0;start<options.length&&remaining()>=110;start+=5){
  const group=options.slice(start,start+5);
  const search=await walkSearch(player,fen,group.map(c=>c.move));
  if(!valid())return {};
  const safe=group.filter(c=>{
   const row=search.row.get(c.move);
   return search.depth>=7&&scoreForMover(row)>=0&&acceptedOffer(c,row.pv?.slice(1),lead);
  });
  // Prefer reducing the surplus and leave little premium for a large advantage.
  safe.sort((a,b)=>a.rank-b.rank||scoreForMover(search.row.get(a.move))-scoreForMover(search.row.get(b.move)));
  for(const choice of safe){
   if(remaining()<70)return stop('No time for second check');
   // Unrestricted opponent search includes declining the offer. Reverse the
   // perspective because the opponent is now the side to move.
   const proof=await walkSearch(player,fen,null,choice.move);
   if(!valid())return {};
   const row=proof.row.get(proof.move);
   if(proof.depth<9||!row||row.pv?.[0]!==proof.move||scoreForMover(row)>0)continue;
   const take=acceptedOffer(choice,row.pv,lead);
   if(!take||remaining()<0)continue;
   const amount=lead-take.remaining;
   return {move:choice.move,offer:true,status:'Offering '+amount+' point'+(amount===1?'':'s')+
    ' · '+choice.move+' '+proof.move+' · depth '+proof.depth};
  }
 }
 return stop('No safe return verified');
}
function applyReturn(){
 if(!prefs.giveBack||!state.suggestion)return false;
 const plan=lastAnalysisResult.kingPlan;
 if(plan?.goal==='giveback'&&plan.offer&&plan.move){
  const pos=ChessMoveCheck.fenRead(state.fen,state.chess960);
  if(ChessMoveCheck.legal(pos).some(m=>ChessMoveCheck.uci(m)===plan.move)){
   state.suggestion=plan.move;
   state.strengthMethod='Give back · '+plan.status;
   return true;
  }
 }
 // Never manufacture a mistake when a safe offer was not verified. If up
 // material or clearly winning, keep the unrestricted analysis move instead.
 const pos=ChessMoveCheck.fenRead(state.fen,state.chess960);
 if(materialFor(pos)<=0&&!(Number.isFinite(state.cp)&&state.cp*pos.t>=200))return false;
 if(state.bestMove&&ChessMoveCheck.legal(pos).some(m=>ChessMoveCheck.uci(m)===state.bestMove)){
  state.suggestion=state.bestMove;
  state.strengthMethod='Give back · '+(plan?.status||'No verified offer');
 }
 return true;
}
