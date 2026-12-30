"""Verify the Continue -> missing metadata -> fresh search path in a real browser."""
import json,http.server,os,sys,threading,zipfile,tempfile,time
from pathlib import Path
from selenium.webdriver import Firefox,FirefoxOptions
page="""<!doctype html><meta charset="utf-8">
<main class="puzzle"><div data-puzzle-id="abcde"></div>
<div class="cg-wrap orientation-white"><cg-board style="display:block;position:relative;width:480px;height:480px"></cg-board></div>
<div class="puzzle__controls"></div></main>
<script>
const first='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const second='rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1';
function show(fen){
 const el=document.querySelector('cg-board');
 el.innerHTML='';el.dataset.fen=fen;
 fen.split(' ')[0].split('/').forEach((row,y)=>{
  let x=0;
  for(const p of row){
   if(+p){x+=Number(p);continue;}
   const q=document.createElement('piece');
   q.className=(p===p.toUpperCase()?'white ':'black ')+['pawn','rook','knight','bishop','queen','king']['prnbqk'.indexOf(p.toLowerCase())];
   q.style.cssText='position:absolute;width:60px;height:60px;left:'+60*x+++'px;top:'+60*y+'px';
   el.appendChild(q);
  }
 });
}
show(first);
window.finish=()=>{
 const btn=document.createElement('button');btn.textContent='Continue';
 btn.onclick=()=>{btn.remove();document.querySelector('[data-puzzle-id]').remove();show(second);document.title='continued';};
 document.querySelector('.puzzle__controls').appendChild(btn);
}
</script>"""
class Fixture(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_GET(self):
        self.send_response(200);self.send_header('Content-type','text/html');self.end_headers()
        self.wfile.write(page.encode())
    def do_POST(self):
        r=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if not results or r!=results[-1]:
            results.append(r);print(r,flush=True)
        self.send_response(200);self.end_headers()
probe="""(async()=>{
 await initialized;
 Object.assign(prefs,{automove:false,autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:1,
    engineType:'ENGINE',skill:5,side:'black',enabled:true,think:180,voice:false});
 const publish=r=>fetch('http://127.0.0.1:PORT/report',{method:'POST',body:JSON.stringify(r)});
 await publish({ready:true});
 setInterval(()=>publish({fen:state.fen,eval:state.evalFen,score:state.cp,play:state.suggestion,
   post:state.postGame,live:state.live,count:state.autoNewGameCount}),150);
})();"""
results=[]
def wait_for(predicate,limit=28):
    end=time.monotonic()+limit
    while time.monotonic()<end:
        if results and predicate(results[-1]):return
        time.sleep(.1)
    raise RuntimeError('No recovery '+str(results[-1:]))
opts=FirefoxOptions()
opts.add_argument('-headless')
opts.binary_location=os.environ['FIREFOX_PATH']
with tempfile.TemporaryDirectory() as tmp,http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture) as server,Firefox(options=opts) as driver:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with zipfile.ZipFile(sys.argv[1]) as z:z.extractall(tmp)
    root=Path(tmp)
    m=json.loads((root/'manifest.json').read_text())
    m['background']['scripts'].append('observer.js')
    (root/'manifest.json').write_text(json.dumps(m))
    (root/'observer.js').write_text(probe.replace('PORT',str(server.server_port)).replace('ENGINE',sys.argv[2]))
    driver.get('about:blank')
    driver.execute('INSTALL_ADDON',{'path':tmp,'temporary':True})
    wait_for(lambda x:x.get('ready'))
    driver.get('http://127.0.0.1:'+str(server.server_port)+'/training')
    def live(r,pattern):
        return r.get('play') and r.get('score') is not None and r['fen']==r['eval'] and pattern in r['fen']
    wait_for(lambda x:live(x,'4P3'))
    driver.execute_script('window.finish()')
    wait_for(lambda x:live(x,'3P4') and x['count']==1)
    assert driver.title=='continued'
    print('PASS: automatic Continue, missing puzzle ID, fresh evaluation and legal suggestion',sys.argv[2])
    server.shutdown()
