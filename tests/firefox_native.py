"""End-to-end integration on a disposable Windows Actions runner only.

For this test a copy of each ZIP gets a test-only background driver and
permission to read the loopback fixture. Production JS, CSS and HTML stay
unchanged. No OS keys are sent and no third-party board is accessed.
"""
from pathlib import Path
import http.server
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import zipfile

import chess
from selenium.webdriver import Firefox, FirefoxOptions

base = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base/'native'))
from cheese_players import resolve

def board_html(board):
    parts = ['<main><div class="cg-wrap orientation-white"><cg-board style="position:relative;display:block;width:480px;height:480px" data-fen="'+board.fen()+'">']
    for square,piece in board.piece_map().items():
        color = 'white' if piece.color else 'black'
        x,y = 60*chess.square_file(square),60*(7-chess.square_rank(square))
        parts.append(f'<piece class="{color} {chess.piece_name(piece.piece_type)}" style="position:absolute;display:block;width:60px;height:60px;left:{x}px;top:{y}px"></piece>')
    return ''.join(parts)+'</cg-board></div></main>'

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-type','text/html')
        self.end_headers()
        self.wfile.write(('<!doctype html><meta charset="utf-8"><body>'+board_html(initial)+'</body>').encode())

driver = """
(async()=>{
  const target=(await browser.tabs.query({currentWindow:true,active:true}))[0];
  if(!target.url.startsWith('http://127.0.0.1:'))return;
  async function reportTest(data) {
    await browser.tabs.executeScript(target.id,{code:"document.title="+JSON.stringify(JSON.stringify(data))+";void 0"});
  }
  try{
    await reportTest({step:'loading'});
    await browser.storage.local.set(prefs);
    const frame=document.createElement('iframe');
    frame.src=browser.runtime.getURL('popup.html');
    frame.onload=async()=>{
      const el=id=>frame.contentDocument.getElementById(id);
      const read=id=>el(id)?.textContent;
      let started=false, stopped=false;
      for(let i=0;i<150;i++){
        await new Promise(resolve=>setTimeout(resolve,250));
        if(!started&&el('start')&&!el('start').disabled&&read('boardInfo').includes('Chessground detected')){
          started=true;el('start').click();
        }
        const data={step:'popup',started,stopped,status:read('status'),board:read('boardInfo'),
          message:read('practiceStatus'),reply:read('engineReply'),score:read('evalScore'),
          depth:read('evalDepth'),level:read('strengthValue'),signal:read('signal')};
        if(stopped&&data.signal==='ENGINE ON')continue;
        await reportTest(data);
        if(stopped)return;
        if(started&&data.message?.includes('Your turn')&&data.depth?.includes('Depth')){
          el('stop').click();stopped=true;
        }
      }
    };
    (document.body||document.documentElement).appendChild(frame);
  }catch(e){await reportTest({error:String(e)});}
})();
"""

def exercise(filename, plus, port, maia=False):
    settings=dict(enginePath=resolve('cheese:patricia'),stockfishPath=resolve('cheese:stockfish'),
                  evaluationEnabled=True, moveMs=300, autoKeyboard=False, preferHandler=False,
                  engineColor='black', cheeseProfile='patricia')
    key='cheese:patricia' if plus else settings['enginePath']
    settings['strengthByEngine']={key:1}
    settings['storedCapabilities']={key:dict(enginePath=key,engineName='Patricia 5.0',
        strength=dict(supported=True,mode='spin',label='Skill_Level',min=1,max=21,default=21))}
    if maia:
        settings.update(cheeseProfile='maia',strengthByEngine={'cheese:maia':7},storedCapabilities={})
    options=FirefoxOptions()
    options.add_argument('-headless')
    with tempfile.TemporaryDirectory() as tmp, Firefox(options=options) as browser:
        browser.get('http://127.0.0.1:'+str(port)+'/practice')
        fixture=Path(tmp)/'test.zip'
        with zipfile.ZipFile(base/'dist'/filename) as origin, zipfile.ZipFile(fixture,'w') as archive:
            for name in origin.namelist():
                if name!='manifest.json':
                    archive.writestr(name,origin.read(name))
            manifest=json.loads(origin.read('manifest.json'))
            manifest['permissions'].append('http://127.0.0.1/*')
            manifest['background']['scripts'].append('fixture.js')
            archive.writestr('manifest.json',json.dumps(manifest))
            archive.writestr('fixture.js','const prefs='+json.dumps(settings)+';\n'+driver)
        addon=browser.install_addon(str(fixture),temporary=True)
        changed=False
        last=''
        for _ in range(160):
            time.sleep(.25)
            title=browser.title
            if not title.startswith('{') or title==last:
                continue
            last=title
            data=json.loads(title)
            print(filename,ascii(data),flush=True)
            assert 'error' not in data, data
            if data.get('stopped'):
                assert changed and data['signal']!='ENGINE ON'
                print(filename,'real Firefox to companion round trip, reply, evaluation and stop passed',flush=True)
                return
            if not changed and 'Depth' in (data.get('depth') or ''):
                match=re.search(r'\(([a-h][1-8][a-h][1-8][qrbn]?)\)',data['reply'] or '')
                if not match or not browser.find_elements('css selector','cg-board svg.cheese-sparring-arrow'):
                    continue
                assert 'Stockfish' in data['depth'] and data['level']==('1700' if maia else '1 / 21'),data
                assert re.match(r'^[+−]\d+\.\d\d$',data['score']),data
                board=initial.copy()
                board.push_uci(match.group(1))
                browser.execute_script("document.body.innerHTML=arguments[0]",board_html(board))
                changed=True
        raise AssertionError('No completed native round trip. Last fixture state '+ascii(last))

if __name__=='__main__':
    if os.environ.get('GITHUB_ACTIONS')!='true' or os.name!='nt':
        raise SystemExit('Use the disposable Windows CI runner for this registration test.')
    initial=chess.Board()
    initial.push_san('e4')
    reg=[sys.executable,str(base/'native'/'register.py')]
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            subprocess.run(reg,check=True)
            exercise('Cheese_1.6.7_Firefox.zip',False,server.server_port)
            exercise('Cheese_Plus_1.6.8_Firefox.zip',True,server.server_port)
            exercise('Cheese_Plus_1.6.8_Firefox.zip',True,server.server_port,maia=True)
        finally:
            subprocess.run(reg+['--undo'],check=True)
            server.shutdown()
