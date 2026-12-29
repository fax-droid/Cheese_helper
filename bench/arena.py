"""Color-reversed, equal-time round robin within each engine family."""
import argparse
from contextlib import ExitStack
from itertools import combinations
import statistics
import json
import time
import sys
import platform
from pathlib import Path
import chess
import chess.engine
import chess.pgn
from build_variants import WORK, PINS, VARIANTS, SUFFIX, BASE
from host import evaluator_options

OPENINGS = [
 'e4 e5 Nf3 Nc6 Bb5 a6', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6',
 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', 'd4 d5 c4 e6 Nc3 Nf6',
 'e4 e6 d4 d5 Nc3 Bb4', 'c4 e5 Nc3 Nf6 g3 d5',
 'e4 c6 d4 d5 e5 Bf5', 'Nf3 d5 g3 c5 Bg2 Nc6',
 'd4 Nf6 c4 e6 Nc3 Bb4', 'e4 e5 Nf3 Nf6 Nxe5 d6',
 'd4 d5 c4 c6 Nf3 Nf6', 'e4 c5 Nc3 Nc6 g3 g6'
]

def start(path, stack):
    e = stack.enter_context(chess.engine.SimpleEngine.popen_uci(str(path),cwd=str(path.parent),timeout=10))
    opts = evaluator_options(e.options)
    for name in ('Threads','Hash'):
        if name in e.options:
            opt=e.options[name]
            opts[name] = max(opt.min,min(opt.max,1 if name=='Threads' else 32))
    if opts:
        e.configure(opts)
    return e

def play(players, white, black, line, ms, max_plies, file):
    b = chess.Board()
    for token in line.split():
        b.push_san(token)
    gid = object()
    elapsed = {}
    for _ in range(max_plies):
        if b.is_game_over(claim_draw=True):
            break
        who = white if b.turn == chess.WHITE else black
        before = time.monotonic()
        result = players[who].play(b, chess.engine.Limit(time=ms/1000), game=gid)
        elapsed[who] = elapsed.get(who,0) + time.monotonic()-before
        if result.move not in b.legal_moves:
            raise RuntimeError(f'{who} produced an illegal or empty move')
        b.push(result.move)
    game = chess.pgn.Game.from_board(b)
    score = b.result(claim_draw=True)
    capped = score == '*'
    if capped:
        score = '1/2-1/2'
    game.headers.update({'White':white,'Black':black,'Result':score,'TimeControl':f'1/{ms/1000}',
                         'Termination':'ply limit' if capped else 'normal'})
    print(game,file=file,end='\n\n',flush=True)
    return score, capped, elapsed

def run(key, pairs, ms, plies):
    dest = WORK/'reports'
    dest.mkdir(exist_ok=True,parents=True)
    output=dest/(key+'-games.pgn')
    table={name:{'win':0,'loss':0,'draw':0,'capped':0,'seconds':0.0} for name in VARIANTS[key]}
    results=[]
    prefix=WORK/'builds'/key
    with ExitStack() as stack, output.open('w',encoding='utf8') as file:
        players={name:start(prefix/name/(key+SUFFIX),stack) for name in VARIANTS[key]}
        for name, engine in players.items():
            samples=[]
            for line in OPENINGS[:3]:
                b = chess.Board()
                for token in line.split(): b.push_san(token)
                response = engine.play(b,chess.engine.Limit(time=.5),game=object(),info=chess.engine.INFO_BASIC)
                if response.move not in b.legal_moves: raise ValueError('Smoke test failed')
                if response.info.get('nps'): samples.append(response.info['nps'])
            table[name]['median_nps']=statistics.median(samples) if samples else None
        for line in OPENINGS[:pairs]:
            for a,b in combinations(players,2):
                for w,z in ((a,b),(b,a)):
                    score,capped,elapsed=play(players,w,z,line,ms,plies,file)
                    for name,win in [(w,'1-0'),(z,'0-1')]:
                        row=table[name]
                        row['draw' if score=='1/2-1/2' else 'win' if score==win else 'loss']+=1
                        row['seconds']+=elapsed.get(name,0)
                        row['capped']+=int(capped)
                    results.append((w,z,score,line))
                    print(key,len(results),w,z,score,flush=True)
    for row in table.values():
        row['points']=row['win']+.5*row['draw']
    ranking=sorted(table,key=lambda n:table[n]['points'],reverse=True)
    report={'engine':key,'revision':PINS[key],'hardware':platform.processor(),'platform':platform.platform(),
            'ms_per_move':ms,'pairs_per_matchup':pairs,'ply_cap':plies,'table':table,
            'top_score':[k for k in ranking if table[k]['points']==table[ranking[0]]['points']],
            'warning':'Short sample. Tied scores remain ties. NPS is throughput, not a strength rating.',
            'games':results}
    (dest/(key+'-results.json')).write_text(json.dumps(report,indent=2),encoding='utf8')
    print(json.dumps(table,indent=2))

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('engine',choices=list(VARIANTS)+['all'])
    parser.add_argument('--pairs',type=int,default=6,choices=range(1,13))
    parser.add_argument('--ms',type=int,default=100)
    parser.add_argument('--plies',type=int,default=160)
    args=parser.parse_args()
    if args.ms < 25 or args.plies < 10: parser.error('Choose at least 25 ms and 10 plies.')
    failures=[]
    for key in VARIANTS if args.engine=='all' else [args.engine]:
        try: run(key,args.pairs,args.ms,args.plies)
        except Exception as exc:
            print(key,exc,flush=True)
            failures.append(key)
    if failures:
        raise SystemExit('Incomplete: '+', '.join(failures))
