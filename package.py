"""Recreate both unsigned add-ons and shared native package from source."""
import sys
import zipfile
from pathlib import Path
base = Path(__file__).resolve().parent
out = base / 'dist'
out.mkdir(exist_ok=True)
for source, filename in [('extension','Cheese_1.6.7_Firefox.zip'),('plus','Cheese_Plus_1.6.8_Firefox.zip'),('native','Cheese_Windows_Companion_1.6.8.zip')]:
    files = {f.name: f for f in (base/source).iterdir() if f.is_file() and
             (f.suffix in {'.py','.cmd'} or f.name=='requirements.txt' if source=='native'
              else f.suffix in {'.js','.css','.html','.json'})}
    if '--verify' not in sys.argv:
        with zipfile.ZipFile(out/filename,'w',compression=zipfile.ZIP_DEFLATED) as z:
            for name in sorted(files):
                data = files[name].read_text(encoding='utf8')
                if name.endswith('.cmd'):
                    data = data.replace('\n','\r\n')
                z.writestr(name,data.encode('utf8'))
    with zipfile.ZipFile(out/filename) as z:
        assert z.testzip() is None
        assert sorted(z.namelist()) == sorted(files), filename
        for name, path in files.items():
            assert z.read(name).decode('utf8').replace('\r\n','\n') == path.read_text(encoding='utf8'), name
        print('Verified',filename,z.namelist())

# The all-in-one delivery contains the two verified ZIPs and the unpacked companion.
bundle=out/'Cheese_1.6.8_Windows_Firefox.zip'
contents={name:(out/name).read_bytes() for name in ('Cheese_1.6.7_Firefox.zip','Cheese_Plus_1.6.8_Firefox.zip')}
with zipfile.ZipFile(out/'Cheese_Windows_Companion_1.6.8.zip') as companion:
    contents.update({name:companion.read(name) for name in companion.namelist()})
contents['START_HERE.txt']=(base/'START_HERE.txt').read_text(encoding='utf8').replace('\n','\r\n').encode('utf8')
if '--verify' not in sys.argv:
    with zipfile.ZipFile(bundle,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for name,data in contents.items():
            z.writestr(name,data)
with zipfile.ZipFile(bundle) as z:
    assert z.testzip() is None and sorted(z.namelist())==sorted(contents)
    for name,data in contents.items():
        assert z.read(name)==data,name
    print('Verified bundle',bundle.name)
