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
    if requests>=235: return {}
    time.sleep(max(0,last+.52-time.monotonic()))
    requests+=1
    last=time.monotonic()
    try:
        req=urllib.request.Request(base+path,headers={'User-Agent':'ChessA rating study / contact github.com/fax-droid/Cheese_helper','Accept':'application/json'})
        with urllib.request.urlopen(req,timeout=10) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code==429: time.sleep(20)
        print('HTTP',e.code)
    except Exception as e: print(type(e).__name__)
    return {}
clubs='team-usa team-india team-germany chess-com chessbrah chess-dojo beginners chess-com-india chess-com-community-team team-england'.split()
names=set()
for club in clubs:
    d=get('club/'+club+'/members')
    for key in ['weekly','monthly']:
        names.update(m['username'].lower() for m in d.get(key,[]) if 'username' in m)
    print(club,'pool',len(names),flush=True)
names=sorted(names)
rng.shuffle(names)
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
    if all(counts[p['username'].lower()]>=38 or bands[p['rating']//300]>=1700 for p in (w,b)):return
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
        if rating<100 or rating>=2700: continue
        grp=groups.setdefault(name,len(groups))
        for fen,move in rng.sample(a,min(len(a),2)):
            if counts[name]>=38 or bands[rating//300]>=1700:break
            records.append([grp,rating,fen,move])
            counts[name]+=1;bands[rating//300]+=1
for i,name in enumerate(names):
    if requests>=235 or len(records)>10100:break
    path='player/'+urllib.parse.quote(name,safe='')+'/games/'
    urls=get(path+'archives').get('archives',[])
    if not urls:continue
    for url in (urls[-2:-1] or urls[-1:]):
        if not url.startswith(base):continue
        games=get(url[len(base):]).get('games',[])
        rng.shuffle(games)
        for g in games[:550]:
            try:add(g)
            except Exception:continue
    if i%10==0:print('archives',i+1,'requests',requests,'observations',len(records),'bands',dict(bands),'players',len(counts),flush=True)
print('human candidates',len(records),dict(bands),'players',len(counts),'games screened',len(seen),flush=True)
json.dump(records,open('records.json','w'))
