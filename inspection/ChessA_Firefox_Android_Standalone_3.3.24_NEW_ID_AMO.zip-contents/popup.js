'use strict';
// Fix desktop Firefox popup sizing while retaining a responsive full-page Android popup.
if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '')) document.documentElement.classList.add('android-popup');
const $=id=>document.getElementById(id);
const keys=['enabled','forceChess960','skill','think','engineType','enginePath','delayFrom','delayTo','autoNewGame','puzzleFailureFallback','autoNewGameLimitEnabled','autoNewGameLimit','ggOnLoss','wpOnWin','halveAtTen','clockBoostThreshold','clockBoostDivisor','side','automove','voice','bongcloud'];
let busy=false,changed=false,platform='desktop';
const pendingKeys=new Set();
function isBoardUrl(url){
 try{
  const u=new URL(url);
  if(!['http:','https:'].includes(u.protocol))return false;
  return true; // Hostnames are not filtered; the background inspects the active HTTP(S) tab.
 }catch{return false;}
}
async function focusedWebsiteTab(){
 try{
  if(platform!=='android'&&browser.windows?.getLastFocused){
   const w=await browser.windows.getLastFocused({windowTypes:['normal']});
   if(Number.isInteger(w?.id)){
    const tabs=await browser.tabs.query({active:true,windowId:w.id});
    if(tabs[0])return tabs[0];
   }
  }
 }catch(_e){}
 const tabs=await browser.tabs.query({active:true,currentWindow:true});
 return tabs[0]||null;
}
function settings(){const s={};for(const key of keys){const el=$(key);s[key]=el.type==='checkbox'?el.checked:['range','number'].includes(el.type)?Number(el.value):el.value;}return s;}
function displaySettings(p){
 p={...p};
 // Set engine type and allowed range before loading a saved native level 21.
 $('engineType').value=p.engineType||'built-in';
 $('skill').max=$('engineType').value==='patricia'?'21':'20';
 for(const key of keys){const el=$(key);if(el.type==='checkbox')el.checked=!!p[key];else if(p[key]!==undefined)el.value=p[key];}
 showValues();$('uciRow').hidden=$('engineType').value!=='custom';
}
function showValues(){$('skillLabel').textContent=$('engineType').value==='patricia'?'Patricia native level (21 = full)':'Played move strength (1 = easy)';$('skill').max=$('engineType').value==='patricia'?'21':'20';if(Number($('skill').value)>Number($('skill').max))$('skill').value=$('skill').max;$('skillValue').textContent=$('skill').value;$('thinkValue').textContent=(Number($('think').value)/1000).toFixed(2).replace(/0$/,'')+' s';$('uciRow').hidden=$('engineType').value!=='custom';$('autoNewGameLimit').disabled=!$('autoNewGameLimitEnabled').checked;const speedUp=$('halveAtTen').checked;$('clockBoostControls').classList.toggle('is-disabled',!speedUp);for(const key of ['clockBoostThreshold','clockBoostDivisor'])$(key).disabled=!speedUp;const threshold=Number($('clockBoostThreshold').value);$('clockBoostThresholdValue').textContent=threshold>=60?Math.floor(threshold/60)+'m '+String(threshold%60).padStart(2,'0')+'s':threshold+' s';$('clockBoostDivisorValue').textContent=$('clockBoostDivisor').value+'×';}
function displayState(s){platform=s.platform||'desktop';const android=platform==='android';$('platformNote').hidden=!android;$('customEngineOption').disabled=android;$('testNative').disabled=android;$('state').textContent=s.live||'Ready';if(s.autoNewGameLimitReached&&!pendingKeys.has('autoNewGame')&&!busy)$('autoNewGame').checked=false;const relative=['top','bottom'].includes($('side').value);$('sideInfo').hidden=!relative;$('sideInfo').textContent=relative?(s.resolvedSide?'Currently plays '+s.resolvedSide+' · '+(s.boardOrientation==='black'?'Black':'White')+' at bottom':'Waiting for board orientation'):'';const hasEval=s.cp!=null&&Number.isFinite(Number(s.whiteChance));const currentEval=hasEval&&!!s.fen&&s.evalFen===s.fen;const staleEval=hasEval&&!currentEval;
 const pc=hasEval?Number(s.whiteChance):50;
 $('whitebar').style.width=pc+'%';
 if(currentEval)$('percentage').textContent='White '+pc.toFixed(1)+'% · Black '+(100-pc).toFixed(1)+'%';
 else if(staleEval&&s.thinking)$('percentage').textContent='White '+pc.toFixed(1)+'% · Black '+(100-pc).toFixed(1)+'% · updating…';
 else if(staleEval)$('percentage').textContent='White '+pc.toFixed(1)+'% · Black '+(100-pc).toFixed(1)+'% · last result';
 else $('percentage').textContent=s.thinking?'Evaluating first position…':'Evaluation unavailable';
 $('score').textContent=!hasEval?'—':(Math.abs(Number(s.cp))>=30000?(Number(s.cp)>=0?'Mate +':'Mate −'):(Number(s.cp)>=0?'+':'')+(Number(s.cp)/100).toFixed(2))+(staleEval?' ↻':'');$('source').textContent=s.source||'No position';$('lastmove').textContent=s.bestMove?'Best: '+s.bestMove+' · Play: '+(s.suggestion||'—'):'—';$('playSelected').disabled=!s.suggestion||!s.fen;
 $('latencyStats').textContent='Response: detect '+(s.detectLatencyMs??0)+' ms · analyze '+(s.analysisLatencyMs??0)+' ms · verify '+(s.submissionLatencyMs??0)+' ms';
 $('searchStats').textContent=(s.chess960?'Chess960 · ':'Standard chess · ')+(s.engineName||'Engine')+' · depth '+(s.depth??0)+'/'+(s.requestedDepth??'—')+' · analysis: full strength · play strength '+(s.skill??'—')+'/'+(s.engineName==='Patricia 5.1 (WASM)'?'21':'20')+' · '+(s.strengthMethod||'')+' · nodes '+(s.engineNodes??0);
 $('clockStatus').hidden=!$('halveAtTen').checked;
 $('clockStatus').textContent='Low-clock speed-up (≤ '+$('clockBoostThreshold').value+'s, ÷'+$('clockBoostDivisor').value+'): '+(s.clockRapid?'ACTIVE':s.clockSeconds==null?'waiting for clock':'watching · '+s.clockSeconds.toFixed(1)+'s left')+' · thinking '+((s.effectiveThinkMs??Number($('think').value))/1000).toFixed(2)+'s';
 $('postGameStatus').textContent='Post-game: '+(s.postGame||'waiting');$('nativeStatus').textContent=s.nativeStatus||'Helper not tested';$('tabGuard').textContent='Game tab: '+(android?'Android may suspend background tabs':s.tabProtected?'protected against automatic unloading':'not protected yet')+(s.tabHidden?' · hidden/minimized':' · visible');
 $('diag').textContent=(s.puzzleFallbackStatus?s.puzzleFallbackStatus+' · ':'')+(s.tabAccess?s.tabAccess+' · ':'')+(s.lastError?'Move error: '+s.lastError:s.lastMethod?'Move method: '+s.lastMethod:'Board: '+(s.bridge||'not detected')+' · '+(s.attempts?.length?s.attempts.map(a=>a.method+': '+(a.ok?'sent':a.error)).join(' · '):'no move attempted'));}
async function submit(){changed=true;if(busy)return;busy=true;try{while(changed){changed=false;const changedKeys=[...pendingKeys];pendingKeys.clear();const t=await focusedWebsiteTab();const res=await browser.runtime.sendMessage({type:'UPDATE',prefs:settings(),changedKeys,tabId:t?.id??null});if(!changed)displaySettings(res.prefs);displayState(res.state);}}catch(e){$('state').textContent='Error: '+e.message;}finally{busy=false;}}
try{$('versionLabel').textContent='Firefox v'+browser.runtime.getManifest().version;}catch(_e){}
(async()=>{try{const r=await browser.runtime.sendMessage({type:'GET'});if(!busy&&!pendingKeys.size)displaySettings(r.prefs);displayState(r.state);}catch(e){$('state').textContent=e.message;}})();
let debounce;
for(const key of keys){
 const el=$(key);
 const saveChange=()=>{pendingKeys.add(key);showValues();clearTimeout(debounce);debounce=setTimeout(submit,120);};
 // The cross-platform manifest makes nativeMessaging optional, since it is
 // unsupported on Android. Ask only after a desktop user's explicit choice.
 if(key==='engineType'){
  el.addEventListener('change',async()=>{
   if(el.value==='custom'&&platform!=='android'&&typeof browser.permissions?.request==='function'){
    try{
     const granted=await browser.permissions.request({permissions:['nativeMessaging']});
     if(!granted){el.value='built-in';$('nativeStatus').textContent='Native Messaging permission was declined. Built-in selected instead.';}
    }catch(error){el.value='built-in';$('nativeStatus').textContent='Native Messaging unavailable: '+error.message;}
   }
   saveChange();
  });
  continue;
 }
 if(key==='clockBoostThreshold'||key==='clockBoostDivisor'){
  // Preview the value while dragging; persist/restart analysis only on release.
  el.addEventListener('input',showValues);
  el.addEventListener('change',saveChange);
 }else el.addEventListener(key==='enabled'||['forceChess960','voice','automove','bongcloud','autoNewGame','puzzleFailureFallback','autoNewGameLimitEnabled','autoNewGameLimit','ggOnLoss','wpOnWin','halveAtTen','side','engineType','enginePath','delayFrom','delayTo'].includes(key)?'change':'input',saveChange);
}
$('playSelected').addEventListener('click',async()=>{
 const button=$('playSelected');button.disabled=true;
 try{const t=await focusedWebsiteTab();
  if(!t||!isBoardUrl(t.url)){$('state').textContent='The selected tab is not a supported game website. See the diagnostic line.';return;}
  const r=await browser.runtime.sendMessage({type:'PLAY_SELECTED',tabId:t.id});
  displayState(r.state);if(!r.ok)$('state').textContent=r.error;
 }catch(e){$('state').textContent='Could not play: '+e.message;}
 finally{button.disabled=false;}
});
$('refresh').addEventListener('click',async()=>{const r=await browser.runtime.sendMessage({type:'RESET'});displayState(r.state);});
setInterval(async()=>{if(busy)return;try{const r=await browser.runtime.sendMessage({type:'GET'});displayState(r.state);}catch(_e){}},750);



$('debugToggle').addEventListener('click',()=>{
 const panel=$('debugPanel'),button=$('debugToggle');
 const opening=panel.hidden;
 panel.hidden=!opening;
 button.setAttribute('aria-expanded',String(opening));
 button.textContent=opening?'Debug ▴':'Debug';
});

$('testNative').addEventListener('click',async()=>{
 $('nativeStatus').textContent='Testing…';
 try{
  if(platform!=='android'&&typeof browser.permissions?.request==='function'){
   const granted=await browser.permissions.request({permissions:['nativeMessaging']});
   if(!granted){$('nativeStatus').textContent='Native Messaging permission declined.';return;}
  }
  const r=await browser.runtime.sendMessage({type:'TEST_NATIVE'});$('nativeStatus').textContent=r.state.nativeStatus||'No response';
 }catch(e){$('nativeStatus').textContent='Test failed: '+e.message;}
});
