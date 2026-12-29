"""Exercise Gecko's actual browser-action popup sizing in a disposable driver profile."""
from pathlib import Path
import tempfile, time, sys, os, zipfile
from selenium.webdriver import Firefox, FirefoxOptions
opts=FirefoxOptions()
opts.add_argument('-headless')
from selenium.webdriver.firefox.service import Service
service=Service(service_args=['--allow-system-access'])
if os.environ.get('FIREFOX_PATH'):opts.binary_location=os.environ['FIREFOX_PATH']
with tempfile.TemporaryDirectory() as work, Firefox(options=opts,service=service) as browser:
    browser.set_window_size(1360,960)
    if len(sys.argv)>1:
        path=Path(sys.argv[1])
    else:
        path=Path(work)/'fixture.zip'
        with zipfile.ZipFile(path,'w') as archive:
            for file in Path('plus').glob('*'):
                if file.is_file():
                    if file.name=='manifest.json':
                        import json
                        manifest=json.loads(file.read_text())
                        manifest['browser_action']['default_area']='navbar'
                        archive.writestr(file.name,json.dumps(manifest))
                        continue
                    archive.write(Path('webbuild')/file.name if file.name in ('popup.css','popup.html') else file,file.name)
    addon=browser.execute('INSTALL_ADDON',{'path':str(path.absolute()),'temporary':True})['value']
    time.sleep(1)
    with browser.context('chrome'):
        widget=browser.execute_script("""
          const C=window.CustomizableUI;
          const id=arguments[0].toLowerCase().replace(/[^a-z0-9_-]/g,'_')+'-browser-action';
          if(C)C.addWidgetToArea(id,C.AREA_NAVBAR);
          return id;
        """,addon)
        time.sleep(.8)
        print('Pinned',widget,browser.capabilities['browserVersion'],flush=True)
        for i in range(2):
            btn=browser.execute_script("""
                const el=document.getElementById(arguments[0]);
                return [el?.outerHTML.slice(0,2000),[...document.querySelectorAll('[id*=lichess]')].map(e=>e.id),document.location.href];
            """,widget)
            print('Widget',btn,flush=True)
            browser.execute_script("""
                const el=document.getElementById(arguments[0]);
                (el.querySelector('toolbarbutton,button')||el).click()
            """,widget)
            time.sleep(1.2)
            result=browser.execute_script("""
              return [...document.querySelectorAll('panel browser')].map(e=>{
                  const r=e.getBoundingClientRect();
                  return [e.className,r.width,r.height,e.currentURI?.spec];
              }).filter(r=>r[1]>0);
            """)
            print('Actual popup',i,result,flush=True)
            assert any(r[1]>=490 and r[2]>=480 and 'popup.html' in (r[3] or '') for r in result),result
            browser.execute_script("for(const p of document.querySelectorAll('panel'))if(p.state==='open')p.hidePopup()")
            time.sleep(.5)
