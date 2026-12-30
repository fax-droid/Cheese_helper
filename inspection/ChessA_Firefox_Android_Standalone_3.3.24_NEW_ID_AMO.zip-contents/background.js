'use strict';
/* Session controller: board DOM inspection and optional DOM-input attempts.
 * Does not require page game/round/analysis controllers. */

// Separate, optional training fallback. Each click is re-validated inside the
// page: this never acts on an analysis board or on a live chess game.
function pressPuzzleFallbackAction(origin,path,puzzleKey,step,initialPlacement){
 if(location.origin!==origin||location.pathname!==path||!/^\/(?:training|puzzle)(?:\/|$)/i.test(path))
  return {ok:false,error:'Puzzle page changed.'};
 const visible=el=>{const r=el?.getBoundingClientRect?.();return !!r&&r.width>0&&r.height>0&&!el.disabled;};
 const label=el=>[el.textContent,el.getAttribute('aria-label'),el.getAttribute('title')]
  .map(x=>String(x||'').trim().replace(/\s+/g,' ')).find(Boolean)||'';
 const board=document.querySelector('cg-board');
 if(!board||!visible(board))return {ok:false,error:'Puzzle board is not visible.'};
 const link=document.querySelector('.puzzle__side__metas .infos.puzzle a[href*="/training/"],.puzzle__side .infos.puzzle a[href*="/training/"]');
 const linkId=String(link?.getAttribute('href')||'').match(/\/training\/([a-z0-9]{5})(?:[?#]|$)/i)?.[1]||'';
 const id=String(document.querySelector('.puzzle__meta [data-puzzle-id],.puzzle [data-puzzle-id]')?.getAttribute('data-puzzle-id')||linkId);
 if(puzzleKey.startsWith('id:')){
  if(!id||puzzleKey!=='id:'+id)return {ok:false,error:'Puzzle identity changed.'};
 }else if(!puzzleKey.startsWith('board:'))return {ok:false,error:'Missing puzzle identity.'};
 // Recheck piece placement before View solution even when the puzzle has an ID.
 // A late human move within the *same puzzle* must cancel the fallback.
 // For the subsequent Next click, a changed board is permitted only when a
 // stable puzzle ID confirms we are still looking at the same puzzle.
 if(step==='view'||puzzleKey.startsWith('board:')){
  const rect=board.getBoundingClientRect(),wrap=board.closest('.cg-wrap');
  const black=!!(wrap?.classList.contains('orientation-black')||wrap?.classList.contains('black')||board.closest('.orientation-black'));
  const roles={pawn:'p',knight:'n',bishop:'b',rook:'r',queen:'q',king:'k'};
  const rows=Array.from({length:8},()=>Array(8).fill(''));
  for(const piece of board.querySelectorAll('piece')){
   if(piece.classList.contains('ghost')||piece.classList.contains('fading')||piece.classList.contains('dragging'))continue;
   const role=Object.keys(roles).find(k=>piece.classList.contains(k));if(!role)continue;
   const r=piece.getBoundingClientRect(),x=Math.floor(((r.left+r.width/2-rect.left)/rect.width)*8);
   const y=Math.floor(((r.top+r.height/2-rect.top)/rect.height)*8);
   if(x<0||x>7||y<0||y>7)continue;
   rows[black?7-y:y][black?7-x:x]=piece.classList.contains('white')?roles[role].toUpperCase():roles[role];
  }
  const placement=rows.map(row=>{let out='',n=0;for(const p of row){if(p){if(n)out+=n;n=0;out+=p;}else n++;}return out+(n||'');}).join('/');
  if(placement!==initialPlacement||(puzzleKey.startsWith('board:')&&puzzleKey!=='board:'+placement))
   return {ok:false,error:'Puzzle position changed before fallback click.'};
 }
 const controls=[...document.querySelectorAll('.puzzle__controls button,.puzzle__controls a,.puzzle__feedback button,.puzzle__feedback a,.puzzle__next button,.puzzle__next a,.puzzle__tools button,.puzzle__tools a')].filter(visible);
 const re=step==='view'?/^(?:view (?:the )?solution|show (?:the )?solution|see (?:the )?solution|lösung (?:anzeigen|ansehen)|lösung zeigen|zeige lösung)$/i:
  /^(?:continue(?: training)?|next puzzle|next exercise|weiter(?:trainieren)?|nächstes rätsel|nächste aufgabe)$/i;
 const match=controls.find(el=>re.test(label(el)));
 if(!match)return {ok:false,waiting:true,error:step==='view'?'View solution is not available.':'Next puzzle control is not available yet.'};
 match.click();return {ok:true,step,label:label(match),puzzleKey};
}

// Called only for explicitly enabled post-game options. Never uses a site API.
async function pressPostGameAction(origin,action,expectedGameKey,expectedResult){
 if(location.origin!==origin||location.pathname!==String(expectedGameKey).split('|puzzle|')[0])return {ok:false,error:'Game changed before clicking.'};
 const scopes=['.result-wrap .result','.result-wrap p.result','.result-wrap','.game__status','.game__meta .result','.round__app .result','.round__app .game__result','.round__underboard .result','.game__meta [data-result]','.round__app [data-game-result]'];
 const seen=scopes.flatMap(selector=>[...document.querySelectorAll(selector)]).filter(el=>el.getBoundingClientRect().width>0);
 const evidence=seen.some(el=>{const t=[el.textContent,el.getAttribute('data-result'),el.getAttribute('data-game-result')].join(' ').replace(/[\u2013\u2014\u2212]/g,'-').trim();return expectedResult==='white'?/(?:^|\s)1\s*-\s*0(?=$|\s)|white (?:wins|is victorious)/i.test(t):expectedResult==='black'?/(?:^|\s)0\s*-\s*1(?=$|\s)|black (?:wins|is victorious)/i.test(t):/(?:½\s*-\s*½|1\/2\s*-\s*1\/2)/i.test(t)||/^(?:draw(?:n)?(?:\s+(?:by|due to)\s+[a-z -]+)?|(?:the\s+)?game\s+(?:is\s+)?(?:a\s+)?draw(?:n)?(?:\s+(?:by|due to)\s+[a-z -]+)?)\s*[.!]?$/i.test(t);});
 if(expectedResult!=='puzzle'&&(!document.querySelector('cg-board')||!evidence))return {ok:false,error:'Result changed or could not be verified.'};
 const visible=el=>{const rect=el?.getBoundingClientRect?.();return !!rect&&rect.width>0&&rect.height>0&&!el.disabled;};
 const candidates=[...document.querySelectorAll('button,a,[role="button"]')].filter(visible);
 const labelOf=el=>[el.textContent,el.getAttribute('aria-label'),el.getAttribute('title')]
  .map(v=>String(v||'').trim().replace(/\s+/g,' ')).filter(Boolean).join(' | ');
 const pause=ms=>new Promise(done=>setTimeout(done,ms));
 async function sendChatText(text){
  // Prefer the site's own preset button when present.
  const exact=text==='GG'?/^(?:gg|good game)$/i:/^(?:wp|well played)$/i;
  for(const el of candidates){
   const labels=[el.textContent,el.getAttribute('aria-label'),el.getAttribute('title')];
   if(labels.some(v=>exact.test(String(v||'').trim().replace(/\s+/g,' ')))){
    el.click();return {ok:true,action:text.toLowerCase(),mode:'preset-button',label:labelOf(el)};
   }
  }
  const chatScopes=()=>['.mchat','.round__chat','.game__chat','[data-chat]','.chat-room','.chat']
   .flatMap(sel=>[...document.querySelectorAll(sel)]).filter(visible);
  const findInput=()=>{
   for(const scope of chatScopes()){
    for(const el of scope.querySelectorAll('textarea,input[type="text"],[contenteditable="true"]')){
     if(!visible(el)||el.readOnly)continue;
     const meta=[el.getAttribute('name'),el.getAttribute('placeholder'),el.getAttribute('aria-label'),el.className,scope.className]
      .map(v=>String(v||'').toLowerCase()).join(' ');
     if(/chat|message|say|talk|write|mchat/.test(meta))return {el,scope};
    }
   }
   return null;
  };
  let found=findInput();
  if(!found){
   // Some layouts mount the chat composer only after the chat tab is opened.
   const tab=candidates.find(el=>/^(?:chat|chat room)(?:\s*\|.*)?$/i.test(labelOf(el)));
   if(tab){tab.click();await pause(80);found=findInput();}
  }
  if(!found)return {ok:false,error:'No visible GG/WP preset or chat message box was found.'};
  const {el,scope}=found;
  try{
   el.focus?.();
   if(el.isContentEditable){el.textContent=text;}
   else{
    const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    const setter=Object.getOwnPropertyDescriptor(proto,'value')?.set;
    if(setter)setter.call(el,text);else el.value=text;
   }
   el.dispatchEvent(new Event('input',{bubbles:true}));
   el.dispatchEvent(new Event('change',{bubbles:true}));
   const form=el.closest?.('form');
   let submitted=false;
   if(form?.requestSubmit){form.requestSubmit();submitted=true;}
   else{
    const submit=scope.querySelector?.('button[type="submit"],input[type="submit"],button.send,[aria-label*="send" i]');
    if(submit&&visible(submit)){submit.click();submitted=true;}
    else{
     const ev=new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true});
     submitted=el.dispatchEvent(ev)!==false;
     el.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
    }
   }
   await pause(100);
   const current=el.isContentEditable?String(el.textContent||''):String(el.value||'');
   const echoed=[...scope.querySelectorAll?.('.mchat__messages li,.chat__messages li,.message,.chat__message')||[]]
    .some(node=>String(node.textContent||'').trim()===text);
   if(submitted||!current.trim()||echoed)return {ok:true,action:text.toLowerCase(),mode:'chat-text',label:text};
   return {ok:false,error:'Chat composer was found but did not accept '+text+'.'};
  }catch(e){return {ok:false,error:'Could not send '+text+' through chat: '+String(e?.message||e)};}
 }
 if(expectedResult==='puzzle'){
  if(action!=='newgame'||!/^\/(?:training|puzzle)(?:\/|$)/i.test(location.pathname))return {ok:false,error:'Not a puzzle continuation.'};
  const controls=[...document.querySelectorAll('.puzzle__controls button,.puzzle__controls a,.puzzle__feedback button,.puzzle__feedback a,.puzzle__next button,.puzzle__next a,.puzzle__tools button,.puzzle__tools a')].filter(visible);
  const match=controls.find(el=>/^(?:continue(?: training)?|next puzzle|next exercise|weiter(?:trainieren)?|nächstes rätsel|nächste aufgabe)$/i.test(String(el.textContent||el.getAttribute('aria-label')||el.getAttribute('title')||'').trim().replace(/\s+/g,' ')));
  if(!match)return {ok:false,error:'No completed-puzzle Continue button is visible.'};
  // Require the same completed puzzle that was observed before the wait.
  const key=String(expectedGameKey).split('|puzzle|')[1];
  if(key){
   // Puzzles often replace the board in-place at /training. Recheck the
   // expected final placement rather than relying on a stable URL alone.
   const board=document.querySelector('cg-board');
   if(!board)return {ok:false,error:'Puzzle board disappeared before continuation.'};
   // Current Lichess renders the actual puzzle ID as a link in the side
   // metadata (not a data-puzzle-id attribute). Prefer that stable ID over
   // board placement, because two puzzles can have the same final position.
   const puzzleLink=document.querySelector('.puzzle__side__metas .infos.puzzle a[href*="/training/"],.puzzle__side .infos.puzzle a[href*="/training/"]');
   const linkId=String(puzzleLink?.getAttribute('href')||'').match(/\/training\/([a-z0-9]{5})(?:[?#]|$)/i)?.[1]||'';
   const puzzleId=String(document.querySelector('.puzzle__meta [data-puzzle-id],.puzzle [data-puzzle-id]')?.getAttribute('data-puzzle-id')||linkId);
   if(key.startsWith('id:')){
    if(!puzzleId||key!==('id:'+puzzleId))return {ok:false,error:'Puzzle changed before continuation.'};
   }else if(key.startsWith('board:')){
    const r=board.getBoundingClientRect(),wrap=board.closest('.cg-wrap'),black=!!(wrap?.classList.contains('orientation-black')||wrap?.classList.contains('black')||board.closest('.orientation-black'));
    if(!r.width||!r.height)return {ok:false,error:'Puzzle board is no longer visible.'};
    const types={pawn:'p',knight:'n',bishop:'b',rook:'r',queen:'q',king:'k'};
    const matrix=Array.from({length:8},()=>Array(8).fill(''));
    for(const piece of board.querySelectorAll('piece')){
     if(piece.classList.contains('ghost')||piece.classList.contains('fading')||piece.classList.contains('dragging'))continue;
     const kind=Object.keys(types).find(t=>piece.classList.contains(t));if(!kind)continue;
     const rect=piece.getBoundingClientRect(),x=Math.floor(((rect.left+rect.width/2-r.left)/r.width)*8),y=Math.floor(((rect.top+rect.height/2-r.top)/r.height)*8);
     if(x<0||x>7||y<0||y>7)continue;
     const f=black?7-x:x,rank=black?7-y:y;
     const role=types[kind];matrix[rank][f]=piece.classList.contains('white')?role.toUpperCase():role;
    }
    const placement=matrix.map(row=>{let a='',n=0;for(const p of row){if(!p)n++;else{if(n)a+=n;n=0;a+=p;}}return a+(n||'');}).join('/');
    if(key!=='board:'+placement)return {ok:false,error:'Puzzle position changed before continuation.'};
   }
  }
  match.click();return {ok:true,action,mode:'puzzle-continue',label:labelOf(match)};
 }
 if(action==='gg')return await sendChatText('GG');
 if(action==='wp')return await sendChatText('WP');
 if(action!=='newgame')return {ok:false,error:'Invalid post-game action.'};
 // Auto-new-game is a continuation action, not one literal label. The UI can
 // change after the result: an incoming rematch may replace normal controls,
 // and tournament games can expose a return/next-game link instead.
 const round=document.querySelector('.round__app')||document;
 const contextSelectors=['.rcontrols','.round__app__actions','.offer','.game__status','.result-wrap','.round__app'];
 const context=contextSelectors.flatMap(sel=>[...round.querySelectorAll?.(sel)||[]])
  .map(el=>String(el.textContent||'').trim().replace(/\s+/g,' ')).join(' ');
 const rematchContext=/(?:opponent.*(?:rematch|new game)|wants to play a new game|rematch offer|returmatch|rückspiel|revanch)/i.test(context);
 const scoreCandidate=el=>{
  const label=labelOf(el), low=label.toLowerCase();
  let href='';try{href=String(el.getAttribute('href')||'');}catch(_e){}
  if(/(?:^|\|\s*)(?:join the game|join game|accept rematch|accept rematch offer|dem spiel beitreten|spiel beitreten)(?:\s*\||$)/i.test(label))return {score:1000,mode:'accept-rematch',label};
  if(rematchContext&&/(?:^|\|\s*)(?:accept|annehmen|beitreten)(?:\s*\||$)/i.test(label))return {score:950,mode:'accept-rematch',label};
  if(/(?:back to tournament|return to tournament|view tournament|next tournament game|next game|next match|continue tournament|zurück zum turnier|zum turnier|turnier anzeigen|nächstes spiel)/i.test(low))return {score:900,mode:'tournament',label};
  if(/\/(?:tournament|swiss)\//i.test(href)&&/(?:tournament|turnier|swiss|arena|next|back|return)/i.test(low+' '+href))return {score:850,mode:'tournament',label};
  if(/(?:new game|new opponent|play again|play another|neues spiel|neuer gegner|noch einmal spielen|nochmal spielen)/i.test(low))return {score:800,mode:'new-game',label};
  if(/(?:^|\|\s*)(?:rematch|play rematch|rückspiel|returmatch|revanch)(?:\s*\||$)/i.test(label))return {score:650,mode:'rematch',label};
  if(/\/(?:tournament|swiss)\//i.test(href))return {score:500,mode:'tournament',label};
  return {score:0,mode:'',label};
 };
 let best=null;
 for(const el of candidates){const ranked=scoreCandidate(el);if(ranked.score&&(!best||ranked.score>best.score))best={...ranked,el};}
 if(!best)return {ok:false,error:'No visible new-game, rematch-accept, or tournament-continuation button was found.'};
 best.el.click();return {ok:true,action,mode:best.mode,label:best.label};
}

const MAX_ANALYSIS_DEPTH=22; // Fixed; opponent strength never changes search quality.
const DEFAULTS=Object.freeze({forceChess960:false,enabled:true,skill:20,automove:true,voice:false,bongcloud:false,side:'black',think:1800,engineType:'built-in',enginePath:'',delayFrom:0,delayTo:2,autoNewGame:false,autoNewGameLimitEnabled:false,autoNewGameLimit:5,puzzleFailureFallback:false,ggOnLoss:false,wpOnWin:false,halveAtTen:false,clockBoostThreshold:10,clockBoostDivisor:2});
// This build has no hostname blacklist or DNS-based eligibility check.
// An HTTP(S) tab is eligible for inspection. Only a readable, stable board
// position is used; no site API or public/private hostname filtering is needed.
function classifyGameTab(url){
 if(!url)return {ok:false,origin:'',reason:'Firefox did not provide a tab URL. Check the extension Tabs permission.'};
 let u;
 try{u=new URL(url);}catch{return {ok:false,origin:'',reason:'Firefox returned a malformed tab URL.'};}
 if(!['http:','https:'].includes(u.protocol))return {ok:false,origin:'',reason:'The selected tab is a '+u.protocol+' page, not a chess website. Return to the game tab.'};
 return {ok:true,origin:u.origin,host:u.host,reason:''};
}
// Popup focus and Firefox developer tooling can change what the background
// script considers "last focused". Prefer a normal browser window explicitly.
async function getFocusedGameTab(){
 if(state.platform==='android'){const tabs=await browser.tabs.query({active:true,currentWindow:true}).catch(()=>[]);return tabs[0]||null;}
 try{
  if(browser.windows?.getLastFocused){
   const w=await browser.windows.getLastFocused({windowTypes:['normal']});
   if(Number.isInteger(w?.id)){
    const tabs=await browser.tabs.query({active:true,windowId:w.id});
    if(tabs[0])return tabs[0];
   }
  }
 }catch(_e){}
 const primary=await browser.tabs.query({active:true,lastFocusedWindow:true}).catch(()=>[]);
 if(primary[0])return primary[0];
 const secondary=await browser.tabs.query({active:true,currentWindow:true}).catch(()=>[]);
 return secondary[0]||null;
}

const UCI=/^[a-h][1-8][a-h][1-8][qrbn]?$/;
let prefs={...DEFAULTS};
let state={chess960:false,platform:'desktop',nativeAvailable:true,tabId:null,bridge:'',lastMethod:'',lastError:'',attempts:[],live:'Looking for a game in the active Firefox tab…',tabAccess:'',fen:'',evalFen:'',source:'',suggestion:'',cp:null,whiteChance:null,depth:0,requestedDepth:MAX_ANALYSIS_DEPTH,skill:20,bestMove:'',engineNodes:0,engineName:'Built-in',strengthMethod:'',thinking:false,tabUrl:'',tabProtected:false,tabHidden:false,boardOrientation:null,resolvedSide:'',detectLatencyMs:0,analysisLatencyMs:0,submissionLatencyMs:0,postGame:'No finished game detected',nativeStatus:'',clockRapid:false,clockSeconds:null,effectiveThinkMs:1800,autoNewGameCount:0,autoNewGameLimitReached:false,gameFinished:false,terminalReason:'',puzzleFallbackStatus:''};
let patriciaSession=null,patriciaMoveSession=null,patriciaMoveSkill=null,patriciaMoveResult=null;
let worker=null,seq=0,lastFen='',lastCompleted='',lastVoice='',waitingTimer=null,waitingPlan=null,queued=false,pollBusy=false;
let protectedTabId=null,originalAutoDiscardable=null,analysisStartedAt=0;
let observedFen='',observedCount=0,observedAt=0,movePending=false,lastAnalysisResult=null;
let endCandidate='',endSeenAt=0,endHandled='',postGameBusy=false,activeGameKey='';
const POST_GAME_RETRY_MS=20000;
const POST_GAME_CHAT_GRACE_MS=2500;
let postGameRetryFingerprint='',postGameRetryStarted=0,postGameDoneActions=new Set();
let fastPollTimer=null,fastPollDue=Infinity,urgentScanRequested=false,positionDetectedAt=0;
let selectedTabCache=null;
let nativePort=null,nativeSerial=0;
let clockRapidActive=false,clockRapidGameKey='',clockRapidFinished=false,effectiveThinkForPosition=DEFAULTS.think;
let autoNewGameCount=0,quotaGeneration=0,movePermissionGeneration=0;
let puzzleFallbackBusy=false,puzzleFallbackAttempted='',puzzleFallbackHandled='',puzzleFallbackGeneration=0;
let puzzleMoveFailedAttempts={key:'',count:0};
let activePuzzleIdentity='',puzzleTransitionPending=null,puzzleOpeningIdentity='',puzzleOpeningSince=0;
const isStablePuzzleId=id=>typeof id==='string'&&id.startsWith('id:')&&id.length>3;
const isPuzzlePath=path=>/^\/(?:training|puzzle)(?:\/|$)/i.test(String(path||''));
function markPuzzleContinuation(tabId,gameKey){
 const key=String(gameKey||''),parts=key.split('|puzzle|');
 if(!isPuzzlePath(parts[0]))return;
 puzzleTransitionPending={tabId,path:parts[0],id:parts[1]||activePuzzleIdentity,placement:state.fen.split(' ')[0],startedAt:Date.now()};
 // An old queued move must not be submitted after a Continue click.
 if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
 state.suggestion='';state.gameFinished=true;state.terminalReason='Waiting for next puzzle';
}
// A puzzle can change without changing the URL. Never reuse another puzzle's
// turn, castling history, game-over flag, retry or cached analysis.
function handlePuzzleTransition(snap,tabId,path){
 if(!isPuzzlePath(path)){
  activePuzzleIdentity='';puzzleTransitionPending=null;puzzleOpeningIdentity='';puzzleOpeningSince=0;
  return false;
 }
 const id=snap.puzzleIdentity||'';
 const stable=isStablePuzzleId(id);
 const previous=activePuzzleIdentity;
 const pending=puzzleTransitionPending;
 const nextId=stable&&previous&&id!==previous;
 const pendingId=!!(pending&&pending.tabId===tabId&&pending.path===path);
 const pendingNewId=pendingId&&stable&&(!isStablePuzzleId(pending.id)||id!==pending.id)&&!snap.gameFinished;
 const newIdAfterUnknown=stable&&!previous&&state.gameFinished&&!snap.gameFinished;
 // When no ID exists, recognize a new puzzle only after a confirmed Next
 // click and a board replacement. Placement alone cannot separate moves in
 // an ordinary puzzle, so never reset on each changed placement.
 const changedAfterContinue=pendingId&&!!snap.placement&&!!pending.placement&&
  snap.placement!==pending.placement&&!snap.gameFinished;
 // The new board can render before its puzzle metadata link updates. A
 // stable ID remaining equal to the previous puzzle is NOT proof that the
 // old puzzle is still present after a successful Continue click. Require
 // two distinct, time-separated sightings of an unfinished replacement
 // board before discarding a confirmed old ID; a single animation frame
 // must never unlock stale analysis.
 if(changedAfterContinue){
  if(pending.candidatePlacement!==snap.placement){
   pending.candidatePlacement=snap.placement;
   pending.candidateSince=Date.now();
   pending.candidateCount=1;
  }else pending.candidateCount++;
 }else if(pendingId){
  pending.candidatePlacement='';pending.candidateCount=0;
 }
 const confirmedReplacement=changedAfterContinue&&pending.candidateCount>=2&&
  Date.now()-pending.candidateSince>=65;
 const replacedWithoutId=confirmedReplacement&&!isStablePuzzleId(pending.id);
 const replacedWithStaleId=confirmedReplacement&&isStablePuzzleId(pending.id)&&
  id===pending.id;
 const finishedPuzzleReplaced=!pendingId&&!stable&&!previous&&state.gameFinished&&
  !!state.fen&&!!snap.placement&&state.fen.split(' ')[0]!==snap.placement&&
  !snap.gameFinished;
 // A new metadata link may mount before the old completion controls are
 // removed. Never analyze that mixed snapshot or mark it as the new puzzle.
 if(nextId&&snap.gameFinished){
  state.live='Puzzle changing; waiting for completion controls to disappear…';
  requestFastPoll(100);return true;
 }
 if(nextId||pendingNewId||newIdAfterUnknown||replacedWithoutId||replacedWithStaleId||finishedPuzzleReplaced){
  resetEngine();state.fen='';state.suggestion='';state.source='';
  activePuzzleIdentity=stable?id:'';
  puzzleOpeningIdentity=stable?id:(replacedWithoutId||finishedPuzzleReplaced?id:'');puzzleOpeningSince=Date.now();
  state.live='New puzzle detected; waiting for a stable board…';
  state.postGame='Next puzzle board detected; preparing fresh evaluation.';
  requestFastPoll(70);return true;
 }
 if(stable&&!previous){
  activePuzzleIdentity=id;
  // A cold-start puzzle is also a fresh puzzle when the page exposes no
  // clock, turn badge or reliable last-move mark.
  puzzleOpeningIdentity=id;puzzleOpeningSince=Date.now();
 }
 if(pendingId){
  // The original puzzle's final board and metadata can remain visible for
  // several frames after pressing Continue. Never restart the old position.
  if(Date.now()-pending.startedAt>12000){
   puzzleTransitionPending=null;
   state.live='Puzzle Continue was clicked, but the next puzzle was not confirmed; analysis remains paused to avoid old moves.';
   state.postGame='Puzzle Continue click was not confirmed by a new puzzle board or ID.';
   return true;
  }
  state.live='Waiting for the next puzzle to appear…';requestFastPoll(150);
  return true;
 }
 return false;
}

const nativePending=new Map();
function nativeAnalysis(request){
 if(!state.nativeAvailable)return Promise.reject(Error('Custom UCI requires desktop Firefox. Select Patricia WASM or Built-in on Android.'));
 if(!browser.runtime.connectNative)return browser.runtime.sendNativeMessage('chesspro_uci_bridge',request);
 if(!nativePort){
  nativePort=browser.runtime.connectNative('chesspro_uci_bridge');
  nativePort.onMessage.addListener(message=>{
   const pending=nativePending.get(message?.id);if(!pending)return;
   nativePending.delete(message.id);pending.resolve(message);
  });
  nativePort.onDisconnect.addListener(()=>{
   const reason=browser.runtime.lastError?.message||'Native engine disconnected';
   nativePort=null;for(const pending of nativePending.values())pending.reject(Error(reason));
   nativePending.clear();
  });
 }
 const id=++nativeSerial;
 return new Promise((resolve,reject)=>{
  nativePending.set(id,{resolve,reject});
  try{nativePort.postMessage({...request,id});}
  catch(error){nativePending.delete(id);reject(error);}
 });
}

function requestFastPoll(ms=25){
 // Earliest deadline wins: frequent board mutations must not indefinitely
 // postpone an already scheduled scan (previously each call reset the timer).
 const delay=Math.max(0,Number(ms)||0),due=Date.now()+delay;
 if(fastPollTimer!==null&&fastPollDue<=due)return;
 if(fastPollTimer!==null)clearTimeout(fastPollTimer);
 fastPollDue=due;
 fastPollTimer=setTimeout(()=>{
  fastPollTimer=null;fastPollDue=Infinity;
  poll().catch(()=>{});
 },delay);
}
const status=()=>({prefs:{...prefs},state:{...state}});
function save(){state.autoNewGameCount=autoNewGameCount;return browser.storage.local.set({prefs,autoNewGameCount});}
async function load(){try{
 try{state.platform=(await browser.runtime.getPlatformInfo?.())?.os==='android'?'android':'desktop';}catch(_e){}
 state.nativeAvailable=state.platform!=='android'&&(typeof browser.runtime.connectNative==='function'||typeof browser.runtime.sendNativeMessage==='function');
 const s=await browser.storage.local.get(['prefs','autoNewGameCount']);prefs=normalizeSettings(s.prefs||{});autoNewGameCount=prefs.autoNewGameLimitEnabled?Math.max(0,Math.floor(Number(s.autoNewGameCount)||0)):0;if(prefs.autoNewGameLimitEnabled&&autoNewGameCount>=prefs.autoNewGameLimit)prefs.autoNewGame=false;state.autoNewGameCount=autoNewGameCount;state.autoNewGameLimitReached=!!(prefs.autoNewGameLimitEnabled&&autoNewGameCount>=prefs.autoNewGameLimit);state.resolvedSide=resolveSelectedSide(prefs.side,state.boardOrientation);await browser.storage.local.set({prefs,autoNewGameCount});}catch(_e){}}
// Firefox >=116: prevent automatic low-memory tab discarding only for the
// chess tab, and restore its original flag when following a different tab.
async function releaseTabProtection(){
 const id=protectedTabId,prior=originalAutoDiscardable;
 protectedTabId=null;originalAutoDiscardable=null;state.tabProtected=false;
 if(id!==null&&prior===true&&browser.tabs.update){
  try{await browser.tabs.update(id,{autoDiscardable:true});}catch(_e){}
 }
}
async function protectGameTab(id){
 if(!prefs.enabled||state.platform==='android')return;
 if(protectedTabId===id)return;
 if(protectedTabId!==null)await releaseTabProtection();
 if(!browser.tabs.update)return;
 try{
  const before=await browser.tabs.get(id);
  if(before.discarded)return;
  originalAutoDiscardable=before.autoDiscardable===false?false:true;
  await browser.tabs.update(id,{autoDiscardable:false});
  protectedTabId=id;state.tabProtected=true;
 }catch(_e){protectedTabId=null;state.tabProtected=false;originalAutoDiscardable=null;}
}
function resetEngine(){activePuzzleIdentity='';puzzleTransitionPending=null;puzzleOpeningIdentity='';puzzleOpeningSince=0;puzzleMoveFailedAttempts={key:'',count:0};puzzleFallbackGeneration++;puzzleFallbackBusy=false;puzzleFallbackAttempted='';puzzleFallbackHandled='';state.puzzleFallbackStatus='';state.gameFinished=false;state.terminalReason='';state.chess960=false;state.boardOrientation=null;state.resolvedSide=resolveSelectedSide(prefs.side,null);endCandidate='';endSeenAt=0;endHandled='';activeGameKey='';postGameRetryFingerprint='';postGameRetryStarted=0;postGameDoneActions=new Set();seq++;if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}if(worker){worker.terminate();worker=null;}if(patriciaSession){patriciaSession.destroy();patriciaSession=null;}if(patriciaMoveSession){patriciaMoveSession.destroy();patriciaMoveSession=null;}patriciaMoveSkill=null;patriciaMoveResult=null;state.thinking=false;queued=false;lastFen='';lastCompleted='';observedFen='';observedCount=0;observedAt=0;movePending=false;analysisStartedAt=0;positionDetectedAt=0;lastAnalysisResult=null;clockRapidActive=false;clockRapidGameKey='';clockRapidFinished=false;waitingPlan=null;effectiveThinkForPosition=prefs.think;state.clockRapid=false;state.clockSeconds=null;state.effectiveThinkMs=prefs.think;state.evalFen='';state.cp=null;state.whiteChance=null;}
function normalizeSettings(values){
 const s={...prefs};
 for(const key of ['enabled','automove','voice','bongcloud','forceChess960','autoNewGame','autoNewGameLimitEnabled','puzzleFailureFallback','ggOnLoss','wpOnWin','halveAtTen'])if(typeof values[key]==='boolean')s[key]=values[key];
 for(const key of ['skill','think','delayFrom','delayTo','autoNewGameLimit','clockBoostThreshold','clockBoostDivisor'])if(values[key]!==undefined){const v=Number(values[key]);if(Number.isFinite(v))s[key]=v;}
 if(['white','black','both','top','bottom'].includes(values.side))s.side=values.side;
 if(['built-in','custom','patricia'].includes(values.engineType))s.engineType=values.engineType;
 if(state.platform==='android'&&s.engineType==='custom')s.engineType='patricia';
 if(typeof values.enginePath==='string')s.enginePath=values.enginePath.trim().slice(0,1024);
 delete s.depth; // Ignore the depth slider from any earlier saved version.
 s.skill=Math.max(1,Math.min(s.engineType==='patricia'?21:20,Math.round(s.skill)));
 s.think=Math.max(0,Math.min(15000,Math.round(s.think)));
 s.delayFrom=Math.round(Math.max(0,Math.min(600,s.delayFrom))*10)/10;
 s.delayTo=Math.round(Math.max(s.delayFrom,Math.min(600,s.delayTo))*10)/10;
 s.clockBoostThreshold=Math.max(1,Math.min(600,Math.round(s.clockBoostThreshold)));
 s.clockBoostDivisor=Math.max(1,Math.min(10,Math.round(s.clockBoostDivisor)));
 s.autoNewGameLimit=Math.max(1,Math.min(999,Math.round(s.autoNewGameLimit)));
 return s;
}
/* Board-first adapter. Uses DOM geometry and rendered pieces, not a game/round
 * controller, a site API, DNS, or private-server registration. These functions
 * are self-contained for Firefox scripting.executeScript serialization. */
function inspectLocalPage(origin,checkFinished=false,previousChess960=false,forcedChess960=false,freshPuzzleId=''){
 const out={fen:'',source:'',bridge:'DOM Chessground',orientation:'white',variant:'standard',error:'',confidence:'estimated',turnSource:'',placement:'',hidden:document.hidden===true,clockTop:'',clockBottom:'',gameFinished:false,postGameResult:'',postGameKey:location.pathname,puzzleIdentity:'',inputBusy:false};
 if(location.origin!==origin){out.error='Tab navigation interrupted inspection.';return out;}
 const nodes=[...document.querySelectorAll('cg-board')];
 const boards=nodes.map(el=>({el,r:el.getBoundingClientRect()})).filter(x=>x.r.width>=100&&x.r.height>=100 && x.el.querySelectorAll('piece').length>0).sort((a,b)=>b.r.width*b.r.height-a.r.width*a.r.height);
 if(!boards.length){out.error='No rendered Chessground board with visible pieces was found.';return out;}
 const {el:board,r:rect}=boards[0],wrap=board.closest('.cg-wrap');
 const activity=window.__chessAInputActivity;
 out.inputBusy=!!(activity&&(activity.buttons||activity.touch||Date.now()-activity.lastInteractionAt<450));
 if(board.querySelector('piece.dragging, piece.anim')){out.error='Board is animating or a piece is still being dragged.';return out;}
 const black=!!(wrap?.classList.contains('orientation-black')||wrap?.classList.contains('black')||board.closest('.orientation-black'));
 out.orientation=black?'black':'white';
 // The clock text is read alongside the normal board snapshot; no additional
 // page scripting, polls or engine work. Use the clock tied to this game board.
 const gameScope=board.closest('.round__app')||document.querySelector('.round__app')||document;
 const clockText=slot=>{
  const selector='.rclock-'+slot+' .time, .rclock-'+slot+' time';
  const clock=gameScope.querySelector(selector)||document.querySelector(selector);
  return clock?String(clock.textContent||'').trim():'';
 };
 out.clockTop=clockText('top');out.clockBottom=clockText('bottom');
 if(checkFinished){
  const resultSelectors=['.result-wrap .result','.result-wrap p.result','.result-wrap','.game__status','.game__meta .result',
   '.game__meta__infos .result','.round__app .result','.round__app .game__result',
   '.round__underboard .result','.round__app [data-game-result]',
   '.game__meta [data-result]'];
  for(const selector of resultSelectors){
   if(out.postGameResult)break;
   for(const el of gameScope.querySelectorAll(selector)){
    const rect=el.getBoundingClientRect?.();
    if(rect&&rect.width===0&&rect.height===0)continue;
    const text=[el.textContent,el.getAttribute('data-game-result'),el.getAttribute('data-result')]
     .join(' ').replace(/[\u2013\u2014\u2212]/g,'-').trim();
    if(/(?:^|\s)1\s*-\s*0(?:$|\s)/.test(text)||/white (?:wins|is victorious)/i.test(text))out.postGameResult='white';
    else if(/(?:^|\s)0\s*-\s*1(?:$|\s)/.test(text)||/black (?:wins|is victorious)/i.test(text))out.postGameResult='black';
    else if(/(?:½\s*-\s*½|1\/2\s*-\s*1\/2)/i.test(text)||/^(?:draw(?:n)?(?:\s+(?:by|due to)\s+[a-z -]+)?|(?:the\s+)?game\s+(?:is\s+)?(?:a\s+)?draw(?:n)?(?:\s+(?:by|due to)\s+[a-z -]+)?)\s*[.!]?$/i.test(text))out.postGameResult='draw';
    if(out.postGameResult)break;
   }
  }
  out.gameFinished=!!out.postGameResult;
 }
 const letters={pawn:'p',knight:'n',bishop:'b',rook:'r',queen:'q',king:'k'};
 const matrix=Array.from({length:8},()=>Array(8).fill(''));
 const coord=element=>{
   const r=element.getBoundingClientRect(),x=Math.floor(((r.left+r.width/2)-rect.left)/rect.width*8),y=Math.floor(((r.top+r.height/2)-rect.top)/rect.height*8);
   if(x<0||x>=8||y<0||y>=8)return null;
   return {file:black?7-x:x,rank:black?7-y:y};
 };
 for(const piece of board.querySelectorAll('piece')){
   if(piece.classList.contains('fading')||piece.classList.contains('ghost')||piece.classList.contains('dragging'))continue;
   const type=Object.keys(letters).find(k=>piece.classList.contains(k));
   const pc=piece.classList.contains('white')?'white':piece.classList.contains('black')?'black':'';
   if(!type||!pc)continue;
   const q=coord(piece);if(q)matrix[q.rank][q.file]=pc==='white'?letters[type].toUpperCase():letters[type];
 }
 if(matrix.flat().filter(x=>x==='K').length!==1||matrix.flat().filter(x=>x==='k').length!==1){out.error='Visible board is incomplete or pieces are animating.';return out;}
 const compress=row=>{let text='',n=0;for(const p of row){if(p){if(n)text+=n;n=0;text+=p;}else n++;}return text+(n||'');};
 out.placement=matrix.map(compress).join('/');
 if(/^\/(?:training|puzzle)(?:\/|$)/i.test(location.pathname)){
  const puzzleLink=document.querySelector('.puzzle__side__metas .infos.puzzle a[href*="/training/"],.puzzle__side .infos.puzzle a[href*="/training/"]');
  const linkId=String(puzzleLink?.getAttribute('href')||'').match(/\/training\/([a-z0-9]{5})(?:[?#]|$)/i)?.[1]||'';
  const id=String(document.querySelector('.puzzle__meta [data-puzzle-id],.puzzle [data-puzzle-id]')?.getAttribute('data-puzzle-id')||linkId);
  out.puzzleIdentity=id?'id:'+id:'board:'+out.placement;
 }
 if(checkFinished&&/^\/(?:training|puzzle)(?:\/|$)/i.test(location.pathname)){
  // A next-puzzle button appears after the problem has been completed. Never
  // confuse it with analysis-page "Continue from here" or "Show solution".
  const containers=['.puzzle__controls','.puzzle__feedback','.puzzle__next','.puzzle__tools'];
  const candidate=containers.flatMap(sel=>[...document.querySelectorAll(sel+' button,'+sel+' a')]);
  const completed=candidate.some(el=>{
   const r=el.getBoundingClientRect?.();
   const label=String(el.textContent||el.getAttribute('aria-label')||el.getAttribute('title')||'').trim().replace(/\s+/g,' ');
   return !!r&&r.width>0&&r.height>0&&!el.disabled&&/^(?:continue(?: training)?|next puzzle|next exercise|weiter(?:trainieren)?|nächstes rätsel|nächste aufgabe)$/i.test(label);
  });
  if(completed){
   const puzzleLink=document.querySelector('.puzzle__side__metas .infos.puzzle a[href*="/training/"],.puzzle__side .infos.puzzle a[href*="/training/"]');
   const linkId=String(puzzleLink?.getAttribute('href')||'').match(/\/training\/([a-z0-9]{5})(?:[?#]|$)/i)?.[1]||'';
   const id=document.querySelector('.puzzle__meta [data-puzzle-id],.puzzle [data-puzzle-id]')?.getAttribute('data-puzzle-id')||linkId;
   out.postGameResult='puzzle';out.gameFinished=true;
   out.postGameKey=location.pathname+'|puzzle|'+(id?'id:'+id:'board:'+out.placement);
  }
 }
 // FEN can be exposed as ordinary visible form values / data attributes.
 // Stop on the first position that MATCHES this rendered board; scanning all
 // FEN inputs (including unrelated boards) is avoidable work each turn.
 let found='';
 for(const input of document.querySelectorAll('input, textarea, [data-fen]')){
   const raw=String(input.value||input.getAttribute('data-fen')||'').trim();
   if(raw.slice(0,raw.indexOf(' '))!==out.placement)continue;
   if(/^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+\s+[wb]\s+(?:-|[KQkqA-Ha-h]+)\s+(?:-|[a-h][36])(?:\s+\d+\s+\d+)?$/.test(raw)){
    found=raw;break;
   }
 }
 if(found){
  const cols=found.split(/\s+/);out.fen=cols.slice(0,4).join(' ')+' '+(cols[4]||'0')+' '+(cols[5]||'1');out.confidence='exact';out.turnSource='exact FEN';
  // File-letter castling is a reliable Chess960 signal. KQkq on a
  // nonstandard castling back rank is also Chess960 (X-FEN convention).
  const wk=matrix[7].indexOf('K'),bk=matrix[0].indexOf('k');
  const normalStart=out.placement==='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  if((previousChess960&&(!normalStart||forcedChess960))||/[A-Ha-h]/.test(cols[2])||(/[KQ]/.test(cols[2])&&wk!==4)||(/[kq]/.test(cols[2])&&bk!==4))out.variant='chess960';
 }
 else{
   // A piece placement cannot tell whose turn it is. Lichess may remove
   // last-move squares while the tab is hidden, after DOM remounts, or in
   // certain Chess960 positions. Prefer the active game clock / turn badge,
   // which Lichess renders explicitly on the page. Never infer a turn from
   // clock *time values*: only active-state markup is authoritative here.
   let turn='',ep='-';
   const activeClocks=[...gameScope.querySelectorAll('.rclock.running')];
   const clockColors=[...new Set(activeClocks.map(clock=>{
     if(clock.classList.contains('rclock-white'))return 'w';
     if(clock.classList.contains('rclock-black'))return 'b';
     if(clock.classList.contains('rclock-top'))return black?'w':'b';
     if(clock.classList.contains('rclock-bottom'))return black?'b':'w';
     return '';
   }).filter(Boolean))];
   if(activeClocks.length===1&&clockColors.length===1){turn=clockColors[0];out.turnSource='active clock';}
   // When no chess clock exists, Lichess renders a turn badge in the clock
   // area. The badge for the *other* player has no text, so require exactly
   // one nonempty badge instead of trusting the board's orientation.
   if(!turn&&!activeClocks.length){
     const badges=[...gameScope.querySelectorAll('.rclock-turn')].filter(el=>
       String(el.querySelector('.rclock-turn__text')?.textContent||'').trim());
     if(badges.length===1){
       const badge=badges[0];
       turn=badge.classList.contains('rclock-top')?(black?'w':'b'):
         badge.classList.contains('rclock-bottom')?(black?'b':'w'):'';
       if(turn)out.turnSource='turn badge';
     }
   }
   // Last-move highlights remain useful for en passant reconstruction. They
   // are an alternative turn source only when the active indicator is absent.
   let highlightedTurn='';
   const marks=[...board.querySelectorAll('square.last-move')].map(coord).filter(Boolean);
   if(marks.length>=2){
     const target=marks.find(s=>matrix[s.rank][s.file]&&marks.some(t=>t!==s&&!matrix[t.rank][t.file]));
     const origin=marks.find(s=>!matrix[s.rank][s.file]);
     if(target){const moved=matrix[target.rank][target.file];highlightedTurn=moved===moved.toUpperCase()?'b':'w';
       if(origin&&moved.toLowerCase()==='p'&&Math.abs(target.rank-origin.rank)===2)ep='abcdefgh'[target.file]+(8-(target.rank+origin.rank)/2);
     }
   }
   if(!turn&&highlightedTurn){turn=highlightedTurn;out.turnSource='last-move highlight';}
   // Lichess puzzle boards are oriented toward the solving player. After a
   // newly identified puzzle has settled, that player is next to move. This
   // fallback is limited to the opening snapshot and never used mid-puzzle,
   // for finished puzzles, or on normal games. A stale highlight/clock wins.
   if(!out.gameFinished&&freshPuzzleId&&out.puzzleIdentity===freshPuzzleId&&
      /^\/(?:training|puzzle)(?:\/|$)/i.test(location.pathname)&&
      (!turn||out.turnSource==='last-move highlight')){
     const solverTurn=black?'b':'w';
     // Highlights can belong to the previous puzzle during an in-place
     // transition. A conflicting highlight cannot supply en-passant rights.
     if(turn&&turn!==solverTurn)ep='-';
     turn=solverTurn;out.turnSource='new puzzle solver orientation';
   }
   const standard='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
   const back=matrix[7].join(''),blackBack=matrix[0].join('').toUpperCase();
   const initial960=back===blackBack&&back.split('').sort().join('')==='BBKNNQRR'&&
     matrix[1].every(x=>x==='p')&&matrix[6].every(x=>x==='P')&&
     matrix.slice(2,6).every(row=>row.every(x=>!x))&&
     back.indexOf('R')<back.indexOf('K')&&back.lastIndexOf('R')>back.indexOf('K')&&
     ((back.indexOf('B')+back.lastIndexOf('B'))%2===1);
   const marked960=initial960&&out.placement!==standard||
     /chess960/i.test(location.pathname||'')||
     !!document.querySelector?.('[data-variant="chess960"], .variant-chess960');
   if(marked960||(previousChess960&&(out.placement!==standard||forcedChess960)))out.variant='chess960';
   if(!turn&&(out.placement===standard||initial960)){turn='w';out.turnSource='starting position';}
   if(!turn){
     // Older Lichess skins render ordinary <move> nodes. Use move-count
     // parity, not their CSS color classes, and only for the active game's
     // round move list (never unrelated analysis or puzzle sidebars).
     const moves=gameScope.querySelector('.round__moves');
     const history=moves?[...moves.querySelectorAll('move')]:[];
     const active=history.filter(el=>el.classList.contains('active'));
     if(history.length&&(!active.length||(active.length===1&&active[0]===history[history.length-1]))){
       turn=history.length%2?'b':'w';out.turnSource='complete move list';
     }
   }
   if(!turn){out.error='Board recognized, but the side to move cannot be determined. The game has no active turn indicator, reliable last-move mark, exact FEN or complete move list.';return out;}
   // Contradictory last-move highlights are sometimes stale after a remount.
   // They must not override an explicit active clock; omit their en-passant
   // estimate if their turn inference disagrees.
   if(highlightedTurn&&highlightedTurn!==turn)ep='-';
   let rights='';
   if(out.variant==='chess960'){
    // Shredder FEN: the letter identifies the castling rook's file.
    // This is only an estimate; clampEstimatedCastling prevents regranting
    // rights already lost during a continuously tracked game.
    for(const [row,king,rook] of [[7,'K','R'],[0,'k','r']]){
     const ki=matrix[row].indexOf(king);
     if(ki<0)continue;
     const kingside=matrix[row].map((v,i)=>v===rook&&i>ki?i:-1).filter(i=>i>=0);
     const queenside=matrix[row].map((v,i)=>v===rook&&i<ki?i:-1).filter(i=>i>=0);
     for(const f of [kingside.length?Math.max(...kingside):-1,queenside.length?Math.min(...queenside):-1]){
      if(f>=0)rights+=row===7?'ABCDEFGH'[f]:'abcdefgh'[f];
     }
    }
   }else{
    if(matrix[7][4]==='K'){if(matrix[7][7]==='R')rights+='K';if(matrix[7][0]==='R')rights+='Q';}
    if(matrix[0][4]==='k'){if(matrix[0][7]==='r')rights+='k';if(matrix[0][0]==='r')rights+='q';}
   }
   out.fen=out.placement+' '+turn+' '+(rights||'-')+' '+ep+' 0 1';
 }
 out.source='Rendered board / '+out.confidence+' position ('+out.turnSource+')';
 return out;
}
async function putLocalMove(uci,method,origin){
 const fail=error=>({ok:false,error,method});
 if(location.origin!==origin)return fail('The page origin changed.');
 if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))return fail('Invalid UCI move.');
 if(!['DOM drag','DOM click'].includes(method))return fail('Unknown DOM input method.');
 const boards=[...document.querySelectorAll('cg-board')].map(el=>({el,r:el.getBoundingClientRect()})).filter(x=>x.r.width>=100&&x.r.height>=100&&x.el.querySelector('piece')).sort((a,b)=>b.r.width*b.r.height-a.r.width*a.r.height);
 if(!boards.length)return fail('No visible chessboard.');
 const {el:board,r:rect}=boards[0],wrap=board.closest('.cg-wrap');
 const black=!!(wrap?.classList.contains('orientation-black')||wrap?.classList.contains('black')||board.closest('.orientation-black'));
 const xy=s=>{const f='abcdefgh'.indexOf(s[0]),r=8-Number(s[1]);const col=black?7-f:f,row=black?7-r:r;return {x:rect.left+rect.width*(col+.5)/8,y:rect.top+rect.height*(row+.5)/8};};
 const activity=window.__chessAInputActivity;
 if(activity&&(activity.buttons||activity.touch||Date.now()-activity.lastInteractionAt<450))return {...fail('Manual board interaction in progress.'),retryable:true};
 const a=xy(uci.slice(0,2)),b=xy(uci.slice(2,4));
 // Main-world startup shim adapts marked events only for Chessground board mouse listeners.
 // This does not change the browser's Event.isTrusted flag.
 const emit=(target,type,pt,buttons)=>{const event=new MouseEvent(type,{bubbles:true,cancelable:true,view:window,button:0,buttons,clientX:pt.x,clientY:pt.y});Object.defineProperty(event,'__chessProBoardInputV24',{value:true});return target.dispatchEvent(event);};
 const pause=ms=>new Promise(done=>setTimeout(done,ms));
 try{
   // Chessground drag movement is driven by requestAnimationFrame, which can
   // stop while the page is hidden. Try click-select when minimized instead.
   if(method==='DOM drag'){
     if(document.hidden)return fail('Drag uses requestAnimationFrame; hidden tabs cannot reliably finish it.');
     emit(board,'mousedown',a,1);await pause(50);
     emit(document,'mousemove',{x:(a.x+b.x)/2,y:(a.y+b.y)/2},1);await pause(60);
     emit(document,'mousemove',b,1);await pause(60);
     emit(document,'mouseup',b,0);
   }else{
     // No timer between down/up sequences: page timers may be throttled.
     emit(board,'mousedown',a,1);emit(document,'mouseup',a,0);
     emit(board,'mousedown',b,1);emit(document,'mouseup',b,0);
   }
   // Promotion is a two-stage UI on Lichess: moving the pawn opens
   // #promotion-choice, then the role must be selected. Earlier builds only
   // performed the first stage, so automatic promotions could stall.
   if(uci[4]){
     const role={q:'queen',r:'rook',b:'bishop',n:'knight'}[uci[4]];
     let choice=null;
     for(let i=0;i<12&&!choice;i++){
       const overlay=document.querySelector('#promotion-choice,.promotion-choice,[data-promotion-choice]');
       const piece=overlay?.querySelector?.('piece.'+role+', [data-role="'+role+'"], [data-piece="'+role+'"]');
       choice=piece?.closest?.('square,button,[role="button"]')||piece||
         overlay?.querySelector?.('square.'+role+',button.'+role+',[role="button"][data-role="'+role+'"]');
       if(!choice)await pause(25);
     }
     if(!choice)return fail('Promotion chooser appeared without a selectable '+role+' option.');
     choice.click?.();
     await pause(30);
   }
   return {ok:true,dispatched:true,method,note:'DOM input was sent through the board listener adapter; awaiting board verification.'};
 }catch(e){return fail(String(e?.message||e));}
}
// Use the engine's own legal move rules to calculate the exact target board.
// A temporary animation, a different move or an unacknowledged server change
// must never count as a successful engine move.
function expectedPlacement(fen,uci){
 const position=ChessMoveCheck.fenRead(fen,state.chess960);
 const chosen=ChessMoveCheck.legal(position).find(m=>ChessMoveCheck.uci(m)===uci);
 if(!chosen)throw Error('The proposed engine move is not legal in this position.');
 return ChessMoveCheck.toPlacement(ChessMoveCheck.move(position,chosen));
}
const settleDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function verifyAttempt(id,initialPlacement,targetPlacement,deadlineMs=3200){
 const until=Date.now()+deadlineMs;
 let targetSince=0,confirmations=0,sawTarget=false,otherSince=0,otherCount=0;
 while(Date.now()<until){
  await settleDelay(160);
  // snapshot() checks the tab/discard state already. A second tabs.get()
  // adds IPC overhead during every verification sample.
  const snap=await snapshot(id).catch(e=>({error:e.message}));
  if(snap.error&&/unloaded|closed|Invalid tab/i.test(snap.error))
   return {ok:false,reason:snap.error};
  if(!snap.placement)continue; // Wait through redraws or temporary incomplete positions.
  if(snap.placement===targetPlacement){
   sawTarget=true;otherSince=0;otherCount=0;
   if(!targetSince)targetSince=Date.now();
   confirmations++;
   // Require multiple confirmations and at least 650ms for late server rollback.
   if(confirmations>=3&&Date.now()-targetSince>=650)return {ok:true};
  }else{
   if(sawTarget)return {ok:false,reason:'The board briefly showed the move but reverted. Server may have rejected it.',abort:true};
   if(snap.placement!==initialPlacement){
    // One unexpected frame can be an intermediate animation. Require
    // consecutive observations before treating it as a new game position.
    if(!otherSince)otherSince=Date.now();otherCount++;
    if(otherCount>=2&&Date.now()-otherSince>=150)return {ok:false,reason:'The board changed to a different position; will not retry stale move.',abort:true};
   }else{otherSince=0;otherCount=0;}
   targetSince=0;confirmations=0;
  }
 }
 return {ok:false,reason:sawTarget?'The expected move appeared but did not remain stable long enough.':'The expected move did not appear on the board.'};
}
async function commitLocal(id,fen,uci,maySubmit=()=>true){
 const attempts=[];
 const t=await browser.tabs.get(id),decision=classifyGameTab(t.url||'');
 if(!decision.ok)return {ok:false,error:decision.reason,attempts};
 if(t.discarded)return {ok:false,error:'Firefox unloaded the game tab. Reload it to continue.',attempts};
 const start=await snapshot(id);
 // A new puzzle may replace the old puzzle in-place before the next polling
 // cycle notices. Its board and URL may be identical; the stable puzzle ID
 // must still match the ID from which this engine move was calculated.
 const puzzleChanged=s=>isPuzzlePage(t.url)&&isStablePuzzleId(activePuzzleIdentity)&&
   s.puzzleIdentity!==activePuzzleIdentity;
 if(puzzleChanged(start)){
  requestFastPoll(25);
  return {ok:false,error:'Puzzle identity changed before move input.',retryable:!isStablePuzzleId(start.puzzleIdentity),attempts};
 }
 if(state.tabUrl&&t.url!==state.tabUrl){requestFastPoll(25);return {ok:false,error:'Tracked page changed before move input.',attempts};}
 if(!maySubmit())return {ok:false,error:'Move canceled after settings or game changed.',attempts};
 if(start.gameFinished||isDeadFen(start.fen))return {ok:false,error:'The displayed game is finished or has insufficient mating material.',attempts};
 if(!start.fen||!samePosition(start.fen,fen))return {ok:false,error:start.error||'The displayed position changed.',retryable:!!start.inputBusy||/animat|drag|interact/i.test(start.error||''),attempts};
 if(start.inputBusy)return {ok:false,error:'Manual board interaction in progress; retrying after release.',retryable:true,attempts};
 if(['top','bottom'].includes(prefs.side)&&!sideMatches(fen,start.orientation))return {ok:false,error:'Engine side no longer matches the current board orientation.',attempts};
 let targetPlacement;
 try{targetPlacement=expectedPlacement(fen,uci);}catch(e){return {ok:false,error:e.message,attempts};}
 if(start.placement===targetPlacement)return {ok:false,error:'The target position is already on the board; will not replay the move.',attempts};
 // Prefer click selection while hidden, since Chessground drag needs rAF.
 const methods=t.hidden||start.hidden?['DOM click']:['DOM click','DOM drag'];
 for(const method of methods){
   if(!maySubmit())return {ok:false,error:'Move canceled after settings or game changed.',attempts};
   const fresh=await snapshot(id);
   if(puzzleChanged(fresh)){
    requestFastPoll(25);
    return {ok:false,error:'Puzzle identity changed during move input.',retryable:!isStablePuzzleId(fresh.puzzleIdentity),attempts};
   }
   if(!maySubmit())return {ok:false,error:'Move canceled after settings or game changed.',attempts};
   if(fresh.gameFinished||isDeadFen(fresh.fen))return {ok:false,error:'The game ended before the move attempt.',attempts};
   if(!fresh.fen||!samePosition(fresh.fen,fen))return {ok:false,error:fresh.error||'Position changed before the move attempt.',retryable:!!fresh.inputBusy||/animat|drag|interact/i.test(fresh.error||''),attempts};
   if(fresh.inputBusy)return {ok:false,error:'Manual board interaction in progress; retrying after release.',retryable:true,attempts};
   if(['top','bottom'].includes(prefs.side)&&!sideMatches(fen,fresh.orientation))return {ok:false,error:'Board orientation changed before the move attempt.',attempts};
   let res;
   try{
     const outputs=await browser.scripting.executeScript({target:{tabId:id},world:'MAIN',func:putLocalMove,args:[uci,method,decision.origin]});
     res=outputs[0]?.error?{ok:false,error:String(outputs[0].error?.message||outputs[0].error)}:(outputs[0]?.result||{ok:false,error:'Firefox returned no move result.'});
   }catch(e){res={ok:false,error:e.message};}
   if(!res.ok){attempts.push({method,ok:false,error:res.error||'Failed to dispatch input.'});if(res.retryable)return {ok:false,error:res.error,retryable:true,attempts};continue;}
   const verification=await verifyAttempt(id,start.placement,targetPlacement);
   attempts.push({method,ok:verification.ok,error:verification.reason||''});
   if(verification.ok)return {ok:true,method,verified:true,attempts};
   if(verification.abort)return {ok:false,error:verification.reason,attempts};
 }
 return {ok:false,error:'No input method produced the expected stable position. '+(t.hidden?'This page may pause its input handling when hidden.':'Check whether the page was refreshed after installation.'),retryable:true,attempts};
}

async function snapshot(id,knownTab=null){
 try{
  // The polling cycle already fetched and validated the tab. Avoid another
  // tabs.get() round trip on the critical position-detection path.
  const tab=knownTab&&knownTab.id===id?knownTab:await browser.tabs.get(id);
  if(tab.discarded)return {fen:'',error:'Firefox unloaded the game tab.'};
  const decision=classifyGameTab(tab.url||'');
  if(!decision.ok)return {fen:'',error:decision.reason};
  const result=await browser.scripting.executeScript({target:{tabId:id},world:'MAIN',func:inspectLocalPage,args:[decision.origin,true,state.chess960||prefs.forceChess960,prefs.forceChess960,puzzleOpeningIdentity&&Date.now()-puzzleOpeningSince>=300?puzzleOpeningIdentity:'']});
  if(result[0]?.error)return {fen:'',error:'Firefox MAIN-world position script failed: '+String(result[0].error?.message||result[0].error)};
  return result[0]?.result||{fen:'',error:'The active tab returned no game-controller data.'};
 }catch(error){
  throw Error('Cannot inspect active tab in Firefox MAIN world: '+error.message);
 }
}
function isDeadFen(fen){
 if(!fen)return false;
 try{return ChessMoveCheck.deadPosition(ChessMoveCheck.fenRead(fen,state.chess960));}
 catch(_e){return false;}
}
// Cancel pending searches AND queued submissions on any terminal position.
// Keep the post-game state intact so optional GG/WP/new-game actions still run.
function stopForTerminal(fen,reason){
 if(state.gameFinished&&state.fen===fen&&state.terminalReason===reason)return;
 seq++;
 if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
 if(worker&&state.thinking){worker.terminate();worker=null;}
 if(patriciaSession)patriciaSession.cancel();
 if(patriciaMoveSession)patriciaMoveSession.cancel();
 state.gameFinished=true;state.terminalReason=reason;state.live=reason;
 clockRapidActive=false;clockRapidFinished=true;state.clockRapid=false;
 state.fen=fen||state.fen;state.evalFen=state.fen;
 state.suggestion='';state.bestMove='';state.thinking=false;
 state.cp=0;state.whiteChance=50;state.depth=0;state.engineNodes=0;
 state.strengthMethod='Game finished';
 lastAnalysisResult=null;patriciaMoveResult=null;queued=false;
 lastFen=state.fen;lastCompleted=state.fen;
}
const samePosition=(a,b)=>String(a||'').split(' ').slice(0,4).join(' ')===String(b||'').split(' ').slice(0,4).join(' ');
// Rendered-board FEN inference cannot know historical castling rights. Once
// this tracked game has shown a right as lost, never re-grant it merely
// because the king/rook later returns to its home square. Exact FEN sources
// are left untouched.
function clampEstimatedCastling(fen,previousFen,confidence='estimated'){
 if(confidence!=='estimated'||!fen||!previousFen)return fen;
 const cur=String(fen).split(/\s+/),prev=String(previousFen).split(/\s+/);
 if(cur.length<4||prev.length<4)return fen;
 const allowed=prev[2]==='-'?'':prev[2];
 const proposed=cur[2]==='-'?'':cur[2];
 const kept=[...proposed].filter(x=>allowed.includes(x)).join('');
 cur[2]=kept||'-';
 return cur.join(' ');
}
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
async function commit(id,fen,move,automatic=false){
 const gameSequence=seq,permissionGeneration=movePermissionGeneration;
 const maySubmit=()=>prefs.enabled&&seq===gameSequence&&state.tabId===id&&(!automatic||(prefs.automove&&permissionGeneration===movePermissionGeneration));
 if(movePending)return {ok:false,error:'A move is already being submitted or verified.',attempts:[]};
 movePending=true;
 try{
 const target=await browser.tabs.get(id).catch(()=>null);
 if(!target)return {ok:false,error:'Tracked game tab was closed.',attempts:[]};
 if(state.tabId!==id)return {ok:false,error:'The tracked game tab changed; move canceled.',attempts:[]};
 const decision=classifyGameTab(target.url||'');
 if(!decision.ok)return {ok:false,error:decision.reason,attempts:[]};
 if(!UCI.test(move))return {ok:false,error:'Invalid UCI move.',attempts:[]};
 if(!maySubmit())return {ok:false,error:'Move canceled after settings or game changed.',attempts:[]};
 if(state.gameFinished||isDeadFen(fen))return {ok:false,error:'Game finished; no further moves may be submitted.',attempts:[]};
 return await commitLocal(id,fen,move,maySubmit);
 }finally{movePending=false;}
}
function speak(id,move){
 if(move===lastVoice)return;lastVoice=move;
 // A permanent content script is not needed. Inject speech into the active
 // tab after normal Firefox host permission and tab-selection checks.
 browser.scripting.executeScript({target:{tabId:id},func:uci=>{
  try{
   if(!('speechSynthesis' in window))return;
   const text=uci.slice(0,2)+' to '+uci.slice(2,4)+(uci[4]?' promote to '+({q:'queen',r:'rook',b:'bishop',n:'knight'}[uci[4]]):'');
   const voice=new SpeechSynthesisUtterance(text);
   window.speechSynthesis.cancel();window.speechSynthesis.speak(voice);
  }catch(_e){}
 },args:[move]}).catch(()=>{});
}
// Relative side options follow the VISIBLE board, not the player's account.
// On a white-oriented board White is at the bottom. On a flipped board Black
// is at the bottom. Always use the real side-to-move from the position FEN.
// Constant-time orientation mapping: no DOM access, timers or extra scans.
function resolveSelectedSide(choice,orientation){
 if(choice==='white'||choice==='black'||choice==='both')return choice;
 if(orientation!=='white'&&orientation!=='black')return '';
 if(choice==='bottom')return orientation;
 if(choice==='top')return orientation==='white'?'black':'white';
 return '';
}
function sideMatches(fen,orientation=state.boardOrientation){
 const resolved=resolveSelectedSide(prefs.side,orientation);
 if(resolved==='both')return true;
 if(resolved!=='white'&&resolved!=='black')return false;
 // No split() array allocation on every polling / verification call.
 const pos=typeof fen==='string'?fen.indexOf(' '):-1;
 const turn=pos<0?'':fen.charAt(pos+1);
 return resolved==='white'?turn==='w':turn==='b';
}
// A board flip changes which color is at the top/bottom without changing FEN.
// In relative-side mode, stop searches and queued moves for the previous side.
function updateBoardOrientation(orientation){
 if(orientation!=='white'&&orientation!=='black')return false;
 // All ordinary position updates preserve orientation. Do no extra work then.
 if(state.boardOrientation===orientation)return false;
 const flipped=state.boardOrientation!==null;
 state.boardOrientation=orientation;
 state.resolvedSide=resolveSelectedSide(prefs.side,orientation);
 if(!flipped||(prefs.side!=='top'&&prefs.side!=='bottom'))return false;
 seq++;
 if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
 if(worker){worker.terminate();worker=null;}
 if(patriciaSession)patriciaSession.cancel();
 if(patriciaMoveSession)patriciaMoveSession.cancel();patriciaMoveResult=null;
 queued=false;state.thinking=false;lastCompleted='';lastFen='';
 lastAnalysisResult=null;state.bestMove='';state.suggestion='';state.cp=null;state.whiteChance=null;state.evalFen='';
 state.live='Board flipped; engine now plays '+state.resolvedSide+'.';
 return true;
}
function chance(cp){return Math.round(Math.max(.1,Math.min(99.9,100/(1+Math.exp(-cp/260))))*10)/10;}
// The evaluation always comes from the strongest available search, on either
// side's turn. Opponent strength chooses a move AFTER that search has finished. This
// selector neither changes the evaluation nor sends a skill value to UCI.
function selectPlayedMove(analysis,fen,level,rng=Math.random,bongcloud=false){
 const all=ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen,state.chess960)).map(ChessMoveCheck.uci);
 const best=analysis.bestMove||analysis.move;
 if(!best||!all.includes(best))return {move:'',method:'No legal engine move'};
 if(bongcloud){
  const fields=fen.split(' '),target=fields[1]==='w'?'e1e2':'e8e7';
  if(Number(fields[5]||1)<=3&&all.includes(target))return {move:target,method:'Bongcloud (played move only)'};
 }
 const strength=Math.max(1,Math.min(20,Math.round(Number(level)||20)));
 if(strength===20)return {move:best,method:'Best analyzed move'};
 const candidates=[],used=new Set();
 for(const candidate of analysis.candidates||[]){
  const m=candidate?.move;
  if(typeof m==='string'&&all.includes(m)&&!used.has(m)){
   candidates.push(m);used.add(m);
  }
 }
 if(!used.has(best))candidates.unshift(best);
 if(candidates.length>1){
  const count=1+Math.ceil((20-strength)/19*(candidates.length-1));
  const unit=Math.max(0,Math.min(.999999,Number(rng())));
  const i=Math.min(count-1,Math.floor(Math.pow(unit,Math.max(1,strength/2))*count));
  return {move:candidates[i],method:'Full-strength ranked alternatives'};
 }
 // Some UCI engines provide only one PV. Preserve the full-strength score,
 // but optionally play another legal move as an explicitly unrated fallback.
 const alternatives=all.filter(m=>m!==best);
 if(alternatives.length&&Number(rng())<(20-strength)/20){
  const i=Math.min(alternatives.length-1,Math.floor(Math.max(0,Math.min(.999999,Number(rng())))*alternatives.length));
  return {move:alternatives[i],method:'Legal alternative (unrated)'};
 }
 return {move:best,method:'Best move (no alternative chosen)'};
}
function updatePlayedMove(){
 if(!lastAnalysisResult||!state.fen||state.gameFinished)return;
 // Strength modifies only move choice. The full-strength evaluation, its FEN,
 // depth and node count remain untouched (including on the opponent's turn).
 state.bestMove=lastAnalysisResult.bestMove||lastAnalysisResult.move||'';
 state.skill=prefs.skill;
 if(!sideMatches(state.fen)){
  state.suggestion='';
  state.strengthMethod='Evaluation only (other side to move)';
  state.live='Full-strength evaluation ready · waiting for selected engine side.';
  return;
 }
 // Patricia's native Skill_Level is a real strength control. Never use
 // generic ranked-alternative selection in place of its human-style search.
 if(prefs.engineType==='patricia'&&prefs.skill<=20){
  if(!patriciaMoveResult||patriciaMoveResult.id!==seq||patriciaMoveResult.fen!==state.fen||patriciaMoveResult.skill!==prefs.skill){
   state.suggestion='';state.strengthMethod='Patricia native level '+prefs.skill+' · computing move';
   state.live='Full-strength evaluation ready · waiting for Patricia level '+prefs.skill+' move.';
   return;
  }
  const choices=ChessMoveCheck.legal(ChessMoveCheck.fenRead(state.fen,state.chess960)).map(ChessMoveCheck.uci);
  const nativeMove=choices.includes(patriciaMoveResult.move)?patriciaMoveResult.move:'';
  // Bongcloud is an opening override only. If it is not legal, preserve the
  // native Patricia Skill_Level result instead of silently falling back to
  // generic full-strength move selection.
  const bong=prefs.bongcloud?selectPlayedMove(lastAnalysisResult,state.fen,20,Math.random,true):null;
  if(bong&&/^Bongcloud/.test(bong.method)){state.suggestion=bong.move;state.strengthMethod=bong.method+' · Patricia level '+prefs.skill+' fallback';}
  else {state.suggestion=nativeMove;state.strengthMethod=state.suggestion?'Patricia native Skill_Level '+prefs.skill:'Patricia returned an invalid move';}
 }else{
  const choice=selectPlayedMove(lastAnalysisResult,state.fen,prefs.skill,Math.random,prefs.bongcloud);
  state.suggestion=choice.move;
  state.strengthMethod=choice.method;
 }
 if(state.suggestion){
  state.live='Best analysis: '+state.bestMove+' · to play: '+state.suggestion+
   ' ('+(state.engineName||'Engine')+', depth '+state.depth+'/'+MAX_ANALYSIS_DEPTH+')'+
   (!prefs.automove?' · Automove off':'');
 }
}
function clockModeForSnapshot(snap,tabId,origin){
 const wasRapid=clockRapidActive;
 const key=tabId+'|'+origin+'|'+new URL(state.tabUrl).pathname;
 if(key!==clockRapidGameKey){clockRapidGameKey=key;clockRapidActive=false;clockRapidFinished=false;}
 const seconds=ChessClockRules.selectedSeconds(snap,prefs.side,snap.fen);
 state.clockSeconds=seconds;
 if(!prefs.halveAtTen||state.gameFinished){clockRapidActive=false;}
 else if(!clockRapidFinished&&seconds!==null&&seconds<=prefs.clockBoostThreshold)clockRapidActive=true;
 state.clockRapid=clockRapidActive;
 // Lichess marks a clock as 'emerg' (red) while the game can still be
 // active. With a long user-selected think/wait, the scheduled move could
 // simply arrive after flag fall. In enabled low-clock mode, leave half of
 // the last 20 seconds available for board input and network/DOM settling.
 // With the toggle OFF the configured timings are never overridden.
 const regularThink=ChessClockRules.budget(prefs.think,clockRapidActive,prefs.clockBoostDivisor);
 state.effectiveThinkMs=clockEmergencyCapMs(regularThink,seconds,clockRapidActive);
 // The last clock reading may tighten an already pending timer even when
 // the boost was activated on an earlier poll. Only ever move its due time
 // earlier; never reroll the delay or create a second live timer.
 if(clockRapidActive&&waitingTimer&&waitingPlan){
  const nextDue=Date.now()+waitingPlanTiming(waitingPlan,true).wait;
  if(!wasRapid||nextDue+25<(waitingPlan.armedDueAt??Infinity))armWaitingPlan(waitingPlan);
 }
 return state.effectiveThinkMs;
}
// Bound an otherwise too-long search or pending pause only when the user
// enabled low-clock acceleration and the selected clock has <=20 seconds.
// A zero/unknown clock is not evidence that play can continue.
function clockEmergencyCapMs(duration,seconds,accelerated){
 const ms=Math.max(0,Math.floor(Number(duration)||0));
 if(!accelerated||!Number.isFinite(seconds)||seconds<=0||seconds>20)return ms;
 return Math.min(ms,Math.max(0,Math.floor(seconds*500)));
}
function randomDelayMs(from,to,rng=Math.random){
 const min=Math.max(0,Number(from)||0),max=Math.max(min,Number(to)||0);
 return Math.round((min+Math.max(0,Math.min(0.999999999,Number(rng())))*(max-min))*1000);
}
// The configured thinking budget and random post-analysis pause are independent.
// If an engine finishes before the user-selected thinking period, keep the
// analysis phase open for the remainder. If an engine takes longer, never cut
// short the random pause to compensate for that overrun.
function analysisRemainingMs(startedAt,thinkMs,now=Date.now()){
 const requested=Math.max(0,Number(thinkMs)||0);
 if(!Number.isFinite(startedAt)||startedAt<=0)return 0;
 return Math.max(0,Math.ceil(requested-Math.max(0,now-startedAt)));
}
function postAnalysisSchedule(startedAt,thinkMs,from,to,now=Date.now(),rng=Math.random){
 const analysisRemaining=analysisRemainingMs(startedAt,thinkMs,now);
 const extraDelay=randomDelayMs(from,to,rng);
 return {analysisRemaining,extraDelay,wait:analysisRemaining+extraDelay};
}
// A pending move has one random-delay sample. An in-game clock update may
// accelerate the remainder, but must not restart the wait or pick new RNG.
function waitingPlanTiming(plan,rapid,now=Date.now()){
 const thinkBudget=ChessClockRules.budget(prefs.think,rapid,prefs.clockBoostDivisor);
 const analysisRemaining=analysisRemainingMs(plan.analysisAt,thinkBudget,plan.queuedAt);
 const extraDelay=Math.round(plan.rawExtraDelayMs/(rapid?prefs.clockBoostDivisor:1));
 const normalWait=Math.max(0,Math.ceil(plan.queuedAt+analysisRemaining+extraDelay-now));
 return {analysisRemaining,extraDelay,wait:clockEmergencyCapMs(normalWait,state.clockSeconds,rapid)};
}
function armWaitingPlan(plan){
 // Validate before clearing a timer: a rejected replacement must not silently
 // destroy an otherwise valid pending move when the low-clock mode changes.
 if(plan!==waitingPlan||plan.requestId!==seq||plan.permissionGeneration!==movePermissionGeneration||
   !prefs.enabled||!prefs.automove||state.gameFinished||puzzleTransitionPending||
   !sideMatches(plan.fen))return;
 const timing=waitingPlanTiming(plan,clockRapidActive);
 if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
 plan.armedDueAt=Date.now()+timing.wait;
 state.live+=' · remaining analysis '+(timing.analysisRemaining/1000).toFixed(1)+' s + extra wait '+(timing.extraDelay/1000).toFixed(1)+' s';
 waitingTimer=setTimeout(async()=>{
  waitingTimer=null;waitingPlan=null;
  if(plan.requestId!==seq||plan.permissionGeneration!==movePermissionGeneration||
    !prefs.enabled||!prefs.automove||state.tabId!==plan.tabId||!sideMatches(plan.fen))return;
  await tryAutoMove(plan.tabId,plan.fen,plan.move,plan.requestId,plan.permissionGeneration,0);
 },timing.wait);
}
function scheduleAutoMove(tabId,fen,move){
 if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
 waitingPlan=null;
 if(!prefs.enabled||!prefs.automove||state.gameFinished||puzzleTransitionPending||isDeadFen(fen)||!sideMatches(fen))return;
 waitingPlan={tabId,fen,move,requestId:seq,permissionGeneration:movePermissionGeneration,
   analysisAt:analysisStartedAt,queuedAt:Date.now(),rawExtraDelayMs:randomDelayMs(prefs.delayFrom,prefs.delayTo)};
 armWaitingPlan(waitingPlan);
}
// A separate opt-in escape hatch for puzzles whose move input repeatedly
// fails, or whose proposed legal move is rejected. It does not depend on Auto
// New Game. Do not skip live games, act on a stale puzzle, or replay a click.
const PUZZLE_FALLBACK_FAILURES=4;
const isPuzzlePage=url=>{try{const u=new URL(url);return /^\/(?:training|puzzle)(?:\/|$)/i.test(u.pathname)&&
   (u.hostname==='lichess.org'||u.hostname.endsWith('.lichess.org'));}catch{return false;}};
async function puzzleFallbackAfterFailure(tabId,fen,requestId,permissionGeneration){
 if(!prefs.enabled||!prefs.automove||!prefs.puzzleFailureFallback||state.tabId!==tabId||
    requestId!==seq||permissionGeneration!==movePermissionGeneration||state.gameFinished||
    !samePosition(state.fen,fen)||puzzleFallbackBusy)return false;
 const url=state.tabUrl;
 if(!isPuzzlePage(url))return false;
 const token=puzzleFallbackGeneration;
 const attemptedKey=tabId+'|'+requestId+'|'+fen;
 if(puzzleFallbackAttempted===attemptedKey)return false;
 puzzleFallbackAttempted=attemptedKey;
 puzzleFallbackBusy=true;
 const valid=()=>token===puzzleFallbackGeneration&&prefs.enabled&&prefs.automove&&prefs.puzzleFailureFallback&&
    requestId===seq&&permissionGeneration===movePermissionGeneration&&state.tabId===tabId&&state.tabUrl===url&&!state.gameFinished;
 const origin=new URL(url).origin,path=new URL(url).pathname;
 const inject=async(step,key,placement)=>{
  const out=await browser.scripting.executeScript({target:{tabId},world:'MAIN',func:pressPuzzleFallbackAction,
    args:[origin,path,key,step,placement]});
  return out[0]?.result||{ok:false,error:'Firefox returned no puzzle action result.'};
 };
 try{
  let snap=await snapshot(tabId);
  // A rejected puzzle move may briefly show the attempted position before
  // Lichess rolls it back. Give it a short chance to settle without guessing.
  for(let i=0;i<3&&valid()&&snap.placement!==fen.split(' ')[0];i++){
   await sleep(180);snap=await snapshot(tabId);
  }
  if(!valid()||snap.gameFinished||!snap.puzzleIdentity||snap.placement!==fen.split(' ')[0])return false;
  const key=snap.puzzleIdentity;
  const countWithAutoNewGame=!!(prefs.autoNewGame&&prefs.autoNewGameLimitEnabled);
  const quotaAtClick=quotaGeneration;
  state.puzzleFallbackStatus='Puzzle input failed; opening solution…';
  const viewed=await inject('view',key,snap.placement);
  if(!valid())return true;
  if(!viewed.ok){state.puzzleFallbackStatus=viewed.error||'No View solution control.';return false;}
  state.puzzleFallbackStatus='View solution pressed; waiting for Next puzzle…';
  // Keep Auto New Game from racing a second Continue click during this short
  // solution-to-next-puzzle transition.
  for(let count=0;count<30;count++){
   if(!valid())return true;
   // The independently enabled fallback can still work after Auto New Game
   // reaches its separate continuation cap.
   const next=await inject('next',key,snap.placement);
   if(next.ok){
    // A legitimate Next click can synchronously navigate, resetting seq.
    // Count that confirmed click once, even when the old game disappears
    // before Firefox returns from the injected script.
    if(valid()){
     markPuzzleContinuation(tabId,path+'|puzzle|'+key);
     puzzleFallbackHandled=tabId+'|'+path+'|'+key;
     state.puzzleFallbackStatus='View solution and Next puzzle pressed.';
    }
    if(countWithAutoNewGame&&quotaAtClick===quotaGeneration){
     autoNewGameCount++;state.autoNewGameCount=autoNewGameCount;
     if(autoNewGameCount>=prefs.autoNewGameLimit){prefs.autoNewGame=false;state.autoNewGameLimitReached=true;}
     await save();
    }
    return true;
   }
   if(!valid())return true;
   if(!next.waiting){state.puzzleFallbackStatus=next.error||'Puzzle changed before continuing.';return true;}
   await sleep(300);
  }
  state.puzzleFallbackStatus='Solution opened, but no Next puzzle control appeared.';
  return true;
 }catch(e){state.puzzleFallbackStatus='Puzzle fallback failed: '+String(e?.message||e);return false;}
 finally{puzzleFallbackBusy=false;requestFastPoll(50);}
}

// An unsuccessful DOM injection must not permanently strand a completed search.
// Retry the SAME analyzed move, without restarting the thinking budget. A new
// position, disabled Auto Move, changed side, game end, or settings edit cancels
// the retry. Backoff prevents a tight loop against an unresponsive page.
async function tryAutoMove(tabId,fen,move,requestId,permissionGeneration,retries){
 if(requestId!==seq||permissionGeneration!==movePermissionGeneration||!prefs.enabled||!prefs.automove||state.tabId!==tabId||state.gameFinished||puzzleTransitionPending||!sideMatches(fen)||state.suggestion!==move||!samePosition(state.fen,fen))return;
 let r;
 try{
  const submittedAt=Date.now();r=await commit(tabId,fen,move,true);
  state.submissionLatencyMs=Date.now()-submittedAt;
 }catch(e){r={ok:false,error:String(e?.message||e),retryable:false,attempts:[]};}
 if(requestId!==seq||permissionGeneration!==movePermissionGeneration||state.tabId!==tabId||!prefs.enabled||!prefs.automove)return;
 state.attempts=r.attempts||[];state.lastMethod=r.ok?r.method:'';state.lastError=r.ok?'':r.error||'Unknown move failure';
 if(r.ok){puzzleMoveFailedAttempts={key:'',count:0};state.live='Played '+move+' via '+r.method+'.';return;}
 // Do not interpret a held mouse button as an incorrect puzzle move.
 // Only count attempts that were actually dispatched to the board.
 const didAttempt=Array.isArray(r.attempts)&&r.attempts.length>0;
 if(didAttempt){
  const failKey=tabId+'|'+requestId+'|'+fen;
  if(puzzleMoveFailedAttempts.key!==failKey)puzzleMoveFailedAttempts={key:failKey,count:0};
  puzzleMoveFailedAttempts.count++;
 }
 if(prefs.puzzleFailureFallback&&didAttempt&&(!r.retryable||puzzleMoveFailedAttempts.count>=PUZZLE_FALLBACK_FAILURES)){
  const handled=await puzzleFallbackAfterFailure(tabId,fen,requestId,permissionGeneration);
  if(handled)return;
 }
 if(!r.retryable){state.live=state.lastError;return;}
 const backoff=Math.min(6000,700*Math.pow(1.65,Math.min(retries,5)));
 state.live='Move input temporarily blocked; retry '+(retries+1)+' in '+(backoff/1000).toFixed(1)+' s. '+state.lastError;
 waitingTimer=setTimeout(()=>{waitingTimer=null;tryAutoMove(tabId,fen,move,requestId,permissionGeneration,retries+1).catch(()=>{});},backoff);
}
async function analyzeCustom(id,fen,opts){
 if(!opts.enginePath){receiveEngineResult({id,error:'Choose a local UCI engine executable path in the popup.'});return;}
 try{
  const result=await nativeAnalysis({
   action:'analyze',path:opts.enginePath,fen,chess960:state.chess960,depth:MAX_ANALYSIS_DEPTH,
   time:opts.think
  });
  if(id!==seq)return; // The user made another move while engine was thinking.
  if(!result||!result.ok){receiveEngineResult({id,error:result?.error||'The UCI helper returned no result. Run INSTALL_WINDOWS.bat first.'});return;}
  const legal=ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen,state.chess960)).map(ChessMoveCheck.uci);
  if(result.move&&!legal.includes(result.move)){receiveEngineResult({id,error:'The custom engine returned an illegal move for the observed position.'});return;}
  receiveEngineResult({id,...result,requestedDepth:MAX_ANALYSIS_DEPTH});
 }catch(e){if(id===seq)receiveEngineResult({id,error:'Custom engine bridge: '+String(e.message||e)+'. Install native host on this PC.'});}
}
function receiveEngineResult(msg){
 if(msg.id!==seq||!prefs.enabled||state.gameFinished)return;
 state.thinking=false;queued=false;state.analysisLatencyMs=analysisStartedAt?Date.now()-analysisStartedAt:0;
 if(msg.error){state.live='Engine error: '+msg.error;state.lastError=msg.error;lastCompleted='';return;}
 if(!msg.move){state.live=msg.mate?'Checkmate.':'No legal moves.';return;}
 // Store the immutable full-strength analysis. Strength and Bongcloud can
 // change the played move, but must never change its eval/depth/nodes.
 lastAnalysisResult={...msg,bestMove:msg.bestMove||msg.move};
 state.cp=Number.isFinite(msg.cp)?msg.cp:null;
 state.evalFen=state.fen;
 state.whiteChance=state.cp===null?null:chance(state.cp);
 state.depth=msg.depth||0;state.requestedDepth=MAX_ANALYSIS_DEPTH;
 state.engineNodes=msg.nodes||0;
 state.engineName=msg.engineName||(prefs.engineType==='custom'?'Custom UCI':prefs.engineType==='patricia'?'Patricia 5.1 (WASM)':'Built-in');
 updatePlayedMove();
 lastCompleted=lastFen;
 if(prefs.voice&&state.suggestion)speak(state.tabId,state.suggestion);
 if(prefs.automove&&sideMatches(lastFen)&&state.suggestion)scheduleAutoMove(state.tabId,lastFen,state.suggestion);
}
// Browser-WASM Patricia is cache-sensitive: a native-sized hash can slow
// short searches because the WASM heap/table no longer fits the CPU caches as
// well. Benchmarks on the bundled 5.1 build favor a small table for blitz and
// a modestly larger table only when the user gives the engine more time.
function patriciaHashForBudget(ms){
 const t=Math.max(0,Number(ms)||0);
 if(t<=250)return 8;
 if(t<=1000)return 16;
 return 32;
}
function patriciaMoveHashForBudget(ms){
 const t=Math.max(0,Number(ms)||0);
 return t<=500?8:16;
}
function newPatriciaSession(){
 // Patricia already has a separate native-strength played-move worker.
 // MultiPV=1 gives the full-strength evaluator maximum depth per millisecond.
 const hash=patriciaHashForBudget(prefs.think);
 patriciaSession=new PatriciaWasmAdapter(browser.runtime.getURL('engine/patricia-worker.js'),msg=>receiveEngineResult(msg),err=>{
  state.live='Patricia WASM: '+err;state.lastError=err;state.thinking=false;queued=false;
 },Worker,{skill:21,multiPV:1,hash,moveOverhead:0});
}
// The played move is computed by a second native-strength Patricia worker.
// It runs alongside full-strength evaluation, so the configured analysis
// budget isn't doubled. This costs extra CPU and WASM memory at low levels.
function newPatriciaMoveSession(level){
 patriciaMoveSkill=level;
 // Reconfigure an existing native-level worker in place. Reloading 5MB of
 // WASM and its embedded NNUE nets on every strength change is wasteful.
 if(patriciaMoveSession&&!patriciaMoveSession.closed){
  patriciaMoveSession.setSkill(level);
  return;
 }
 const hash=patriciaMoveHashForBudget(prefs.think);
 patriciaMoveSession=new PatriciaWasmAdapter(browser.runtime.getURL('engine/patricia-worker.js'),
  msg=>receivePatriciaMove(msg), err=>{state.lastError='Patricia level '+prefs.skill+': '+err;state.live=state.lastError;},
  Worker,{skill:level,multiPV:1,hash,moveOverhead:0});
}
function prewarmPatriciaWorkers(){
 if(!prefs.enabled||prefs.engineType!=='patricia')return;
 // Start loading Patricia before the first stable-board snapshot finishes.
 // UCI commands are buffered by the adapter until the worker is ready.
 if(!patriciaSession)newPatriciaSession();
 if(prefs.skill<=20){
  if(!patriciaMoveSession||patriciaMoveSkill!==prefs.skill)newPatriciaMoveSession(prefs.skill);
 }
}
function receivePatriciaMove(msg){
 if(msg.id!==seq||!prefs.enabled||state.gameFinished||prefs.engineType!=='patricia'||prefs.skill>20||!sideMatches(state.fen))return;
 if(msg.error){state.lastError='Patricia played-move search: '+msg.error;return;}
 patriciaMoveResult={id:msg.id,fen:state.fen,skill:prefs.skill,move:msg.move};
 if(!lastAnalysisResult)return; // Wait for full-strength eval; never replace it.
 updatePlayedMove();
 if(state.suggestion){
  if(prefs.voice)speak(state.tabId,state.suggestion);
  if(prefs.automove)scheduleAutoMove(state.tabId,state.fen,state.suggestion);
 }
}
function restartPatriciaMoveAtCurrentPosition(){
 // Cancel stale search and change Skill_Level without terminating WASM.
 if(patriciaMoveSession)patriciaMoveSession.cancel();
 patriciaMoveResult=null;state.suggestion='';
 if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
 if(prefs.skill<=20&&!state.gameFinished&&!isDeadFen(state.fen)){
  newPatriciaMoveSession(prefs.skill);
  // Only the played-move search is redone; the full-strength score is kept.
  if(state.fen&&sideMatches(state.fen)){
   patriciaMoveSession.search({id:seq,fen:state.fen,time:effectiveThinkForPosition,chess960:state.chess960});
  }
 }
}
function newWorker(){worker=new Worker(browser.runtime.getURL('engine.js'));
 worker.onmessage=ev=>receiveEngineResult({...ev.data,engineName:'Built-in'});
 worker.onerror=e=>{state.live='Engine worker failed: '+e.message;state.thinking=false;queued=false;};
}
async function autoSelectTab(){
 selectedTabCache=null;
 // Once a chessboard is selected, continue using the same tab ID even if its
 // browser window is minimized or another window becomes focused. A concurrent
 // startup/focus scan must not overwrite a tab chosen while it was awaiting.
 const startingTabId=state.tabId;
 let selected=null;
 if(startingTabId!==null){selected=await browser.tabs.get(startingTabId).catch(()=>null);}
 if(!selected)selected=await getFocusedGameTab();
 // If tracking changed while either async lookup was in flight, this scan is
 // stale. Prefer the newest tracked tab, and never let an older scan reclaim it.
 if(state.tabId!==startingTabId){
  const currentTabId=state.tabId;
  if(currentTabId===null)return false;
  const tracked=await browser.tabs.get(currentTabId).catch(()=>null);
  if(state.tabId!==currentTabId)return false;
  if(!tracked)return false;
  selected=tracked;
 }
 if(!selected){
  if(state.tabId!==null){resetEngine();releaseTabProtection().catch(()=>{});}
  state.tabId=null;state.tabUrl='';state.bridge='';state.source='';state.tabAccess='No active tab in a normal Firefox window';state.live='Firefox did not return an active website tab.';
  return false;
 }
 const decision=classifyGameTab(selected.url||'');
 if(!decision.ok){
  if(state.tabId!==null){resetEngine();releaseTabProtection().catch(()=>{});}
  state.tabId=null;state.tabUrl=selected.url||'';state.bridge='';state.source='';state.fen='';state.suggestion='';
  state.tabAccess='Selected tab #'+selected.id+(decision.host?' · host '+decision.host:'');
  state.live=decision.reason;
  return false;
 }
 if(selected.id===state.tabId&&state.tabUrl&&selected.url!==state.tabUrl){
  // A new page/game in the same tab must not inherit Chess960 or stale castling history.
  resetEngine();state.fen='';state.suggestion='';
 }
 if(selected.id!==state.tabId){
  releaseTabProtection().catch(()=>{});resetEngine();state.tabId=selected.id;state.bridge='';state.fen='';state.suggestion='';
  state.source='';state.live='Reading the active chessboard…';
 }
 state.tabUrl=selected.url||'';
 state.tabAccess='Selected tab #'+selected.id+' · '+decision.host;
 selectedTabCache=selected;
 return true;
}
// Post-game control: require the same result for at least two polls / 650 ms.
// Never press a button while the game is unconfirmed or when side='both'.
async function checkPostGame(tabId,origin,observation){
 if(puzzleFallbackBusy)return true;
 if(observation?.result==='puzzle'&&puzzleFallbackHandled){
  const identity=String(observation.gameKey||'').split('|puzzle|')[1];
  if(puzzleFallbackHandled===tabId+'|'+String(observation.gameKey).split('|puzzle|')[0]+'|'+identity)return true;
 }
 if(postGameBusy || !prefs.autoNewGame && !prefs.ggOnLoss && !prefs.wpOnWin)return false;
 if(!observation?.result){
  if(clockRapidFinished&&!state.gameFinished){clockRapidFinished=false;clockRapidActive=false;state.clockRapid=false;}
  endCandidate='';endSeenAt=0;endHandled='';postGameRetryFingerprint='';postGameRetryStarted=0;postGameDoneActions=new Set();return false;
 }
 const runningKey=tabId+'|'+origin+'|'+observation.gameKey;
 if(activeGameKey!==runningKey.split('|puzzle|')[0]){state.postGame='Finished position found, but this tab was not observed in an active game; no automatic clicks.';return true;}
 const fingerprint=tabId+'|'+origin+'|'+observation.gameKey+'|'+observation.result;
 if(fingerprint!==endCandidate){endCandidate=fingerprint;endSeenAt=Date.now();state.postGame='Result detected; verifying…';return true;}
 if(Date.now()-endSeenAt<650){requestFastPoll(Math.max(40,650-(Date.now()-endSeenAt)));return true;}
 clockRapidActive=false;clockRapidFinished=true;state.clockRapid=false;
 state.postGame='Game finished: '+observation.result;
 if(endHandled===fingerprint)return true;
 if(postGameRetryFingerprint!==fingerprint){
  postGameRetryFingerprint=fingerprint;postGameRetryStarted=Date.now();postGameDoneActions=new Set();
 }
 postGameBusy=true;
 const gameSequence=seq;
 try{
  let completionStatus='';
  const actions=PostGameRules.decide(observation.result,resolveSelectedSide(prefs.side,state.boardOrientation),prefs);
  if(!actions.length){endHandled=fingerprint;state.postGame='Game finished; no enabled action applies to this result/engine color.';return true;}
  const pending=[];
  for(const action of actions){
   if(postGameDoneActions.has(action))continue;
   // Recheck switches after every await (e.g. the GG/WP delivery pause).
   if(gameSequence!==seq||state.tabId!==tabId)return true;
   if(!PostGameRules.decide(observation.result,resolveSelectedSide(prefs.side,state.boardOrientation),prefs).includes(action))continue;
   // Do not navigate away before an enabled GG/WP message has had a fair
   // chance to be sent. The fallback chat composer may mount a moment after
   // the result. After a short grace period, continuation wins over waiting.
   if(action==='newgame'&&actions.some(a=>(a==='gg'||a==='wp')&&!postGameDoneActions.has(a))&&
      Date.now()-postGameRetryStarted<POST_GAME_CHAT_GRACE_MS){pending.push(action);continue;}
   if(!prefs.enabled||state.tabId!==tabId){pending.push(action);continue;}
   const actionQuotaGeneration=quotaGeneration;
   let result={ok:false,error:'No action result.'};
   try{
    const r=await browser.scripting.executeScript({target:{tabId},world:'MAIN',func:pressPostGameAction,
      args:[origin,action,observation.gameKey,observation.result]});
    result=r[0]?.result||result;
   }catch(e){result={ok:false,error:String(e?.message||e)};}
   if(state.tabId!==tabId||!prefs.enabled)return true;
   const gameChanged=gameSequence!==seq;
   // The continuation's own navigation may reset the engine before the
   // injection result arrives. Count that confirmed click, but never mark
   // actions as completed in the new game's state.
   if(gameChanged&&!(result.ok&&action==='newgame'))return true;
   if(result.ok){
    if(!gameChanged)postGameDoneActions.add(action);
    const detail=result.mode?' ('+result.mode+')':'';
    if(action==='newgame'){
     if(!gameChanged&&observation.result==='puzzle')markPuzzleContinuation(tabId,observation.gameKey);
     const clickedLabel=observation.result==='puzzle'?'Pressed '+action+detail+'; awaiting next puzzle confirmation':'Pressed '+action+detail;
     if(prefs.autoNewGameLimitEnabled&&actionQuotaGeneration===quotaGeneration){
      autoNewGameCount++;state.autoNewGameCount=autoNewGameCount;
      if(autoNewGameCount>=prefs.autoNewGameLimit){
       prefs.autoNewGame=false;state.autoNewGameLimitReached=true;await save();
       state.postGame=clickedLabel+' · '+autoNewGameCount+'/'+prefs.autoNewGameLimit+'; Auto New Game disabled at its limit.';
      }else{await save();state.postGame=clickedLabel+' · '+autoNewGameCount+'/'+prefs.autoNewGameLimit+'.';}
     }else{
      state.postGame=clickedLabel+'.';
     }
    }else{state.postGame='Pressed '+action+detail+'.';await sleep(120);}
    if(gameChanged||gameSequence!==seq||state.tabId!==tabId)return true;
    completionStatus=state.postGame;
   }else pending.push(action);
  }
  const currentActions=PostGameRules.decide(observation.result,resolveSelectedSide(prefs.side,state.boardOrientation),prefs);
  const stillPending=actions.filter(action=>currentActions.includes(action)&&!postGameDoneActions.has(action));
  if(!stillPending.length){endHandled=fingerprint;state.postGame=completionStatus||'Post-game actions complete.';return true;}
  const elapsed=Date.now()-postGameRetryStarted;
  if(elapsed<POST_GAME_RETRY_MS){
   // The end-of-game controls are dynamic. Keep watching briefly so an
   // incoming rematch, a tournament return button, or a delayed New Game
   // control can appear after the result itself.
   state.postGame='Waiting for '+stillPending.join(', ')+' continuation control…';
   requestFastPoll(200);
   return true;
  }
  endHandled=fingerprint;
  state.postGame='Post-game continuation timed out after '+Math.round(elapsed/1000)+'s; no matching control appeared.';
 }catch(e){state.postGame='Post-game action failed: '+e.message;requestFastPoll(250);}
 finally{postGameBusy=false;}
 return true;
}
// If a sleeping tab re-mounts its clock/last-move elements after the board,
// the *same* already-confirmed placement may safely reuse its own prior FEN.
// Never guess a turn for a changed board or a different game. This is not
// a replacement for the active-clock/FEN turn evidence during a cold start.
function recoverConfirmedPosition(snap,gamePath){
 if(snap.fen||!snap.placement||!state.fen||state.gameFinished||
    snap.postGameKey!==gamePath)return false;
 if(/^\/(?:training|puzzle)(?:\/|$)/i.test(String(gamePath||''))&&(!/^id:.+/.test(snap.puzzleIdentity||'')||snap.puzzleIdentity!==activePuzzleIdentity))return false;
 const old=state.fen.split(/\s+/);
 if(old[0]!==snap.placement||!['w','b'].includes(old[1]))return false;
 snap.fen=state.fen;
 snap.confidence='recovered';
 snap.turnSource='previous confirmed position';
 snap.source='Rendered board / previous confirmed position';
 snap.error='';
 return true;
}
async function poll(){
 await initialized;
 if(!prefs.enabled)return;
 prewarmPatriciaWorkers();
 if(pollBusy){urgentScanRequested=true;return;}pollBusy=true;
 try{
  if(!await autoSelectTab())return;
  const t=selectedTabCache&&selectedTabCache.id===state.tabId
   ?selectedTabCache:await browser.tabs.get(state.tabId);
  if(t.discarded){state.live='Firefox unloaded the tracked game tab. Reload it to resume.';return;}
  state.tabUrl=t.url||'';
  const decision=classifyGameTab(state.tabUrl);
  if(!decision.ok){state.live=decision.reason;return;}
  // One page injection supplies both board and optional finished-game state;
  // the old path ran two separate scripts before every new move.
  const inspectedTabId=state.tabId,inspectedUrl=state.tabUrl;
  const snap=await snapshot(inspectedTabId,t);
  // An async inspection of a sleeping tab must not put an old position back
  // into a newer tracked game after a tab switch or navigation.
  if(state.tabId!==inspectedTabId||state.tabUrl!==inspectedUrl)return;
  // Inactive browser tabs can briefly show the board before clocks and
  // highlights are restored. Same-position recovery is allowed only within
  // the tracked game; changed placements must wait for fresh turn evidence.
  const currentPath=new URL(state.tabUrl).pathname;
  if(handlePuzzleTransition(snap,inspectedTabId,currentPath))return;
  if(!snap.fen&&snap.placement)recoverConfirmedPosition(snap,currentPath);
  if(puzzleFallbackBusy)return;
  if(puzzleFallbackHandled&&snap.puzzleIdentity&&
     puzzleFallbackHandled!==state.tabId+'|'+new URL(state.tabUrl).pathname+'|'+snap.puzzleIdentity){puzzleFallbackHandled='';}
  const postGameHandled=await checkPostGame(state.tabId,decision.origin,
      {result:snap.postGameResult||'',gameKey:snap.postGameKey||'',reason:''});
  // A displayed game result is authoritative even when every post-game
  // option (Auto New Game, GG, WP, clock boost) is turned off.
  if(snap.gameFinished||snap.postGameResult){
   stopForTerminal(snap.fen,'Game finished: '+(snap.postGameResult||'result recorded')+'.');
   return;
  }
  if(postGameHandled){
   if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
   return;
  }
  // A puzzle ID may update before its pieces and last-move highlights have
  // finished remounting. Wait for a short quiet window before analyzing its
  // initial DOM-inferred FEN; exact FENs do not need that safeguard.
  if(puzzleOpeningIdentity&&snap.puzzleIdentity===puzzleOpeningIdentity&&
     snap.confidence!=='exact'&&Date.now()-puzzleOpeningSince<300){
   state.live='Waiting for the new puzzle board to settle…';requestFastPoll(110);return;
  }
  state.bridge=snap.bridge||'';state.tabHidden=!!snap.hidden;
  if(!snap.fen){observedFen='';observedCount=0;state.live=snap.error||'No readable live-game position is visible.';
   if(puzzleOpeningIdentity)requestFastPoll(120);
   if(/animat|incomplete|side to move/i.test(state.live))requestFastPoll(90);return;}
  if(lastFen&&snap.confidence==='estimated'&&!puzzleOpeningIdentity)snap.fen=clampEstimatedCastling(snap.fen,lastFen,snap.confidence);
  // Keep variant identity even after all castling rights have been consumed.
  // Reset on a clearly standard new starting board, unless the page marks it Chess960.
  const ordinaryStart=snap.placement==='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  state.chess960=prefs.forceChess960||snap.variant==='chess960'||ChessMoveCheck.fenRead(snap.fen).chess960||(state.chess960&&!ordinaryStart);
  // Follow the screen orientation even when the FEN stays unchanged.
  updateBoardOrientation(snap.orientation);
  if(prefs.halveAtTen){
   if(snap.gameFinished){
    clockRapidActive=false;clockRapidFinished=true;state.clockRapid=false;
    state.live='Game finished; clock boost reset.';
    if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
    return;
   }
   if(clockRapidFinished){clockRapidActive=false;clockRapidFinished=false;state.clockRapid=false;}
  }
  clockModeForSnapshot(snap,state.tabId,decision.origin);
  // Ignore incomplete / animated board frames. A new FEN must match two
  // independent polls before the engine analyzes it.
  if(snap.fen!==observedFen){observedFen=snap.fen;observedCount=1;observedAt=Date.now();state.live='Confirming board change…';requestFastPoll(75);return;}
  observedCount++;
  if(observedCount<2||Date.now()-observedAt<65){state.live='Confirming board change…';requestFastPoll(Math.max(20,70-(Date.now()-observedAt)));return;}
  // A dead position still has legal king moves. The engine must never play
  // them, even before the website's final result becomes visible.
  if(isDeadFen(snap.fen)){
   stopForTerminal(snap.fen,'Draw — insufficient mating material.');
   return;
  }
  // Don't restart analysis on an unchanged finished board merely because a
  // result badge temporarily vanished. A changed board/new game may resume.
  if(state.gameFinished&&samePosition(state.fen,snap.fen))return;
  state.gameFinished=false;state.terminalReason='';
  await protectGameTab(state.tabId);
  if(movePending){state.live='Move dispatched; waiting for a stable confirmed board…';return;}
  // Arm post-game actions only after this specific game was observed live.
  try{activeGameKey=state.tabId+'|'+decision.origin+'|'+new URL(state.tabUrl).pathname;}catch(_e){}
  // Analysis is independent of the move-input method.
  if(snap.fen!==lastFen){
   if(puzzleOpeningIdentity&&snap.puzzleIdentity===puzzleOpeningIdentity)puzzleOpeningIdentity='';
   seq++;if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
   // Keep an idle built-in engine Worker warm across turns. A busy worker
   // must still be terminated to avoid an outdated search blocking a new one.
   if(worker&&state.thinking){worker.terminate();worker=null;}
   state.fen=snap.fen;state.source=snap.source;state.lastError='';state.lastMethod='';state.attempts=[];state.suggestion='';state.bestMove='';lastAnalysisResult=null;patriciaMoveResult=null;/* Keep the last confirmed full-strength cp/whiteChance/evalFen visible while the new position is being analyzed. evalFen intentionally remains the previous FEN until receiveEngineResult() confirms a fresh score. */state.depth=0;state.requestedDepth=MAX_ANALYSIS_DEPTH;state.skill=prefs.skill;state.engineNodes=0;state.engineName=prefs.engineType==='custom'?'Custom UCI':prefs.engineType==='patricia'?'Patricia 5.1 (WASM)':'Built-in';state.strengthMethod='';state.thinking=false;queued=false;
   lastFen=snap.fen;lastCompleted='';lastVoice='';
   state.detectLatencyMs=positionDetectedAt?Math.max(0,Date.now()-positionDetectedAt):0;positionDetectedAt=0;
  }
  
  if(snap.fen===lastFen)positionDetectedAt=0;
  // Evaluate every stable position at full strength, not only the positions
  // where the add-on is allowed to choose a move. This keeps the evaluation
  // bar accurate after weak moves and while the human is to move.
  if(lastCompleted===lastFen||queued)return;
  state.thinking=true;queued=true;analysisStartedAt=Date.now();effectiveThinkForPosition=state.effectiveThinkMs;state.live='Analyzing with '+(prefs.engineType==='custom'?'custom UCI engine…':prefs.engineType==='patricia'?'Patricia WASM…':'built-in engine…');
  if(prefs.engineType==='custom'){analyzeCustom(seq,lastFen,{...prefs,think:effectiveThinkForPosition});}
  else if(prefs.engineType==='patricia'){
   if(!patriciaSession)newPatriciaSession();
   // The low-clock speed-up changes the *effective* budget without recreating
   // Patricia. Retune the TT for that actual budget before each idle search.
   patriciaSession.setHash(patriciaHashForBudget(effectiveThinkForPosition));
   patriciaSession.search({id:seq,fen:lastFen,time:effectiveThinkForPosition,chess960:state.chess960});
   if(sideMatches(lastFen)&&prefs.skill<=20){
    if(!patriciaMoveSession||patriciaMoveSkill!==prefs.skill)newPatriciaMoveSession(prefs.skill);
    patriciaMoveSession.setHash(patriciaMoveHashForBudget(effectiveThinkForPosition));
    patriciaMoveSession.search({id:seq,fen:lastFen,time:effectiveThinkForPosition,chess960:state.chess960});
   }else if(patriciaMoveSession)patriciaMoveSession.cancel();
  }
  else{if(!worker)newWorker();worker.postMessage({id:seq,fen:lastFen,depth:MAX_ANALYSIS_DEPTH,time:effectiveThinkForPosition,chess960:state.chess960});}
 }catch(e){state.live='Lichess integration: '+String(e.message||e);}
 finally{pollBusy=false;if(urgentScanRequested){urgentScanRequested=false;requestFastPoll(10);}}
}
browser.runtime.onMessage.addListener(async (m,sender)=>{
 await initialized;
 if(m?.type==='GET')return status();
 if(m?.type==='BOARD_CHANGED'){
  const sourceId=sender?.tab?.id;
  if(!Number.isInteger(sourceId)||!prefs.enabled)return {ok:false};
  if(state.tabId!==null&&state.tabId!==sourceId)return {ok:false};
  if(!positionDetectedAt)positionDetectedAt=Date.now();
  prewarmPatriciaWorkers();
  requestFastPoll(25);return {ok:true};
 }
 if(m?.type==='UPDATE'){
  const old=prefs;
  const changedKeys=new Set(Array.isArray(m.changedKeys)?m.changedKeys:Object.keys(m.prefs||{}));
  // A popup may predate an automatic limit stop or another popup's edits.
  // Only explicit edits may change settings, never its stale full snapshot.
  const patch={};for(const key of changedKeys)if(Object.hasOwn(m.prefs||{},key))patch[key]=m.prefs[key];
  prefs=normalizeSettings(patch);
  if(['enabled','automove','side','skill','bongcloud','engineType','enginePath','forceChess960'].some(k=>old[k]!==prefs[k]))movePermissionGeneration++;
  if(old.puzzleFailureFallback!==prefs.puzzleFailureFallback){puzzleFallbackGeneration++;puzzleFallbackAttempted='';if(!prefs.puzzleFailureFallback)state.puzzleFallbackStatus='';}
  if((changedKeys.has('autoNewGame')&&!old.autoNewGame&&prefs.autoNewGame)||(changedKeys.has('autoNewGameLimitEnabled')&&!old.autoNewGameLimitEnabled&&prefs.autoNewGameLimitEnabled)){
   quotaGeneration++;autoNewGameCount=0;state.autoNewGameCount=0;state.autoNewGameLimitReached=false;
  }
  if(old.autoNewGameLimitEnabled&&!prefs.autoNewGameLimitEnabled)quotaGeneration++;
  if(!prefs.autoNewGameLimitEnabled){autoNewGameCount=0;state.autoNewGameCount=0;state.autoNewGameLimitReached=false;}
  if(prefs.autoNewGameLimitEnabled&&prefs.autoNewGame&&autoNewGameCount>=prefs.autoNewGameLimit){
   prefs.autoNewGame=false;state.autoNewGameLimitReached=true;
  }
  state.resolvedSide=resolveSelectedSide(prefs.side,state.boardOrientation);await save();
  if(m.tabId!=null){const t=await browser.tabs.get(m.tabId).catch(()=>null);if(t&&(classifyGameTab(t.url||'')).ok&&state.tabId!==m.tabId){await releaseTabProtection();resetEngine();state.tabId=m.tabId;state.fen='';state.suggestion='';}}
  if(!prefs.enabled){resetEngine();await releaseTabProtection();state.live='Disabled.';}
  else {if(!old.enabled||old.think!==prefs.think||old.side!==prefs.side||old.engineType!==prefs.engineType||old.enginePath!==prefs.enginePath||old.halveAtTen!==prefs.halveAtTen||old.clockBoostThreshold!==prefs.clockBoostThreshold||old.clockBoostDivisor!==prefs.clockBoostDivisor||old.forceChess960!==prefs.forceChess960)resetEngine();
    else if(old.skill!==prefs.skill||old.bongcloud!==prefs.bongcloud){
     if(prefs.engineType==='patricia')restartPatriciaMoveAtCurrentPosition();
     updatePlayedMove();
    }
    // Reuse the same fixed-analysis + additional-random-wait schedule when
    // enabling Automove later or changing the delay interval.
    const delayChanged=old.delayFrom!==prefs.delayFrom||old.delayTo!==prefs.delayTo||old.skill!==prefs.skill||old.bongcloud!==prefs.bongcloud;
    if(!prefs.automove&&waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
    if((!old.automove&&prefs.automove||delayChanged&&prefs.automove)&&state.suggestion&&state.fen&&sideMatches(state.fen)&&!state.thinking){
     scheduleAutoMove(state.tabId,state.fen,state.suggestion);
    }
    prewarmPatriciaWorkers();
    await poll();}
  return status();
 }
 if(m?.type==='PLAY_SELECTED'){
  if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
  const id=m.tabId??state.tabId;
  if(id==null||!state.suggestion||!state.fen)return {ok:false,error:'No analyzed move is ready. Enable analysis and make sure the correct side is selected.',...status()};
  if(state.thinking)return {ok:false,error:'Analysis is still running.',...status()};
  const expected=state.fen,move=state.suggestion;
  const r=await commit(id,expected,move);
  state.attempts=r.attempts||[];state.lastError=r.ok?'':r.error||'Move was not accepted';state.lastMethod=r.ok?r.method:'';
  state.live=r.ok?'Played '+move+' via '+r.method+'.':state.lastError;
  return {...r,...status()};
 }
 if(m?.type==='TEST_NATIVE'){
  if(!state.nativeAvailable){state.nativeStatus='Custom UCI requires desktop Firefox. Use Patricia WASM or Built-in on Android.';return {ok:false,...status()};}
  try{
   const reply=await browser.runtime.sendNativeMessage('chesspro_uci_bridge',{action:'ping'});
   state.nativeStatus=reply?.ok?'Helper connected · Python '+(reply.python||'ready'):'Helper replied with an error: '+(reply?.error||'unknown');
   return {ok:!!reply?.ok,...status()};
  }catch(e){
   state.nativeStatus='Helper not found: '+e.message+'. Run native-host/INSTALL_WINDOWS.bat as the same Windows user.';
   return {ok:false,...status()};
  }
 }
 if(m?.type==='RESET'){resetEngine();await poll();return status();}
 return status();
});
browser.tabs.onRemoved.addListener(id=>{if(id===state.tabId){resetEngine();releaseTabProtection().catch(()=>{});state.tabId=null;state.live='Tracked game tab closed.';}});
browser.tabs.onUpdated.addListener((id,change)=>{if(id===state.tabId&&change.url){releaseTabProtection().catch(()=>{});resetEngine();state.live='Waiting for chessboard…';}});
// Switching to a new chessboard tab is explicit browser activity; minimizing
// or merely focusing another window does not discard the tracked board.
if(browser.tabs.onActivated)browser.tabs.onActivated.addListener(async ({tabId})=>{
 await initialized;
 if(tabId===state.tabId||movePending)return;
 try{const t=await browser.tabs.get(tabId);if(!classifyGameTab(t.url).ok)return;
  const found=await snapshot(tabId);if(!found.fen)return;
  releaseTabProtection().catch(()=>{});resetEngine();state.tabId=tabId;state.fen='';state.suggestion='';state.live='Following newly activated game tab…';poll().catch(()=>{});
 }catch(_e){}
});
// Alarm is a low-frequency recovery pulse if Firefox heavily delays timers.
if(browser.alarms){browser.alarms.create('chesspro-background-poll',{periodInMinutes:.5});
 browser.alarms.onAlarm.addListener(a=>{if(a.name==='chesspro-background-poll')poll().catch(()=>{});});}
// Fallback polling: most moves arrive via the content script's MutationObserver.
setInterval(()=>{poll().catch(()=>{});},1800);
const initialized=load();
initialized.then(()=>{prewarmPatriciaWorkers();if(state.tabId===null)poll().catch(()=>{});}).catch(()=>{});
