"""Recompile Go engine WebAssembly for size, checking both compression and execution."""
from pathlib import Path
import zlib,hashlib,subprocess,json,sys
sys.path.insert(0,'webbuild')
import go
def main():
    root=go.OUT
    manifest=json.loads((root/'go-builds.json').read_text())
    for name in ('rodent','zahak'):
        original=root/(name+'.wasm')
        raw=original.read_bytes()
        best=raw
        def size(data):return len(zlib.compress(data,9))
        for mode in ('-Os','-Oz'):
            dest=Path('work')/(name+mode+'.wasm')
            subprocess.run(['wasm-opt',mode,'--all-features',str(original),'-o',str(dest)],check=True)
            data=dest.read_bytes()
            print(name,mode,len(data),size(data),flush=True)
            if size(data)<size(best):best=data
        original.write_bytes(best)
        print(name,'ZIP bytes',size(raw),'->',size(best))
        subprocess.run(['node','-e',go.SMOKE.replace('process.argv[2]','process.argv[1]'),name],check=True,cwd=root,timeout=50)
        manifest[name].update(bytes=len(best),sha256=hashlib.sha256(best).hexdigest())
    (root/'go-builds.json').write_text(json.dumps(manifest,indent=2))
if __name__=='__main__':main()
