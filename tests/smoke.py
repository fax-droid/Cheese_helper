import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / 'native'))
import chess
import chess.engine
import host
from cheese_players import BUILTINS, named_search, open_engine

for path, key in BUILTINS.items():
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
