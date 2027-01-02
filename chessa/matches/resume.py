"""Continue all games stopped by the first time horizon, without re-pairing."""
from pathlib import Path
import collections,json,sys,threading
root=Path('chessa/matches')
shard=int(sys.argv[1])
groups=collections.defaultdict(list)
for folder in ['games','control']:
    for path in sorted((Path('first')/folder).glob('*.jsonl')):
        for line in path.read_text().splitlines():
            item=json.loads(line)
            for g in item['games']:
                if g['reason']!='cap':continue
                assert len(g['moves'])==160 and len(g['scores'])==19
                key=item['key'],item['level'],item['scaled']
                groups[key].append(dict(index=item['index'],elo=item['elo'],color=g['color'],moves=g['moves'],scores=g['scores']))
assert sum(len(v) for k,v in groups.items() if k[0]!='control')==1560
# Keep workers warm within one profile but spread slow endgames across machines.
tasks=[]
for (key,level,scaled),games in sorted(groups.items()):
    games.sort(key=lambda g:(g['index'],g['color']))
    for i in range(0,len(games),10):
        tasks.append(dict(key=key,level=level,scaled=scaled,offset=i,games=games[i:i+10]))
queues=[[] for _ in range(80)]
cost=[0]*80
for batch in sorted(tasks,key=lambda x:-len(x['games'])):
    slot=min(range(80),key=cost.__getitem__)
    queues[slot].append(batch)
    cost[slot]+=len(batch['games'])
lanes=queues[shard::20]
plan=dict(lanes=lanes,ms=100,starts=json.loads((root/'starts.json').read_text()))
# Reuse the exact same candidate and opponent paths as the first stage.
js=(root/'arena.js').read_text()
def swap(old,new):
    global js
    assert js.count(old)==1,old
    js=js.replace(old,new)
swap('const s=new ChessASearch()', "const reference=key==='control'?await makeAnchor():null;const s=new ChessASearch()")
swap('++id;',"""++id;
     if(reference)return (await uci(reference,'position fen '+fen,'go movetime '+ms)).move;""")
swap("await choose(first,[first]);","""if(reference)await reference.exchange(['setoption name UCI_LimitStrength value true','setoption name UCI_Elo value '+level,'isready'],ready);
     await choose(first,[first]);""")
a=js.index('     let target=initial;')
b=js.index('       const finish=')
js=js[:a]+"""
     for(const g of batch.games){
       const {index,elo,color,moves,scores}=g;
       const start=starts[index],board=new ChessAPosition(start),history=[start];
       for(const m of moves){board.move(m);history.push(board.fen());}
       if(board.isGameOver()||moves.length!==160)throw Error('Invalid continuation');
       if(reference)await reference.exchange(['ucinewgame','isready'],ready);
"""+js[b:]
swap('if(ply>=16&&ply%8===0)','if(ply>160&&ply%8===0)')
swap("else if(ply>=160)","else if(ply>=400)")
a=js.index('       games.push(final);')
b=js.index('    }finally{s.close();')
js=js[:a]+"""
       await report({step:'continued',key,level,scaled,index,elo,game:final});
     }
"""+js[b:]
swap('s.close();aux.close();','reference?.close();s.close();aux.close();')
Path('test.js').write_text(js.replace('JOB',json.dumps(plan)))
out=Path('continued-'+str(shard)+'.jsonl')
lock=threading.Lock()
def save(item):
    with lock:
        if item['step']=='continued':
            with out.open('a') as f:print(json.dumps(item,separators=(',',':')),file=f)
            g=item['game']
            print(item['key'],item['level'],item['index'],g['color'],g['reason'],len(g['moves']),flush=True)
        else:print(item,flush=True)
sys.argv=['probe.py','base.zip','test.js']
code=Path('qa3326/probes.py').read_text().replace('time.monotonic()-start<180','time.monotonic()-start<1250').replace("print('Popup',item,flush=True)","save(item)")
exec(compile(code,'probe','exec'))
assert len(out.read_text().splitlines())==sum(len(b['games']) for lane in lanes for b in lane)
