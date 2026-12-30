"""Cross-check move generation in the bundled JS against python-chess."""
import chess, json, subprocess, sys, tempfile
from pathlib import Path
positions=[]
def add(b):
    assert b.is_valid(),b.fen()
    positions.append([b.shredder_fen(),sorted(m.uci() for m in b.legal_moves)])
for i in range(960):
    b=chess.Board.from_chess960_pos(i)
    add(b)
    b.turn=chess.BLACK
    add(b)
seen=set()
for i in range(960):
    original=chess.Board.from_chess960_pos(i)
    squares=tuple(s for s in chess.SquareSet(original.occupied_co[chess.WHITE])
                  if original.piece_type_at(s) in (chess.KING,chess.ROOK))
    if squares in seen:continue
    seen.add(squares)
    b=chess.Board(None,chess960=True)
    for sq in squares:b.set_piece_at(sq,original.piece_at(sq))
    b.set_piece_at(chess.E8,chess.Piece(chess.KING,chess.BLACK))
    for sq in chess.SquareSet(chess.BB_RANK_7):b.set_piece_at(sq,chess.Piece(chess.PAWN,chess.BLACK))
    b.castling_rights=b.rooks
    add(b)
    add(b.mirror())
for fen in ['4k3/8/8/8/8/8/8/6KR w H - 0 1','4k1r1/8/8/8/8/8/8/6KR w H - 0 1',
            '4k3/8/8/8/8/8/8/5NKR w H - 0 1','1r1k4/8/8/8/8/8/8/4K3 b b - 0 1',
            '1r1k4/8/8/8/8/8/8/2R1K3 b b - 0 1','1rnk4/8/8/8/8/8/8/4K3 b b - 0 1']:
    add(chess.Board(fen,chess960=True))
print('960 starts on both turns,',len(seen),'king and rook arrangements on both turns, 6 special cases',flush=True)
script=r"""{
 const positions=POSITIONS;
 const errors=[];
 let n=0;
 for(const [fen,expected] of positions){
   const actual=ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen,true)).map(ChessMoveCheck.uci).sort();
   if(actual.join(' ')!==expected.join(' '))errors.push({fen,missing:expected.filter(m=>!actual.includes(m)),extra:actual.filter(m=>!expected.includes(m))});
   n+=actual.length;
 }
 await report({step:'chess960Oracle',positions:positions.length,moves:n,errors:errors.length,examples:errors.slice(0,4)});
 if(errors.length)throw Error('Chess960 legal sets differ from python-chess');
}"""
with tempfile.TemporaryDirectory() as t:
    p=Path(t)/'oracle.js'
    p.write_text(script.replace('POSITIONS',json.dumps(positions)))
    subprocess.run([sys.executable,'qa3326/probes.py',sys.argv[1],str(p)],check=True)
