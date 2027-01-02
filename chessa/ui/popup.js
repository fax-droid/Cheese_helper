'use strict';
// Fix desktop Firefox popup sizing while retaining a responsive full-page Android popup.
if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '')) document.documentElement.classList.add('android-popup');
const $=id=>document.getElementById(id);
const keys=['enabled','forceChess960','skill','think','engineType','enginePath','delayFrom','delayTo','autoNewGame','puzzleFailureFallback','autoNewGameLimitEnabled','autoNewGameLimit','ggOnLoss','wpOnWin','ggOnWin','halveAtTen','clockBoostThreshold','clockBoostDivisor','side','automove','voice','bongcloud','giveBack','kingWalk','kingTarget','kingRelative','includeBoardTime','rapidScale','dynamic','schedule','moveStart','moveEnd','gameStart','gameEnd'];
let busy=false,changed=false,platform='desktop';
const pendingKeys=new Set(),drafts=new Set();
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
const bookBoxes=[];
function bookChange(){
 pendingKeys.add('openings');
 updateCount();void submit();
}
function updateCount(){
 const total=bookBoxes.filter(b=>b.checked).length;
 if($('bookCount'))$('bookCount').textContent=total?total+' selected':'Off';
}
if(globalThis.ChessAOpenings&&$('bookList')){
 for(const opening of ChessAOpenings.list){
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.value=opening.id;box.addEventListener('change',bookChange);
  label.append(box,document.createTextNode(opening.name));
  $('bookList').append(label);bookBoxes.push(box);
 }
 $('clearBook').addEventListener('click',()=>{for(const box of bookBoxes)box.checked=false;bookChange()});
}
let gridKey='',matchView=true;
for(const id of ['showMatch','showRapid'])$(id)?.addEventListener('click',()=>{
 matchView=id==='showMatch';
 $('ratingsPanel').open=true;
 showValues();
});
function matchLabel(row){
 if(!row)return 'Unrated';
 return (row[1]>0?'≥ ':row[1]<0?'≤ ':'≈ ')+row[0];
}
function showFeatures(key,n){
 updateCount();
 const active=$('schedule')?.checked;
 if($('hoursLabel'))$('hoursLabel').textContent=active?'On':'Off';
 for(const id of ['moveStart','moveEnd','gameStart','gameEnd'])if($(id))$(id).disabled=!active;
 if(!globalThis.ChessAHuman||!$('practiceRating'))return;
 const box=$('rapidScale');
 box.disabled=key==='custom'||show960||$('kingWalk').checked;
 const scaled=box.checked&&!box.disabled;
 const games=show960?null:globalThis.ChessAMatches?.[key]?.[Number(scaled)];
 const rec=show960?null:ChessAHuman.reading(key,n,scaled);
 const game=games?.[n-1];
 const metric=matchView?'Match Elo':'Chess.com Rapid';
 const mode=scaled?'Rapid scale':'Native';
 const extra=['kingWalk','giveBack','bongcloud'].some(id=>$(id).checked);
 const label=i=>matchView?matchLabel(games?.[i-1]):rec?ChessAHuman.label(key,i,scaled):'Unrated';
 $('showMatch').setAttribute('aria-pressed',String(matchView));
 $('showRapid').setAttribute('aria-pressed',String(!matchView));
 $('ratingMetric').textContent=metric;
 $('ratingScope').textContent=show960?'Chess960 · unmeasured':key==='custom'?'Custom UCI':mode+(extra?' baseline · 100 ms':' · 100 ms');
 $('matchRating').textContent=matchLabel(game);
 $('practiceRating').textContent=rec?ChessAHuman.label(key,n,scaled):'Unrated';
 const hint=show960?'Chess960 has no calibration.':'Custom engines have no calibration.';
 const record=$('gameRecord'),proof=$('evidence');
 record.textContent='';
 if(game){
  const [,edge,lo,hi,w,d,l,raw,rawEdge]=game;
  const range=lo===hi?matchLabel(game):lo===1320&&hi===3190?'full test range':lo===1320?'up to '+hi:hi===3190?'from '+lo:lo+'–'+hi;
  const direct=raw!==game[0]||rawEdge!==edge?' · Level alone '+matchLabel([raw,rawEdge]):'';
  record.textContent=(w+d+l)+' games · '+w+' W / '+d+' D / '+l+' L';
  if(matchView)proof.textContent=mode+' · Level '+n+' · 90% range '+range+direct;
 }
 if(!matchView&&rec){
  record.textContent=mode+' · Level '+n+(scaled?' · '+(100*rec.rate).toFixed(1)+'% variation':'');
  proof.textContent='Mean loss '+rec.loss.toFixed(2)+' pp · 90% sample range '+rec.lo+'–'+rec.hi;
 }
 if((matchView&&!game)||(!matchView&&!rec))proof.textContent=hint;
 $('ratingMethod').textContent=matchView?
  'Compared with Stockfish 19 at UCI Elo settings from 1320 to 3190, with colors reversed. The 90% ranges account for paired starts. Adjacent levels can share an estimate. Eight Stockfish controls averaged 148 points from their settings.':
  'Average move quality on 1,008 positions compared with human Rapid groups. Loss is measured in percentage points.';
 if(matchView&&game?.[1]===-1)$('ratingMethod').textContent+=' Try the Rapid view to compare levels below the Stockfish range.';
 if($('kingWalk').checked&&game)$('ratingMethod').textContent+=' King walk bypasses Rapid scale. Its effect on play is unmeasured.';
 for(const option of $('engineType').options){
  if(option.dataset.playerName)continue;
  const top=matchLabel(globalThis.ChessAMatches?.[option.value]?.[0]?.[20]);
  if(top==='Unrated')continue;
  option.dataset.playerName=option.textContent.split(' · ')[0];
  option.textContent=option.dataset.playerName+' · L21 '+top+' Match Elo';
 }
 const table=[key,scaled,matchView,show960].join('|');
 if(gridKey!==table){
  gridKey=table;$('levelsTable').replaceChildren();
  for(let i=1;i<=maxSkill(key);i++){
   const button=document.createElement('button');button.type='button';
   const value=label(i);
   button.textContent=value==='Unrated'?'L'+i:i+' · '+value;
   button.title='Level '+i+' · '+metric+' '+value;
   button.setAttribute('aria-label',button.title);
   button.addEventListener('click',()=>{const el=$('skill');el.value=i;el.dispatchEvent(new Event('input',{bubbles:true}));});
   $('levelsTable').append(button);
  }
 }
 Array.from($('levelsTable').children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===n-1)));
}
function showTiming(s){
 if(!$('liveClocks')||!$('hoursStatus'))return;
 const hours=s.hours||{moves:true,games:true};
 $('hoursStatus').hidden=!$('schedule')?.checked;
 $('hoursStatus').textContent=!hours.moves&&!hours.games?'Offline · outside both daily windows':
  'Moves '+(hours.moves?'in hours':'paused')+' · New games '+(hours.games?'in hours':'paused');
 const pair=s.clockPair,fmt=v=>Number.isFinite(v)?Math.floor(v/60)+':'+String(Math.floor(v%60)).padStart(2,'0'):'—';
 $('liveClocks').hidden=!$('dynamic')?.checked;
 $('liveClocks').textContent=pair&&Number.isFinite(pair.top)&&Number.isFinite(pair.bottom)?
  'Top '+fmt(pair.top)+' · Bottom '+fmt(pair.bottom)+(s.tempo?' · search '+s.tempo.budget+' ms':''):'Waiting for both clocks · using fixed timing';
}
function settings(){const s={openings:bookBoxes.filter(b=>b.checked).map(b=>b.value)};for(const key of keys){const el=$(key);s[key]=el.type==='checkbox'?el.checked:['range','number'].includes(el.type)?Number(el.value):el.value;}return s;}
const packagedProfiles=new Set(['human','stockfish','maia','reckless','rodent','zahak']);
const rememberedLevels=new Map();
let displayedEngine='built-in',show960=false;
const usingFallback=()=>show960&&packagedProfiles.has($('engineType').value)&&$('engineType').value!=='stockfish';
function maxSkill(key){
 return key==='custom'?20:21;
}
function selectStrength(key){
 const slider=$('skill');
 if(key!==displayedEngine){
  rememberedLevels.set(displayedEngine,Number(slider.value));
  slider.max=String(maxSkill(key));
  slider.value=String(rememberedLevels.get(key)??(key==='maia'||key==='human'?11:maxSkill(key)));
  displayedEngine=key;
  pendingKeys.add('skill');
 }
}
function displaySettings(p){
 if(!pendingKeys.has('openings'))for(const b of bookBoxes)b.checked=(p.openings||[]).includes(b.value);
 p={...p};
 // Set engine type and allowed range before loading a saved native level 21.
 $('engineType').value=p.engineType||'built-in';
 displayedEngine=$('engineType').value;
 $('skill').max=String(maxSkill(displayedEngine));
 if(p.skill==null)p.skill=displayedEngine==='maia'||displayedEngine==='human'?11:maxSkill(displayedEngine);
 for(const key of keys){if(drafts.has(key))continue;const el=$(key);if(el.type==='checkbox')el.checked=!!p[key];else if(p[key]!==undefined)el.value=p[key];}
 showValues();$('uciRow').hidden=$('engineType').value!=='custom';
}
let walkView={};
function showWalk(){
 const gift=$('returnInfo');
 if(gift){
  gift.hidden=!$('giveBack')?.checked;
  if(!gift.hidden)gift.textContent=walkView.walkStatus||(walkView.walkReady?
   'Stockfish ready · checked again on each turn':'Preparing Stockfish for safety checks…');
 }
 const active=$('kingWalk')?.checked;
 if(!$('walkInfo')||!$('kingTarget')||!$('kingRelative'))return;
 $('kingTarget').disabled=$('kingRelative').disabled=!active;
 $('walkInfo').hidden=!active;
 if(!active)return;
 const square=$('kingTarget').value||'a3',bottom=walkView.boardOrientation;
 const relative=$('kingRelative').checked;
 const target=relative&&bottom==='black'?'hgfedcba'['abcdefgh'.indexOf(square[0])]+(9-Number(square[1])):square;
 $('walkInfo').textContent=relative&&!bottom?'Waiting for board orientation':
  'Target '+target+(walkView.walkStatus?' · '+walkView.walkStatus:walkView.walkReady?' · Stockfish checks risk':' · Preparing Stockfish…');
}
function showValues(){
 showWalk();
 const key=$('engineType').value,maia=key==='maia',pack=packagedProfiles.has(key);
 const slider=$('skill'), note=$('engineNote');
 $('skillLabel').textContent=maia?'Maia level':key==='human'?'Maia Hybrid level':key==='patricia'?'Patricia native level (21 = full)':pack?'Playing level (21 = full)':'Played move strength (1 = easy)';
 slider.max=String(maxSkill(key));
 if(Number(slider.value)>Number(slider.max))slider.value=slider.max;
 const value=slider.value;
 $('skillValue').textContent=value;
 slider.setAttribute('aria-valuetext',value+' / '+slider.max);
 $('analysisEngine').textContent=pack?'Stockfish 19 · Full strength':'Full engine strength · fixed';
 note.hidden=!pack&&key!=='patricia';
 note.textContent=maia?'Nine Maia models trained on Lichess games. Intermediate levels mix adjacent training groups.':key==='human'?'Maia predicts human moves. Stockfish contributes more often at higher levels.':
  key==='patricia'?'Measured with the bundled Patricia 5.1 engine.':
  'Reference at 100 ms per position. Longer searches can change playing strength.';
 slider.disabled=false;
 if(usingFallback()){
  note.hidden=false;
  note.textContent='Chess960 · This engine suggests regular moves. Stockfish checks castling and supplies a legal move if needed.';
 }
 showFeatures(key,Number(slider.value));
 $('thinkValue').textContent=(Number($('think').value)/1000).toFixed(2).replace(/0$/,'')+' s';$('uciRow').hidden=$('engineType').value!=='custom';$('autoNewGameLimit').disabled=!$('autoNewGameLimitEnabled').checked;const speedUp=$('halveAtTen').checked;$('clockBoostControls').classList.toggle('is-disabled',!speedUp);for(const key of ['clockBoostThreshold','clockBoostDivisor'])$(key).disabled=!speedUp;const threshold=Number($('clockBoostThreshold').value);$('clockBoostThresholdValue').textContent=threshold>=60?Math.floor(threshold/60)+'m '+String(threshold%60).padStart(2,'0')+'s':threshold+' s';$('clockBoostDivisorValue').textContent=$('clockBoostDivisor').value+'×';}
function materialEstimate(fen){
 const rows=String(fen||'').trim().split(/\s+/)[0].split('/');
 if(rows.length!==8)return null;
 const val={p:1,n:3,b:3,r:5,q:9,k:0};
 let cp=0,kings='';
 for(const row of rows){
  let count=0;
  for(const p of row){
   if(/[1-8]/.test(p)){count+=Number(p);continue;}
   const piece=p.toLowerCase();
   if(!Object.prototype.hasOwnProperty.call(val,piece))return null;
   if(piece==='k')kings+=p;
   cp+=(p===piece?-100:100)*val[piece];count++;
  }
  if(count!==8)return null;
 }
 return kings==='Kk'||kings==='kK'?cp:null;
}
function displayState(s){
 showTiming(s);
 walkView=s;showWalk();
 if(show960!==!!s.chess960){show960=!!s.chess960;showValues();}
 platform=s.platform||'desktop';const android=platform==='android';$('platformNote').hidden=!android;$('customEngineOption').disabled=android;$('testNative').disabled=android;$('state').textContent=s.live||'Ready';if(s.autoNewGameLimitReached&&!pendingKeys.has('autoNewGame')&&!busy)$('autoNewGame').checked=false;const relative=['top','bottom'].includes($('side').value);$('sideInfo').hidden=!relative;$('sideInfo').textContent=relative?(s.resolvedSide?'Currently plays '+s.resolvedSide+' · '+(s.boardOrientation==='black'?'Black':'White')+' at bottom':'Waiting for board orientation'):'';const hasEval=s.cp!=null&&Number.isFinite(Number(s.cp))&&s.whiteChance!=null&&Number.isFinite(Number(s.whiteChance));const currentEval=hasEval&&!!s.fen&&s.evalFen===s.fen;const staleEval=hasEval&&!currentEval;
 const material=!currentEval?materialEstimate(s.fen):null;
 const pc=material!=null?50+45*Math.tanh(material/500):hasEval?Math.max(0,Math.min(100,Number(s.whiteChance))):50;
 $('evalTitle').textContent=material!=null?'Material':'Winning chance';
 $('whitebar').style.width=pc+'%';
 if(material!=null)$('percentage').textContent=staleEval?'Last score '+(Number(s.cp)>=0?'+':'')+(Number(s.cp)/100).toFixed(2)+' · updating…':s.thinking?'Updating…':'Piece values only';
 else if(currentEval)$('percentage').textContent='White '+pc.toFixed(1)+'% · Black '+(100-pc).toFixed(1)+'%';
 else if(staleEval&&s.thinking)$('percentage').textContent='White '+pc.toFixed(1)+'% · Black '+(100-pc).toFixed(1)+'% · updating…';
 else if(staleEval)$('percentage').textContent='White '+pc.toFixed(1)+'% · Black '+(100-pc).toFixed(1)+'% · last result';
 else $('percentage').textContent=s.thinking?'Evaluating first position…':'Evaluation unavailable';
 $('score').textContent=material!=null?'≈ '+(material>=0?'+':'')+(material/100).toFixed(2):!hasEval?'—':(Math.abs(Number(s.cp))>=30000?(Number(s.cp)>=0?'Mate +':'Mate −'):(Number(s.cp)>=0?'+':'')+(Number(s.cp)/100).toFixed(2))+(staleEval?' ↻':'');
 const finished=s.gameFinished&&String(s.terminalReason||'').match(/^Game finished: (white|black|draw|puzzle)\./);
 if(finished){
  const result=finished[1];
  $('evalTitle').textContent=result==='puzzle'?'Puzzle':'Final result';
  $('score').textContent={white:'1–0',black:'0–1',draw:'½–½',puzzle:'✓'}[result];
  $('percentage').textContent={white:'White wins',black:'Black wins',draw:'Draw',puzzle:'Completed'}[result];
  $('whitebar').style.width=result==='white'?'100%':result==='black'?'0%':'50%';
 }
 $('source').textContent=s.source||'No position';$('lastmove').textContent=s.bestMove?'Best: '+s.bestMove+' · Play: '+(s.suggestion||'—'):'—';$('playSelected').disabled=!s.suggestion||!s.fen;
 const timing=s.lastTiming;
 $('latencyStats').textContent=timing?
  'Last move '+timing.move+' · '+timing.total+' ms from '+timing.source+' change to input · detection '+timing.detected+' ms · engine '+timing.search+' ms (budget '+timing.budget+' ms) · sampled '+timing.delay+' ms · planned wait '+timing.wait+' ms · input lag '+timing.late+' ms · confirmation afterward '+timing.verify+' ms':
  'Detection '+(s.detectLatencyMs??0)+' ms · analysis '+(s.analysisLatencyMs??0)+' ms';
 $('searchStats').textContent=(s.chess960?'Chess960 · ':'Standard chess · ')+(s.engineName||'Engine')+' · depth '+(s.depth??0)+'/'+(s.requestedDepth??'—')+' · analysis: full strength'+(' · play strength '+(s.skill??'—')+'/'+maxSkill($('engineType').value))+' · '+(s.strengthMethod||'')+' · nodes '+(s.engineNodes??0);
 if(s.searchRestarts)$('latencyStats').textContent+=' · engine restarts '+s.searchRestarts;
 $('clockStatus').hidden=!$('halveAtTen').checked&&s.clockSeconds==null;
 $('clockStatus').textContent=!$('halveAtTen').checked?'Clock '+(s.clockSeconds??'—')+' s · boost off':'Low-clock speed-up (≤ '+$('clockBoostThreshold').value+'s, ÷'+$('clockBoostDivisor').value+'): '+(s.clockRapid?'ACTIVE · '+(s.clockSeconds??'—')+'s left':s.clockSeconds==null?'waiting for clock':'watching · '+s.clockSeconds.toFixed(1)+'s left')+' · thinking '+((s.effectiveThinkMs??Number($('think').value))/1000).toFixed(2)+'s';
 $('postGameStatus').textContent='Post-game: '+(s.postGame||'waiting')+(s.chatStatus?' · '+s.chatStatus:'');$('nativeStatus').textContent=s.nativeStatus||'Helper not tested';$('tabGuard').textContent='Game tab: '+(android?'Android may suspend background tabs':s.tabProtected?'protected against automatic unloading':'not protected yet')+(s.tabHidden?' · hidden/minimized':' · visible');
 $('diag').textContent=(s.puzzleFallbackStatus?s.puzzleFallbackStatus+' · ':'')+(s.tabAccess?s.tabAccess+' · ':'')+(s.lastError?'Move error: '+s.lastError:s.lastMethod?'Move method: '+s.lastMethod:'Board: '+(s.bridge||'not detected')+' · '+(s.attempts?.length?s.attempts.map(a=>a.method+': '+(a.ok?'sent':a.error)).join(' · '):'no move attempted'));}
let targetTab=null;
focusedWebsiteTab().then(t=>{if(isBoardUrl(t?.url))targetTab=t.id}).catch(()=>{});
function sendPending(){
 const changedKeys=[...pendingKeys];
 const message=browser.runtime.sendMessage({type:'UPDATE',prefs:settings(),changedKeys,tabId:targetTab});
 pendingKeys.clear();
 return message;
}
async function submit(){
 changed=true;if(busy)return;busy=true;
 try{
  while(changed&&pendingKeys.size){
   changed=false;
   const res=await sendPending();
   if(!changed&&!pendingKeys.size)displaySettings(res.prefs);displayState(res.state);
  }
 }catch(e){$('state').textContent='Error: '+e.message;}finally{busy=false;}
}
function commitDelay(key){
 const el=$(key),value=el.valueAsNumber;
 if(!Number.isFinite(value))return false;
 el.value=String(Math.max(0,Math.min(600,Math.round(value*10)/10)));
 drafts.delete(key);pendingKeys.add(key);
 const other=key==='delayFrom'?'delayTo':'delayFrom';
 if(!drafts.has(other)&&$('delayFrom').valueAsNumber>$('delayTo').valueAsNumber){
  $(other).value=el.value;
  pendingKeys.add(other);
 }
 return true;
}
globalThis.addEventListener?.('pagehide',()=>{
 clearTimeout(debounce);
 for(const key of [...drafts])if(key==='delayFrom'||key==='delayTo')commitDelay(key);
 if(pendingKeys.size)sendPending().catch(()=>{});
});
try{$('versionLabel').textContent='Firefox v'+browser.runtime.getManifest().version;}catch(_e){}
(async()=>{try{const r=await browser.runtime.sendMessage({type:'GET'});if(!busy&&!pendingKeys.size)displaySettings(r.prefs);displayState(r.state);}catch(e){$('state').textContent=e.message;}})();
let debounce;
for(const key of keys){
 const el=$(key);
 if(key==='delayFrom'||key==='delayTo'){
  el.addEventListener('input',()=>drafts.add(key));
  el.addEventListener('change',()=>{
   if(commitDelay(key)){clearTimeout(debounce);void submit();}
  });
  continue;
 }
 const saveChange=()=>{
  if(el.type==='time'&&!el.value)return;
  const styles=['giveBack','kingWalk','bongcloud'];
  if(el.checked&&styles.includes(key)){
   for(const other of styles)if(other!==key){$(other).checked=false;pendingKeys.add(other);}
  }
  if(el.checked&&(key==='ggOnWin'||key==='wpOnWin')){
   const other=key==='ggOnWin'?'wpOnWin':'ggOnWin';
   $(other).checked=false;pendingKeys.add(other);
  }
  drafts.delete(key);pendingKeys.add(key);showValues();clearTimeout(debounce);
  if(key==='engineType'||(el.type==='range'&&key!=='clockBoostThreshold'&&key!=='clockBoostDivisor'))debounce=setTimeout(submit,120);
  else void submit();
 };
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
   selectStrength(el.value);
   saveChange();
  });
  continue;
 }
 if(key==='clockBoostThreshold'||key==='clockBoostDivisor'){
  // Preview the value while dragging; persist/restart analysis only on release.
  el.addEventListener('input',()=>drafts.add(key));
  el.addEventListener('input',showValues);
  el.addEventListener('change',saveChange);
 }else el.addEventListener(key==='enabled'||['forceChess960','voice','automove','bongcloud','giveBack','kingWalk','kingTarget','kingRelative','includeBoardTime','rapidScale','dynamic','schedule','moveStart','moveEnd','gameStart','gameEnd','autoNewGame','puzzleFailureFallback','autoNewGameLimitEnabled','autoNewGameLimit','ggOnLoss','wpOnWin','ggOnWin','halveAtTen','side','engineType','enginePath','delayFrom','delayTo'].includes(key)?'change':'input',saveChange);
}
$('playSelected').addEventListener('click',async()=>{
 const button=$('playSelected');let received=false;button.disabled=true;
 try{const t=await focusedWebsiteTab();
  if(!t||!isBoardUrl(t.url)){$('state').textContent='The selected tab is not a supported game website. See the diagnostic line.';return;}
  const r=await browser.runtime.sendMessage({type:'PLAY_SELECTED',tabId:t.id});
  displayState(r.state);received=true;if(!r.ok)$('state').textContent=r.error;
 }catch(e){$('state').textContent='Could not play: '+e.message;}
 finally{if(!received)button.disabled=false;}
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
