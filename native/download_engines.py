"""Fetch only the five pinned upstream Windows releases. No EXE is executed here."""
from pathlib import Path
import hashlib
import tempfile
import zipfile
import urllib.request
import shutil
import sys
from cheese_players import ROOT, PROFILES, resolve

FILES = {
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
    if (folder / 'selected.txt').exists():
        print('Already installed:', resolve('cheese:' + key))
        return
    folder.mkdir(exist_ok=True, parents=True)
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
             and key in p.name.lower() and not any(x in p.name.lower() for x in ('arm64','avx512','install','setup','gui'))]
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
