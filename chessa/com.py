"""Produce a separately installable Firefox practice add-on from the exact same engine package."""
from pathlib import Path
import sys,json,zipfile
here=Path(__file__).parent
directory=Path(sys.argv[1])
adapter=(here/'com-adapter.js').read_text(encoding='utf-8')
def swap(src,old,new):
    if old not in src:raise ValueError(old)
    return src.replace(old,new)
def background(s):
    s=swap(s,"function classifyGameTab(url){","""function classifyGameTab(url){
 if(!isChessComPractice(url))return {ok:false,origin:'',reason:'Open Chess.com computer play, analysis, practice or a solo puzzle.'};""")
    for old,new in (('func:inspectLocalPage','func:readChessCom'),('func:putLocalMove','func:playChessCom'),
                    ('func:pressPostGameAction','func:pressChessCom'),('func:pressPuzzleFallbackAction','func:pressChessComPuzzle'),
                    ('args:[uci,method,decision.origin]','args:[uci,method,decision.origin,fen]')):
        s=swap(s,old,new)
    s=swap(s,r'/^\/(?:training|puzzle)(?:\/|$)/i',r'/\/puzzles?(?:\/|$)/i')
    s=swap(s,"(u.hostname==='lichess.org'||u.hostname.endsWith('.lichess.org'))","isChessComPractice(url)")
    return s.replace('Lichess integration','Chess.com practice')+'\n'+adapter+'\n'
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
        return data.decode().replace('<h1>ChessA</h1>','<h1>ChessA Practice</h1>').replace('<section class="settings">','<small>Chess.com · Computer, analysis and solo practice. Chat requires an available preset.</small><section class="settings">').encode()
    if name=='popup.js':
        return swap(data.decode(),"return true; // Hostnames are not filtered; the background inspects the active HTTP(S) tab.","return ['www.chess.com','chess.com','127.0.0.1','localhost'].includes(u.hostname);").encode()
    return data
for source in directory.glob('*_Universal.zip'):
    dest=source.with_name(source.name.replace('_Universal.zip','_ChessCom.zip'))
    with zipfile.ZipFile(source) as inp,zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as out:
        for entry in inp.infolist():
            if entry.filename!='input-bridge.js':
                out.writestr(entry,change(entry.filename,inp.read(entry)),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    print('Chess.com practice:',dest.name,dest.stat().st_size)
