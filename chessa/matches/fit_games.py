"""Independent game replay and Stockfish-equivalent estimates, offline only."""
from pathlib import Path
from collections import Counter, defaultdict
from statistics import mean, median
import csv, json, math, sys
import chess
from sample import column,KEYS
BASE=Path('chessa/matches')
STARTS=json.loads((BASE/'starts.json').read_text())
RATES=json.load(open('chessa/rapid-scale.json'))
OLD=json.load(open('chessa/rapid.json'))
LOW,HIGH=1320,3190
def rate(key,n):
    return RATES[column(key)][n-1][5]
def expected(r,e):
    return 1/(1+10**((e-r)/400))
def estimate(pairs,z=0):
    # One independent unit per two-color start. The standard error allows
    # either complete within-pair dependence or any smaller variance.
    earned=sum(s for e,s in pairs)
    def residual(r):
        p=[expected(r,e) for e,s in pairs]
        return sum(p)-earned-z*math.sqrt(sum(x*(1-x) for x in p))
    lo,hi=-3000.,7500.
    if not z and earned==0:return lo
    if not z and earned==len(pairs):return hi
    for _ in range(40):
        m=(lo+hi)/2
        if residual(m)<0:lo=m
        else:hi=m
    return (lo+hi)/2
def clip(r):
    return min(HIGH,max(LOW,r))
def display(r):
    if r<=LOW:return [LOW,-1]
    if r>=HIGH:return [HIGH,1]
    return [int(clip(round(r/25)*25)),0]
def levels(groups,ordered):
    blocks=[]
    for i,series in enumerate(groups):
        block=[1,series,estimate(series)]
        while ordered and blocks and blocks[-1][2]>block[2]:
            k,prior,_=blocks.pop()
            block[0]+=k
            block[1]=prior+block[1]
            block[2]=estimate(block[1])
        blocks.append(block)
    return [val for k,_,val in blocks for _ in range(k)]
def verify(row):
    k,n,scaled,i=[row[x] for x in ('key','level','scaled','index')]
    assert (k in KEYS and 1<=n<=21 or k=='control' and LOW<=n<=HIGH) and type(scaled)==bool
    assert row['rate']==(rate(k,n) if scaled else 0)
    assert 0<=i<(12 if scaled else 24) and row['start']==STARTS[i]
    assert LOW<=row['elo']<=HIGH and len(row['games'])==2
    assert {g['color'] for g in row['games']}=={'w','b'}
    points=[]
    for g in row['games']:
        b=chess.Board(row['start'])
        assert b.is_valid()
        scores=g['scores']
        counted=0
        def ended():
            return b.is_checkmate() or b.is_stalemate() or b.is_insufficient_material() or b.halfmove_clock>=100 or b.is_repetition(3)
        seen=Counter()
        for ply,u in enumerate(g['moves']):
            if ply>=16 and ply%8==0:counted+=1
            state=(b.pawns,b.knights,b.bishops,b.rooks,b.queens,b.kings,b.occupied_co[chess.WHITE],b.turn,b.castling_rights,b.ep_square if b.has_legal_en_passant() else None)
            seen[state]+=1
            assert seen[state]<3 and b.halfmove_clock<100 and not b.is_insufficient_material()
            assert u!='0000'
            b.push_uci(u)
        length=len(g['moves'])
        assert 0<length<=400
        reason=g['reason']
        if reason in ('mate','draw'):
            assert ended() and (reason=='mate')==b.is_checkmate()
            white=int(not b.turn) if reason=='mate' else .5
        else:
            assert not ended() and length>=16 and length%8==0
            counted+=1
            assert len(scores)>=3
            latest=scores[-3:]
            if min(latest)>=1000 or max(latest)<=-1000:
                assert reason=='decisive'
                white=int(latest[-1]>0)
            else:
                assert reason=='cap' and length==400
                white=.5
        assert counted==len(scores)
        p=white if g['color']=='w' else 1-white
        assert p==g['points']
        points.append(p)
    assert mean(points)==row['score']
def controls():
    anchors=[1320,1550,1800,2050,2300,2600,2900,3190]
    by=defaultdict(list)
    for f in Path('control').glob('control-*.jsonl'):
        for line in f.read_text().splitlines():
            row=json.loads(line)
            verify(row)
            assert row['key']=='control' and row['elo']==anchors[row['index']%8]
            by[row['level']].append(row)
    assert sorted(by)==anchors
    controls=[]
    for n in anchors:
        assert sorted(r['index'] for r in by[n])==list(range(24))
        pairs=[(r['elo'],r['score']) for r in by[n]]
        vals=[round(clip(estimate(pairs,z))) for z in [0,-1.644854,1.644854]]
        controls.append([n,sum(p for _,p in pairs)*2,*vals])
    return controls
def main():
    outcomes={}
    reasons=Counter()
    plies=0
    caps=0
    rows=list(sorted(Path('games').glob('games-*.jsonl')))
    print('INPUTS',len(rows),flush=True)
    for f in rows:
        for line in f.read_text().splitlines():
            row=json.loads(line)
            try:verify(row)
            except Exception:
                print('Replay mismatch',f,row['key'],row['level'],row['scaled'],row['index'])
                raise
            cell=(row['key'],row['scaled'],row['level'])
            start=row['index']
            bucket=outcomes.setdefault(cell,{})
            assert start not in bucket,(cell,start)
            bucket[start]=row
            for g in row['games']:
                reasons[g['reason']]+=1
                plies+=len(g['moves'])
                caps+=int(g['reason']=='cap' and abs(g['scores'][-1])>=300)
        print('REPLAYED',f,plies,flush=True)
    required={(k,s,n) for k in KEYS for n in range(1,22) for s in [False,True] if not s or rate(k,n)>0}
    assert outcomes.keys()==required,(required-outcomes.keys(),outcomes.keys()-required)
    assert sum(reasons.values())==11304
    obs={}
    records={}
    with open('paired-scores.csv','w',newline='') as fh:
        writer=csv.writer(fh)
        writer.writerow(['engine','rapid_scale','level','start','opponent_elo','white_score','black_score','white_end','black_end'])
        for cell,byindex in sorted(outcomes.items()):
            k,s,n=cell
            assert sorted(byindex)==list(range(12 if s else 24))
            series=obs[cell]=[]
            tally=Counter()
            for i,r in sorted(byindex.items()):
                series.append((r['elo'],r['score']))
                a,b=sorted(r['games'],key=lambda g:g['color'],reverse=True)
                writer.writerow([k,int(s),n,i,r['elo'],a['points'],b['points'],a['reason'],b['reason']])
                tally.update([a['points'],b['points']])
            records[cell]=[tally[1],tally[.5],tally[0]]
    # Select a shape constraint using later pairs as a forward holdout.
    # No Rapid-adjusted measurement overwrites a native endpoint.
    loss=defaultdict(list)
    for k in KEYS:
        for scaled in [False,True]:
            available=sorted(n for key,s,n in obs if k==key and s==scaled)
            if not available:continue
            groups=[obs[k,scaled,n] for n in available]
            cut=8 if scaled else 16
            tr=[x[:cut] for x in groups]
            models={'raw':levels(tr,False),'ordered':levels(tr,True),'previous':[(RATES if scaled else OLD)[column(k)][n-1][0] for n in available]}
            for method,vals in models.items():
                for v,g in zip(vals,groups):
                    loss[method].extend((expected(clip(v),e)-p)**2 for e,p in g[cut:])
    validation={k:round(mean(v),7) for k,v in loss.items()}
    ordered=validation['ordered']<validation['raw']
    print('HELDOUT',len(loss['raw']),validation,'ordered',ordered,flush=True)
    result={}
    for k in KEYS:
        table=result[k]=[[],[]]
        for s in [False,True]:
            ids=sorted(n for key,mode,n in obs if k==key and s==mode)
            fitted=dict(zip(ids,levels([obs[k,s,n] for n in ids],ordered)))
            for n in range(1,22):
                if s and not rate(k,n):
                    table[1].append(table[0][n-1])
                    continue
                sample=obs[k,s,n]
                val=fitted[n]
                raw=estimate(sample)
                lower,upper=[estimate(sample,d) for d in (-1.644854,1.644854)]
                lower=int(clip(math.floor(min(lower,val)/25)*25))
                upper=int(clip(math.ceil(max(upper,val)/25)*25))
                item=display(val)+[lower,upper]+records[k,s,n]+display(raw)
                assert item[2]<=item[0]<=item[3]
                table[int(s)].append(item)
        print('MATCHDATA',k,json.dumps(table,separators=(',',':')))
    reference=controls()
    print('CONTROL_RECOVERY',reference)
    summary=dict(controls=reference,plies=plies,profiles=len(required),games=sum(reasons.values()),reasons=dict(reasons),capsWithAdvantage=caps,validation=validation,holdout=len(loss['raw']),ordered=ordered)
    print('MATCHINFO',json.dumps(summary))
    Path('matches.json').write_text(json.dumps(result,indent=1))
    Path('match-info.json').write_text(json.dumps(summary,indent=1))
if __name__=='__main__':main()
