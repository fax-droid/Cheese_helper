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
  const wait = n => new Promise(resolve => setTimeout(resolve, n));
  const assert = (ok, message) => {if (!ok) throw Error(message)};
  const until = async (probe, reason) => {
    for(let i=0;i<100;i++){ if(await probe()) return; await wait(50); }
    throw Error(reason);
  };
  let frame;
  const el = id => frame.contentDocument.getElementById(id);
  const title = id => el(id).textContent.trim();
  const fire = (id,value,type='input') => {
    const field = el(id);
    field.value = String(value);
    assert(field.value===String(value),'Invalid '+id+' selection '+value);
    field.dispatchEvent(new frame.contentWindow.Event(type,{bubbles:true}));
  };
  const stored = async () => (await browser.storage.local.get('prefs')).prefs||{};
  const restore = async (key,skill) => {
    frame?.remove();
    frame = document.createElement('iframe');
    frame.style.cssText='width:348px;height:540px;border:0;display:block;margin:0';
    const loaded=new Promise(done=>frame.onload=done);
    frame.src=browser.runtime.getURL('popup.html');
    (document.body||document.documentElement).appendChild(frame);
    await loaded;
    await until(()=>el('engineType')?.value===key && +el('skill').value===skill &&
      el('versionLabel').textContent.includes(browser.runtime.getManifest().version), 'Popup failed to restore '+key+' '+skill);
    await wait(140);
  };
  function layout(){
    const body=frame.contentDocument.body;
    const w=body.getBoundingClientRect().width;
    assert(w>=330,'Unexpected desktop width '+w);
    for(const id of ['engineType','skill','think','whitebar']){
      const r=el(id).getBoundingClientRect();
      assert(r.height>0 && r.width>0 && r.left>=-1 && r.right<=w+1,
        id+' clipped at width '+w+' ('+r.left+', '+r.right+')');
    }
    return w;
  }
  try{
    await until(async()=>!!(await stored()).engineType,'No saved defaults');
    const initial=await stored();
    await restore(initial.engineType,initial.skill);
    const options=[...el('engineType').options].map(o=>o.value);
    const profiles=['built-in','patricia','stockfish','reckless','rodent','zahak','human','maia'];
    for(const key of [...profiles,'custom']) assert(options.includes(key),'Missing '+key);
    await report({step:'layout',width:layout(),options});
    for (const key of profiles){
      fire('engineType',key,'change');
      const max=21;
      assert(+el('skill').min===1 && +el('skill').max===max,'Wrong range for '+key);
      if(!['built-in','patricia'].includes(key)){
        assert(title('analysisEngine').includes('Stockfish'),key+' missing separate evaluation indicator');
      }
      assert(el('uciRow').hidden,key+' exposed external engine controls');
      for(const level of [1,max]){
        fire('skill',level);
        const expected=String(level);
        assert(/^[≈≥≤] [0-9]+$/.test(title('practiceRating')),key+' missing rating estimate');
        assert(el('levelsTable').children.length===21,key+' missing levels');
        assert(el('engineType').selectedOptions[0].textContent.includes('L21'),key+' missing maximum');
        assert(/^[≈≥≤] [0-9]+$/.test(title('matchRating')),key+' missing match estimate');
        assert(title('evidence').includes('90%'),key+' missing interval');
        assert(title('skillValue').includes(expected),key+' label '+title('skillValue'));
        await wait(170);
        await until(async()=>{
          const p=await stored();
          return p.engineType===key && p.skill===level && +el('skill').value===level;
        },key+' failed to persist '+level);
        if(key==='patricia'&&level===1){
          const native=title('practiceRating');
          el('rapidScale').click();
          await until(async()=>!!(await stored()).rapidScale,'Scale did not persist');
          assert(title('practiceRating')!==native&&title('ratingScope').includes('Rapid scale'),'Scale did not update strength');
          await restore(key,level);
          assert(el('rapidScale').checked,'Scale did not survive popup reopen');
          el('rapidScale').click();
          await until(async()=>!(await stored()).rapidScale,'Scale did not disable');
          assert(title('practiceRating')===native,'Native rating not restored');
        }
      }
      await report({step:'engine',key,max,width:layout(),label:title('skillValue')});
      if(key==='stockfish'||key==='maia')await restore(key,max);
    }
    for (const ms of [0,15000,1050]){
      fire('think',ms);
      await until(async()=> (await stored()).think===ms,'Time failed to persist '+ms);
      assert(Math.abs(parseFloat(title('thinkValue'))-ms/1000)<0.001,'Analysis time display');
    }
    await restore('maia',21);
    assert(+el('think').value===1050 && title('skillValue')==='21','Lost settings on reopen');
    assert(!(await browser.permissions.getAll()).permissions.includes('nativeMessaging'),'Unexpected native access');
    el('debugToggle').click();
    assert(!el('debugPanel').hidden,'Debug panel failed to open');
    el('debugToggle').click();
    assert(el('debugPanel').hidden,'Debug panel failed to close');
    frame.hidden=true;
    /* EXTENDED */
    await report({step:'done',engine:el('engineType').value,think:el('think').value,maia:title('skillValue')});
  }catch(e){await report({step:'error',error:String(e),stack:String(e.stack).slice(0,480)});}
})();
"""
root=Path(__file__).parent
probes=(root/'exercise.js').read_text().replace("['patricia',21],","").replace("key:'patricia'","key:'stockfish'").replace("step:'engine'","step:'worker'")
check=check.replace("/* EXTENDED */",(root/'controller-test.js').read_text()+'\n'+probes)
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
    manifest['background']['scripts'].append('check-popup.js')
    (test/'check-popup.js').write_text(check.replace('PORT_NUMBER',str(server.server_port)),encoding='utf-8')
    (test/'manifest.json').write_text(json.dumps(manifest),encoding='utf-8')
    install(test)
    start=time.monotonic()
    while time.monotonic()-start<180 and (not results or results[-1]['step'] not in ('done','error')):
        time.sleep(.15)
    server.shutdown()
    assert results and results[-1]['step']=='done',results[-1:]
    assert sum(x['step']=='engine' for x in results)==8
    assert sum(x['step']=='worker' for x in results)==13
    assert sum(x['step']=='controller' for x in results)==5
    print('Verified popup selection, slider endpoints, storage, reopening and debug controls.',flush=True)
