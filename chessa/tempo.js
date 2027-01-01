// Daily windows use the device's wall clock, including local time-zone changes.
function minuteIndex(str){
 const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(str);
 return m?Number(m[1])*60+Number(m[2]):-1;
}
function inDailyWindow(start,end,at){
 const a=minuteIndex(start),b=minuteIndex(end);
 if(a<0||b<0)return false;
 return a===b|| (a<b?at>=a&&at<b:at>=a||at<b);
}
function dailyPermissions(p,date){
 if(!p.schedule)return {moves:true,games:true};
 const now=date||new Date(),minute=60*now.getHours()+now.getMinutes();
 return {moves:inDailyWindow(p.moveStart,p.moveEnd,minute),games:inDailyWindow(p.gameStart,p.gameEnd,minute)};
}
function movesAllowed(){return dailyPermissions(prefs).moves;}
function gamesAllowed(){return dailyPermissions(prefs).games;}
function anyAllowed(){return !prefs.schedule||movesAllowed()||gamesAllowed()&&prefs.autoNewGame;}
function actionAllowed(action){return action==='newgame'?gamesAllowed():movesAllowed();}
function scheduleCheck(){
 const next=dailyPermissions(prefs),old=state.hours;
 state.hours=next;
 if(old&&next.moves===old.moves&&next.games===old.games)return false;
 if(!old&&!prefs.schedule)return false;
 // A window change may clear a pending move. Preserve an observed game and
 // completed actions so opening the second window cannot repeat chat or play.
 if(!old||next.moves!==old.moves){
  const retained=activeGameKey?[activeGameKey,endCandidate,endSeenAt,endHandled,
   postGameRetryFingerprint,postGameRetryStarted,postGameDoneActions,state.boardOrientation]:null;
  movePermissionGeneration++;
  resetEngine();
  if(retained)[activeGameKey,endCandidate,endSeenAt,endHandled,postGameRetryFingerprint,
    postGameRetryStarted,postGameDoneActions,state.boardOrientation]=retained;
 }
 if(old&&!old.games&&next.games&&prefs.autoNewGame&&activeGameKey&&endHandled&&
    endHandled===endCandidate&&endHandled===postGameRetryFingerprint&&!postGameDoneActions.has('newgame')){
  endHandled='';postGameRetryStarted=Date.now();
 }
 if(!anyAllowed()){
  state.live='Offline · outside scheduled hours';
  releaseTabProtection().catch(()=>{});
 }
 return true;
}
function tempoPrefs(s,values){
 for(const k of ['dynamic','schedule','rapidScale','giveBack'])if(typeof values[k]==='boolean')s[k]=values[k];
 for(const k of ['moveStart','moveEnd','gameStart','gameEnd'])
  if(typeof values[k]==='string'&&minuteIndex(values[k])>=0)s[k]=values[k];
 if(Array.isArray(values.openings)){
  const ids=new Set((globalThis.ChessAOpenings?.list||[]).map(o=>o.id));
  s.openings=[...new Set(values.openings.filter(id=>ids.has(id)))];
 }
}
function scaledPreference(){
 if(!prefs.rapidScale||state.chess960||state.isBongcloud||prefs.kingWalk||!state.suggestion)return;
 const rate=globalThis.ChessAHuman?.reading(prefs.engineType,prefs.skill,true)?.rate||0;
 if(!rate)return;
 const id=seq+'|'+prefs.engineType+'|'+prefs.skill+'|'+state.fen;
 if(lastAnalysisResult.scaledKey!==id){
  const pos=ChessMoveCheck.fenRead(state.fen,false);
  const move=ChessAHuman.adjust(pos,ChessMoveCheck.legal(pos),rate);
  lastAnalysisResult.scaledChoice=move?ChessMoveCheck.uci(move):null;
  lastAnalysisResult.scaledKey=id;
 }
 if(lastAnalysisResult.scaledChoice)state.suggestion=lastAnalysisResult.scaledChoice;
 state.strengthMethod+=' · Rapid scale';
}
function bookPreference(){
 if(!prefs.openings?.length||state.chess960||!globalThis.ChessAOpenings)return;
 if(state.isBongcloud||prefs.kingWalk)return;
 const key=seq+'|'+state.fen+'|'+prefs.openings.join(',');
 if(lastAnalysisResult.bookKey!==key){
  lastAnalysisResult.bookKey=key;
  try{lastAnalysisResult.book=ChessAOpenings.pick(state.fen,prefs.openings,false);}
  catch(_e){lastAnalysisResult.book=null;}
 }
 const book=lastAnalysisResult.book;
 if(!book||!ChessMoveCheck.legal(ChessMoveCheck.fenRead(state.fen)).some(m=>ChessMoveCheck.uci(m)===book.move))return;
 state.suggestion=book.move;
 state.strengthMethod='Opening · '+book.name;
}
function noteClockPair(snap){
 const top=ChessClockRules.parse(snap.clockTop),bottom=ChessClockRules.parse(snap.clockBottom);
 state.clockPair={top,bottom,at:Date.now()};
}
function tempoForTurn(p,snap,base,sample=Math.random){
 const normal={budget:base,scale:1,cap:null};
 if(!p.dynamic||!snap?.fen)return normal;
 const us=ChessClockRules.selectedSeconds(snap,'both',snap.fen);
 const them=ChessClockRules.selectedSeconds(snap,snap.fen.split(' ')[1]==='w'?'black':'white',snap.fen);
 if(!Number.isFinite(us)||!Number.isFinite(them))return normal;
 const parts=snap.fen.split(' '),ply=Number(parts[5])||1;
 // Reserve at least a fraction of a second for board interaction. Use less
 // time on forced moves and familiar opening plies. Preserve time in a deficit.
 const reserve=Math.min(3,0.28+us*0.035);
 const usable=Math.max(0,us-reserve)*1000;
 const ratio=Math.max(.45,Math.min(1.25,Math.sqrt((us+3)/(them+3))));
 let complexity=ply<=6?.56:1;
 try{
  const pos=ChessMoveCheck.fenRead(snap.fen,!!snap.chess960);
  const moves=ChessMoveCheck.legal(pos);
  if(moves.length<=1)complexity=.09;
  else if(ChessMoveCheck.inCheck?.(pos)||moves.filter(m=>pos.b[m.t]!=='.').length>=5)complexity=1.18;
  else if(moves.length<8)complexity=.65;
 }catch(_err){}
 const cap=Math.floor(Math.min(usable,usable/Math.max(12,34-.38*ply)*ratio*complexity*(.87+.26*sample())));
 const budget=Math.floor(Math.min(base,cap*.8));
 const scale=Math.min(1,ratio*complexity,Math.max(0,us/20));
 return {budget,scale,cap,us,them};
}
function tempoWait(plan,raw,now){
 if(!plan.dynamic||!prefs.dynamic)return raw;
 const detection=prefs.includeBoardTime&&state.turnTiming?.analysis===plan.analysisAt?state.turnTiming.detected||0:0;
 const remaining=Math.max(0,plan.dynamic.cap-detection-(now-plan.analysisAt));
 const live=Number.isFinite(state.clockSeconds)?Math.max(0,state.clockSeconds*1000-320):Infinity;
 return Math.max(0,Math.floor(Math.min(raw,remaining,live)));
}
function receiveClocks(m,sender){
 if(!prefs.enabled||sender?.tab?.id!==state.tabId||!anyAllowed()||state.gameFinished||
    !state.fen||!['white','black'].includes(m.orientation)||m.orientation!==state.boardOrientation)return;
 const snap={clockTop:String(m.clockTop||'').slice(0,24),clockBottom:String(m.clockBottom||'').slice(0,24),
   orientation:m.orientation,fen:state.fen};
 if(ChessClockRules.parse(snap.clockTop)===null||ChessClockRules.parse(snap.clockBottom)===null)return;
 state.lastClockEvent=Date.now();
 clockModeForSnapshot(snap,state.tabId,new URL(state.tabUrl).origin);
 if(prefs.dynamic&&waitingTimer&&waitingPlan&&waitingPlanTiming(waitingPlan,clockRapidActive).wait+Date.now()+10<waitingPlan.armedDueAt)
  armWaitingPlan(waitingPlan);
}
function pollingNeeded(){
 // Ticking clocks already feed the lightweight clock handler. Keep a periodic
 // reconciliation even if an observer is disconnected or the tab goes idle.
 return !state.lastClockEvent||Date.now()-state.lastClockEvent>2200||Date.now()-(state.lastBoardRead||0)>10000||
   state.gameFinished||state.thinking||movePending||!state.fen||!lastCompleted||
   (prefs.engineType==='patricia'&&prefs.skill<=20&&sideMatches(state.fen)&&!state.suggestion&&
    !patriciaMoveResult&&lastAnalysisResult?.id===seq);
}
function scheduleBoundary(){
 if(!prefs.enabled||!prefs.schedule)return;
 if(scheduleCheck())poll().catch(()=>{});
}
