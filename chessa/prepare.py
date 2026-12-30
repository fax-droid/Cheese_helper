"""Build from the uploaded reviewable source, retaining both add-on identities."""
import io,zipfile,subprocess,hashlib,sys,json
from pathlib import Path
import puzzle_patch
bundle=Path('ChessA_3.3.24_Desktop_Android_PuzzleTransitionRecovery_Bundle.zip')
data=bundle.read_bytes()
assert hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()=='335b22ee0623a2a53c4750300f71faf0c27eed99'
root=Path('work/ChessA')
with zipfile.ZipFile(io.BytesIO(data)) as container:
    def get(label):
        name,=[f for f in container.namelist() if label in f and f.endswith('.zip')]
        return zipfile.ZipFile(io.BytesIO(container.read(name)))
    with get('Reviewable_Source') as source, get('Universal') as old:
        for f in source.namelist():
            assert not f.startswith('/') and '..' not in f.split('/')
        source.extractall(root)
        for f in old.namelist():
            if f.endswith(('.js','.css','.html','.wasm')):
                assert (root/'extension'/f).read_bytes()==old.read(f),f
puzzle_patch.apply(root)
version=sys.argv[1]
def edit(path,old,new):
    p=root/path
    s=p.read_text()
    assert old in s,(p,old)
    p.write_text(s.replace(old,new))
for path in ['rebuild_upload.py','tests/branding.test.js','extension/manifest.json']:
    edit(path,'3.3.24',version)
# Isolate DOM unit fixtures from browser polling timers.
edit('tests/dom.test.js','vm.runInContext(source,env);',"""vm.runInContext(source,env);
 vm.runInContext('requestFastPoll=()=>{}',env);""")
print('Applied fixes to',version)
