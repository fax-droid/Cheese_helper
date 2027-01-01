"""Produce a separately installable Firefox practice add-on from the exact same engine package."""
from pathlib import Path
import sys,json,zipfile
here=Path(__file__).parent
directory=Path(sys.argv[1])
adapter=(here/'com-adapter.js').read_text(encoding='utf-8')
adapter=adapter.replace('/* inline practiceBoard */',(here/'com-board.js').read_text(encoding='utf-8'))
state=(here/'com-state.js').read_text(encoding='utf-8')
popup=(here/'com-popup.js').read_text(encoding='utf-8')
def swap(src,old,new):
    if old not in src:raise ValueError(old)
    return src.replace(old,new)
def background(s):
    s=swap(s,"side:'black',think:1800","side:'bottom',think:1800")
    s=swap(s,"  return result[0]?.result||{fen:'',error:'The active tab returned no game-controller data.'};","  return practiceSnapshot(id,result[0]?.result)||{fen:'',error:'No practice position returned.'};")
    s=swap(s,"  if(state.tabId!==null&&state.tabId!==sourceId)return {ok:false};","  if(state.tabId!==sourceId){await followPracticeTab(sourceId);return {ok:true};}")
    a=s.index('if(browser.tabs.onActivated)browser.tabs.onActivated.addListener')
    b=s.index('// Alarm is a low-frequency',a)
    s=s[:a]+"""if(browser.tabs.onActivated)browser.tabs.onActivated.addListener(async ({tabId})=>{
 await initialized;
 followPracticeTab(tabId).catch(()=>{});
});
"""+s[b:]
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
    s=swap(s,"function classifyGameTab(url){","""function classifyGameTab(url){
 if(!isChessComPractice(url))return {ok:false,origin:'',reason:'Open Chess.com computer play, analysis, practice or a solo puzzle.'};""")
    for old,new in (('func:inspectLocalPage','func:readChessCom'),('func:putLocalMove','func:playChessCom'),
                    ('func:pressPostGameAction','func:pressChessCom'),('func:pressPuzzleFallbackAction','func:pressChessComPuzzle'),
                    ('args:[uci,method,decision.origin]','args:[uci,method,decision.origin,fen,fresh.boardToken,fresh.page,fresh.orientation,targetPlacement]')):
        s=swap(s,old,new)
    s=swap(s,r'/^\/(?:training|puzzle)(?:\/|$)/i',r'/\/puzzles?(?:\/|$)/i')
    s=swap(s,"(u.hostname==='lichess.org'||u.hostname.endsWith('.lichess.org'))","isChessComPractice(url)")
    return s.replace('Lichess integration','Chess.com practice')+'\n'+adapter+'\n'+state+'\n'
def change(name,data):
    if name=='manifest.json':
        m=json.loads(data)
        m['name']=m['browser_action']['default_title']='ChessA · Chess.com Practice'
        m['browser_specific_settings']['gecko']['id']='chessa-com-practice@local.invalid'
        m['description']='Local analysis, computer practice and solo puzzles on Chess.com. Does not support games against other users.'
        hosts=['https://www.chess.com/*','https://chess.com/*']
        m['permissions']=[v for v in m['permissions'] if '://' not in v]+hosts
        m['content_scripts']=[dict(matches=hosts,js=['board-watch.js'],run_at='document_idle',all_frames=False)]
        return json.dumps(m,indent=2).encode()
    if name=='board-watch.js':return (adapter+'\ninstallChessComWatch();\n').encode()
    if name=='background.js':return background(data.decode()).encode()
    if name=='popup.html':
        return data.decode().replace('<h1>ChessA</h1>','<h1>ChessA Practice</h1>').replace('<section class="settings">','<small id="practiceStatus" role="status" style="display:block;min-height:2.6em;line-height:1.3;overflow-wrap:anywhere">Open Play → Computer, Analysis or solo practice.</small><section class="settings">').encode()
    if name=='popup.js':
        js=swap(data.decode()," platform=s.platform||'desktop';"," practiceStatus(s);platform=s.platform||'desktop';")
        return swap(js,"return true; // Hostnames are not filtered; the background inspects the active HTTP(S) tab.","return ['www.chess.com','chess.com','127.0.0.1','localhost'].includes(u.hostname);").encode()+b'\n'+popup.encode()
    return data
for source in directory.glob('*_Universal.zip'):
    dest=source.with_name(source.name.replace('_Universal.zip','_ChessCom.zip'))
    with zipfile.ZipFile(source) as inp,zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as out:
        for entry in inp.infolist():
            if entry.filename!='input-bridge.js':
                out.writestr(entry,change(entry.filename,inp.read(entry)),compress_type=entry.compress_type,compresslevel=9)
    print('Chess.com practice:',dest.name,dest.stat().st_size)
