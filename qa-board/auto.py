"""Verify the intact released ZIP against a local, rule-constrained Chessground board."""
import json, http.server, os, sys, tempfile, time, threading, functools, shutil, chess
from pathlib import Path
from selenium.webdriver import Firefox, FirefoxOptions
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from selenium.common.exceptions import TimeoutException

page="""<!doctype html><meta charset="utf-8"><title>Board control</title>
<link rel="stylesheet" href="/cg/assets/chessground.base.css">
<style>#board{width:480px;height:480px}</style>
<div id="board"></div><output id="result"></output>
<script type="module">
import {Chessground} from "/cg/dist/chessground.js";
const {fen,next,orientation}=CONFIG;
const board=document.querySelector('#board');
board.dataset.fen=fen;
const moves=[];
const dests=new Map();
for(const uci of Object.keys(next)){
 const f=uci.slice(0,2);
 if(!dests.has(f))dests.set(f,[]);
 dests.get(f).push(uci.slice(2,4));
}
const color=fen.split(' ')[1]==='w'?'white':'black';
let cg=Chessground(board,{fen:fen.split(' ')[0],orientation,turnColor:color,
 animation:{enabled:false},movable:{free:false,color,dests,events:{after:(from,to)=>{
 const move=from+to;
 moves.push(move);
 const pos=next[move];
 window.audit={moves,move,legal:!!pos,observed:cg.getFen(),expected:pos?.split(' ')[0]};
 if(pos)board.dataset.fen=pos;
 document.querySelector('#result').textContent=JSON.stringify(window.audit);
 }}}});
window.loaded=true;
</script>"""
class Server(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass

def configure(d,key,color,bong=True,auto=True,delay=0,level=11):
    d.execute_script("""
    const set=(id,x,ev='change')=>{
      const el=document.getElementById(id);
      if(el.type==='checkbox')el.checked=x;else el.value=x;
      el.dispatchEvent(new Event(ev,{bubbles:true}));
    };
    set('engineType',arguments[0]);set('side',arguments[1]);
    set('bongcloud',arguments[2]);set('automove',arguments[3]);
    set('delayTo',arguments[4]);set('delayFrom',arguments[4]);
    set('think',200,'input');set('skill',arguments[5],'input');
    """,key,color,bong,auto,delay,level)
    time.sleep(.45)
    v=d.execute_script("return ['engineType','side','bongcloud','automove','delayFrom','skill'].map(id=>{let e=document.getElementById(id);return e.type==='checkbox'?e.checked:e.value})")
    assert v==[key,color,bong,auto,str(delay),str(level)],v

def diag(d):
    return d.execute_script("return ['state','diag','searchStats','lastmove','score'].map(id=>document.getElementById(id)?.textContent)")

def setup(fen,orientation):
    b=chess.Board(fen)
    assert b.is_valid()
    moves={}
    for m in b.legal_moves:
        b.push(m)
        moves[m.uci()]=b.fen()
        b.pop()
    data={'fen':fen,'orientation':orientation,'next':moves}
    (root/'index.html').write_text(page.replace('CONFIG',json.dumps(data)))
    d.switch_to.new_window('tab')
    d.get('http://127.0.0.1:'+str(server.server_port)+'/index.html?t='+str(time.time_ns()))
    WebDriverWait(d,5).until(lambda w:w.execute_script("return window.loaded&&document.querySelectorAll('cg-board piece').length>0"))
    return d.current_window_handle
def end():
    d.close()
    d.switch_to.window(popup)
    time.sleep(.25)
def audit():
    return d.execute_script('return window.audit||null')
def accepted():
    try:WebDriverWait(d,14,.1).until(lambda w:audit())
    except TimeoutException:
        print('TIMEOUT:',d.execute_script("return [document.querySelectorAll('piece').length,document.querySelector('cg-board').getBoundingClientRect().width,document.title]"))
        d.switch_to.window(popup)
        time.sleep(1)
        raise AssertionError(diag(d))
    time.sleep(.6)
    result=audit()
    assert result['legal'] and result['observed']==result['expected'] and len(result['moves'])==1,result
    return result['move']

w='rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
b='rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
opts=FirefoxOptions()
opts.add_argument('-headless')
opts.binary_location=os.environ['FIREFOX_PATH']
service=Service(service_args=['--allow-system-access'])
with tempfile.TemporaryDirectory() as tmp, Firefox(options=opts,service=service) as d:
    root=Path(tmp)
    shutil.copytree(Path('node_modules/@lichess-org/chessground'),root/'cg')
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Server,directory=tmp))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    d.get('about:blank')
    addon=d.execute('INSTALL_ADDON',{'path':str(Path(sys.argv[1]).absolute()),'temporary':True})['value']
    print('Exact unmodified ZIP',addon,d.capabilities['browserVersion'],flush=True)
    time.sleep(.6)
    with d.context('chrome'):
        url=d.execute_script("return WebExtensionPolicy.getByID(arguments[0]).getURL('popup.html')",addon)
    d.get(url)
    popup=d.current_window_handle
    WebDriverWait(d,8).until(lambda driver:driver.execute_script("return document.getElementById('enabled')?.checked"))
    entries={'built-in':20,'patricia':11,'maia':5,'stockfish':11,'reckless':11,'rodent':11,'zahak':11}
    for key in sys.argv[2:]:
        level=entries[key]
        for color,fen,target in [('white',w,'e1e2'),('black',b,'e8e7')]:
            configure(d,key,color,level=level)
            setup(fen,color)
            move=accepted()
            print('BONGCLOUD',key,color,move,flush=True)
            assert move==target,(key,color,move)
            end()
        configure(d,key,'black',bong=False,level=level)
        setup('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1','white')
        move=accepted()
        print('NORMAL',key,'black',move,flush=True)
        end()
    if 'maia' in sys.argv[2:]:
        configure(d,'maia','white',auto=False,level=5)
        tab=setup(w,'white')
        time.sleep(2.4)
        assert not audit()
        d.switch_to.window(popup)
        WebDriverWait(d,8).until(lambda w:'Play: e1e2' in diag(d)[3])
        print('OFF suggested but did not move',diag(d),flush=True)
        d.switch_to.window(tab)
        assert not audit()
        end()
        configure(d,'maia','white',delay=4,level=5)
        tab=setup(w,'white')
        d.switch_to.window(popup)
        WebDriverWait(d,10,.1).until(lambda w:'Play: e1e2' in diag(d)[3])
        print('PENDING',diag(d),flush=True)
        d.execute_script("document.getElementById('automove').click()")
        time.sleep(.4)
        d.switch_to.window(tab)
        time.sleep(4.5)
        assert not audit(),audit()
        print('CANCELLED queued move absent after deadline',flush=True)
        end()
    server.shutdown()
    print('PASS: intact ZIP, local Chessground, independent legality and final position checks')
