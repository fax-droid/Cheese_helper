"""Bundle the original nine Maia networks, chess.js and Stockfish 19 single-thread."""
from pathlib import Path
import ast, hashlib, subprocess, tarfile
base=Path('webext/engines')
base.mkdir(parents=True,exist_ok=True)
src=ast.parse(Path('native/download_engines.py').read_text())
models={s.targets[0].id:ast.literal_eval(s.value) for s in src.body if isinstance(s,ast.Assign)}
def fetch(url,name,digest=None):
    target=base/name
    subprocess.run(['curl','-fsSL','--retry','4',url,'-o',str(target)],check=True)
    data=target.read_bytes()
    if digest and hashlib.sha256(data).hexdigest()!=digest:
        raise ValueError('Asset verification failed '+name)
    print(name,len(data))
    return target
for name,(size,digest) in models['MAIA_MODELS'].items():
    path=fetch(models['MAIA_SOURCE']+name,name,digest)
    assert path.stat().st_size==size
fetch(models['MAIA_SOURCE'].split('maia_weights/')[0]+'LICENSE','maia-LICENSE.txt')
prefix='https://github.com/nmrugg/stockfish.js/releases/download/v19.0.2/'
for name,digest in [('stockfish-19-single.js','e0e7d840d43fdd3070ff90390573dc75f89ff36798ac94b9daf1e5a83343fd08'),
                    ('stockfish-19-single.wasm','991bede2f253ebb08ff01fcc48270f4b9c8e66b12d5bd5f8d6f52eb3e3b3a740')]:
    fetch(prefix+name,name,digest)
fetch('https://raw.githubusercontent.com/official-stockfish/Stockfish/sf_19/Copying.txt','stockfish-LICENSE.txt')
archive=subprocess.check_output(['npm','pack','--silent','--ignore-scripts','chess.js@1.4.0'],text=True).strip()
with tarfile.open(archive) as tf:
    code=tf.extractfile('package/dist/cjs/chess.js').read().decode()
    (base/'chess.js').write_text('globalThis.Chess=(()=>{const exports={};\n'+code+'\nreturn exports.Chess;})();')
    (base/'chess-LICENSE.txt').write_bytes(tf.extractfile('package/LICENSE').read())
subprocess.run(['node','-e',"require('./webext/engines/chess.js');console.log(new Chess().fen())"],check=True)
