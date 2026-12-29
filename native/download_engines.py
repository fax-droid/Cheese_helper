"""Fetch only the six pinned upstream Windows releases. No EXE is executed here."""
from pathlib import Path
import hashlib
import tempfile
import zipfile
import urllib.request
import shutil
import sys
from cheese_players import ROOT, PROFILES, resolve

# CSSLab models pinned to the original compressed files, independent of GitHub release metadata.
MAIA_SOURCE = "https://raw.githubusercontent.com/CSSLab/maia-chess/749204cf5979ce7f8b0412e804a4ee7c83c49ff8/maia_weights/"
MAIA_MODELS = {
    "maia-1100.pb.gz": [
        1313193,
        "e1cf1cd0c96b8a4fa6a275f4b9fd54ed1ffebf9fe44641b9fceded310e9619c4"
    ],
    "maia-1200.pb.gz": [
        1249692,
        "ead4ba953f233ae732999ebc1e2b675378148527ebcfad2f0acbc5e4c224d98e"
    ],
    "maia-1300.pb.gz": [
        1244431,
        "36195f87bf4761834baa0bf87472b18509a7261a9d7d6f1a8443261369a733f2"
    ],
    "maia-1400.pb.gz": [
        1328977,
        "d5353ea6766356dad2d28920c6692f37a5f30963767f1a3105d33b4d0af011e8"
    ],
    "maia-1500.pb.gz": [
        1258199,
        "35ab6f20421d59e1df3b17c5a5016947af4c6761368ef84044a9a9c7619a9a00"
    ],
    "maia-1600.pb.gz": [
        1313870,
        "d2c9e5948581acf4b9fc0b1e720c5dc0fe64ce80cfc4a239d3f8a42e1176c876"
    ],
    "maia-1700.pb.gz": [
        1313415,
        "d277eacd792d340a30abb464dc65127254e65cac57abca17facc469889b96478"
    ],
    "maia-1800.pb.gz": [
        1289431,
        "0031ad7c4256b1fd09fbebd28418d644d68b26cd2a45df4967ccf5c7ec9c4965"
    ],
    "maia-1900.pb.gz": [
        1262607,
        "e2f565f42d7cd9f122557e6dc4eb84e5bbaedceda1d404dc485d3611c7c97a12"
    ]
}

def fetch_maia_models(folder):
    models = folder / 'models'
    models.mkdir(exist_ok=True, parents=True)
    for name, (size, sha256) in MAIA_MODELS.items():
        dest = models / name
        def matches(data):
            if len(data) != size:
                return False
            return hashlib.sha256(data).hexdigest() == sha256
        if dest.is_file() and dest.stat().st_size == size and matches(dest.read_bytes()):
            continue
        url = MAIA_SOURCE + name
        print('Getting', name, flush=True)
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read(size + 1)
        if not matches(data):
            raise ValueError('Model does not match the pinned CSSLab source: ' + name)
        with tempfile.TemporaryDirectory(dir=models) as tmp:
            candidate = Path(tmp) / name
            candidate.write_bytes(data)
            candidate.replace(dest)
        print(name, 'verified', hashlib.sha256(data).hexdigest(), flush=True)

FILES = {
    "maia": ["https://github.com/LeelaChessZero/lc0/releases/download/v0.32.1/lc0-v0.32.1-windows-cpu-dnnl.zip",24001097,"sha256:b9cfcfbd3dabffbfd452f6e8e087c22273721bef48eba19640b6d92006c142f5"],
    "rodent": [
        "https://github.com/nescitus/Rodent-V/releases/download/Rodent_v_1.2/release-1-2.zip",
        48241374,
        "sha256:81c46c45d3f26393b375f6be03d60f4207bb79f4f924156e53fee6ac75a7be6d"
    ],
    "reckless": [
        "https://github.com/codedeliveryservice/Reckless/releases/download/v0.9.0/reckless-windows-avx2.exe",
        64664576,
        "sha256:b74ead5648cfa7a7a9f51d04566cf00f56dcf90dacd1252990906223bf1891b8"
    ],
    "stockfish": [
        "https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip",
        81431614,
        "sha256:3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7"
    ],
    "patricia": [
        "https://github.com/Adam-Kulju/Patricia/releases/download/5/patricia_v3.exe",
        4162560,
        "sha256:d2d72fdee011781a9af3efe7bf5c0f71512257e7d4c93d85d391c1afcc2cf32c"
    ],
    "zahak": [
        "https://github.com/amanjpro/zahak/releases/download/10.0/zahak-windows-amd64-10.0-avx.exe",
        7814381,
        # Observed on three independent downloads of this publisher's release.
        "sha256:c5a4b3513850573a622616d2adbef654672cd6fed062602b9f49ada4b4bc00d5"
    ]
}

def fetch(key):
    url, size, digest = FILES[key]
    folder = ROOT / key
    folder.mkdir(exist_ok=True, parents=True)
    if key == 'maia':
        fetch_maia_models(folder)
    if (folder / 'selected.txt').exists():
        try:
            print('Already installed:', resolve('cheese:' + key))
            return
        except FileNotFoundError:
            pass
    label = PROFILES[key][0]
    print('Getting', label, url, flush=True)
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        dest = Path(temp) / url.split('/')[-1]
        h = hashlib.sha256()
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent':'Cheese-Windows-Setup'}), timeout=90) as r, dest.open('xb') as f:
            if not r.url.startswith('https://'):
                raise ValueError('Unexpected redirect')
            while chunk := r.read(1024 * 256):
                if f.tell() + len(chunk) > size:
                    raise ValueError('Unexpected download size')
                f.write(chunk)
                h.update(chunk)
        if dest.stat().st_size != size or (digest and 'sha256:' + h.hexdigest() != digest):
            raise ValueError('Release file differs from the pinned version')
        if not digest:
            print('Publisher did not list a digest. Download SHA-256:', h.hexdigest())
        if dest.suffix == '.zip':
            with zipfile.ZipFile(dest) as z:
                if sum(t.file_size for t in z.infolist()) > 600 * 1024**2:
                    raise ValueError('Unexpected archive size')
                for t in z.infolist():
                    if not (folder / t.filename).resolve().is_relative_to(folder.resolve()):
                        raise ValueError('Unsafe archive entry')
                z.extractall(folder)
        else:
            shutil.copyfile(dest, folder / dest.name)
    files = [p for p in folder.rglob('*') if p.suffix.lower() == '.exe'
             and (p.name.lower() == 'lc0.exe' if key == 'maia' else key in p.name.lower())
             and not any(x in p.name.lower() for x in ('arm64','avx512','install','setup','gui'))]
    if not files:
        raise FileNotFoundError('No matching Windows executable in ' + str(folder))
    files.sort(key=lambda p: ('avx2' not in p.name.lower(), len(p.name)))
    exe = files[0]
    if key == 'rodent':
        for name in ('personalities','nets','books'):
            if not (exe.parent / name).exists():
                maybe = next((p for p in folder.rglob(name) if p.is_dir()), None)
                if maybe:
                    shutil.copytree(maybe, exe.parent / name)
    (folder / 'selected.txt').write_text(str(exe.relative_to(folder)), encoding='utf-8')
    print('Ready:', exe)

if __name__ == '__main__':
    failed = []
    for key in sys.argv[1:] or FILES:
        try:
            fetch(key)
        except Exception as exc:
            print('Failed:', key, str(exc))
            failed.append(key)
    if failed:
        print('Retry to resume. Missing engines:', ', '.join(failed))
        raise SystemExit(1)
