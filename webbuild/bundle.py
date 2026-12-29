"""Assemble the offline version with the same popup and board logic as the native edition."""
from pathlib import Path
import hashlib,json,shutil,zipfile,sys
source=Path('plus')
parts=Path('webbuild')
target=Path('webext')
engines=target/'engines'
version='1.7.1'
out=Path('dist')/f'Cheese_Plus_{version}_Firefox.zip'
out.parent.mkdir(exist_ok=True)
target.mkdir(exist_ok=True)

def edit(text,old,new):
    if old not in text: raise RuntimeError('Missing source anchor '+old)
    return text.replace(old,new,1)

def assemble():
    shutil.copyfile(parts/'popup.css',target/'popup.css')
    for name in ('content.js',):
        shutil.copyfile(source/name,target/name)
    shutil.copyfile(parts/'local.js',target/'local.js')
    from compact import pack
    pack(engines)
    for name in ('maia.js','policy-worker.js','unpack.js','weights-rans.js','stockfish-worker.js'):
        shutil.copyfile(parts/name,engines/name)
    manifest=json.loads((source/'manifest.json').read_text())
    manifest['name']='Cheese Plus'
    manifest['description']='Six built-in chess engines, nine Maia models and independent Stockfish evaluation. Runs locally in Firefox.'
    manifest['version']=version
    manifest['content_security_policy']="script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"
    manifest['background']['scripts']=['engines/chess.js','local.js','background.js']
    (target/'manifest.json').write_text(json.dumps(manifest,indent=2))
    bg=(source/'background.js').read_text()
    bg=edit(bg,"    if(!port){\n      const p=browser.runtime.connectNative('local.lichess_engine_bot');","""    const pkg=globalThis.CheeseBrowser;
    const start=m.type==='startAnalysisSparring', test=m.type==='testEngine'||m.type==='testStockfish';
    const local=!!pkg && (start ? pkg.builtin.test(m.enginePath)&&!m.autoKeyboard&&
        (!evalSettings?.enabled||!evalSettings.stockfishPath||evalSettings.stockfishPath==='cheese:stockfish')
      : test ? pkg.builtin.test(m.enginePath||m.stockfishPath)
      : port ? !!port.embedded : true);
    if(port&&!!port.embedded!==local){
      if(!start&&session)return fail('Stop the current game before testing another engine type.');
      disconnect();
    }
    if(!port){
      const p=local?pkg.connect():browser.runtime.connectNative('local.lichess_engine_bot');""")
    bg=edit(bg,"if(typeof m.autoKeyboard==='boolean')s.keyboard=m.autoKeyboard;", """if(typeof m.autoKeyboard==='boolean'){
        s.keyboard=m.autoKeyboard&&!port?.embedded;
        if(m.autoKeyboard&&port?.embedded){live.message='Restart with the Windows companion for keyboard entry.';say();}
      }""")
    bg=edit(bg,"'Engine move confirmed by the companion.'","'Engine move confirmed.'")
    bg=edit(bg,"'The companion did not acknowledge Start. Check the installation.'","'The engine did not acknowledge Start. Check your settings.'")
    (target/'background.js').write_text(bg)
    popup=(source/'popup.js').read_text()
    popup=edit(popup,' Install the Plus engines once. Opponent changes apply on Start.',' Included in Firefox. Opponent changes apply on Start.')
    popup=edit(popup,"(v.enginePath?'uci':'rodent')","(v.enginePath?'uci':'maia')")
    popup=edit(popup,"Personality engine. At reduced levels Cheese occasionally picks a natural developing move.","Personality engine with adjustable playing strength.")
    popup=edit(popup,"At reduced levels, expect tempting captures and occasional oversights.","Seven neural networks with three search budgets each.")
    popup=edit(popup,"live.connected?'Connected':'Offline'","live.connected?'Ready':'Local'")
    (target/'popup.js').write_text(popup)
    html=(parts/'popup.html').read_text()
    html=edit(html,'Cheese Plus 1.6.8','Cheese Plus '+version)
    html=edit(html,'UCI executable (.exe)','Custom UCI executable (Windows companion)')
    html=edit(html,'Allow Windows keyboard entry','Windows keyboard entry (companion required)')
    html=edit(html,'Keep the game tab focused','Requires native engine setup and a restart of the session. Keep the game tab focused')
    html=edit(html,'Evaluation engine executable (.exe)','Built-in Stockfish or companion executable')
    html=edit(html,'The bar shows a material estimate','External engines require the Windows companion. The bar shows a material estimate')
    html=edit(html,'Five engine ratings','Published native ratings')
    (target/'popup.html').write_text(html)
    shutil.copyfile(parts/'NOTICES.txt',target/'NOTICES.txt')
    required=['chess.js','stockfish-19-single.wasm','stockfish-19-single.js','maia.js','policy-worker.js','patricia.js','patricia.wasm','rodent.wasm','zahak.wasm','go-worker.js','wasm_exec.js','reckless.wasm']
    if (parts/'maia.py').exists():required.append('maia.wasm')
    for name in required+[f'maia-{rating}.pb.gz' for rating in range(1100,2000,100)]:
        path=engines/name
        assert path.is_file() and path.stat().st_size>0, name
        if name.endswith('.wasm'): assert path.read_bytes()[:4]==b'\0asm',name
    with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for path in sorted(target.rglob('*')):
            if path.is_file():
                assert path.suffix.lower() not in ('.bat','.cmd','.exe','.py','.dll')
                z.write(path,path.relative_to(target),compress_type=zipfile.ZIP_STORED if path.suffix in ('.bin','.gz') else zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(out) as z:
        assert z.testzip() is None
        print('Verified offline ZIP',out,out.stat().st_size,'bytes',len(z.namelist()),'files')
        print(z.namelist())
    digest=hashlib.sha256(out.read_bytes()).hexdigest()
    out.with_suffix('.sha256').write_text(digest+'  '+out.name+'\n')
    print(digest)

if __name__=='__main__':assemble()
