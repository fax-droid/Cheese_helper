"""Update the human comparison without retuning the existing move policies."""
import json, random, statistics, collections
import numpy as np
from pathlib import Path
from sample import data_split,KEYS,column
sample,ref=data_split()
rows=sorted([row for f in Path('boards').glob('boards-*.json') for row in json.loads(f.read_text())],key=lambda r:r['i'])
assert [r['i'] for r in rows]==list(range(len(sample)))
print('VERIFIED',len(rows),'boards',sum(r['legal'] for r in rows),'scored legal moves',len(ref),'reference moves')
legacy=json.load(open('metrics.json'))
rates=json.load(open('chessa/rapid-scale.json'))
native={k:np.asarray([r['native'][k] for r in rows]).T for k in KEYS}
assert all(a.shape==(21,1008) and np.isfinite(a).all() for a in native.values())
alt=np.array([r['alt'] for r in rows])
assert np.isfinite(alt).all()
def pava(values,weights):
    blocks=[]
    for j,(v,w) in enumerate(zip(values,weights)):
        blocks.append([j,j,v*w,w])
        while len(blocks)>1 and blocks[-1][2]/blocks[-1][3]>=blocks[-2][2]/blocks[-2][3]:
            _,b,n,d=blocks.pop()
            blocks[-1][1]=b;blocks[-1][2]+=n;blocks[-1][3]+=d
    return [v/w for a,b,v,w in blocks for _ in range(a,b+1)]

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
cv={}
for name,h in [('bins',errors),('individuals',individual)]:
    if h:cv[name]=[len(h),round(float(np.mean(h))),round(float(np.median(h)))]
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
for z in range(1000):
    sub=A[:,rng.integers(0,n,n),:].sum(axis=1)
    if np.min(sub[:,0])==0:continue
    bx,by=fit_curve([[0,w,0,r/w,v/w] for w,r,v in sub])
    if len(bx)>=2:boot.append((bx,by,rng.integers(0,len(sample),len(sample))))
def fmt_rating(a):return int(25*round(a/25))

assert len(boot)>=950
def table(score):
    means=score.mean(axis=1)
    fitted=pava(means,[1]*21)
    bvals=np.array([np.interp(pava(score[:,s].mean(axis=1),[1]*21),bx,by) for bx,by,s in boot])
    cal=[]
    for j,v in enumerate(fitted):
        val=fmt_rating(np.interp(v,xs,ys))
        edge=1 if v<xs[0] else -1 if v>xs[-1] else 0
        lo,hi=np.percentile(bvals[:,j],[5,95])
        cal.append([val,edge,min(val,fmt_rating(lo)),max(val,fmt_rating(hi)),round(float(means[j]),3)])
    return cal
result={}
old_err=[]
new_err=[]
for key,score in native.items():
    old=np.array(legacy[column(key)])
    assert old.shape==(21,168)
    old_err.extend(np.std(old,axis=1,ddof=1)/np.sqrt(old.shape[1]))
    new_err.extend(np.std(score,axis=1,ddof=1)/np.sqrt(score.shape[1]))
    prob=np.array([row[5] for row in rates[column(key)]])[:,None]
    assert prob[-1,0]==0
    adjusted=score*(1-prob)+alt[None,:]*prob
    base=table(score)
    # No perturbation means the player's actual distribution is identical.
    varied=table(adjusted)
    for i,p in enumerate(prob[:,0]):
        if not p:varied[i]=base[i][:]
        varied[i].append(float(p))
    result[key]=[base,varied]
    print('RAPIDDATA',key,json.dumps(result[key],separators=(',',':')))
info=dict(boards=len(rows),reference=len(ref),groups=len(set(r[0] for r in ref)),bands=bands,replicates=len(boot),
          legal=sum(r['legal'] for r in rows),validation=cv,white=sum(r[3].split()[1]=='w' for r in sample),
          oldSE=round(float(np.median(old_err)),4),newSE=round(float(np.median(new_err)),4),
          improved=int(np.sum(np.array(new_err)<np.array(old_err))))
print('RAPIDINFO',json.dumps(info))
Path('move-quality.json').write_text(json.dumps(result,indent=1))
Path('move-info.json').write_text(json.dumps(info,indent=1))
