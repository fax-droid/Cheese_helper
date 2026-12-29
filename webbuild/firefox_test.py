"""Headless Firefox on loopback. The fixture has no native messaging permission."""
from pathlib import Path
import http.server, json, os, re, threading, time, zipfile, shutil
import chess
from selenium.webdriver import Firefox, FirefoxOptions
from bundle import target, out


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


driver = r"""
(async()=>{
  const target=(await browser.tabs.query({currentWindow:true,active:true}))[0];
  if(!target.url.startsWith('http://127.0.0.1:'))return;
  async function reportTest(data) {
    await browser.tabs.executeScript(target.id,{code:"document.title="+JSON.stringify(JSON.stringify(data))+";void 0"});
  }
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  try{
    await reportTest({step:'loading'});
    if((await browser.permissions.getAll()).permissions.includes('nativeMessaging'))throw Error('Unexpected native permission');
    await browser.storage.local.set({moveMs:200,autoKeyboard:false,preferHandler:false,engineColor:'black'});
    const frame=document.createElement('iframe');
    frame.style.cssText='display:block;width:520px;height:592px;border:0;margin:0;padding:0';
    frame.src=browser.runtime.getURL('popup.html');
    const loaded=new Promise(r=>frame.onload=r);
    (document.body||document.documentElement).appendChild(frame);
    await loaded;
    const el=id=>frame.contentDocument.getElementById(id);
    const read=id=>el(id)?.textContent;
    const choose=(id,v)=>{
      el(id).value=String(v);
      el(id).dispatchEvent(new frame.contentWindow.Event('input'));
      el(id).dispatchEvent(new frame.contentWindow.Event('change'));
    };
    const check=(ok,message)=>{if(!ok)throw Error('Popup: '+message);};
    const ready=async()=>{
      for(let i=0;i<100;i++){
        if(el('start')&&!el('start').disabled&&read('boardInfo')?.includes('Chessground detected'))return;
        await wait(100);
      }
      throw Error('Popup not ready: '+read('status')+' '+read('boardInfo'));
    };
    await ready();
    check(el('profile').value==='maia','Maia not selected by default');
    const box=id=>el(id).getBoundingClientRect();
    const inside=id=>{
      const r=box(id);
      return r.width>0&&r.height>0&&r.left>=-1&&r.right<=frame.contentWindow.innerWidth+1&&
        r.top>=-1&&r.bottom<=frame.contentWindow.innerHeight+1;
    };
    const layout=(view)=>{
      const doc=frame.contentDocument, w=doc.body.getBoundingClientRect().width;
      check(w>=480&&w<=521,'expected wide desktop popup, got '+w+'px');
      check(doc.documentElement.scrollWidth<=frame.contentWindow.innerWidth+1,'horizontal document overflow');
      const main=el(view);
      check(main.clientWidth>=440&&main.scrollWidth<=main.clientWidth+1,
        view+' overflow '+main.scrollWidth+'/'+main.clientWidth);
      return w;
    };
    const width=layout('mainView');
    check(inside('start')&&inside('stop')&&inside('openSettings'),'inaccessible primary controls');
    check(box('evalBar').height>=90,'evaluation bar too small');
    for(const id of ['strength','think']){
      const slider=el(id);
      check(slider.type==='range'&&!slider.disabled&&box(id).width>=220,id+' slider unavailable or narrow');
      check(slider.labels?.length>0,id+' missing label');
    }
    const showSettings=show=>{
      el(show?'openSettings':'backToGame').click();
      check(el('mainView').hidden===show&&el('settingsView').hidden!==show,'view toggle failed');
      check(el('openSettings').getAttribute('aria-expanded')===String(show),'wrong settings state');
    };
    showSettings(true);
    layout('settingsView');
    const settings=el('settingsView');
    check(inside('backToGame')&&inside('profile'),'inaccessible settings header');
    settings.scrollTop=settings.scrollHeight;
    await wait(80);
    check(settings.scrollHeight<=settings.clientHeight+1||settings.scrollTop>0,'settings cannot scroll');
    check(inside('backToGame'),'back button lost while scrolling');
    settings.scrollTop=0;
    showSettings(false);
    const assertLevel=(key,level)=>{
      const s=el('strength'),maia=key==='maia',max=maia?9:21;
      const label=maia?String(1000+100*level):level+' / '+max;
      check(!s.disabled&&+s.min===1&&+s.max===max&&+s.step===1,key+' wrong strength limits');
      check(+s.value===level&&read('strengthValue')===label,
        key+' level '+s.value+' label '+read('strengthValue')+' expected '+label);
      check(read('engineName').toLowerCase().includes(key),key+' stale engine name');
      if(maia)check(s.getAttribute('aria-valuetext')?.includes(label),'Maia accessible label');
    };
    const engines=['maia','patricia','rodent','zahak','reckless','stockfish'];
    for(const key of engines){
      choose('profile',key);
      for(const level of [1,key==='maia'?9:21]){
        choose('strength',level);
        assertLevel(key,level);
      }
      layout('mainView');
    }
    choose('profile','maia');assertLevel('maia',9);
    choose('profile','patricia');assertLevel('patricia',21);
    choose('profile','maia');choose('strength',5);
    const timing=el('think');
    check(+timing.min===100&&+timing.max===15000&&+timing.step===50,'response time limits');
    for(const [ms,label] of [[100,'100 ms'],[1050,'1.05 s'],[15000,'15 s'],[200,'200 ms']]){
      choose('think',ms);
      check(+timing.value===ms&&read('thinkValue')===label,'response time '+ms+' displayed '+read('thinkValue'));
    }
    let saved=false;
    for(let i=0;i<40&&!saved;i++){
      await wait(50);
      const v=await browser.storage.local.get(['moveMs','strengthByEngine','cheeseProfile']);
      saved=v.moveMs===200&&v.cheeseProfile==='maia'&&v.strengthByEngine?.['cheese:maia']===5&&
        v.strengthByEngine['cheese:patricia']===21;
    }
    check(saved,'settings failed to persist');
    const reopened=new Promise(resolve=>frame.onload=resolve);
    frame.src=browser.runtime.getURL('popup.html')+'?reopen=1';
    await reopened;await ready();
    check(el('profile').value==='maia'&&+el('think').value===200,'reopen lost engine or time');
    assertLevel('maia',5);
    choose('profile','patricia');assertLevel('patricia',21);
    choose('profile','maia');assertLevel('maia',5);
    await reportTest({step:'gui',width,meter:box('evalBar').height,profiles:engines.length});
    await wait(300);
    const cases=Array.from({length:9},(_,i)=>['maia',i+1]);
    for(const key of ['patricia','rodent','zahak','reckless','stockfish'])cases.push([key,11]);
    for(const [key,level] of cases){
      choose('profile',key);
      choose('strength',level);
      assertLevel(key,level);
      await reportTest({step:'start',key,level});
      el('start').click();
      let completed=false;
      for(let j=0;j<165;j++){
        await wait(150);
        const info={key,level,reply:read('engineReply'),score:read('evalScore'),depth:read('evalDepth'),
          msg:read('practiceStatus'),delivery:read('moveDelivery'),status:read('status'),bar:el('whiteFill').style.height};
        if(j%25===15)await reportTest({step:'waiting',...info});
        if(info.reply?.includes('(')&&info.depth?.includes('Stockfish 19')&&Number(info.depth.split(' ')[1])>=2&&info.bar&&info.delivery?.includes('arrow')){
          assertLevel(key,level);
          layout('mainView');
          await reportTest({step:'result',...info});
          completed=true;
          if(key==='stockfish'){
            let ok=false;
            for(let i=0;i<160;i++){
              await wait(100);
              if(read('practiceStatus')==='Your turn.'&&read('evalDepth').includes('Stockfish 19')){ok=true;break;}
            }
            if(!ok)throw Error('Could not confirm the successor position.');
          }else await wait(500);
          break;
        }
      }
      el('stop').click();await wait(250);
      if(!completed)throw Error('Failed '+key+' '+level+' '+read('status'));
    }
    await reportTest({step:'done'});
  }catch(e){await reportTest({error:String(e),stack:String(e.stack).slice(0,240)});}
})();
"""
initial=chess.Board()
initial.push_san('e4')
opts=FirefoxOptions()
opts.add_argument('-headless')
if os.environ.get('FIREFOX_PATH'):opts.binary_location=os.environ['FIREFOX_PATH']
with http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,Firefox(options=opts) as browser:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser.get('http://127.0.0.1:'+str(server.server_port)+'/practice')
    def install(path):
        # Send a local path so the complete package never has to pass through JSON.
        return browser.execute('INSTALL_ADDON',{'path':str(path.absolute()),'temporary':True})['value']
    addon=install(out)
    print('Installed exact offline ZIP',addon,browser.capabilities['browserVersion'],flush=True)
    assert addon=='lichess-engine-companion@local.example'
    browser.uninstall_addon(addon)
    test=Path('work/test-extension')
    test.mkdir(exist_ok=True,parents=True)
    with zipfile.ZipFile(out) as z:z.extractall(test)
    manifest=json.loads((test/'manifest.json').read_text())
    manifest['permissions'].remove('nativeMessaging')
    manifest['permissions'].append('http://127.0.0.1/*')
    manifest['background']['scripts'].append('fixture.js')
    (test/'manifest.json').write_text(json.dumps(manifest))
    (test/'fixture.js').write_text(driver)
    install(test)
    previous=''
    seen={}
    last=time.monotonic()
    while time.monotonic()-last<65:
        time.sleep(.075)
        t=browser.title
        if not t.startswith('{') or previous==t: continue
        last=time.monotonic()
        previous=t
        data=json.loads(t)
        print('Fixture',ascii(data),flush=True)
        assert not data.get('error'),data
        if data['step']=='done':break
        if data['step']!='result':continue
        side=initial.copy()
        match=re.search(r'\(([a-h][1-8][a-h][1-8][qrbn]?)\)',data['reply'])
        assert match,data
        move=match.group(1)
        side.push_uci(move)
        assert browser.find_elements('css selector','cg-board svg.cheese-sparring-arrow')
        assert re.match(r'^[+−]\d+\.\d\d$',data['score'])
        key,n=data['key'],data['level']
        seen[key,n]=move
        if key=='stockfish':
            browser.execute_script("document.body.innerHTML=arguments[0]",board_html(side))
    else: raise AssertionError('No progress. Last fixture event '+ascii(previous))
    assert len(seen)==14,seen
    assert [seen['maia',i] for i in range(1,10)]==['e7e5']*8+['c7c5'],seen
    print('Firefox confirmed six local engines and all nine Maia replies against LC0, no native permission.',flush=True)
    server.shutdown()
