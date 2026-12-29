import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / 'native'))
import chess
import chess.engine
import host
from cheese_players import BUILTINS, named_search, open_engine

for path, key in BUILTINS.items():
    if key=='maia':
        for level in range(1,10):
            with open_engine(path,timeout=12,strength=level) as e:
                board=chess.Board()
                board.push_san('e4')
                assert e.cheese_cohort==1000+100*level
                response=named_search(e,board,key,level,.1,host.detect_strength,host.strength_configuration)
                assert response in board.legal_moves, response
                print('Maia',e.cheese_cohort,e.id.get('name'),response,flush=True)
        continue
    with open_engine(path, timeout=12) as e:
        print(path, e.id, host.detect_strength(e.options), flush=True)
        for level in range(1, 22):
            board = chess.Board()
            board.push_san('e4')
            move = named_search(e, board, key, level, .25, host.detect_strength, host.strength_configuration)
            if move not in board.legal_moves:
                raise RuntimeError(f'{path} gave an illegal reply at {level}')
            print(level, move, flush=True)
        e.configure(host.evaluator_options(e.options))
        result = host.get_white_evaluation(e.analyse(chess.Board(),chess.engine.Limit(time=.5)))
        assert result and (result.get('whiteCp') is not None or result.get('mate') is not None), result
        print('White evaluation',result,flush=True)

# Send a burst of positions while the evaluator is busy, then change engines.
# Record observations only. The CI runner has no interactive keyboard session.
import time
import threading
from unittest.mock import patch

messages=[]
changed=threading.Event()
stale=[]
def record(message):
    if message.get('state')=='ready':
        current=worker.latest
        if (not worker.enabled or worker.revision!=message['revision'] or not current
                or (current[0],current[1].fen())!=(message['gameId'],message['fen'])):
            stale.append(message)
    messages.append((time.perf_counter(),message))
    changed.set()

def await_score(revision,fen,start):
    end=start+8
    while time.perf_counter()<end:
        changed.clear()
        for when,m in list(messages):
            if when>=start and m.get('revision')==revision and m.get('fen')==fen and m.get('state')=='ready':
                print('First matching score',revision,'after',round((when-start)*1000),'ms',ascii(m),flush=True)
                return
        changed.wait(.1)
    raise AssertionError(ascii(messages[-3:]))

with patch('host.emit',side_effect=record):
    worker=host.StockfishEvaluation()
    try:
        board=chess.Board()
        worker.configure(True,'cheese:stockfish',1)
        start=time.perf_counter()
        worker.submit('fixture',board)
        await_score(1,board.fen(),start)
        for move in 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6'.split():
            board.push_san(move)
            start=time.perf_counter()
            worker.submit('fixture',board)
            time.sleep(.045)
        await_score(1,board.fen(),start)
        for rev,key in enumerate(('patricia','rodent','reckless','zahak','stockfish'),2):
            # Windows monotonic timestamps can be identical across a switch.
            # Capture the event index atomically with the settings revision.
            with worker.cv:
                first=len(messages)
                start=time.perf_counter()
                worker.configure(True,'cheese:'+key,rev)
            await_score(rev,board.fen(),start)
            scores=[m for _,m in messages[first:] if m.get('state')=='ready']
            assert scores and all(m.get('revision')==rev and m.get('fen')==board.fen()
                                  for m in scores),ascii(scores)
        worker.configure(False,'',7)
        stop=len(messages)
        time.sleep(.4)
        assert not any(m.get('state')=='ready' for _,m in messages[stop:])
        assert not stale,ascii(stale)
        print('Every score matched the current engine revision, game and position',flush=True)
    finally:
        worker.shutdown()
