"""Measure the shipped 100 ms move policies. Only contact the local test fixture."""
from pathlib import Path
import collections,json,subprocess,sys
from sample import data_split,KEYS
shard=int(sys.argv[1])
sample=data_split()[0][shard::20]
positions=[row[3] for row in sample]
bench=Path('chessa/calibration/bench.js').read_text()
assert bench.count('JOB')==1
bench=bench.replace('JOB','request').replace('seed=31007','seed='+str(31007+113*shard))
groups=[['patricia'],['stockfish','maia'],['rodent','built-in'],['reckless','zahak']]
def plan(key):
    n={'maia':9,'built-in':1}.get(key,21)
    return dict(key=key,levels=list(range(1,n+1)),positions=positions)
tasks=[[plan(k) for k in group] for group in groups]
Path('test.js').write_text('async function measure(request)'+bench+'\nawait Promise.all('+json.dumps(tasks)+'.map(async lane=>{for(const t of lane)await measure(t)}));')
sys.argv=['probe.py','base.zip','test.js']
code=Path('qa3326/probes.py').read_text().replace('time.monotonic()-start<180','time.monotonic()-start<900').replace("print('Popup',item,flush=True)","print('Probe',item.get('key'),item.get('level'),str(item.get('error',''))[:260],flush=True)")
exec(compile(code,'probe','exec'))
raw={(x['key'],x['level']):x['moves'] for x in results if x['step']=='batch'}
assert len(raw)==115 and all(len(m)==len(sample) for m in raw.values())
# Integrate the nine Maia policies and the full-strength hybrid reference
# with the existing level sampler. The 100 ms worker is the full 19 network.
a=dict(full=raw['stockfish',21],compact=raw['stockfish',21],fens=positions,models=[raw['maia',i] for i in range(1,10)])
mix=json.loads(subprocess.run(['node','chessa/calibration/mix.js'],input=json.dumps(a),capture_output=True,check=True,text=True).stdout)
rows={'maia':mix['maia'],'human':mix['human-full']}
for k in ['stockfish','patricia','zahak','rodent','reckless']:
    rows[k]=[[{m:1} for m in raw[k,i]] for i in range(1,22)]
rows['built-in']=[[dict(collections.Counter(a[i])) for a in raw['built-in',1]] for i in range(21)]
sys.path.insert(0,'chessa/calibration')
from eval import analyse,loss,chess
out=[]
with chess.engine.SimpleEngine.popen_uci('/usr/games/stockfish') as engine:
    print('SCORER',engine.id)
    for i,(_,_,_,fen,top,cp) in enumerate(sample):
        b=chess.Board(fen)
        assert not b.is_check() and analyse(engine,b)==[top,cp]
        costs={m.uci():loss(engine,fen,m.uci(),top,cp) for m in b.legal_moves}
        weights={m.uci():1+int(b.piece_at(m.to_square) is not None)+int(m.promotion==chess.QUEEN) for m in b.legal_moves}
        def expected(w):
            return sum(costs[u]*p for u,p in w.items())/sum(w.values())
        out.append(dict(i=shard+i*20,legal=len(costs),alt=expected(weights),native={k:[expected(row[i]) for row in rows[k]] for k in KEYS}))
Path('boards-'+str(shard)+'.json').write_text(json.dumps(out))
print('VERIFIED',len(out),'boards',len(out)*168,'level decisions',sum(x['legal'] for x in out),'legal alternatives')
