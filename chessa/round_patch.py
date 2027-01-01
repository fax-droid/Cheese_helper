"""Apply position, input, and postgame fixes to the pinned upstream add-on."""
def apply(bg,edit):
    # One opening override per verified game, shared by manual and automatic play.
    edit(bg," if(bongcloud){"," if(bongcloud && !(playingRound?.used && fen===state.fen)){")
    edit(bg,"function updatePlayedMove(){",r"""function updatePlayedMove(){
 state.isBongcloud=false;""")
    edit(bg,"  state.live='Best analysis: '",r"""  state.isBongcloud=/^Bongcloud/.test(state.strengthMethod||'');
  if(state.isBongcloud&&playingRound)playingRound.offered=state.suggestion;
  state.live='Best analysis: '""")
    edit(bg,"  state.gameFinished=false;state.terminalReason='';",r"""  observeRound(snap);
  state.gameFinished=false;state.terminalReason='';""")
    edit(bg," state.gameFinished=true;state.terminalReason=reason;",r""" markRoundFinished();
 state.gameFinished=true;state.terminalReason=reason;""")
    edit(bg,r""" movePending=true;
 try{""",r""" const round=playingRound;
 const override=!!state.isBongcloud&&move===state.suggestion&&fen===state.fen;
 if(override&&round?.used)return {ok:false,error:'Opening move already played.',attempts:[]};
 movePending=true;
 try{""")
    edit(bg,r""" return await commitLocal(id,fen,move,maySubmit);
 }finally{movePending=false;}""",r""" const result=await commitLocal(id,fen,move,maySubmit);
 if(result.ok&&result.verified&&override&&round){
  round.used=true;
  if(round===playingRound){
   state.bongcloudPlayed=true;state.isBongcloud=false;
   if(state.fen===fen){state.suggestion='';lastCompleted='';lastFen='';}
  }
 }
 return result;
 }finally{movePending=false;requestFastPoll(25);}""")
    edit(bg,"observedAt=0;movePending=false;analysisStartedAt=0;","observedAt=0;state.suggestion='';state.isBongcloud=false;analysisStartedAt=0;")
    # Move preflight and verification.
    edit(bg,"if(!start.fen||!samePosition(start.fen,fen))","if(!snapshotMatches(start,fen))")
    edit(bg,"if(!fresh.fen||!samePosition(fresh.fen,fen))","if(!snapshotMatches(fresh,fen))")
    edit(bg,"targetPlacement,deadlineMs=3200){",r"""targetPlacement,deadlineMs=3200,reply=null,tabUrl=''){
 let nextBoard='',replySeenAt=0;""")
    edit(bg,"  await settleDelay(160);","  await settleDelay(nextBoard?85:160);")
    edit(bg,"  if(snap.placement===targetPlacement){",r"""  if(tabUrl&&state.tabUrl!==tabUrl)return {ok:false,reason:'Game changed during verification.',abort:true};
  if(reply&&snap.placement!==targetPlacement&&snap.placement!==initialPlacement&&reply(snap)){
   if(nextBoard!==snap.placement){nextBoard=snap.placement;replySeenAt=Date.now();}
   else if(Date.now()-replySeenAt>=150)return {ok:true,reply:true};
   continue;
  }
  nextBoard='';
  if(snap.placement===targetPlacement){""")
    edit(bg,"   if(sawTarget)return {ok:false,reason:'The board briefly showed the move but reverted. Server may have rejected it.',abort:true};","   if(sawTarget&&snap.placement===initialPlacement)return {ok:false,reason:'The board briefly showed the move but reverted. Server may have rejected it.',abort:true};")
    edit(bg," return {ok:false,reason:sawTarget?"," return {ok:false,abort:sawTarget,reason:sawTarget?")
    edit(bg," const methods=t.hidden||start.hidden?['DOM click']:['DOM click','DOM drag'];",r""" const game=playingRound;
 const methods=t.hidden||start.hidden?['DOM click']:game?.inputMethod==='DOM drag'?['DOM drag','DOM click']:['DOM click','DOM drag'];
 const isReply=replyValidator(fen,uci,state.chess960);
 const boardUrl=state.tabUrl;""")
    edit(bg,"if(!res.ok){attempts.push({method,ok:false,error:res.error||'Failed to dispatch input.'});if(res.retryable)return {ok:false,error:res.error,retryable:true,attempts};continue;}",r"""if(!res.ok){
     if(res.retryable)return {ok:false,error:res.error,retryable:true,attempts};
     attempts.push({method,ok:false,error:res.error||'Failed to dispatch input.'});continue;
   }""")
    edit(bg,"   const verification=await verifyAttempt(id,start.placement,targetPlacement);",r"""   // If the visible board did not react to a click, verify the original position
   // again before falling back to drag. A changing board must never be clicked twice.
   const timeout=method==='DOM click'&&methods.length===2&&!uci[4]?900:3200;
   const verification=await verifyAttempt(id,start.placement,targetPlacement,timeout,isReply,boardUrl);""")
    edit(bg,"   if(verification.ok)return {ok:true,method,verified:true,attempts};",r"""   if(verification.ok){
    if(game)game.inputMethod=method;
    return {ok:true,method,verified:true,attempts};
   }""")
    edit(bg," const backoff=Math.min(6000,700*Math.pow(1.65,Math.min(retries,5)));",r""" if(requestId!==seq||permissionGeneration!==movePermissionGeneration||state.tabId!==tabId||!prefs.enabled||!prefs.automove||state.suggestion!==move)return;
 if(didAttempt&&puzzleMoveFailedAttempts.count>=4){
  state.live='Move not confirmed after four attempts. Use Refresh to retry.';return;
 }
 const backoff=didAttempt?Math.min(6000,700*Math.pow(1.65,Math.min(retries,5))):350;""")
    # Invalidate old plans before the first async settings write.
    edit(bg," const thinkBudget=ChessClockRules.budget(prefs.think,rapid,prefs.clockBoostDivisor);"," const thinkBudget=Math.min(plan.appliedBudget??Infinity,ChessClockRules.budget(prefs.think,rapid,prefs.clockBoostDivisor));")
    edit(bg,"analysisAt:analysisStartedAt,queuedAt:Date.now(),rawExtraDelayMs:","analysisAt:analysisStartedAt,appliedBudget:clockRapidActive&&state.clockSeconds>0&&state.clockSeconds<=20&&state.fen===lastFen?effectiveThinkForPosition:undefined,queuedAt:Date.now(),rawExtraDelayMs:")
    edit(bg,"  if(['enabled','automove','side','skill','bongcloud','engineType','enginePath','forceChess960'].some(k=>old[k]!==prefs[k]))movePermissionGeneration++;",r"""  if(['enabled','automove','side','skill','bongcloud','engineType','enginePath','forceChess960','delayFrom','delayTo','think','halveAtTen','clockBoostThreshold','clockBoostDivisor'].some(k=>old[k]!==prefs[k])){
   movePermissionGeneration++;
   if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
   waitingPlan=null;
  }""")
    edit(bg,r"""if(!prefs.automove&&waitingTimer){
      clearTimeout(waitingTimer);waitingTimer=null;waitingPlan=null;""",r"""if(!prefs.automove&&old.automove&&state.suggestion){
      waitingPlan=null;""")
    edit(bg,"delayChanged&&prefs.automove)&&state.suggestion&&state.fen&&sideMatches(state.fen)&&!state.thinking)","delayChanged&&prefs.automove)&&state.suggestion&&state.fen&&sideMatches(state.fen)&&!state.thinking&&!movePending&&lastAnalysisResult&&state.fen===lastCompleted)")
    edit(bg,"setInterval(()=>{poll().catch(()=>{});},1800);",r"""setInterval(()=>{poll().catch(()=>{});},1800);
// A clock-only change may not mutate the board. Sample it while acceleration is enabled.
setInterval(()=>{if(prefs.enabled&&prefs.halveAtTen&&state.tabId!=null&&!state.gameFinished&&!pollBusy)poll().catch(()=>{});},400);""")
    # Localized puzzle and postgame controls.
    edit(bg,"continue(?: training)?|next puzzle|next exercise|weiter(?:trainieren)?","continue(?: training| the streak)?|next puzzle|next exercise|training fortsetzen|erfolgsserie fortsetzen|weiter(?:trainieren)?")
    edit(bg,r"""  for(const el of candidates){
   const labels=[el.textContent""",r"""  const quick=[...document.querySelectorAll('.mchat__presets > span')];
  const matchesQuick=el=>[el.textContent,el.getAttribute?.('title')].some(s=>exact.test(String(s||'').trim()));
  const disabled=el=>el.disabled||el.classList?.contains?.('disabled')||el.getAttribute?.('aria-disabled')==='true';
  if(quick.some(el=>matchesQuick(el)&&disabled(el)))return {ok:true,action:text.toLowerCase(),mode:'already-used'};
  const presets=quick.filter(el=>visible(el)&&!disabled(el));
  for(const el of [...presets,...candidates]){
   const labels=[el.textContent""")
    edit(bg,"  const {el,scope}=found;",r"""  const {el,scope}=found;
  if(String(el.isContentEditable?el.textContent:el.value||'').trim())return {ok:false,error:'Chat draft left untouched.'};""")
    edit(bg,"  const label=labelOf(el), low=label.toLowerCase();",r"""  const label=labelOf(el), low=label.toLowerCase();
  if(el.matches?.('.follow-up .rematch.me'))return {score:0,mode:'',label};
  if(el.matches?.('.follow-up .rematch.glowing:not(.me)')&&/rematch|revanche|rückspiel/i.test(label))return {score:1000,mode:'accept-rematch',label};""")
    edit(bg,"|returmatch|revanch)","|returmatch|revanch(?:e)?)")
    edit(bg,"state.strengthMethod='Chess960 · Patricia 5.1 full-strength fallback';","state.strengthMethod=(/^Bongcloud/.test(choice.method)?'Bongcloud · ':'')+'Chess960 · Patricia 5.1 full-strength fallback';")
    edit(bg,"if(prefs.engineType==='patricia')restartPatriciaMoveAtCurrentPosition();","if(prefs.engineType==='patricia'&&old.skill!==prefs.skill)restartPatriciaMoveAtCurrentPosition();")
    edit(bg," const until=Date.now()+deadlineMs;"," let until=Date.now()+deadlineMs;")
    edit(bg,"   if(!targetSince)targetSince=Date.now();","   if(!targetSince){targetSince=Date.now();until=Math.max(until,targetSince+850);}")
    edit(bg,"ggOnLoss:false,wpOnWin:false,","ggOnLoss:false,wpOnWin:false,ggOnWin:false,")
    edit(bg,"'ggOnLoss','wpOnWin','halveAtTen'","'ggOnLoss','wpOnWin','ggOnWin','halveAtTen'")
    edit(bg," !prefs.ggOnLoss && !prefs.wpOnWin)return false;"," !prefs.ggOnLoss && !prefs.wpOnWin && !prefs.ggOnWin)return false;")
    edit(bg,"  prefs=normalizeSettings(patch);",r"""  if(patch.ggOnWin===true)patch.wpOnWin=false;
  else if(patch.wpOnWin===true)patch.ggOnWin=false;
  prefs=normalizeSettings(patch);""")
    edit(bg,"    }else{state.postGame='Pressed '+action+detail+'.';await sleep(120);}",r"""    }else{
     state.postGame=result.mode==='already-used'?'Chat preset was already used.':'Requested '+action.toUpperCase()+detail+'. Delivery is not confirmed.';
     await sleep(120);
    }""")
    edit(bg,"   state.postGame='Waiting for '+stillPending.join(', ')+' continuation control…';","   state.postGame=stillPending.some(a=>a==='gg'||a==='wp')?'Waiting for an available chat preset or writable chat…':'Waiting for '+stillPending.join(', ')+' continuation control…';")
    edit(bg,r"""  endHandled=fingerprint;
  state.postGame='Post-game continuation timed out after '""",r"""  endHandled=fingerprint;
  if(stillPending.every(a=>a==='gg'||a==='wp')){state.postGame='Chat unavailable. No message sent.';return true;}
  state.postGame='Post-game continuation timed out after '""")
    edit(bg,"  state.gameFinished=false;state.terminalReason='';","  state.gameFinished=false;state.terminalReason='';state.chatStatus='';")
    edit(bg,r"""    }else{
     state.postGame=result.mode==='already-used'?""",r"""    }else{
     state.chatStatus=state.postGame=result.mode==='already-used'?""")
    edit(bg,"   }else pending.push(action);",r"""   }else{
    if(action==='gg'||action==='wp')state.chatStatus=result.error||'No available chat control.';
    pending.push(action);
   }""")
    edit(bg,"bongcloud:false,side:","bongcloud:false,kingWalk:false,kingRelative:true,kingTarget:'a3',side:")
    edit(bg,"'voice','bongcloud','forceChess960'","'voice','bongcloud','kingWalk','kingRelative','forceChess960'")
    edit(bg," if(typeof values.enginePath==='string')",r""" if(typeof values.kingTarget==='string'&&/^[a-h][1-8]$/i.test(values.kingTarget.trim()))s.kingTarget=values.kingTarget.trim().toLowerCase();
 if(s.giveBack&&(s.kingWalk||s.bongcloud)){
  if(values.giveBack===true){s.kingWalk=false;s.bongcloud=false;}
  else s.giveBack=false;
 }
 if(s.kingWalk&&s.bongcloud){if(values.bongcloud===true&&values.kingWalk!==true)s.kingWalk=false;else s.bongcloud=false;}
 if(typeof values.enginePath==='string')""")
    edit(bg,"'side','skill','bongcloud','engineType','enginePath','forceChess960','delayFrom'","'side','skill','bongcloud','kingWalk','kingTarget','kingRelative','engineType','enginePath','forceChess960','delayFrom'")
    edit(bg,"old.forceChess960!==prefs.forceChess960)resetEngine();","old.forceChess960!==prefs.forceChess960||old.kingWalk!==prefs.kingWalk||old.kingTarget!==prefs.kingTarget||old.kingRelative!==prefs.kingRelative)resetEngine();")
    edit(bg,"function resetEngine(){cancelPackedSearch(true);","function resetEngine(){clearWalk(true);cancelPackedSearch(true);")
    edit(bg,"function stopForTerminal(fen,reason){",r"""function stopForTerminal(fen,reason){
 clearWalk(true);""")
    edit(bg,"if(!flipped||(prefs.side!=='top'&&prefs.side!=='bottom'))return false;",r"""if(!flipped||(prefs.side!=='top'&&prefs.side!=='bottom'&&!(prefs.kingWalk&&prefs.kingRelative)))return false;
 clearWalk();""")
    edit(bg,"effectiveThinkForPosition=state.effectiveThinkMs;state.live=","effectiveThinkForPosition=state.effectiveThinkMs;startWalk();state.live=")
    edit(bg,r""" if(msg.id!==seq||!prefs.enabled||state.gameFinished)return;
 state.thinking=false;""",r""" if(msg.id!==seq||!prefs.enabled||state.gameFinished)return;
 if((prefs.kingWalk||prefs.giveBack)&&awaitWalk(msg))return;
 state.walkStatus=msg.kingPlan?.status||'';
 state.thinking=false;""")
    edit(bg,"  state.isBongcloud=/^Bongcloud/",r"""  const plan=lastAnalysisResult.kingPlan;
  if(plan?.move&&prefs.kingWalk&&plan.goal===walkGoal()){
   state.suggestion=plan.move;
   state.strengthMethod='King walk · '+plan.status;
  }
  state.isBongcloud=/^Bongcloud/""")
    edit(bg,"if(!snapshotMatches(start,fen))",r"""if(prefs.kingWalk&&prefs.kingRelative&&walkGoal(start.orientation)!==walkGoal())return {ok:false,error:'King target changed with board orientation.',attempts};
   if(!snapshotMatches(start,fen))""")
    edit(bg,"if(!snapshotMatches(fresh,fen))",r"""if(prefs.kingWalk&&prefs.kingRelative&&walkGoal(fresh.orientation)!==walkGoal())return {ok:false,error:'King target changed with board orientation.',attempts};
   if(!snapshotMatches(fresh,fen))""")
    edit(bg,"kingRelative:true,kingTarget:","kingRelative:true,includeBoardTime:true,kingTarget:")
    edit(bg,"'kingWalk','kingRelative','forceChess960'","'kingWalk','kingRelative','includeBoardTime','forceChess960'")
    edit(bg,"'kingTarget','kingRelative','engineType'","'kingTarget','kingRelative','includeBoardTime','engineType'")
    edit(bg,"old.kingRelative!==prefs.kingRelative)resetEngine();","old.kingRelative!==prefs.kingRelative||old.includeBoardTime!==prefs.includeBoardTime)resetEngine();")
    edit(bg,"function resetEngine(){clearWalk(true);","function resetEngine(){turnSignal=null;positionDetectedAt=0;state.turnTiming=null;state.lastTiming=null;clearWalk(true);")
    edit(bg,r"""  if(!positionDetectedAt)positionDetectedAt=Date.now();
  prewarmPatriciaWorkers();
  requestFastPoll(25);""",r"""  const now=Date.now(),stamp=Number(m.changedAt);
  if(!positionDetectedAt)positionDetectedAt=stamp>now-1800&&stamp<=now?stamp:now;
  if(m.running==='w'||m.running==='b')turnSignal={side:m.running,at:stamp>now-1800&&stamp<=now?stamp:now,tab:sourceId};
  prewarmPatriciaWorkers();
  requestFastPoll(3);""")
    edit(bg,"if(/animat|incomplete|side to move/i.test(state.live))requestFastPoll(90);","if(/animat|incomplete|side to move/i.test(state.live))requestFastPoll(38);")
    edit(bg,"   state.detectLatencyMs=positionDetectedAt?Math.max(0,Date.now()-positionDetectedAt):0;positionDetectedAt=0;",r"""   const now=Date.now();
   const clockStart=turnSignal?.tab===state.tabId&&turnSignal.side===snap.fen.split(' ')[1]&&now-turnSignal.at<1800?turnSignal.at:0;
   const firstChange=positionDetectedAt&&now-positionDetectedAt<1300?positionDetectedAt:0;
   const start=clockStart||firstChange||observedAt;
   state.detectLatencyMs=start>0&&start<=now&&now-start<1800?now-start:0;
   state.turnSignal=clockStart?'clock':'board';
   turnSignal=null;positionDetectedAt=0;""")
    edit(bg,"effectiveThinkForPosition=state.effectiveThinkMs;startWalk();",r"""effectiveThinkForPosition=state.effectiveThinkMs;
  // Charge the local turn detection overhead to analysis only. The random
  // wait is always sampled separately and never used to pay for an overrun.
  const detected=state.detectLatencyMs||0;
  if(prefs.includeBoardTime&&sideMatches(lastFen))
   effectiveThinkForPosition=Math.max(0,effectiveThinkForPosition-detected);
  state.turnTiming={id:seq,analysis:analysisStartedAt,detected,source:state.turnSignal,requested:prefs.think,
    effective:state.effectiveThinkMs,budget:effectiveThinkForPosition};
  startWalk();""")
    edit(bg,"appliedBudget:clockRapidActive&&state.clockSeconds>0&&state.clockSeconds<=20&&state.fen===lastFen?effectiveThinkForPosition:undefined","appliedBudget:state.turnTiming?.id===seq?effectiveThinkForPosition:undefined")
    edit(bg," plan.armedDueAt=Date.now()+timing.wait;",r""" const now=Date.now();
 plan.armedDueAt=Math.min(plan.armedDueAt??Infinity,now+timing.wait);
 const stats=state.turnTiming;
 if(stats?.id===plan.requestId){
  stats.search=plan.queuedAt-plan.analysisAt;
  stats.delay=timing.extraDelay;
  stats.due=plan.armedDueAt;
  stats.wait=Math.max(0,plan.armedDueAt-Math.max(plan.queuedAt,plan.analysisAt+Math.min(plan.appliedBudget??Infinity,ChessClockRules.budget(prefs.think,clockRapidActive,prefs.clockBoostDivisor))));
 }""")
    edit(bg,r""" },timing.wait);
}
function scheduleAutoMove""",r""" },Math.max(0,plan.armedDueAt-Date.now()));
}
function scheduleAutoMove""")
    edit(bg,"if(movePending)return {ok:false,error:'A move is already being submitted or verified.',attempts:[]};","if(movePending)return {ok:false,error:'A move is already being submitted or verified.',retryable:true,attempts:[]};")
    edit(bg,r"""   let res;
   try{
     const outputs=await browser.scripting.executeScript({target:{tabId:id},world:'MAIN',func:putLocalMove""",r"""   let res;
   const sentAt=Date.now(),stats=state.turnTiming;
   try{
     const outputs=await browser.scripting.executeScript({target:{tabId:id},world:'MAIN',func:putLocalMove""")
    edit(bg,"    if(game)game.inputMethod=method;",r"""    if(game)game.inputMethod=method;
    if(stats?.id===seq&&stats.due&&stats===state.turnTiming){
     state.lastTiming={...stats,move:uci,total:sentAt-stats.analysis+stats.detected,late:sentAt-stats.due,verify:Date.now()-sentAt};
    }""")
    edit(bg,"  await settleDelay(nextBoard?85:160);",r"""  const remaining=nextBoard?150-(Date.now()-replySeenAt):targetSince?650-(Date.now()-targetSince):160;
  await settleDelay(Math.max(10,Math.min(nextBoard?85:160,remaining)));""")
    edit(bg,"if(nextBoard!==snap.placement){nextBoard=snap.placement;replySeenAt=Date.now();}","if(nextBoard!==snap.placement){nextBoard=snap.placement;replySeenAt=Date.now();until=Math.max(until,replySeenAt+300);}")
    edit(bg,"endSeenAt=Date.now();state.postGame='Result detected; verifying…';return true;","endSeenAt=Date.now();state.postGame='Result detected; verifying…';requestFastPoll(655);return true;")
    edit(bg,"  requestFastPoll(3);return {ok:true};","  requestFastPoll(m.running==='w'||m.running==='b'?3:25);return {ok:true};")
    edit(bg,"  if(lastCompleted===lastFen||queued)return;",r"""  if(lastCompleted===lastFen||queued){
   if(!recoverStalledSearch())return;
  }""")
    edit(bg,"worker.onerror=e=>{state.live='Engine worker failed: '+e.message;state.thinking=false;queued=false;};",r"""const activeWorker=worker;
 worker.onerror=e=>{
  if(worker!==activeWorker)return;
  state.live='Engine worker failed: '+e.message;activeWorker.terminate();worker=null;state.thinking=false;queued=false;
 };""")
    edit(bg,"state.lastTiming=null;clearWalk(true);cancelPackedSearch(true);","state.lastTiming=null;clearWalk(!prefs.enabled||!(prefs.kingWalk||prefs.giveBack));cancelPackedSearch(true);")
    edit(bg,"function prewarmPatriciaWorkers(){",r"""function prewarmPatriciaWorkers(){
 if(prefs.enabled&&prefs.kingWalk&&!state.gameFinished)warmWalk();""")
