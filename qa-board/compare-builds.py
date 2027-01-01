"""Verify complete add-on contents and identical fixed-depth results across editions."""
from pathlib import Path
import sys, subprocess, hashlib, zipfile, json, gzip
sys.path.insert(0,'webbuild')
from maia_policy import policy

def compare(edition):
    f=next(Path('.').glob('ChessA_*_full_'+edition+'.zip'))
    c=next(Path('.').glob('ChessA_*_compact_'+edition+'.zip'))
    assert c.stat().st_size<f.stat().st_size<139960000
    with zipfile.ZipFile(f) as full,zipfile.ZipFile(c) as compact:
        assert sorted(full.namelist())==sorted(compact.namelist())
        models=0
        for path in full.namelist():
            if path=='chessa-pack/NOTICES.txt':continue
            a,b=full.read(path),compact.read(path)
            if path.endswith('.pb.gz'):
                models+=1
                a,b=policy(gzip.decompress(a)),policy(gzip.decompress(b))
            assert a==b,(edition,path)
        assert models==9
        print('PARITY',edition,len(full.namelist()),'files, nine identical policies, all executable and engine data match',flush=True)
    return f,c
results=[]
for edition in ('Android','ChessCom','Universal'):
    pair=compare(edition)
    if edition=='Android':continue
    for z in pair:
        subprocess.run([sys.executable,'qa3326/probes.py',str(z),'qa-board/parity.js'],check=True)
        data=json.loads(z.with_suffix('.json').read_text())
        print('FIREFOX',z.name,data['stats'])
        results.append(data['answers'])
assert len(results)==4 and all(r==results[0] for r in results[1:])
print('PASS matched all Maia outputs, Reckless replies and Stockfish moves, scores and node counts')
