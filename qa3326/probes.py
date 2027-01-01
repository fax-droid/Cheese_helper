"""Install the exact release, then exercise the same popup scripts in a fresh test copy."""
from pathlib import Path
import http.server, json, os, sys, tempfile, threading, time, zipfile
from selenium.webdriver import Firefox, FirefoxOptions

check = r"""
(async () => {
  const report = async item => {
    const r = await fetch('http://127.0.0.1:PORT_NUMBER/', {method:'POST', body:JSON.stringify(item)});
    if (!r.ok) throw Error('Test server rejected report');
  };
  try{
    await initialized;
    /* TEST */
    await report({step:'done'});
  }catch(e){await report({step:'error',error:String(e),stack:String(e.stack).slice(0,600)});}
})();
"""
check=check.replace("/* TEST */",Path(sys.argv[2]).read_text())
results = []
class Report(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        item=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        print('Popup',item,flush=True)
        self.send_response(200)
        self.end_headers()
        results.append(item)

archive=Path(sys.argv[1]).resolve(strict=True)
opts=FirefoxOptions()
opts.add_argument('-headless')
if os.getenv('FIREFOX_PATH'): opts.binary_location=os.environ['FIREFOX_PATH']
with tempfile.TemporaryDirectory() as work, http.server.ThreadingHTTPServer(('127.0.0.1',0),Report) as server, Firefox(options=opts) as driver:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    driver.get('about:blank')
    def install(path):
        return driver.execute('INSTALL_ADDON',{'path':str(path.absolute()),'temporary':True})['value']
    extension_id=install(archive)
    print('Installed exact archive',archive.name,extension_id,driver.capabilities['browserVersion'],flush=True)
    driver.uninstall_addon(extension_id)
    test=Path(work)/'fixture'
    with zipfile.ZipFile(archive) as z:
        z.extractall(test)
    manifest=json.loads((test/'manifest.json').read_text(encoding='utf-8-sig'))
    assert extension_id==manifest['browser_specific_settings']['gecko']['id']
    manifest['browser_specific_settings']['gecko']['id']='popup-test@local.example'
    if sys.argv[2].endswith('parity.js') and 'ChessCom' in archive.stem:
        manifest['permissions'].append('http://127.0.0.1/*')
    manifest['background']['scripts'].append('check-popup.js')
    (test/'check-popup.js').write_text(check.replace('PORT_NUMBER',str(server.server_port)),encoding='utf-8')
    (test/'manifest.json').write_text(json.dumps(manifest),encoding='utf-8')
    install(test)
    start=time.monotonic()
    while time.monotonic()-start<180 and (not results or results[-1]['step'] not in ('done','error')):
        time.sleep(.15)
    server.shutdown()
    assert results and results[-1]['step']=='done',results[-1:]
    if sys.argv[2].endswith('edge.js'):
        assert sum(x.get('step')=='rule' for x in results)==16
        assert not next(x for x in results if x.get('step')=='edgeResults')['failures']

    if sys.argv[2].endswith('parity.js'):
        data=next(x for x in results if x['step']=='parity')
        Path(archive.stem+'.json').write_text(json.dumps(data))
