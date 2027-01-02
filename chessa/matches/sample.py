"""Verify the frozen sample and separate test boards from the old scaling fit."""
import hashlib, json, random
from pathlib import Path
KEYS=['built-in','patricia','stockfish','maia','human','rodent','reckless','zahak']
def column(key):
    return key+'-full' if key in ['stockfish','human','reckless'] else key
def data_split():
    src=Path('positions.json')
    assert hashlib.sha256(src.read_bytes()).hexdigest()=='5b9c8407b654f09e3b7d3e8aa6927c84c0cc16b98c3f3ca1252d73d5ab280737'
    data=json.loads(src.read_text())
    old=set(data['idx'])
    exclude=set(json.load(open('chessa/matches/starts.json')))
    pool=[i for i,r in enumerate(data['data']) if i not in old and r[3] not in exclude]
    rng=random.Random(826101)
    rng.shuffle(pool)
    # Reserve enough examples to support the original sparsest human band.
    test=[]
    for i in pool:
        if data['data'][i][1]<300 and sum(data['data'][j][1]<300 for j in test)>=8:continue
        test.append(i)
        if len(test)==1008:break
    assert len(set(test))==1008 and not old.intersection(test)
    held=old.union(test)
    return [data['data'][i] for i in test],[r[:3] for i,r in enumerate(data['data']) if i not in held]
