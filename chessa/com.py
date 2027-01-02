"""Produce a separately installable Firefox practice add-on from the exact same engine package."""
from pathlib import Path
here=Path(__file__).parent
adapter=(here/'com-adapter.js').read_text(encoding='utf-8')
adapter=adapter.replace('/* inline practiceBoard */',(here/'com-board.js').read_text(encoding='utf-8'))
adapter=adapter.replace('/* inline finishedBoard */',(here/'com-result.js').read_text(encoding='utf-8'))
adapter,watch=adapter.split('// Content-script watcher,',1)
watch=watch[watch.index('function installChessComWatch'):]+ '\ninstallChessComWatch();'
state=(here/'com-state.js').read_text(encoding='utf-8')
popup=(here/'com-popup.js').read_text(encoding='utf-8')
def swap(src,old,new):
    if old not in src:raise ValueError(old)
    return src.replace(old,new)
def follow_tabs(s):
    s=swap(s,"  if(state.tabId!==null&&state.tabId!==sourceId)return {ok:false};","  if(state.tabId!==sourceId){await followPracticeTab(sourceId);return {ok:true};}")
    a=s.index('if(browser.tabs.onActivated)browser.tabs.onActivated.addListener')
    b=s.index('// Alarm is a low-frequency',a)
    s=s[:a]+"""if(browser.tabs.onActivated)browser.tabs.onActivated.addListener(async ({tabId})=>{
 await initialized;
 followPracticeTab(tabId).catch(()=>{});
});
"""+s[b:]
    s=swap(s,"if(m?.type==='RESET'){resetEngine();", """if(m?.type==='RESET'){
  await followPracticeTab((await getFocusedGameTab())?.id);
  resetEngine();""")
    return s+'\n'+(here/'follow.js').read_text(encoding='utf-8')+'\n'
def background(s):
    s=swap(s,"side:'black',think:1800","side:'bottom',think:1800")
    s=swap(s,"  return result[0]?.result||{fen:'',error:'The active tab returned no game-controller data.'};","  return practiceSnapshot(id,result[0]?.result)||{fen:'',error:'No practice position returned.'};")
    s=follow_tabs(s)
    s=swap(s,"  const currentPath=new URL(state.tabUrl).pathname;", """  const currentPath=new URL(state.tabUrl).pathname;
  if(snap.boardToken&&snap.placement&&!isPuzzlePage(state.tabUrl)){
   const current=inspectedTabId+'|'+snap.boardToken;
   if(state.practiceBoardKey&&state.practiceBoardKey!==current){
    resetEngine();state.fen='';state.suggestion='';playingRound=null;state.practiceBoardKey=current;
    requestFastPoll(10);return;
   }
   state.practiceBoardKey=current;
  }""")
    s=swap(s," return tab+'|'+loc.origin+'|'+path;", " return tab+'|'+loc.origin+'|'+path+'|'+(state.practiceBoardKey||'');")
    s=swap(s," const start=await snapshot(id);",""" const start=await snapshot(id);
 if(!isPuzzlePage(t.url)&&state.practiceBoardKey&&start.boardToken&&state.practiceBoardKey!==id+'|'+start.boardToken){
  requestFastPoll(10);return {ok:false,error:'Practice board replaced. Reading new game.',attempts};
 }""")
    s=swap(s,"timeout,isReply,boardUrl);","timeout,isReply,boardUrl,start.boardToken);")
    s=swap(s,"reply=null,tabUrl=''){","reply=null,tabUrl='',expectedBoard=''){")
    s=swap(s,"  if(tabUrl&&state.tabUrl!==tabUrl)","  if(expectedBoard&&snap.boardToken&&expectedBoard!==snap.boardToken)return {ok:false,reason:'Board replaced during verification.',abort:true};\n  if(tabUrl&&state.tabUrl!==tabUrl)")
    s=swap(s,"if(!snapshotMatches(start,fen))","if(start.page!==t.url||!snapshotMatches(start,fen))")
    s=swap(s,"if(!snapshotMatches(fresh,fen))","if(fresh.page!==start.page||fresh.boardToken!==start.boardToken||!snapshotMatches(fresh,fen))")
    # Only the host-specific functions are serialized into the board page.
    s="'use strict';\n"+s[s.index('const MAX_ANALYSIS_DEPTH='):]
    s=s[:s.index('function inspectLocalPage(')]+s[s.index('function expectedPlacement('):]
    for old,new in (('func:inspectLocalPage','func:readChessCom'),('func:putLocalMove','func:playChessCom'),
                    ('func:pressPostGameAction','func:pressChessCom'),('func:pressPuzzleFallbackAction','func:pressChessComPuzzle'),
                    ('args:[uci,method,decision.origin]','args:[uci,method,decision.origin,fen,fresh.boardToken,fresh.page,fresh.orientation,targetPlacement]')):
        s=swap(s,old,new)
    s=swap(s,r'/^\/(?:training|puzzle)(?:\/|$)/i',r'/\/puzzles?(?:\/|$)/i')
    s=swap(s,"(u.hostname==='lichess.org'||u.hostname.endsWith('.lichess.org'))","classifyGameTab(url).ok")
    return s.replace('Lichess integration','Chess.com Home')+'\n'+adapter+'\n'+state+'\n'
