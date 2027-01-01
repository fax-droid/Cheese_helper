from pathlib import Path
import collections, json, statistics, subprocess, hashlib, random
import numpy as np
from eval import analyse,loss,chess
data=json.load(open('positions.json'))
sample=[data['data'][i] for i in data['idx']]
print('ANON_DIGEST',hashlib.sha256(Path('positions.json').read_bytes()).hexdigest())
print('SAMPLE',len(sample),sum(r[3].split()[1]=='w' for r in sample),len(data['data']),len(set(r[0] for r in data['data'])))
raw={}
for file in sorted(Path('out').glob('*.json')):
    for batch in json.load(open(file)):
        k=batch['key']
        if k in ('stockfish','reckless'):k+='-'+file.stem.split('_')[1]
        assert len(batch['moves'])==len(sample)
        assert (k,batch['level']) not in raw
        raw[k,batch['level']]=batch['moves']
assert len(raw)==157,len(raw)
# Construct all 21 levels from the actual engine results.
def mix():
    a={e:raw['stockfish-'+e,21] for e in ('compact','full')}
    a.update(fens=[row[3] for row in sample],models=[raw['maia',i] for i in range(1,10)])
    return json.loads(subprocess.run(['node','chessa/calibration/mix.js'],input=json.dumps(a),capture_output=True,check=True,text=True).stdout)
rows=mix()
for k in ('patricia','stockfish-full','stockfish-compact','rodent','zahak','reckless-full','reckless-compact'):
    rows[k]=[[{m:1} for m in raw[k,i]] for i in range(1,22)]
rows['built-in']=[[dict(collections.Counter(a[i])) for a in raw['built-in',1]] for i in range(21)]
assert len(rows)==11
assert all(len(grid)==21 and all(len(line)==len(sample) for line in grid) for grid in rows.values())
def evaluate():
    scores={}
    with chess.engine.SimpleEngine.popen_uci('/usr/games/stockfish') as engine:
        print(engine.id)
        for i,(_,_,_,fen,top,cp) in enumerate(sample):
            legal=set(m.uci() for m in chess.Board(fen).legal_moves)
            all_moves=set(m for levels in rows.values() for pos in levels for m in pos[i])
            assert all_moves<=legal,(i,all_moves-legal)
            assert analyse(engine,chess.Board(fen))==[top,cp]
            for m in sorted(all_moves):scores[i,m]=loss(engine,fen,m,top,cp)
    print('UNIQUE_EVALUATED',len(scores))
    def weighted(i,items):return sum(scores[i,m]*p for m,p in items.items())/sum(items.values())
    return {k:[[weighted(i,items) for i,items in enumerate(line)] for line in grid] for k,grid in rows.items()}
metrics=evaluate()
json.dump(metrics,open('metrics.json','w'))
