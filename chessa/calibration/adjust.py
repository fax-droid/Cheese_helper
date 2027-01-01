import json, random, statistics, collections, hashlib
import numpy as np
from pathlib import Path
data=json.load(open('positions.json'))
sample=[data['data'][i] for i in data['idx']]
metrics=json.load(open('metrics.json'))
for file in ('positions.json','metrics.json'):
    print('ANON_DIGEST',file,hashlib.sha256(Path(file).read_bytes()).hexdigest())
print('SAMPLE',len(sample),sum(r[3].split()[1]=='w' for r in sample),len(data['data']),len(set(r[0] for r in data['data'])))
assert len(sample)==168 and len(metrics)==11 and all(np.shape(z)==(21,168) for z in metrics.values())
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
keys=[k for k,g in sorted(groups.items()) if len(g)>=50 and len(set(t[0] for t in g))>=20]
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
# Five-fold out-of-player validation of the mean loss -> mean Rapid transform.
# References use disjoint players but may include different plies of the same games.
errors=[];individual=[]
order=sorted(set(t[0] for t in ref))
random.Random(3491).shuffle(order)
for fold in range(5):
    excluded=set(order[fold::5])
    fit=[];hold=[];players=collections.defaultdict(list)
    for k in keys:
        tg=[t for t in groups[k] if t[0] not in excluded]
        vg=[t for t in groups[k] if t[0] in excluded]
        if len(tg)<20:continue
        fit.append([k,len(tg),0,statistics.mean(t[1] for t in tg),statistics.mean(t[2] for t in tg)])
        if len(vg)>=10:hold.append([statistics.mean(t[1] for t in vg),statistics.mean(t[2] for t in vg)])
        for p,r,v in vg:players[p].append((r,v))
    bx,by=fit_curve(fit)
    for r,v in hold:errors.append(abs(r-np.interp(v,bx,by)))
    for arr in players.values():
        if len(arr)>=12:
            r,v=np.mean(arr,axis=0)
            individual.append(abs(r-np.interp(v,bx,by)))
for name,h in [('bins',errors),('individuals',individual)]:
    if h:print('VALIDATE',name,len(h),round(float(np.mean(h))),round(float(np.median(h))))
# Cluster-aware sampling spread.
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
alt=np.array(json.load(open('choices.json')))
assert alt.shape==(168,) and np.all(np.isfinite(alt))
randomized=np.arange(len(sample))
np.random.default_rng(3492).shuffle(randomized)
folds=np.array_split(randomized,5)
for key,Z in metrics.items():
    score=np.array(Z)
    # Tune weakening probabilities independently of the held-out decisions.
    # Preserve native level if already weaker. Level 21 always stays native.
    target=np.interp(np.linspace(400,2400,21),ys[::-1],xs[::-1])
    def fit(mask):
        native=score[:,mask].mean(axis=1)
        gap=alt[mask].mean()-native
        prob=np.clip((target-native)/np.maximum(.00001,gap),0,1)
        prob[gap<=0]=0
        prob[-1]=0
        return np.round(prob,4)
    prob=fit(np.arange(len(sample)))
    adjusted=np.zeros_like(score)
    for hold in folds:
        train=np.setdiff1d(randomized,hold)
        p=fit(train)[:,None]
        adjusted[:,hold]=score[:,hold]*(1-p)+alt[hold]*p
    assert np.allclose(adjusted[-1],score[-1])
    score=adjusted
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
        cal.append([val,edge,min(val,fmt_rating(lo)),max(val,fmt_rating(hi)),round(float(means[j]),3),float(prob[j])])
    print('CALDATA '+key+' '+json.dumps(cal,separators=(',',':')))
