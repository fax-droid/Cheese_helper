"""Render the packaged popup in Firefox with a local, deterministic session."""
from pathlib import Path
import tempfile
from selenium.webdriver.common.keys import Keys
from selenium.webdriver import Firefox, FirefoxOptions
from selenium.webdriver.support.ui import WebDriverWait

base = Path(__file__).resolve().parents[1]
shots = base / 'work' / 'screens'
shots.mkdir(parents=True, exist_ok=True)
options = FirefoxOptions()
options.add_argument('-headless')
with Firefox(options=options) as browser:
    browser.set_window_size(440, 780)
    for folder, filename in [('extension','Cheese_1.6.7_Firefox.zip'),('plus','Cheese_Plus_1.6.8_Firefox.zip')]:
        package = base / 'dist' / filename
        addon = browser.install_addon(str(package), temporary=True)
        assert addon == 'lichess-engine-companion@local.example'
        browser.uninstall_addon(addon)
        path = base / folder
        with tempfile.TemporaryDirectory() as temp:
            page = Path(temp)/'popup.html'
            mock = """
            <script>
            const pos='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
            const sess={fen:pos+' b KQkq - 0 1',gameId:'game',running:true,engineColor:'black',message:'Engine is thinking.'};
            const live={analysisSparring:sess,evaluation:{state:'ready',whiteCp:-35,gameId:'game',fen:sess.fen,depth:12,engine:'Stockfish 19'}};
            let listener;
            document.addEventListener('mockUpdate',()=>{
              const v=document.body.dataset.cp;
              if(v==='pending')live.evaluation.state='analyzing';
              else live.evaluation.whiteCp=Number(v);
              listener({type:'stateChanged'});
            });
            window.browser={storage:{local:{get:async()=>({evaluationEnabled:true,moveMs:750}),set:async()=>{},remove:async()=>{}}},
              runtime:{onMessage:{addListener:fn=>listener=fn},sendMessage:async m=>m.type==='getState'?{live,observed:{placement:pos,orientation:'white'},sessionTab:true,hasBoard:true}:{ok:true}}};
            </script>"""
            page.write_text((path/'popup.html').read_text(encoding='utf8').replace('<head>','<head>'+mock),encoding='utf8')
            for name in ('popup.css','popup.js'):
                (page.parent/name).write_bytes((path/name).read_bytes())
            browser.get(page.as_uri())
            wait = WebDriverWait(browser,10)
            def score():
                return browser.find_element('id','evalScore').text
            wait.until(lambda _:score()=='−0.35')
            for key, cp, label in [('negative',-35,'−0.35'),('equal',0,'+0.00'),('positive',122,'+1.22')]:
                browser.execute_script("document.body.dataset.cp=arguments[0];document.dispatchEvent(new Event('mockUpdate'))",cp)
                wait.until(lambda _:score()==label)
                wait.until(lambda _:browser.execute_script("return document.getElementById('whiteFill').getAnimations().length===0"))
                rect = browser.execute_script("const e=id=>document.getElementById(id);return [e('evalBar').clientHeight,e('whiteFill').getBoundingClientRect().height,document.body.scrollWidth,document.body.clientWidth]")
                assert rect[0]>80 and rect[2]<=rect[3]+1, rect
                assert (rect[1]/rect[0]-.5)*cp>0 if cp else abs(rect[1]/rect[0]-.5)<.01, rect
                browser.save_screenshot(str(shots/(folder+'-'+key+'.png')))
            browser.execute_script("document.body.dataset.cp='pending';document.dispatchEvent(new Event('mockUpdate'))")
            wait.until(lambda _:score().startswith('≈'))
            for slider, low, high in [('think','100 ms','15 s')]+([('strength','1 / 21','21 / 21')] if folder=='plus' else []):
                control=browser.find_element('id',slider)
                for key, label in [(Keys.HOME,low),(Keys.END,high)]:
                    control.send_keys(key)
                    wait.until(lambda _:browser.find_element('id',slider+'Value').text==label)
            browser.find_element('id','openSettings').click()
            browser.save_screenshot(str(shots/(folder+'-settings.png')))
            if folder=='plus':
                from selenium.webdriver.support.ui import Select
                Select(browser.find_element('id','profile')).select_by_value('maia')
            browser.find_element('id','backToGame').click()
            assert browser.find_element('id','mainView').is_displayed()
            if folder=='plus':
                strength=browser.find_element('id','strength')
                for key,expected in [(Keys.HOME,'1100'),(Keys.END,'1900')]:
                    strength.send_keys(key)
                    wait.until(lambda _:browser.find_element('id','strengthValue').text==expected)
                browser.save_screenshot(str(shots/'maia.png'))
            print(folder, 'installed, score, bar fill and settings passed')
