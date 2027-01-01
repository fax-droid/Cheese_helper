import json, statistics, chess, chess.engine
from eval import analyse,loss
data=json.load(open('positions.json'))
sample=[data['data'][i] for i in data['idx']]
# A simple independent error policy favors captures and queen promotions.
out=[]
with chess.engine.SimpleEngine.popen_uci('/usr/games/stockfish') as engine:
    for i,(_,_,_,fen,top,cp) in enumerate(sample):
        b=chess.Board(fen)
        assert analyse(engine,b)==[top,cp]
        scored=[(loss(engine,fen,m.uci(),top,cp), 1+int(b.piece_at(m.to_square) is not None)+int(m.promotion==chess.QUEEN)) for m in b.legal_moves]
        out.append(sum(v*w for v,w in scored)/sum(w for v,w in scored))
        if i%50==0:print('Positions',i)
print('AVERAGE',statistics.mean(out))
json.dump(out,open('choices.json','w'))
