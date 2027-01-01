"""Anonymous Firefox smoke test for offline analysis and computer training only."""
import os,time
from selenium import webdriver
from selenium.webdriver.firefox.service import Service
o=webdriver.FirefoxOptions()
o.add_argument('-headless')
o.binary_location=os.environ['FIREFOX_PATH']
o.page_load_strategy='eager'
def controls():
 print('controls',d.execute_script("""return [...document.querySelectorAll('button,[role=button]')].filter(n=>n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0).map(n=>[(n.innerText||n.title||n.ariaLabel||'').trim().slice(0,40),n.className.toString().slice(0,65)]).filter(x=>x[0]).slice(-25)"""))
def board():
 print('board',d.execute_script("""let b=document.querySelector('#board-play-computer,#board-analysis-board'),r=b?.getBoundingClientRect();return b?[b.id,b.className,b.game?.getFEN?.(),b.game?.getTurn?.(),r.x,r.y,r.width,document.elementFromPoint(r.x+r.width*.55,r.y+r.height*.81)?.className]:null"""))
def configure():
 global popup
 d.switch_to.new_window('tab')
 popup=d.current_window_handle
 d.get(url)
 time.sleep(1)
 d.execute_script("""for(const [id,value] of Object.entries({side:'bottom',delayTo:0,think:500,automove:true})){
   const e=document.getElementById(id);if(e.type==='checkbox')e.checked=value;else e.value=value;e.dispatchEvent(new Event(id==='think'?'input':'change',{bubbles:true}));}""")
 time.sleep(1)
def diag():
 d.switch_to.window(popup)
 time.sleep(.9)
 print(d.execute_script("""return ['state','diag','sideInfo','lastmove','score'].map(i=>document.getElementById(i)?.textContent)"""))
 d.switch_to.window(tab)
with webdriver.Firefox(options=o,service=Service(service_args=['--allow-system-access'])) as d:
 d.set_window_size(1500,1000)
 d.set_page_load_timeout(45)
 tab=d.current_window_handle
 d.get('about:blank')
 def choose(text):
  if d.current_url.split('?')[0] not in ('https://www.chess.com/analysis','https://www.chess.com/play/computer'):return False
  for b in d.find_elements('css selector','button'):
   if b.is_displayed() and b.text.strip()==text:
    try:
     b.click()
     print('Selected',text)
     time.sleep(1.3)
     return True
    except Exception as e: print('Did not select',text,type(e).__name__)
  return False
 for page in ('play/computer','analysis'):
  d.get('https://www.chess.com/'+page)
  time.sleep(5)
  print(d.title)
  board()
  if page=='play/computer':
   choose('Start')
   if d.execute_script("return !!document.querySelector('#board-play-computer')"):choose('Play')
  else:choose('Ok')
  board()
  for method in ('tap','drag'):
   if d.current_url.split('?')[0]!='https://www.chess.com/'+page:break
   print(method,d.execute_async_script("""
    const [mode,done]=arguments, b=document.querySelector('#board-play-computer,#board-analysis-board');
    if(!b||!b.game?.getFEN().startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w')||b.classList.contains('flipped'))return done('Not at start');
    const r=b.getBoundingClientRect(),at=(x,y)=>[r.left+(x-.5)*r.width/8,r.top+(8.5-y)*r.height/8];
    const a=at(5,2),z=at(5,4),p=t=>document.elementFromPoint(...t);
    if(!b.contains(p(a))||!b.contains(p(z)))return done('Obstructed');
    const send=(t,name,down)=>p(t)?.dispatchEvent(new PointerEvent('pointer'+name,{clientX:t[0],clientY:t[1],button:name==='move'?-1:0,buttons:down?1:0,bubbles:true,cancelable:true,composed:true,pointerType:'mouse',pointerId:1,isPrimary:true,view:window}));
    const pause=ms=>new Promise(r=>setTimeout(r,ms));
    (async()=>{
      send(a,'move',0); send(a,'down',1);await pause(45);
      if(mode==='tap'){
        send(a,'up',0);await pause(150);
        console.log('selected');
        send(z,'move',0);send(z,'down',1);await pause(45);
      }else{
        send(at(5,3),'move',1);await pause(40);send(z,'move',1);await pause(40);
      }
      send(z,'up',0);
      await pause(450);done([b.game.getFEN(),b.game.getTurn(),b.querySelectorAll('.highlight').length]);
    })().catch(e=>done(e.message));
   """))
   board()
