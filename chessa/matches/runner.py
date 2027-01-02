"""Run the actual bundled players in an isolated Firefox test extension."""
import json,sys,hashlib,random,os
from pathlib import Path
root=Path('chessa/matches')
shard=sys.argv[1]
src=Path('positions.json')
if (root/'starts.json').exists():
    starts=json.loads((root/'starts.json').read_text())
else:
    assert hashlib.sha256(src.read_bytes()).hexdigest()=='5b9c8407b654f09e3b7d3e8aa6927c84c0cc16b98c3f3ca1252d73d5ab280737'
    data=json.loads(src.read_text())
    starts=[r[3] for r in data['data'] if abs(r[5])<=45 and int(r[3].split()[5])>=9]
    random.Random(73846).shuffle(starts)
    starts=starts[:64]
assert len(starts)==64
print('STARTS',json.dumps(starts),flush=True)
keys=['built-in','patricia','stockfish','maia','human','rodent','reckless','zahak']
scale=json.load(open('chessa/rapid-scale.json'))
native=json.load(open('chessa/rapid.json'))
def task(key,level,scaled=False):
    col=key+'-full' if key in ['stockfish','human','reckless'] else key
    initial=(scale if scaled else native)[col][level-1][0]
    if initial>=2550:initial=2750
    return dict(key=key,level=level,initial=max(1320,initial),pairs=8 if scaled else 16,scaled=scaled,offset=0)
if shard=='pilot':
    lanes=[[dict(task(k,12,True),pairs=1) for k in pair] for pair in zip(keys[:4],keys[4:])]
else:
    lanes=[[] for i in range(4)]
    for k,key in enumerate(keys):
        for level in range(1,22):
            if (level-1+7*k)%20!=int(shard):continue
            lanes[k%4].append(task(key,level))
            col=key+'-full' if key in ('human','stockfish','reckless') else key
            if scale[col][level-1][5]>0:lanes[k%4].append(task(key,level,True))
plan=dict(lanes=lanes,starts=starts,ms=100)
Path('test.js').write_text((root/'arena.js').read_text().replace('JOB',json.dumps(plan)))
out=Path('games-'+shard+'.jsonl')
def save(item):
    if item['step']=='pair':
        with out.open('a') as f:print(json.dumps(item,separators=(',',':')),file=f)
        print('PAIR',item['key'],item['level'],int(item['scaled']),item['index'],item['elo'],item['score'],[len(g['moves']) for g in item['games']],flush=True)
    else:print(item,flush=True)
sys.argv=['probe.py','base.zip','test.js']
code=Path('qa3326/probes.py').read_text().replace('time.monotonic()-start<180','time.monotonic()-start<3100').replace("print('Popup',item,flush=True)","save(item)")
exec(compile(code,'probe','exec'))
assert len(out.read_text().splitlines())==sum(b['pairs'] for a in lanes for b in a)
