"""Repackage the verified local engines with one board adapter per extension."""
import json, os, subprocess, zipfile
import com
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
    return com.follow_tabs(s)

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
    m['version']='3.5.3'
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
    ui=read('popup.js')
    html=read('popup.html').replace('<h1>ChessA</h1>',f'<h1>ChessA · {site}</h1>')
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
    bg=recover(bg)
    if os.getenv('HOME_QA'):
        subprocess.run(['node','qa-board/home-recovery.cjs',domain],input=bg.encode(),check=True)
    changes={'background.js':compact(bg.encode()),'popup.js':compact(ui.encode()),
             'manifest.json':json.dumps(m,separators=(',',':')).encode(),'popup.html':html.encode(),
             'board-watch.js':compact(com.watch.encode() if wc else source.read('board-watch.js'))}
    dest='ChessA_Home_3.5.3_'+site+'.zip'
    with zipfile.ZipFile(dest,'w') as out:
        for info in source.infolist():
            if wc and info.filename=='input-bridge.js':continue
            data=changes[info.filename] if info.filename in changes else source.read(info)
            out.writestr(copy(info),data,compress_type=info.compress_type,compresslevel=9)
    print(dest, 'JS bytes for background + watcher + popup',sum(len(d) for n,d in changes.items() if n.endswith('.js')))

with zipfile.ZipFile('base.zip') as source:
    build(source,'Lichess','lichess.org')
    build(source,'ChessCom','chess.com')
