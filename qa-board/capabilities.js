// Diagnostic probes only. The add-on itself is tested separately without patches.
// The network players receive the same real legal moves as the UCI adapters.
{
 const tests=[
  ['white','2rkr3/2p1p3/8/8/8/8/8/RK6 w A - 0 1','b1a1'],
  ['black','rk6/8/8/8/8/8/2P1P3/2RKR3 b a - 0 1','b8a8'],
  ['start','bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1','']
 ];
 for(const key of ['stockfish','reckless','maia','rodent','zahak']){
  const p=new ChessAPlayer(key);
  try{
   if(key==='stockfish'){
    const options=[];
    await p.exchange(['uci'],l=>{
     if(l.includes('UCI_Chess960'))options.push(l);
     if(l.trim()==='uciok')return true;
    });
    await report({step:'uci960',key,options});
    await p.exchange(['setoption name UCI_Chess960 value true','ucinewgame','isready'],l=>l.trim()==='readyok'?true:undefined);
    p.ready=true;
   }
   for(const [name,fen,mate] of tests){
    const choices=ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen,true)).map(ChessMoveCheck.uci);
    const board={fen:()=>fen,turn:()=>fen.split(' ')[1],history:()=>[],moves:()=>choices.map(m=>({from:m.slice(0,2),to:m.slice(2,4),promotion:m.slice(4)}))};
    try {
      const result=await p.play(board,key==='maia'?5:21,240,null,[fen]);
      await report({step:'nativeProbe',key,name,result,mate,legal:choices.includes(result)});
    }catch(e){await report({step:'nativeProbe',key,name,error:String(e).slice(0,160)});}
   }
  }finally{p.close();}
 }
}