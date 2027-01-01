import json, random, collections, math
import chess, chess.engine
def analyse(engine,b):
    info=engine.analyse(b,chess.engine.Limit(nodes=6000),game=object())
    return [info['pv'][0].uci() if info.get('pv') else None,info['score'].relative.score(mate_score=10000)]
def loss(engine,fen,move,top,cp):
    if move==top:return 0
    b=chess.Board(fen)
    b.push_uci(move)
    v=analyse(engine,b)[1]
    return round(max(0,100/(1+math.exp(-cp/250))-100/(1+math.exp(v/250))),5)
if __name__=='__main__':
    rng=random.Random(3401)
    records=json.load(open('records.json'))
    rng.shuffle(records)
    out=[];seen=set();bands=collections.defaultdict(list)
    with chess.engine.SimpleEngine.popen_uci('/usr/games/stockfish') as engine:
        print(engine.id,flush=True)
        for group,rating,fen,move in records:
            key=' '.join(fen.split()[:4])
            if key in seen: continue
            seen.add(key)
            top,cp=analyse(engine,chess.Board(fen))
            if abs(cp)>200:continue
            val=loss(engine,fen,move,top,cp)
            out.append([group,rating,val,fen,top,cp])
            bands[rating//300].append(len(out)-1)
            if len(out)%500==0:print(len(out),'reference evaluations',flush=True)
    for k,v in sorted(bands.items()):print('BAND',k*300,len(v),len(set(out[i][0] for i in v)),round(sum(out[i][2] for i in v)/len(v),3))
    assert len(out)>=168
    # Draw a shared set independent of human move loss, without duplicate positions.
    idx=rng.sample(range(len(out)),168)
    print('FINAL',len(out),len(set(x[0] for x in out)),len(idx))
    json.dump(dict(data=out,idx=idx),open('positions.json','w'))
