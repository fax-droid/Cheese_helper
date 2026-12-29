"""Recreate both unsigned add-ons and shared native package from source."""
import sys
import zipfile
from pathlib import Path
base = Path(__file__).resolve().parent
out = base / 'dist'
out.mkdir(exist_ok=True)
for source, filename in [('extension','Cheese_1.6.7_Firefox.zip'),('plus','Cheese_Plus_1.6.7.5_Firefox.zip'),('native','Cheese_Windows_Companion_1.6.7.zip')]:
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
