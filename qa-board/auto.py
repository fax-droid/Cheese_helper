"""Verify the intact released ZIP against a local, rule-constrained Chessground board."""
import json, http.server, os, sys, tempfile, time, threading, functools, shutil, chess
from pathlib import Path
from selenium.webdriver import Firefox, FirefoxOptions
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from selenium.common.exceptions import TimeoutException

page=Path(__file__).with_name('round.html').read_text()
class Server(http.server.SimpleHTTPRequestHandler):
    # A fixture-only HTTP proxy. Never forward a request to a real hostname.
    def do_GET(self):
        from urllib.parse import urlsplit
        path=urlsplit(self.path).path
        if path=='/game':path='/game/index.html' if sys.argv[2].startswith('com') else '/index.html'
        self.path=path
        super().do_GET()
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

def report_fen(b):
    return b.shredder_fen() if b.chess960 else b.fen()

def position(b):
    steps=[]
    g=b.root()
    steps.append(dict(ply=g.ply(),fen=report_fen(g)))
    for move in b.move_stack:
        san=g.san(move)
        g.push(move)
        steps.append(dict(ply=g.ply(),fen=report_fen(g),uci=move.uci(),san=san,check=g.is_check()))
    assert b.fen()==g.fen()
    assert b.is_valid()
    moves={}
    for m in b.legal_moves:
        san=b.san(m)
        b.push(m)
        moves[m.uci()]=dict(fen=report_fen(b),san=san,check=b.is_check())
        b.pop()
    return steps,moves

def game(line):
    b=chess.Board()
    for u in line.split(): b.push_uci(u)
    return b

def setup(line,orientation,exact=False,mode='ClickOrDrag',player=None,marked=True):
    b=line if isinstance(line,chess.Board) else game(line)
    steps,moves=position(b)
    data=dict(fen=report_fen(b),variant='chess960' if b.chess960 else 'standard',marked=marked,orientation=orientation,next=moves,steps=steps,exact=exact,mode=mode,
              player=player or ('white' if b.turn else 'black'))
    (root/'index.html').write_text(page.replace('CONFIG',json.dumps(data)))
    d.switch_to.new_window('tab')
    d.get('http://lichess.org/game?t='+str(time.time_ns()))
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
        print('TIMEOUT:',d.execute_script("return [document.querySelectorAll('piece').length,document.querySelector('cg-board,wc-chess-board')?.getBoundingClientRect().width,document.title]"))
        d.switch_to.window(popup)
        time.sleep(1)
        raise AssertionError(diag(d))
    time.sleep(.6)
    result=audit()
    assert result['legal'] and result['observed']==result['expected'] and len(result['moves'])==count,result
    return result['move']

def get_status():
    return d.execute_async_script("const done=arguments[0];browser.runtime.sendMessage({type:'GET'}).then(done,e=>done({error:String(e)}))")

def check960(key,case):
    exact=False
    marked=True
    expect=None
    if case=='start':
        pos=chess.Board.from_chess960_pos(0)
        marked=False
    elif case=='reply':
        pos=chess.Board.from_chess960_pos(959)
        pos.push_uci('e2e4')
    elif case=='marker':
        pos=chess.Board('r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 8',chess960=True)
        exact=True
    elif case in ('castle','blackcastle'):
        white=case=='castle'
        pos=chess.Board(('2rkr3/2p1p3/8/8/8/8/8/RK6 w A' if white else 'rk6/8/8/8/8/8/2P1P3/2RKR3 b a')+' - 0 1',chess960=True)
        exact=True
        expect='b1a1' if white else 'b8a8'
        mates=[]
        for m in list(pos.legal_moves):
            pos.push(m)
            if pos.is_checkmate():mates.append(m.uci())
            pos.pop()
        assert mates==[expect],mates
    else: raise ValueError(case)
    color='white' if pos.turn else 'black'
    level=20 if key=='built-in' else 5 if key=='maia' else 21 if expect else 11
    configure(d,key,color,bong=False,auto=False,level=level)
    tab=setup(pos,color,exact=exact,marked=marked)
    url=d.current_url
    time.sleep(1.7)
    assert not audit()
    d.switch_to.window(popup)
    def ready(w):
        s=get_status()['state']
        return s if s.get('tabUrl')==url and s.get('fen','').split(' ')[0]==pos.board_fen() and not s.get('thinking') and s.get('evalFen')==s['fen'] and s.get('suggestion') else False
    try:s=WebDriverWait(d,12,.2).until(ready)
    except TimeoutException:raise AssertionError((key,case,diag(d),get_status()['state'].get('fen')))
    prefs=get_status()['prefs']
    assert prefs['engineType']==key and not prefs['forceChess960']
    assisted=key not in ('built-in','patricia','stockfish')
    print('ROUTE',case,key,'960=',s['chess960'],'worker=',s['engineName'],'method=',s['strengthMethod'],'suggestion=',s['suggestion'],'cp=',s.get('cp'),flush=True)
    assert s['chess960'] and isinstance(s['cp'],(float,int)),(key,case,s.get('cp'))
    actual={'built-in':'Built-in','patricia':'Patricia','stockfish':'Stockfish','maia':'Maia','human':'Maia Hybrid','rodent':'Rodent','reckless':'Reckless','zahak':'Zahak'}[key]
    assert actual in s['engineName'],s['engineName']
    def controls(w):
        return d.execute_script("return [document.getElementById('skill').disabled,document.getElementById('analysisEngine').textContent,document.getElementById('searchStats').textContent]")
    WebDriverWait(d,4,.1).until(lambda w:not controls(w)[0] and actual in controls(w)[2] and (not assisted or 'Stockfish' in controls(w)[1]))
    if assisted:assert 'Chess960' in s['strengthMethod'],s['strengthMethod']
    assert s['suggestion'] in [m.uci() for m in pos.legal_moves],s['suggestion']
    if expect:assert s['suggestion']==expect,s['suggestion']
    d.execute_script("document.getElementById('automove').click()")
    d.switch_to.window(tab)
    move=accepted()
    assert move==s['suggestion']
    print('ACCEPTED',case,key,color,move,audit()['observed'],flush=True)
    end()

w='e2e4 e7e5'
b=w+' g1f3'
opts=FirefoxOptions()
opts.add_argument('-headless')
opts.binary_location=os.environ['FIREFOX_PATH']
service=Service(service_args=['--allow-system-access'])
from contextlib import ExitStack
with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
    root=Path(tmp)
    shutil.copytree('cg/assets',root/'cg'/'assets')
    shutil.copy('round.js',root/'round.js')
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Server,directory=tmp))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    for name,value in {
        'network.proxy.type':1,'network.proxy.http':'127.0.0.1','network.proxy.http_port':server.server_port,
        'network.proxy.ssl':'127.0.0.1','network.proxy.ssl_port':server.server_port,
        'network.proxy.failover_direct':False,'network.dns.disablePrefetch':True,
        'network.dns.localDomains':'lichess.org,www.lichess.org,www.chess.com,chess.com',
        'network.stricttransportsecurity.preloadlist':False,
        'dom.security.https_first':False,'dom.security.https_first_pbm':False,
    }.items():opts.set_preference(name,value)
    d=stack.enter_context(Firefox(options=opts,service=service))
    d.get('about:blank')
    package=Path(sys.argv[1]).absolute()
    import zipfile
    with zipfile.ZipFile(package) as z:
        manifest=json.loads(z.read('manifest.json'))
        domain='chess.com' if sys.argv[2].startswith('com') else 'lichess.org'
        origins=['*://'+domain+'/*','*://www.'+domain+'/*']
        assert [x for x in manifest['permissions'] if '://' in x]==origins
        assert all(cs['matches']==origins for cs in manifest['content_scripts'])
        assert "connect-src 'self' blob: data:" in manifest['content_security_policy']
    if sys.argv[2] in ('timing-on','timing-off','drag','hold'):
        import zipfile
        inp=package
        package=Path(tmp).parent/('instrumented-'+Path(tmp).name+'.zip')
        with zipfile.ZipFile(inp) as z, zipfile.ZipFile(package,'w') as obs:
            for name in z.namelist():
                if name!='manifest.json':obs.writestr(name,z.read(name))
            manifest=json.loads(z.read('manifest.json'))
            manifest['background']['scripts'].append('timing-observer.js')
            obs.writestr('manifest.json',json.dumps(manifest))
            obs.write(Path(__file__).with_name('timing-observer.js'),'timing-observer.js')
    addon=d.execute('INSTALL_ADDON',{'path':str(package),'temporary':True})['value']
    print('Firefox ZIP',package.name,addon,d.capabilities['browserVersion'],flush=True)
    time.sleep(.6)
    with d.context('chrome'):
        url=d.execute_script("return WebExtensionPolicy.getByID(arguments[0]).getURL('popup.html')",addon)
    d.get(url)
    popup=d.current_window_handle
    WebDriverWait(d,8).until(lambda driver:driver.execute_script("return document.getElementById('enabled')?.checked"))
    if sys.argv[2] in ('ratings','comratings'):
        from ratings_check import check
        check(d)
        server.shutdown()
        sys.exit(0)
    entries={'built-in':20,'patricia':11,'maia':11,'human':11,'stockfish':11,'reckless':11,'rodent':11,'zahak':11}
    if sys.argv[2] in ('book','combook','bookengines','combookengines','tempo','com','com960','comsequence','nextgame','comnextgame','comrematch','comnavigate','comcomputer','compromotion','comrecovery','discovery','comengines','comextras','compuzzle'):
        from practice import run
        run(globals(),sys.argv[2])
        server.shutdown()
        sys.exit(0)
    if sys.argv[2] in ('giveback','walk','anonymous','range','results','once','clock','timing-on','timing-off','drag','hold'):
        from extended import run
        run(globals(),sys.argv[2])
        server.shutdown()
        sys.exit(0)
    if sys.argv[2]=='960':
        errors=[]
        for k in sys.argv[3:]:
            for case in (['start','reply','castle','blackcastle']+(['marker'] if k=='maia' else [])):
                try:check960(k,case)
                except Exception as e:
                    errors.append((k,case,type(e).__name__,str(e)[:280]))
                    print('FAIL',errors[-1],flush=True)
                    for t in d.window_handles:
                        if t!=popup:
                            d.switch_to.window(t)
                            d.close()
                    d.switch_to.window(popup)
                    time.sleep(.45)
        assert not errors,errors
        print('PASS 960 routing, position evaluation, actual moves and resulting positions.')
        server.shutdown()
        sys.exit(0)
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
        for explicit in [True,False,'missing','short','stale']:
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
        started=time.time()
        d.execute_script("document.getElementById('automove').click()")
        d.switch_to.window(tab)
        assert accepted()=='e1e2'
        elapsed=audit()['ms']/1000-started
        print('RE-ENABLED played exactly once after',round(elapsed,3),'seconds',flush=True)
        assert 3.95<=elapsed<8.5,elapsed
        end()
    server.shutdown()
    print('PASS: intact ZIP, Lichess round source, independent legality and final position checks')
