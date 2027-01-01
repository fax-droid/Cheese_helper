"""Read-only, anonymous QA. No account, clicks, game creation or moves."""
import os,time
from selenium import webdriver
o=webdriver.FirefoxOptions()
o.add_argument('-headless')
o.binary_location=os.environ['FIREFOX_PATH']
with webdriver.Firefox(options=o) as d:
 d.set_window_size(1500,1000)
 d.set_page_load_timeout(45)
 for page in ('play/computer','game','analysis'):
  try:
   d.get('https://www.chess.com/'+page)
   time.sleep(8)
   print(page,d.current_url.split('?')[0],d.title[:80])
   print(d.execute_script("""
    const all=q=>[...document.querySelectorAll(q)];
    return {boards:all('wc-chess-board,chess-board').slice(0,5).map(b=>({
      name:b.tagName,id:b.id,classes:b.className,attrs:b.getAttributeNames(),pieces:b.querySelectorAll('.piece').length,
      piece:b.querySelector('.piece')?.className,shadow:!!b.shadowRoot,fen:typeof b.game?.getFEN,turn:typeof b.game?.getTurn})),
      lists:all('wc-simple-move-list, wc-move-list, .move-list, .vertical-move-list').map(n=>n.tagName+'.'+n.className).slice(0,5),
      buttons:all('button[data-cy]').map(n=>n.dataset.cy).filter(x=>/play|bot|start|game|analysis/.test(x)).slice(0,12)};
   """))
  except Exception as e: print(page,type(e).__name__)
