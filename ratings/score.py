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
    return json.loads(subprocess.run(['node','ratings/mix.js'],input=json.dumps(a),capture_output=True,check=True,text=True).stdout)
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
# Aggregate by 300-point Rapid bins. Skip thin tails and enforce monotonicity on the
# reference. In the fit, treat human players as clusters and resample test boards.
def pava(values,weights):
    blocks=[]
    for j,(v,w) in enumerate(zip(values,weights)):
        blocks.append([j,j,v*w,w])
        while len(blocks)>1 and blocks[-1][2]/blocks[-1][3]>=blocks[-2][2]/blocks[-2][3]:
            _,b,n,d=blocks.pop()
            blocks[-1][1]=b;blocks[-1][2]+=n;blocks[-1][3]+=d
    return [v/w for a,b,v,w in blocks for _ in range(a,b+1)]
test=set(data['idx'])
ref=[r[:3] for i,r in enumerate(data['data']) if i not in test]
groups=collections.defaultdict(list)
for gid,rating,v in ref:groups[rating//300].append((gid,rating,v))
keys=[k for k,g in sorted(groups.items()) if len(g)>=75 and len(set(t[0] for t in g))>=12]
assert len(keys)>=3,keys
bands=[]
for k in keys:
    g=groups[k]
    bands.append([300*k,len(g),len(set(t[0] for t in g)),round(statistics.mean(t[1] for t in g)),round(statistics.mean(t[2] for t in g),4)])
print('BANDS',json.dumps(bands))
def fit_curve(bands):
    ratings=[b[3] for b in bands]
    y=pava([b[4] for b in bands],[b[1] for b in bands])
    xs=sorted(set(y))
    ys=[statistics.mean(r for r,l in zip(ratings,y) if l==x) for x in xs]
    return xs,ys
xs,ys=fit_curve(bands)
print('CURVE',xs,ys)
assert len(xs)>=2
# Leave-one-band summary and cluster-aware sampling spread.
rng=np.random.default_rng(3401)
n=max(t[0] for t in ref)+1
A=[]
for k in keys:
    a=np.zeros((n,3))
    for gid,r,v in groups[k]:a[gid]+=[1,r,v]
    A.append(a)
A=np.stack(A)
boot=[]
for z in range(300):
    sub=A[:,rng.integers(0,n,n),:].sum(axis=1)
    if np.min(sub[:,0])==0:continue
    bx,by=fit_curve([[0,w,0,r/w,v/w] for w,r,v in sub])
    if len(bx)>=2:boot.append((bx,by,rng.integers(0,len(sample),len(sample))))
def fmt_rating(a):return int(25*round(a/25))
for key,Z in metrics.items():
    score=np.array(Z)
    means=score.mean(axis=1)
    fitted=pava(means,[1]*21)
    # Differences in search strength can be too small to resolve. Adjacent
    # levels share a fit when measured in the wrong order. Never extrapolate.
    bvals=np.array([np.interp(pava(score[:,s].mean(axis=1),[1]*21),bx,by) for bx,by,s in boot])
    cal=[]
    for j,v in enumerate(fitted):
        val=fmt_rating(np.interp(v,xs,ys))
        edge=1 if v<xs[0] else -1 if v>xs[-1] else 0
        lo,hi=np.percentile(bvals[:,j],[5,95])
        cal.append([val,edge,min(val,fmt_rating(lo)),max(val,fmt_rating(hi)),round(float(means[j]),3)])
    print('CALDATA '+key+' '+json.dumps(cal,separators=(',',':')))
