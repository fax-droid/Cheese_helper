'use strict';
const $=id=>document.getElementById(id);
let storedCapabilities={}, capabilities=null, strengthByEngine={},saveTimer=null;
let manualEngineColor='black', lastObserved=null, lastSession=null, localCommandError='';
let lastSessionTab=false, lastOrientationWarning=false, lastSessionAutoColor=false, lastSessionAutoTop=false;
const oppositeColor=color=>color==='white'?'black':color==='black'?'white':null;
const prettyColor=color=>color==='white'?'White':color==='black'?'Black':'Unknown';
function detectedColor(observed){
  const c=observed?.bottomColor||observed?.orientation;
  return c==='white'||c==='black'?c:null;
}
function updateColorUI(){
  const bottomMode=$('autoDetectColor').checked;
  const topMode=$('autoDetectTop').checked;
  const auto=bottomMode || topMode;
  const observedBottom=detectedColor(lastObserved);
  const detectedHuman=observedBottom?(topMode?oppositeColor(observedBottom):observedBottom):null;
  const detectedEngine=detectedHuman?oppositeColor(detectedHuman):null;
  $('engineColor').disabled=auto;
  $('engineColor').value=auto&&detectedEngine?detectedEngine:manualEngineColor;
  if (lastSession?.running && lastSessionTab){
    const actualEngine=lastSession.engineColor;
    const changed=(!auto&&manualEngineColor!==actualEngine)||bottomMode!==(lastSessionAutoColor && !lastSessionAutoTop) || topMode!==lastSessionAutoTop;
    $('colorInfo').textContent=lastOrientationWarning?
      'Board flipped during this session. Restore its original orientation to resume move detection; restart the session to change sides.':
      `Current session: you are ${prettyColor(oppositeColor(actualEngine))}; engine is ${prettyColor(actualEngine)}.`+
      (changed?' Orientation setting changes take effect on the next Start.':'');
  } else if(auto) {
    const side=topMode?'top':'bottom';
    $('colorInfo').textContent=detectedHuman?
      `Detected from board orientation: YOU = ${prettyColor(detectedHuman)} (${side}); ENGINE = ${prettyColor(detectedEngine)}. Applied when you press Start.`:
      'Open your live game or analysis board to detect which color is at the '+side+'.';
  } else {
    $('colorInfo').textContent=`Manual setting: YOU = ${prettyColor(oppositeColor(manualEngineColor))}; ENGINE = ${prettyColor(manualEngineColor)}.`;
  }
}

function timeText(n){return n>=1000?(n/1000)+' s':n+' ms';}
const profiles={"maia":["Maia",null,"CPU","Predicts human moves with nine Maia networks. The response slider sets the delay.","CSSLab/maia-chess","v1.0"],"reckless":["Reckless 0.9.0",3811,"8 CPU · 268 games","A strong second opinion. The 8-CPU rating is provisional.","codedeliveryservice/Reckless","v0.9.0"],"stockfish":["Stockfish 19",3805,"8 CPU","Full-strength reference and independent evaluator.","official-stockfish/Stockfish","sf_19"],"rodent":["Rodent V 1.2",3544,"1 CPU","Personality engine. At reduced levels Cheese occasionally picks a natural developing move.","nescitus/Rodent-V","Rodent_v_1.2"],"patricia":["Patricia 5.0",3541,"1 CPU","Aggressive play with attacks and material sacrifices.","Adam-Kulju/Patricia","5"],"zahak":["Zahak 10.0",3442,"8 CPU","At reduced levels, expect tempting captures and occasional oversights.","amanjpro/zahak","10.0"]};
function selectedPath(){return profiles[$('profile').value]?'cheese:'+$('profile').value:$('engine').value.trim();}
function chooseProfile(){
  clearTimeout(saveTimer);
  capabilities=null;
  const entry=profiles[$('profile').value],path=selectedPath();
  $('engine').disabled=!!entry;
  $('strength').disabled=true;
  $('engineHint').textContent=entry?entry[3]+' Install the Plus engines once. Opponent changes apply on Start.':'Supply a local UCI executable. Changes apply on Start.';
  $('engineName').textContent='Custom UCI · Detect engine';
  $('strengthInfo').textContent='Test this engine to enable the strength slider.';
  if(path==='cheese:maia')capabilityUpdate({enginePath:path,engineName:'Maia',strength:{supported:true,mode:'maia',label:'Training group',min:1,max:9,default:5}});
  else if(entry)capabilityUpdate({enginePath:path,engineName:entry[0],reference:entry[1],cpu:entry[2],strength:{supported:true,mode:'spin',label:'Level',min:1,max:21,default:11}});
  else if(storedCapabilities[path])capabilityUpdate(storedCapabilities[path]);
  refreshLabels();
}
$('profile').addEventListener('change',()=>{
  chooseProfile();
  browser.storage.local.set({cheeseProfile:$('profile').value}).catch(settingsError);
});
$('useSF').addEventListener('click',()=>{
  $('stockfish').value='cheese:stockfish';$('evalEnabled').checked=true;configureEval().catch(settingsError);
});
function remember(){
  const path=selectedPath();
  if(path&&!$('strength').disabled)strengthByEngine[path]=Number($('strength').value);
  return browser.storage.local.set({enginePath:$('engine').value.trim(),moveMs:Number($('think').value),strengthByEngine});
}
function settingsError(e){$('status').textContent=e.message;}
function skillValue(){return $('strength').disabled?null:Number($('strength').value);}
function refreshLabels(){
  const maia=capabilities?.strength?.mode==='maia' && selectedPath()==='cheese:maia';
  $('strengthLabel').textContent=maia?'Human training rating':'Engine strength';
  if(maia)$('strength').setAttribute('aria-valuetext',String(1000+100*Number($('strength').value))+' Lichess training rating');
  else $('strength').removeAttribute?.('aria-valuetext');
  $('thinkValue').textContent=timeText(Number($('think').value));
  $('strengthValue').textContent=$('strength').disabled || !capabilities?.strength?.supported ?'Unavailable':
    maia?String(1000+100*Number($('strength').value)):
    `${$('strength').value}${capabilities?.strength?.mode==='elo'?' Elo':' / '+capabilities.strength.max}`;

}
function capabilityUpdate(value){
  if(!value||value.enginePath!==selectedPath()||JSON.stringify(capabilities)===JSON.stringify(value))return;
  capabilities=value;
  storedCapabilities[value.enginePath]=value;
  browser.storage.local.set({storedCapabilities}).catch(settingsError);
  const strength=value.strength;
  const max=value.maxElo??(strength?.mode==='elo'?strength.max:null);
  $('engineName').textContent=value.engineName+' · '+(max?'Max target Elo '+max+' (UCI)':'Max Elo unreported');
  if(strength?.mode==='maia')$('engineName').textContent='Maia · Human moves · 1100–1900 training ratings';
  if(value.reference)$('engineName').textContent=value.engineName+' · '+value.reference+' Elo'+(value.enginePath==='cheese:reckless'?'*':'')+' · CCRL Blitz · '+value.cpu;
  if(strength?.supported){
    $('strength').disabled=false;
    $('strength').min=String(strength.min);
    $('strength').max=String(strength.max);
    const remembered=strengthByEngine[value.enginePath];
    $('strength').value=String(Number.isInteger(remembered)&&remembered>=strength.min&&remembered<=strength.max?remembered:strength.default);
    $('strengthInfo').textContent=strength.mode==='maia'?'Nine Lichess training groups, 1100–1900. The next reply uses the selected model.':`${value.engineName}: ${strength.label} (${strength.min}–${strength.max}). Applied at the next search.`;
  } else {
    $('strength').disabled=true;
    $('strengthInfo').textContent=`${value.engineName}: No supported strength setting.`;
  }
  refreshLabels();
}
function scoreText(cp,mate){
  if(Number.isInteger(mate))return mate>0?'White M'+mate:mate<0?'Black M'+Math.abs(mate):'Mate';
  if(!Number.isFinite(cp))return '—';
  return (cp>=0?'+':'−')+(Math.abs(cp)/100).toFixed(2);
}
let refreshId=0,commandId=0,lastScore=null,lastGame='',ready=false;
function evaluationUpdate(live,pageContext){
  const session=live.analysisSparring, value=live.evaluation||{};
  const b=lastObserved,here=lastSessionTab&&session?.running;
  const place=b?.placement;
  const external=$('evalEnabled').checked;
  const context=JSON.stringify([pageContext,here?session.gameId:null,external,$('stockfish').value.trim()]);
  if(context!==lastGame){lastGame=context;lastScore=null;}
  const agreed=here&&place&&session.fen?.split(' ')[0]===place;
  const exact=agreed&&external&&value.state==='ready'&&value.gameId===session.gameId&&value.fen===session.fen&&
    (Number.isFinite(value.whiteCp)||Number.isInteger(value.mate))&&
    (!b?.currentFen||b.currentFen.split(' ').slice(0,3).join(' ')===session.fen.split(' ').slice(0,3).join(' '));
  let score=null;
  if(agreed&&session.phase==='finished'&&session.outcome){
    const win=session.outcome==='1-0'?1:session.outcome==='0-1'?-1:0;
    score={cp:win*1500,title:session.outcome,detail:'Final position',winner:win>0?'White wins':win<0?'Black wins':'Draw',desc:'Game over'};
  }else if(exact){
    score={cp:value.whiteCp,mate:value.mate,detail:'Depth '+(value.depth??'—')+' · '+(value.engine||live.evaluationEngine?.engineName||'UCI engine'),
      desc:'Positive scores favor White. Negative scores favor Black.'};
  }else if(place){
    const worth={p:100,n:320,b:330,r:500,q:900,k:0};
    let cp=0;
    for(const ch of place)cp+=(worth[ch.toLowerCase()]||0)*(ch===ch.toUpperCase()?1:-1);
    score={cp,estimate:true,detail:'Material estimate',
      desc:(!external?'UCI evaluation is off.':value.state==='error'?(value.message||'Evaluator unavailable.'):
        here?'Waiting for the current engine score.':'Start a session for engine analysis.')};
  }
  if(score)lastScore=score;
  else if(lastScore)score={...lastScore,detail:'Last readable position',desc:'Waiting for a stable board.'};
  const cp=score?.cp,mate=score?.mate;
  const bar=$('evalBar'),isMate=Number.isInteger(mate);
  const amount=isMate?Math.sign(mate)*1500:cp||0;
  const height=isMate||score?.title?50+50*Math.sign(amount):Math.max(1,Math.min(99,50+50*Math.tanh(amount/400)));
  bar.classList.toggle('off',!score);
  $('whiteFill').style.height=height+'%';
  $('evalScore').textContent=score?.title||(score?(score.estimate?'≈ ':'')+scoreText(cp,mate):'—');
  $('evalWinner').textContent=score?.winner||(!score?'Waiting for a board':isMate?(mate>0?'White mates':mate<0?'Black mates':'Checkmate'):
    score.estimate?(cp===0?'Equal material':cp>0?'White has more material':'Black has more material'):
    Math.abs(cp)<25?'Approximately equal':cp>0?'White is better':'Black is better');
  $('evalDepth').textContent=score?.detail||'No readable position';
  $('evalInfo').textContent=score?.desc||'Open a visible Chessground board.';
  bar.setAttribute('aria-valuenow',String(Math.max(-15,Math.min(15,amount/100))));
  bar.setAttribute('aria-valuetext',$('evalScore').textContent+' · '+$('evalDepth').textContent);
  if(live.evaluationTest&&(!live.evaluationTest.stockfishPath||live.evaluationTest.stockfishPath===$('stockfish').value.trim()))$('stockfishInfo').textContent=live.evaluationTest.message||'Verification complete.';
}
async function refresh(){
  if(!ready)return;
  const id=++refreshId;
  try {
    const {live,observed,hasBoard,sessionTab,pageContext,orientationWarning,sessionAutoColor,sessionAutoTop,moveDelivery}=await browser.runtime.sendMessage({type:'getState'});
    if(id!==refreshId)return;
    $('moveDelivery').textContent=moveDelivery?.reason||'Automatic submission not attempted.';
    const session=live.analysisSparring;
    lastObserved=observed;
    lastSession=session;
    lastSessionTab=!!sessionTab;
    lastOrientationWarning=!!orientationWarning;
    lastSessionAutoColor=!!sessionAutoColor;
    lastSessionAutoTop=!!sessionAutoTop;
    updateColorUI();
    $('signal').textContent=session?.running?'ENGINE ON':live.connected?'Connected':'Offline';
    $('status').textContent=live.message||'Ready';
    capabilityUpdate(live.engineCapabilities);
    if(!hasBoard&&sessionTab&&session?.running)$('signal').textContent='WAITING';
    $('practiceStatus').textContent=session?.message||'Open your live game or analysis board and click Start.';
    $('engineReply').textContent=session?.engineMove?`${session.engineSan} (${session.engineMove})`:'—';
    if (session?.running && !sessionTab) $('practiceStatus').textContent='The engine session is attached to a different chessboard tab. Return to that tab.';
    if (orientationWarning) $('practiceStatus').textContent='Board orientation changed: move recognition paused. Flip the board back, or stop and restart to switch sides.';
    if(!hasBoard && !session?.running) $('practiceStatus').textContent='Open a live game or analysis board. To join midgame, ensure the full move notation is visible.';
    if(live.sessionError) $('practiceStatus').textContent=live.sessionError;
    else if(localCommandError) $('practiceStatus').textContent=localCommandError;
    evaluationUpdate(live,pageContext);
    const history=observed?.history;
    $('boardInfo').textContent=!observed?.placement?'No Chessground board detected in this tab.':
      history?.complete&&history?.moves?.length ?
      'Chessground detected · '+history.moves.length+' moves reconstructed from notation.' :
      observed?.currentFen ? 'Chessground detected · page provides full FEN.' :
      'Chessground detected · '+(history?.reason||'Midgame requires complete move history or full FEN (Settings).');
  } catch(e){$('status').textContent='Could not contact extension: '+e.message;}
}
async function command(type){
  if(type==='stopAnalysisSparring'||type==='startAnalysisSparring')clearTimeout(saveTimer);
  const lifecycle=type==='startAnalysisSparring'||type==='stopAnalysisSparring';
  const id=lifecycle?++commandId:commandId;
  if(type==='startAnalysisSparring')remember().catch(settingsError);
  const payload={type,enginePath:selectedPath(),engineColor:$('engineColor').value,
    autoDetectColor:$('autoDetectColor').checked,autoDetectTop:$('autoDetectTop').checked,preferHandler:$('preferHandler').checked,
    moveMs:Number($('think').value),strengthValue:skillValue(),autoKeyboard:$('autoKeyboard').checked,manualFen:type==='startAnalysisSparring'?$('manualFen').value.trim():null};
  if(type==='startAnalysisSparring' || type==='stopAnalysisSparring') localCommandError='';
  if(type==='startAnalysisSparring') $('practiceStatus').textContent='Checking board and starting engine…';
  if(type==='startAnalysisSparring')$('manualFen').value='';
  const result=await browser.runtime.sendMessage(payload);
  if(id!==commandId)return;
  if(!result?.ok){localCommandError=result?.error||'Command could not be sent.'; $('practiceStatus').textContent=localCommandError;}
  else setTimeout(refresh,200);
}
function changeSliders(){
  refreshLabels();
  remember().catch(settingsError);
  clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>command('updateAnalysisSparringSettings').catch(e=>{$('status').textContent=e.message;}),160);
}
async function configureEval(){
  const enabled=$('evalEnabled').checked,stockfishPath=$('stockfish').value.trim();
  browser.storage.local.set({evaluationEnabled:enabled,stockfishPath}).catch(settingsError);
  const result=await browser.runtime.sendMessage({type:'updateEvaluationSettings',enabled,stockfishPath});
  if(!result?.ok)$('stockfishInfo').textContent=result?.error||'Evaluation setup failed.';
}
$('test').addEventListener('click',()=>command('testEngine').catch(e=>{$('status').textContent=e.message;}));
$('start').addEventListener('click',()=>command('startAnalysisSparring').catch(e=>{$('practiceStatus').textContent=e.message;}));
$('stop').addEventListener('click',()=>command('stopAnalysisSparring').catch(e=>{$('practiceStatus').textContent=e.message;}));
$('testStockfish').addEventListener('click',async()=>{
  $('stockfishInfo').textContent='Verifying evaluator…';
  const result=await browser.runtime.sendMessage({type:'testStockfish',stockfishPath:$('stockfish').value.trim()}).catch(e=>({ok:false,error:e.message}));
  if(!result?.ok)$('stockfishInfo').textContent=result?.error||'Could not verify.';
});
$('engine').addEventListener('input',()=>{
  capabilities=null;$('strength').disabled=true;
  clearTimeout(saveTimer);browser.storage.local.set({enginePath:$('engine').value}).catch(settingsError);
  $('engineName').textContent='Custom UCI · Detect engine';
  $('strengthInfo').textContent='Detect this engine to enable its skill slider.';
  capabilityUpdate(storedCapabilities[selectedPath()]);
  refreshLabels();
});
$('engine').addEventListener('change',()=>{
  capabilityUpdate(storedCapabilities[selectedPath()]);
  browser.storage.local.set({enginePath:$('engine').value.trim()}).catch(settingsError);
});
$('stockfish').addEventListener('input',()=>{
  browser.storage.local.set({stockfishPath:$('stockfish').value.trim()}).catch(settingsError);
  $('stockfishInfo').textContent='';
});
$('stockfish').addEventListener('change',()=>configureEval().catch(settingsError));
$('evalEnabled').addEventListener('change',()=>configureEval().catch(settingsError));
browser.storage.local.remove('manualFen').catch(settingsError);
$('engineColor').addEventListener('change',()=>{
  if($('autoDetectColor').checked||$('autoDetectTop').checked)return;
  manualEngineColor=$('engineColor').value;
  browser.storage.local.set({engineColor:manualEngineColor}).catch(()=>{});
  updateColorUI();
});
function changeAutoColor(which){
  if(which==='bottom' && $('autoDetectColor').checked) $('autoDetectTop').checked=false;
  if(which==='top' && $('autoDetectTop').checked) $('autoDetectColor').checked=false;
  // Neither checkbox checked means manual color selection.
  browser.storage.local.set({
    autoDetectColor:$('autoDetectColor').checked,
    autoDetectTop:$('autoDetectTop').checked
  }).catch(()=>{});
  updateColorUI();
  refresh();
}
$('autoDetectColor').addEventListener('change',()=>changeAutoColor('bottom'));
$('autoDetectTop').addEventListener('change',()=>changeAutoColor('top'));
function configureDelivery(){
  browser.storage.local.set({autoKeyboard:$('autoKeyboard').checked,preferHandler:$('preferHandler').checked}).catch(()=>{});
  // A running session can adopt the new method at the next engine reply.
  command('updateAnalysisSparringSettings').catch(()=>{});
}
$('autoKeyboard').addEventListener('change',configureDelivery);
$('preferHandler').addEventListener('change',configureDelivery);
function showSettings(show){
  $('mainView').hidden=show;
  $('settingsView').hidden=!show;
  $('openSettings').setAttribute('aria-expanded',String(show));
  if(show) $('backToGame').focus?.(); else $('openSettings').focus?.();
}
$('openSettings').addEventListener('click',()=>showSettings(true));
$('backToGame').addEventListener('click',()=>showSettings(false));
$('think').addEventListener('input',changeSliders);
$('strength').addEventListener('input',changeSliders);
browser.storage.local.get(['cheeseProfile','enginePath','moveMs','strengthByEngine','storedCapabilities','stockfishPath','evaluationEnabled','engineColor','autoDetectColor','autoDetectTop','autoKeyboard','preferHandler']).then(v=>{
  $('engine').value=v.enginePath||'';
  $('autoKeyboard').checked=!!v.autoKeyboard;
  $('preferHandler').checked=v.preferHandler===true;
  $('stockfish').value=v.stockfishPath||'cheese:stockfish';
  $('manualFen').value='';
  $('evalEnabled').checked=v.evaluationEnabled!==false;
  manualEngineColor=v.engineColor==='white'?'white':'black';
  $('autoDetectColor').checked=!!v.autoDetectColor && !v.autoDetectTop;
  $('autoDetectTop').checked=!!v.autoDetectTop;
  $('engineColor').value=manualEngineColor;
  updateColorUI();
  strengthByEngine=v.strengthByEngine||{};storedCapabilities=v.storedCapabilities||{};
  $('think').value=Number(v.moveMs)>=100&&Number(v.moveMs)<=15000?v.moveMs:750;
  ready=true;$('start').disabled=false;
  refreshLabels();browser.runtime.sendMessage({type:'attachBoard'}).then(()=>refresh()).catch(()=>refresh());configureEval().catch(settingsError);
  $('profile').value=(profiles[v.cheeseProfile]||v.cheeseProfile==='uci')?v.cheeseProfile:(v.enginePath?'uci':'rodent');
  chooseProfile();
  const restored=storedCapabilities[selectedPath()];
  if(restored)capabilityUpdate(restored);
}).catch(e=>{$('status').textContent=e.message;});
browser.runtime.onMessage.addListener(msg=>{if(msg.type==='stateChanged')refresh();});
for(const id of ['strength','think'])$(id).addEventListener('change',()=>{
  clearTimeout(saveTimer);
  remember().catch(settingsError);
  command('updateAnalysisSparringSettings').catch(settingsError);
});
if(typeof setInterval==='function')setInterval(refresh,1100);
