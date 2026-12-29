"""Bundle the exact engine source archives and transformations for the offline release."""
from pathlib import Path
import os, subprocess, zipfile, tarfile, hashlib
inputs={
    'stockfish.js':('nmrugg/stockfish.js','6ab3d63f7fe06d609b113f1caff2eac039542843'),
    'reckless':('codedeliveryservice/Reckless','0e92358f5acd66e5ac77b1bf558202e47c515435'),
    'maia':('CSSLab/maia-chess','749204cf5979ce7f8b0412e804a4ee7c83c49ff8'),
    'rodent':('nescitus/Rodent-V','b53ffaf670590932957cb63b7b6d871f6f33b7d8'),
    'patricia':('Adam-Kulju/Patricia','fff43612c6dcb824fc805cdd08c3db4c328a3627'),
    'zahak':('amanjpro/zahak','72ff8066e2d8348d8d3847fab62c4a6b8344240d')
}
root=Path('work/sources')
root.mkdir(exist_ok=True,parents=True)
def fetch(name,url):
    file=root/name
    subprocess.run(['curl','-fsSL','--retry','4',url,'-o',str(file)],check=True)
    print(name,file.stat().st_size)
    return file
output=Path('dist/Cheese_Plus_1.7.1_Sources.zip')
with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=4) as archive:
    for folder in ('webbuild','plus'):
        for f in Path(folder).glob('*'):
            if f.is_file():archive.write(f)
    for name in ['.github/workflows/embedded.yml','native/download_engines.py','native/requirements.txt']:
        archive.write(name)
    for name,(repo,rev) in inputs.items():
        file=fetch(name+'.tar.gz',f'https://codeload.github.com/{repo}/tar.gz/{rev}')
        with tarfile.open(file) as t:
            assert len(t.getmembers())>3
        archive.write(file,'upstream/'+file.name,compress_type=zipfile.ZIP_STORED)
    net=fetch('v54-5478683c.nnue','https://github.com/codedeliveryservice/RecklessNetworks/releases/download/networks/v54-5478683c.nnue')
    assert hashlib.sha256(net.read_bytes()).hexdigest()=='5478683cb1bababde29ae8f29468a99846726548fc6a0ed54cac40ab6d38efbf'
    archive.write(net,'upstream/'+net.name)
    js=fetch('chess.js-1.4.0.tgz','https://registry.npmjs.org/chess.js/-/chess.js-1.4.0.tgz')
    archive.write(js,'upstream/'+js.name)
    archive.writestr('BUILD.txt',"""Cheese Plus 1.7.1
The release includes original source archives and the modifications in webbuild.
Run from the root using the toolchains in .github/workflows/embedded.yml.
Use Python 3.12, Git, curl, Node.js, npm, clang, wasm-ld, Emscripten,
g++ 13, Go 1.25 and stable Rust with target wasm32-unknown-unknown.

python3 webbuild/assets.py
python3 webbuild/reckless.py
python3 webbuild/patricia.py
python3 webbuild/go.py
python3 webbuild/maia.py
python3 webbuild/bundle.py
python3 webbuild/firefox_test.py

Build scripts fetch the pinned originals and apply the worker adaptations.
The engine code and models run locally after packaging.
Stockfish 19 single-thread uses the unmodified stockfish.js v19.0.2 WASM release.
The packaging step splits out and losslessly compresses data matrices. The loader verifies the reconstructed SHA-256 before compilation.
For a source rebuild see its included build.js and README. The corresponding
Stockfish model is https://github.com/official-stockfish/networks/raw/master/nn-1a298aa575a0.nnue
See webbuild/NOTICES.txt and each upstream project's license.
Release revision """+os.environ.get('GITHUB_SHA','local')+'\n')
with zipfile.ZipFile(output) as z:assert z.testzip() is None
print('Verified source ZIP',output.stat().st_size)
