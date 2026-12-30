"""Firefox regression tests in a new browser profile. No native permissions."""
from pathlib import Path
import os,json,zipfile,http.server,threading,time
from selenium.webdriver import Firefox,FirefoxOptions
scripts=['chessa-pack/engines/chess.js','chessa-pack/player.js','chessa-pack/search.js']
root=Path(__file__).parent
manifest={'name':'ChessA fixture','version':'3.3.24','manifest_version':2,
          'permissions':['storage','http://127.0.0.1/*'],'background':{'scripts':scripts+['check.js']},
          'content_security_policy':"script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
          'browser_specific_settings':{'gecko':{'id':'chessa-test@local.example','strict_min_version':'140.0'}}}
class Report(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_POST(self):
        r=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        print('TEST',r,flush=True)
        results.append(r)
        self.send_response(200)
        self.end_headers()
results=[]
opts=FirefoxOptions()
opts.add_argument('-headless')
if os.getenv('FIREFOX_PATH'):opts.binary_location=os.environ['FIREFOX_PATH']
with http.server.ThreadingHTTPServer(('127.0.0.1',0),Report) as server,Firefox(options=opts) as driver:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    driver.get('about:blank')
    print('Browser',driver.capabilities['browserVersion'],flush=True)
    from shutil import copyfile
    copyfile('engines.zip','test.zip')
    with zipfile.ZipFile('test.zip','a') as z:
        z.writestr('manifest.json',json.dumps(manifest))
        z.write(root/'search.js','chessa-pack/search.js')
        body=(root/'exercise.js').read_text()
        z.writestr('check.js',"""(async()=>{
          const report=obj=>fetch('http://127.0.0.1:%s/',{method:'POST',body:JSON.stringify(obj)});
          try{
          """%server.server_port+body+"""
          await report({step:'done'});
          }catch(e){await report({error:String(e),stack:String(e.stack).slice(0,480)});}
        })();""")
    driver.execute('INSTALL_ADDON',{'path':str(Path('test.zip').absolute()),'temporary':True})
    start=time.monotonic()
    while time.monotonic()-start<180:
        if results and ('error' in results[-1] or results[-1]['step']=='done'):break
        time.sleep(.2)
    assert results and results[-1].get('step')=='done',results[-1:]
    assert sum(x['step']=='engine' for x in results)==14
    assert sum(x['step']=='puzzle' for x in results)==3
    server.shutdown()
