"""Anonymous Firefox smoke test for offline analysis and computer training only."""
import os,time,chess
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
 d.execute_script("""for(const [id,value] of Object.entries({delayTo:0,think:500,automove:false})){
   const e=document.getElementById(id);if(e.type==='checkbox')e.checked=value;else e.value=value;e.dispatchEvent(new Event(id==='think'?'input':'change',{bubbles:true}));}""")
 time.sleep(1)
def diag():
 d.switch_to.window(popup)
 time.sleep(.9)
 print(d.execute_script("""return ['practiceStatus','state','diag','sideInfo','lastmove','score'].map(i=>document.getElementById(i)?.textContent)"""))
 d.switch_to.window(tab)
with webdriver.Firefox(options=o,service=Service(service_args=['--allow-system-access'])) as d:
 d.set_window_size(1500,1000)
 d.set_page_load_timeout(45)
 tab=d.current_window_handle
 d.get('about:blank')
 addon=d.execute('INSTALL_ADDON',{'path':os.path.abspath('addon.zip'),'temporary':True})['value']
 with d.context('chrome'):
  url=d.execute_script("return WebExtensionPolicy.getByID(arguments[0]).getURL('popup.html')",addon)
 configure()
 d.switch_to.window(tab)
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
 d.get('https://www.chess.com/analysis')
 time.sleep(6)
 print(d.title)
 assert d.current_url.split('?')[0]=='https://www.chess.com/analysis'
 choose('Ok')
 board()
 b=chess.Board()
 def position():
  return d.execute_script("return document.getElementById('board-analysis-board')?.game?.getFEN?.()")
 assert position().split()[0]==b.board_fen()
 def prefs(changes):
  d.execute_script("""
    for(const [id,value] of Object.entries(arguments[0])){
      const el=document.getElementById(id);
      if(el.type==='checkbox')el.checked=value;else el.value=value;
      el.dispatchEvent(new Event(['think','skill'].includes(id)?'input':'change',{bubbles:true}));
    }
  """,changes)
  time.sleep(.65)
  status=d.execute_async_script("const done=arguments[0];browser.runtime.sendMessage({type:'GET'}).then(done)")
  assert all(status['prefs'][k]==v for k,v in changes.items()),(changes,status['prefs'])
 for key in ('built-in','stockfish','maia','human','reckless','patricia','rodent','zahak'):
  side='white' if b.turn else 'black'
  d.switch_to.window(popup)
  prefs({'automove':False,'side':side,'engineType':key,'think':600,'skill':15})
  deadline=time.monotonic()+26
  while time.monotonic()<deadline:
   state=d.execute_async_script("const done=arguments[0];browser.runtime.sendMessage({type:'GET'}).then(v=>done(v.state))")
   if state.get('suggestion') and state.get('fen','').split(' ')[0]==b.board_fen() and state.get('cp') is not None:break
   time.sleep(.25)
  else:raise AssertionError((key,state['live'],state.get('lastError')))
  print('READY',side,key,state.get('engineName'),state['suggestion'],state['cp'])
  prefs({'automove': True})
  d.switch_to.window(tab)
  deadline=time.monotonic()+10
  while time.monotonic()<deadline and position().split()[0]==b.board_fen():time.sleep(.15)
  fen=position()
  b.push_uci(state['suggestion'])
  if fen.split()[:2]!=b.fen().split()[:2]:
   diag()
   raise AssertionError((key,fen,b.fen()))
  print('PASS played verified suggestion',key,state['suggestion'],flush=True)
  time.sleep(1.05)
 board()
 diag()
