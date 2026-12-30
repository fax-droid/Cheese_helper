"""Verify the intact released ZIP against a local, rule-constrained Chessground board."""
import json, http.server, os, sys, tempfile, time, threading, functools, shutil, chess
from pathlib import Path
from selenium.webdriver import Firefox, FirefoxOptions
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from selenium.common.exceptions import TimeoutException

page=Path(__file__).with_name('round.html').read_text()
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

def position(b):
    steps=[]
    g=b.root()
    steps.append(dict(ply=g.ply(),fen=g.fen()))
    for move in b.move_stack:
        san=g.san(move)
        g.push(move)
        steps.append(dict(ply=g.ply(),fen=g.fen(),uci=move.uci(),san=san,check=g.is_check()))
    assert b.fen()==g.fen()
    assert b.is_valid()
    moves={}
    for m in b.legal_moves:
        b.push(m)
        moves[m.uci()]=b.fen()
        b.pop()
    return steps,moves

def game(line):
    b=chess.Board()
    for u in line.split(): b.push_uci(u)
    return b

def setup(line,orientation,exact=False,mode='ClickOrDrag',player=None):
    b=game(line)
    steps,moves=position(b)
    data=dict(fen=b.fen(),orientation=orientation,next=moves,steps=steps,exact=exact,mode=mode,
              player=player or ('white' if b.turn else 'black'))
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
def accepted(count=1):
    try:WebDriverWait(d,14,.1).until(lambda w:len((audit() or {}).get('moves',[]))>=count)
    except TimeoutException:
        print('TIMEOUT:',d.execute_script("return [document.querySelectorAll('piece').length,document.querySelector('cg-board').getBoundingClientRect().width,document.title]"))
        d.switch_to.window(popup)
        time.sleep(1)
        raise AssertionError(diag(d))
    time.sleep(.6)
    result=audit()
    assert result['legal'] and result['observed']==result['expected'] and len(result['moves'])==count,result
    return result['move']

w='e2e4 e7e5'
b=w+' g1f3'
opts=FirefoxOptions()
opts.add_argument('-headless')
opts.binary_location=os.environ['FIREFOX_PATH']
service=Service(service_args=['--allow-system-access'])
with tempfile.TemporaryDirectory() as tmp, Firefox(options=opts,service=service) as d:
    root=Path(tmp)
    shutil.copytree('cg/assets',root/'cg'/'assets')
    shutil.copy('round.js',root/'round.js')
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
    assert all(k in entries or k in ('round','prefs','cutoff') for k in sys.argv[2:])
    if 'round' in sys.argv[2:]:
        configure(d,'stockfish','white',bong=False,level=21)
        line=game('e2e4')
        tab=setup('e2e4','white',player='white')
        def update():
            steps,legal=position(line)
            d.execute_script('window.updateRound(arguments[0],arguments[1])',steps,legal)
        time.sleep(2.0)
        assert not audit(),audit()
        print('OPPONENT TURN no input accepted',flush=True)
        for n in range(1,5):
            replies=['e7e5','b8c6','g8f6','d7d6']
            reply=chess.Move.from_uci(replies[n-1])
            if reply not in line.legal_moves:reply=next(iter(line.legal_moves))
            line.push(reply)
            update()
            played=accepted(n)
            line.push_uci(played)
            update()
            time.sleep(.8)
            assert len(audit()['moves'])==n
            print('ROUND',n,reply,played,'confirmed',line.fen(),flush=True)
        end()
    if 'prefs' in sys.argv[2:]:
        for mode in ('Click','Drag'):
            configure(d,'built-in','white',level=20)
            setup(w,'white',mode=mode)
            try:
                assert accepted()=='e1e2'
                print('Preference',mode,'PASS',flush=True)
            except AssertionError as e:
                print('Preference',mode,'FAIL',e,flush=True)
                raise
            end()
    if 'cutoff' in sys.argv[2:]:
        for explicit in [True,False,'missing','short']:
            configure(d,'stockfish','white',level=21)
            setup(w+' g1f3 b8c6 f1c4 f8c5','white',exact=explicit)
            played=accepted()
            print('MOVE FOUR, explicit FEN',explicit,played,flush=True)
            assert played!='e1e2','Late Bongcloud on move four'
            end()
    for key in (k for k in sys.argv[2:] if k in entries):
        level=entries[key]
        for color,fen,target in [('white',w,'e1e2'),('black',b,'e8e7')]:
            configure(d,key,color,level=level)
            setup(fen,color)
            move=accepted()
            print('BONGCLOUD',key,color,move,flush=True)
            assert move==target,(key,color,move)
            end()
        configure(d,key,'black',bong=False,level=level)
        setup('e2e4','white')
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
        d.switch_to.window(popup)
        configure(d,'maia','white',auto=False,delay=4,level=5)
        d.execute_script("document.getElementById('automove').click()")
        try:
            WebDriverWait(d,3,.1).until(lambda w:'extra wait 4.0 s' in diag(d)[0] and 'Play: e1e2' in diag(d)[3])
        except TimeoutException:raise AssertionError(diag(d))
        print('PENDING',diag(d),flush=True)
        assert 'Automove off' not in diag(d)[0]
        d.execute_script("document.getElementById('automove').click()")
        time.sleep(.5)
        assert not d.execute_async_script("const done=arguments[0];browser.runtime.sendMessage({type:'GET'}).then(x=>done(x.prefs.automove))")
        WebDriverWait(d,3,.1).until(lambda w:'Automove off' in diag(d)[0] and 'extra wait' not in diag(d)[0])
        d.switch_to.window(tab)
        time.sleep(4.5)
        assert not audit(),audit()
        print('CANCELLED queued move absent after deadline',flush=True)
        d.switch_to.window(popup)
        d.execute_script("document.getElementById('automove').click()")
        d.switch_to.window(tab)
        assert accepted()=='e1e2'
        print('RE-ENABLED played exactly once',flush=True)
        end()
    server.shutdown()
    print('PASS: intact ZIP, Lichess round source, independent legality and final position checks')
