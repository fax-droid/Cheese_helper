"""Repackage the verified local engines with one board adapter per extension."""
import json, subprocess, zipfile
import com
from copy import copy

def compact(data):
    return subprocess.run(['node_modules/.bin/esbuild','--minify','--legal-comments=inline'],
                          input=data,stdout=subprocess.PIPE,check=True).stdout

def build(source,site,domain):
    wc=site=='ChessCom'
    hosts=[domain,'www.'+domain]
    matches=['*://'+h+'/*' for h in hosts]
    m=json.loads(source.read('manifest.json'))
    name='ChessA Home · '+domain
    m['name']=m['browser_action']['default_title']=name
    m['version']='3.5.2'
    m['description']='Local chess accessibility and practice tools for a home Firefox profile.'
    m['browser_specific_settings']['gecko']['id']='chessa-home-'+site.lower()+'@local.invalid'
    m['permissions']=[p for p in m['permissions'] if '://' not in p]+matches
    m['content_security_policy']+="; connect-src 'self' blob: data:"
    if wc:m['content_scripts']=m['content_scripts'][-1:]
    for item in m['content_scripts']:
        item['matches']=matches
        item.pop('exclude_matches',None)
    def read(n):return source.read(n).decode()
    bg=read('background.js')
    ui=read('popup.js')
    html=read('popup.html').replace('<h1>ChessA</h1>',f'<h1>ChessA · {site}</h1>')
    if wc:
        bg=com.background(bg)
        ui=com.swap(ui," platform=s.platform||'desktop';"," practiceStatus(s);platform=s.platform||'desktop';")+'\n'+com.popup
        html=html.replace('<section class="settings">','<small id="practiceStatus" role="status"></small><section class="settings">')
    else:
        bg=com.swap(bg,"side:'black',think:1800","side:'bottom',think:1800")
    allowed=json.dumps(hosts)+'.includes(u.hostname)'
    bg=com.swap(bg,"if(!['http:','https:'].includes(u.protocol))","if(!['http:','https:'].includes(u.protocol)||!"+allowed+")")
    ui=com.swap(ui,'return true; // Hostnames are not filtered; the background inspects the active HTTP(S) tab.','return '+allowed+';')
    bg=com.swap(bg,'const voice=new SpeechSynthesisUtterance(text);',"""const local=speechSynthesis.getVoices().filter(v=>v.localService);
   if(!local.length)return;
   const voice=new SpeechSynthesisUtterance(text);
   voice.voice=local.find(v=>v.default)||local[0];""")
    changes={'background.js':compact(bg.encode()),'popup.js':compact(ui.encode()),
             'manifest.json':json.dumps(m,separators=(',',':')).encode(),'popup.html':html.encode(),
             'board-watch.js':compact(com.watch.encode() if wc else source.read('board-watch.js'))}
    dest='ChessA_Home_3.5.2_'+site+'.zip'
    with zipfile.ZipFile(dest,'w') as out:
        for info in source.infolist():
            if wc and info.filename=='input-bridge.js':continue
            data=changes[info.filename] if info.filename in changes else source.read(info)
            out.writestr(copy(info),data,compress_type=info.compress_type,compresslevel=9)
    print(dest, 'JS bytes for background + watcher + popup',sum(len(d) for n,d in changes.items() if n.endswith('.js')))

with zipfile.ZipFile('base.zip') as source:
    build(source,'Lichess','lichess.org')
    build(source,'ChessCom','chess.com')
