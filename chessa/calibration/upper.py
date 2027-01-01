"""Anonymous position samples from public rated Rapid games. No player or game identifiers written."""
import io, json, time, urllib.request, urllib.error, urllib.parse, random, collections, sys
import chess, chess.engine, chess.pgn
import logging
logging.getLogger('chess.pgn').disabled=True
rng=random.Random(3401)
base='https://api.chess.com/pub/'
last=0
requests=0
def get(path):
    global last,requests
    if requests>=92: return {}
    time.sleep(max(0,last+1.25-time.monotonic()))
    requests+=1
    last=time.monotonic()
    try:
        req=urllib.request.Request(base+path,headers={'User-Agent':'ChessA rating study / contact github.com/fax-droid/Cheese_helper','Accept':'application/json'})
        with urllib.request.urlopen(req,timeout=10) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code==429: requests=92
        print('HTTP',e.code)
    except Exception as e: print(type(e).__name__)
    return {}
# Supplement the thin upper tail only. Keep the 168 engine boards unchanged.
from eval import analyse,loss
leaders=get('leaderboards').get('live_rapid',[])
title=[u for code in ('FM','CM','NM') for u in get('titled/'+code).get('players',[])]
print('available',len(leaders),len(title))
rng.shuffle(title)
pool=[l['username'] for l in leaders]
rng.shuffle(pool)
names=[]
while pool or title:
    if pool:names.append(pool.pop())
    if title:names.append(title.pop())
    if len(names)>=48:break
records=[]
seen=set()
groups={}
counts=collections.Counter()
bands=collections.Counter()
def add(g):
    if not g.get('rated') or g.get('rules')!='chess' or g.get('time_class')!='rapid' or not g.get('pgn'): return
    if g['url'] in seen: return
    w,b=g['white'],g['black']
    if abs(w['rating']-b['rating'])>400 or len(g['pgn'])>40000: return
    if all(counts[p['username'].lower()]>=38 or bands[p['rating']//300]>=680 for p in (w,b)):return
    seen.add(g['url'])
    game=chess.pgn.read_game(io.StringIO(g['pgn']))
    if not game or game.errors or game.board().fen()!=chess.STARTING_FEN:return
    board=game.board()
    candidates=[[],[]]
    for ply,m in enumerate(game.mainline_moves()):
        if ply>=48:break
        if ply>=14 and board.legal_moves.count()>=8 and not board.is_check():
            mat=sum(v*(len(board.pieces(p,True))-len(board.pieces(p,False))) for p,v in enumerate([0,1,3,3,5,9],start=0) if p)
            if abs(mat)<=3:candidates[ply%2].append((board.fen(),m.uci()))
        board.push(m)
    for p,a in zip((w,b),candidates):
        name=p['username'].lower()
        rating=p['rating']
        if rating<2100 or rating>=3100: continue
        grp=groups.setdefault(name,len(groups))
        for fen,move in rng.sample(a,min(len(a),2)):
            if counts[name]>=38 or bands[rating//300]>=680:break
            records.append([grp,rating,fen,move])
            counts[name]+=1;bands[rating//300]+=1
for i,name in enumerate(names):
    if requests>=92 or len(records)>1450:break
    path='player/'+urllib.parse.quote(name.lower(),safe='')+'/games/'
    urls=get(path+'archives').get('archives',[])
    if not urls:continue
    for url in reversed(urls[-2:]):
        if not url.startswith(base):continue
        games=get(url[len(base):]).get('games',[])
        rng.shuffle(games)
        for g in games[:700]:
            try:add(g)
            except Exception:continue
        if counts[name.lower()]>=38 or i%2:break
    if i%5==0:print('archives',i+1,'requests',requests,'observations',len(records),'bands',dict(bands),'players',len(counts),flush=True)
print('human candidates',len(records),dict(bands),'players',len(counts),'games screened',len(seen),flush=True)
obj=json.load(open('positions.json'))
existing=set(' '.join(t[3].split()[:4]) for t in obj['data'])
new=collections.defaultdict(list)
offset=max(t[0] for t in obj['data'])+1
with chess.engine.SimpleEngine.popen_uci('/usr/games/stockfish') as engine:
    for group,rating,fen,move in records:
        key=' '.join(fen.split()[:4])
        if key in existing:continue
        existing.add(key)
        top,cp=analyse(engine,chess.Board(fen))
        if abs(cp)>200:continue
        val=loss(engine,fen,move,top,cp)
        obj['data'].append([group+offset,rating,val,fen,top,cp])
        new[rating//300].append((group,val))
for k,v in sorted(new.items()):print('BAND',k*300,len(v),len(set(t[0] for t in v)),round(sum(t[1] for t in v)/len(v),3))
print('FINAL',len(obj['data']),len(set(x[0] for x in obj['data'])),len(obj['idx']))
json.dump(obj,open('positions.json','w'))
