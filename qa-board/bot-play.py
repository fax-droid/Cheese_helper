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
 d.get('https://www.chess.com/play/computer')
 time.sleep(6)
 print(d.title)
 assert d.current_url.split('?')[0]=='https://www.chess.com/play/computer'
 choose('Start')
 board()
 items=d.execute_script("""
  const button=[...document.querySelectorAll('button')].find(el=>el.innerText.trim()==='Play'&&el.getBoundingClientRect().width);
  if(!button)return [];
  const area=button.parentElement.parentElement.parentElement;
  return [...area.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().width&&e.getBoundingClientRect().height&&!e.closest('wc-chess-board'))
    .filter(e=>!e.closest('.mode-selection-container-section')&&!e.closest('[class*=time-selector]'))
    .map(e=>[e,e.tagName,e.getAttribute('class')?.slice(0,55),e.getAttribute('aria-label'),e.getAttribute('value'),e.dataset?.cy,e.getAttribute('alt'),e.getAttribute('src')?.split('/').pop()?.slice(0,48),getComputedStyle(e).backgroundImage.split('/').pop().slice(0,40),e.getAttribute('data-tooltip-target')]).slice(-85);
 """)

 picked=False
 for el,*desc in items:
  fields=' '.join(str(v) for v in desc if v).lower()
  if any(k in fields for k in ('black','bk.png','bk.svg','bk.webp','bp.png','bp.svg','bp.webp','bking')) and el.is_displayed():
   print('Choose Black',fields)
   try:
    el.click()
    time.sleep(1)
    picked=True
    break
   except Exception as e: print(type(e).__name__)
 if not picked:raise RuntimeError('No unambiguous Black choice in setup')

 assert d.execute_script("return !!document.querySelector('#board-play-computer')")
 choose('Play')
 time.sleep(1)
 board()
 print('Orientation after choosing',picked,d.execute_script("return document.getElementById('board-play-computer').className"))
 # Record White's move before the extension can answer on the flipped board.
 initial=chess.Board()
 first=None
 for _ in range(120):
  opening=d.execute_script("return document.getElementById('board-play-computer').game.getFEN()")
  if opening.split()[1]=='b':
   for move in initial.legal_moves:
    initial.push(move)
    if initial.board_fen()==opening.split()[0]:
     first=move.uci()
     break
    initial.pop()
   break
  time.sleep(.1)
 assert first,opening
 print('legal 1',first,'before enabling Black')
 d.switch_to.window(popup)
 d.execute_script("document.getElementById('automove').click()")
 time.sleep(.6)
 d.switch_to.window(tab)
 def read():
  return d.execute_script("return document.getElementById('board-play-computer')?.game?.getFEN?.()")
 b=initial
 start=time.monotonic()
 moves=[first]
 try:
  while time.monotonic()-start<45 and len(moves)<12:
   fen=read()
   if fen and fen.split()[0]!=b.board_fen():
    target=chess.Board(fen)
    match=None
    for m in b.legal_moves:
     b.push(m)
     if b.board_fen()==target.board_fen() and b.turn==target.turn:
      match=m
      break
     b.pop()
    assert match,(b.fen(),fen)
    moves.append(match.uci())
    print('legal',len(moves),match.uci(),round(time.monotonic()-start,2))
   time.sleep(.08)
 finally:
  diag()
  board()
 print('Sequence',moves)
 assert len(moves)>=8
 assert d.execute_script("return document.getElementById('board-play-computer').classList.contains('flipped')")
 print('PASS repeated legal moves as Black')
