"""Recreate both unsigned add-ons and shared native package from source."""
import zipfile
from pathlib import Path
base = Path(__file__).resolve().parent
out = base / 'dist'
out.mkdir(exist_ok=True)
for source, filename in [('extension','Cheese_1.6.7_Firefox.zip'),('plus','Cheese_Plus_1.6.7.5_Firefox.zip'),('native','Cheese_Windows_Companion_1.6.7.zip')]:
    with zipfile.ZipFile(out/filename,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for path in sorted((base/source).iterdir()):
            if path.is_file() and (path.suffix in {'.py','.cmd'} or path.name=='requirements.txt' if source=='native' else path.suffix in {'.js','.css','.html','.json'}):
                z.write(path,path.name)
    with zipfile.ZipFile(out/filename) as z:
        assert z.testzip() is None
        print(filename,z.namelist())
