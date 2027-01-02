"""Repackage the verified local engines with one board adapter per extension."""
import json, os, subprocess, zipfile
import com
from matches.tables import scripts
from copy import copy

def compact(data):
    return subprocess.run(['node_modules/.bin/esbuild','--minify','--legal-comments=inline'],
                          input=data,stdout=subprocess.PIPE,check=True).stdout

def lichess(s):
    board=""" const boards=[...document.querySelectorAll('cg-board')].map(el=>{
  const r=el.getBoundingClientRect();
  const kings=el.querySelector('piece.white.king')&&el.querySelector('piece.black.king');
  const main=el.closest('.round__app,.puzzle__board,.analyse__board');
  const score=(kings?4:0)+(main?2:0)+(r.left<innerWidth&&r.top<innerHeight&&r.right>0&&r.bottom>0?1:0);
  return {el,r,score};
 }).filter(x=>x.r.width>=64&&x.r.height>=64&&x.el.querySelector('piece')&&
   getComputedStyle(x.el).visibility==='visible'&&!x.el.closest('[hidden]'))
 .sort((a,b)=>b.score-a.score||b.r.width-a.r.width);"""
    s=com.swap(s," const nodes=[...document.querySelectorAll('cg-board')];"," out.page=location.href;")
    s=com.swap(s," const boards=nodes.map(el=>({el,r:el.getBoundingClientRect()})).filter(x=>x.r.width>=100&&x.r.height>=100 && x.el.querySelectorAll('piece').length>0).sort((a,b)=>b.r.width*b.r.height-a.r.width*a.r.height);",board)
    s=com.swap(s," const boards=[...document.querySelectorAll('cg-board')].map(el=>({el,r:el.getBoundingClientRect()})).filter(x=>x.r.width>=100&&x.r.height>=100&&x.el.querySelector('piece')).sort((a,b)=>b.r.width*b.r.height-a.r.width*a.r.height);",board)
    # On a clockless round, a modern scoresheet can establish the turn.
    # Replay only complete lines and require agreement with the visible board.
    s=com.swap(s,"   if(!turn){out.error='Board recognized,",r"""   if(!turn&&out.variant==='standard'&&!out.puzzleIdentity&&!out.gameFinished){
    const sheet=board.closest('.round__app')?.querySelector('r7lv dv2x');
    if(sheet&&!sheet.querySelector('aux8:nth-of-type(25)')){
     const rows=[...sheet.querySelectorAll('aux8')];
     const numbers=[...sheet.querySelectorAll('ukxz')];
     if(rows.length&&numbers.length===Math.ceil(rows.length/2)&&
        numbers.every((el,i)=>Number(el.textContent.trim().replace(/\.+$/,''))===i+1)&&
        rows.every((el,i)=>i===rows.length-1||!el.matches('.bfCf,.active'))){
      out.moves=rows.map(el=>el.textContent.trim().slice(0,20));
      if(rows.length<=5)out.openingLine=out.moves;
     }
    }
   }
   if(!turn){out.error='Board recognized,""")
    s=com.swap(s,"  return result[0]?.result||{fen:'',error:'The active tab returned no game-controller data.'};",
               "  return practiceSnapshot(id,result[0]?.result)||{fen:'',error:'The active tab returned no game-controller data.'};")
    return com.follow_tabs(s)+'\n'+com.state+'\n'

def continuation(s,wc):
    # Count games after a stable transition, even when navigation reset the engine.
    s=com.swap(s,"  const postGameHandled=await checkPostGame","""  if(await waitingForNext(snap,inspectedTabId,decision.origin,currentPath,pressPostGameAction))return;
  const postGameHandled=await checkPostGame""")
    s=com.swap(s,"gameKey:snap.postGameKey||'',placement:snap.placement,reason:''","gameKey:snap.postGameKey||'',placement:snap.placement,boardToken:snap.boardToken,gameId:snap.gameId,fen:snap.fen,finished:snap.gameFinished")
    s=com.swap(s,"args:[origin,action,observation.gameKey,observation.result]","args:[origin,action,observation.gameKey,observation.result,observation.boardToken||'']")
    s=com.swap(s,"if(!observation?.result){","""if(!observation?.result){
  if(observation?.finished||!observation?.fen||state.gameFinished&&samePosition(state.fen,observation.fen))return false;""")
    s=com.swap(s,"""   if(action==='newgame'){
     if(!gameChanged&&observation.result==='puzzle')""","""   if(action==='newgame'){
     if(observation.result!=='puzzle'){
      if(prefs.autoNewGame&&actionQuotaGeneration===quotaGeneration)
       awaitNext(tabId,origin,observation,actionQuotaGeneration);
      return true;
     }
     if(!gameChanged&&observation.result==='puzzle')""")
    s=com.swap(s,"   quotaGeneration++;autoNewGameCount=0;","""   if(!old.autoNewGame&&prefs.autoNewGame&&endCandidate&&!postGameDoneActions.has('newgame')){
    endHandled='';postGameRetryStarted=Date.now();
   }
   quotaGeneration++;autoNewGameCount=0;""")
    s=com.swap(s,"  if(!prefs.enabled){resetEngine();await releaseTabProtection();","""  if(!prefs.enabled||!prefs.autoNewGame)nextGame=null;
  if(!prefs.enabled){resetEngine();await releaseTabProtection();""")
    s=com.swap(s,"selected.url!==state.tabUrl){","selected.url.split('#')[0]!==state.tabUrl.split('#')[0]){")
    s=com.swap(s,"if(id===state.tabId&&change.url){","if(id===state.tabId&&change.url&&change.url.split('#')[0]!==state.tabUrl?.split('#')[0]){")
    s=com.swap(s,"  if(elapsed<POST_GAME_RETRY_MS){","""  if(elapsed>=POST_GAME_RETRY_MS&&stillPending.includes('newgame')&&gamesAllowed()){
   state.postGame='Waiting for the next game control…';return true;
  }
  if(elapsed<POST_GAME_RETRY_MS){""")
    s=com.swap(s,"if(id===state.tabId){resetEngine();releaseTabProtection()","if(nextGame?.tab===id)nextGame=null;if(id===state.tabId){resetEngine();releaseTabProtection()")
    if wc:
        s=com.swap(s,"currentPath,pressPostGameAction)","currentPath,pressChessCom)")
    else:
        s=com.swap(s,"function pressPostGameAction(origin,action,expectedGameKey,expectedResult){","function pressPostGameAction(origin,action,expectedGameKey,expectedResult,expectedBoard='',replacement=false){")
        s=com.swap(s,"rect.width>0&&rect.height>0&&!el.disabled;","rect.width>0&&rect.height>0&&!el.disabled&&!el.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true],.disabled')&&getComputedStyle(el).visibility==='visible'&&(!el.checkVisibility||el.checkVisibility({opacityProperty:true}));")
        s=com.swap(s,"for(const el of candidates){const ranked=scoreCandidate(el);","""for(const el of candidates){
  if(!el.closest('.follow-up,.rcontrols,.round__app__actions,.round__underboard,.offer,.result-wrap,.game__status,.round__app')||el.closest('nav,header,.mchat,.chat'))continue;
  if(el.href&&el.origin!==location.origin)continue;
  const ranked=scoreCandidate(el);""")
        s=com.swap(s," best.el.click();return {ok:true,action,mode:best.mode,label:best.label};",""" if(replacement&&(best.mode!=='new-game'||best.el===window.__chessALastNext))return {ok:false};
 window.__chessALastNext=best.el;
 best.el.click();return {ok:true,action,mode:best.mode,label:best.label};""")
        s=com.swap(s,"neues spiel|neuer gegner|noch einmal spielen","neues spiel|neue partie|nächste partie|neuer gegner|noch einmal spielen")
    return s+"\n"+(com.here/"next-game.js").read_text(encoding="utf-8")+"\n"

def recover(s):
    # The verified ZIP supplies the shared controller. Apply these changes to
    # both generated backgrounds after inserting the board-specific checks.
    # Bound verification even if successive replies keep changing.
    s=com.swap(s,"let until=Date.now()+deadlineMs;","""let until=Date.now()+deadlineMs;
 const limit=until+900;""")
    s=com.swap(s,"while(Date.now()<until){","while(Date.now()<Math.min(until,limit)){")
    # An unreadable preflight has not issued a move. Always get fresh evidence on retry.
    s=com.swap(s,"const start=await snapshot(id);","""const inspect=()=>snapshot(id).catch(e=>({error:e.message}));
 const paused=s=>({ok:false,error:s.error||'Waiting for a readable position.',retryable:true,attempts});
 const start=await inspect();
 if(!start.fen&&!start.gameFinished)return paused(start);""")
    s=com.swap(s,"const fresh=await snapshot(id);","""const fresh=await inspect();
   if(!fresh.fen&&!fresh.gameFinished&&!attempts.length)return paused(fresh);""")
    # Track whether input started across an async settings save.
    s=com.swap(s,"movePending=true;","movePending={issued:false};")
    s=com.swap(s,"const sentAt=Date.now(),stats=state.turnTiming;","""const sentAt=Date.now(),stats=state.turnTiming;
   if(movePending)movePending.issued=true;""")
    s=com.swap(s,"""const old=prefs;
  const changedKeys=""","""const old=prefs,pending=movePending;
  const changedKeys=""")
    s=com.swap(s,"state.resolvedSide=resolveSelectedSide(prefs.side,state.boardOrientation);await save();","""const generation=movePermissionGeneration;
  state.resolvedSide=resolveSelectedSide(prefs.side,state.boardOrientation);await save();""")
    s=com.swap(s,"!state.thinking&&!movePending&&lastAnalysisResult","!state.thinking&&!pending?.issued&&generation===movePermissionGeneration&&lastAnalysisResult")
    # Keep a backup scan on active turns even when clocks are still ticking.
    s=com.swap(s,"Date.now()-(state.lastBoardRead||0)>10000","Date.now()-(state.lastBoardRead||0)>(prefs.automove&&movesAllowed()?1400:10000)")
    # A worker response with no usable move must not silence the watchdog.
    s=com.swap(s,"""const missingLevel=prefs.engineType==='patricia'&&prefs.skill<=20&&sideMatches(lastFen)&&
  lastCompleted===lastFen&&lastAnalysisResult?.id===seq&&!patriciaMoveResult;""","""const missingLevel=(prefs.engineType==='patricia'&&prefs.skill<=20||usesPackedPlayer(prefs.engineType,state.chess960))&&
  sideMatches(lastFen)&&lastCompleted===lastFen&&lastAnalysisResult?.id===seq;""")
    s=com.swap(s,"const backoff=didAttempt?Math.min(6000,700*Math.pow(1.65,Math.min(retries,5))):350;","const backoff=didAttempt?Math.min(6000,700*Math.pow(1.65,Math.min(retries,5))):Math.min(1600,350+100*Math.max(0,retries-4));")
    s=com.swap(s,"  const currentPath=new URL(state.tabUrl).pathname;","""  state.boardIssue=!snap.fen&&!snap.gameFinished?snap.error||'Waiting for board position.':'';
  const currentPath=new URL(state.tabUrl).pathname;""")
    return s

def build(source,site,domain):
    wc=site=='ChessCom'
    hosts=[domain,'www.'+domain]
    matches=['*://'+h+'/*' for h in hosts]
    m=json.loads(source.read('manifest.json'))
    name='ChessA Home · '+domain
    m['name']=m['browser_action']['default_title']=name
    m['version']='3.5.7'
    m['description']='Local chess accessibility and practice tools for a home Firefox profile.'
    m['browser_specific_settings']['gecko']['id']='chessa-home-'+site.lower()+'@local.invalid'
    m['permissions']=[p for p in m['permissions'] if '://' not in p]+matches
    m['content_security_policy']+="; connect-src 'self' blob: data:"
    if wc:m['content_scripts']=m['content_scripts'][-1:]
    for item in m['content_scripts']:
        item['matches']=matches
        item.pop('exclude_matches',None)
    def read(n):return source.read(n).decode()
    bg=read('background.js')
    human,prefix=scripts()
    ui_path=com.here/'ui'
    ui=prefix+(ui_path/'popup.js').read_text(encoding='utf-8')
    html=(ui_path/'popup.html').read_text(encoding='utf-8').replace('<h1>ChessA</h1>',f'<h1>ChessA · {site}</h1>')
    if wc:
        bg=com.background(bg)
        ui=com.swap(ui," platform=s.platform||'desktop';"," practiceStatus(s);platform=s.platform||'desktop';")+'\n'+com.popup
        html=html.replace('<section class="settings">','<small id="practiceStatus" role="status"></small><section class="settings">')
    else:
        bg=lichess(com.swap(bg,"side:'black',think:1800","side:'bottom',think:1800"))
    allowed=json.dumps(hosts)+'.includes(u.hostname)'
    bg=com.swap(bg,"if(!['http:','https:'].includes(u.protocol))","if(!['http:','https:'].includes(u.protocol)||!"+allowed+")")
    ui=com.swap(ui,'return true; // Hostnames are not filtered; the background inspects the active HTTP(S) tab.','return '+allowed+';')
    bg=com.swap(bg,'const voice=new SpeechSynthesisUtterance(text);',"""const local=speechSynthesis.getVoices().filter(v=>v.localService);
   if(!local.length)return;
   const voice=new SpeechSynthesisUtterance(text);
   voice.voice=local.find(v=>v.default)||local[0];""")
    bg=continuation(recover(bg),wc)
    # Match the checked line on estimated boards without trusting unknown rights.
    bg=com.swap(bg,"  if(snap.fen!==lastFen || state.analyzed960!==state.chess960 ||", """  const unknownRights=snap.confidence==='recovered'?state.bookUnknown:
    snap.confidence==='estimated'&&snap.fen.split(' ')[2]==='-';
  if(snap.fen!==lastFen || state.analyzed960!==state.chess960 ||
     (prefs.openings.length&&state.bookUnknown!==unknownRights) ||""")
    bg=com.swap(bg,"  state.analyzed960=state.chess960;","  state.bookUnknown=unknownRights;state.analyzed960=state.chess960;")
    bg=com.swap(bg,"ChessAOpenings.pick(state.fen,prefs.openings,false)",
                "ChessAOpenings.pick(state.fen,prefs.openings,false,Math.random,state.bookUnknown)")
    if os.getenv('HOME_QA'):
        subprocess.run(['node','qa-board/home-recovery.cjs',domain],input=bg.encode(),check=True)
    changes={'human.js':human.encode(),'popup.css':(ui_path/'popup.css').read_bytes(),
             'openings.js':compact((com.here/'openings.js').read_bytes()),
             'background.js':compact(bg.encode()),'popup.js':compact(ui.encode()),
             'manifest.json':json.dumps(m,separators=(',',':')).encode(),'popup.html':html.encode(),
             'board-watch.js':compact(com.watch.encode() if wc else source.read('board-watch.js'))}
    dest=f"ChessA_Home_{m['version']}_{site}.zip"
    with zipfile.ZipFile(dest,'w') as out:
        for info in source.infolist():
            if wc and info.filename=='input-bridge.js':continue
            data=changes[info.filename] if info.filename in changes else source.read(info)
            out.writestr(copy(info),data,compress_type=info.compress_type,compresslevel=9)
    print(dest, 'JS bytes for background + watcher + popup',sum(len(d) for n,d in changes.items() if n.endswith('.js')))

with zipfile.ZipFile('base.zip') as source:
    build(source,'Lichess','lichess.org')
    build(source,'ChessCom','chess.com')
