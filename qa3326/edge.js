{
const check=(x,msg)=>{if(!x)throw Error(msg)};
const W='rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const B='rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
const failures=[];
for(const [title,fen,best,expected,enabled=true] of [
 ['White',W,'g1f3','e1e2'],['Black',B,'b8c6','e8e7'],
 ['White off',W,'g1f3','g1f3',false],['Black off',B,'b8c6','b8c6',false],
 ['White move 3',W.replace(/2$/,'3'),'g1f3','e1e2'],['Black move 3',B.replace(/2$/,'3'),'g8f6','e8e7'],
 ['White move 4',W.replace(/2$/,'4'),'g1f3','g1f3'],['Black move 4',B.replace(/2$/,'4'),'g8f6','g8f6'],
 ['White blocked',new ChessAPosition().fen(),'d2d4','d2d4'],
 ['Black blocked','rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1','c7c5','c7c5'],
 ['White attacked','7k/8/8/1b6/8/8/8/R3K3 w - - 0 2','a1d1','a1d1'],
 ['Black attacked','r3k3/8/8/8/1B6/8/8/7K b - - 0 2','a8d8','a8d8'],
 ['White wrong piece','7k/8/8/8/8/8/8/K3R3 w - - 0 2','e1d1','e1d1'],
 ['Black wrong piece','k3r3/8/8/8/8/8/8/7K b - - 0 2','e8d8','e8d8'],
 ['White unknown move','7k/8/8/8/8/8/8/R3K3 w - -','a1d1','a1d1'],
 ['Black unknown move','r3k3/8/8/8/8/8/8/7K b - -','a8d8','a8d8']
]){
 const legal=new ChessAPosition(fen).moves({verbose:true}).map(m=>m.from+m.to+(m.promotion||''));
 check(legal.includes(best)&&legal.includes(expected),'Bad test fixture '+title);
 const answer=selectPlayedMove({move:best,bestMove:best},fen,20,()=>0.5,enabled);
 if(answer.move!==expected)failures.push(title);
 await report({step:'rule',title,expected,observed:answer.move,method:answer.method,pass:answer.move===expected});
}
await report({step:'edgeResults',failures});
}