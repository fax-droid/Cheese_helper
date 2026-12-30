// Direct functional tests of the shipped compact workers. This does not measure Elo.
{
 const Board=globalThis.ChessAPosition, Search=globalThis.ChessASearch;
 const started=performance.now(),failures=[];
 let passed=0;
 const must=(v,message)=>{if(!v)throw Error(message);};
 const uci=m=>m.from+m.to+(m.promotion||'');
 const run=async (session,args)=>{
  const left=45000-(performance.now()-started);
  must(left>0,'Suite exceeded 45 seconds');
  let timer;
  try {
   return await Promise.race([session.run(args),new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('Search timeout')),Math.min(9000,left));
   })]);
  } finally {clearTimeout(timer);}
 };
 const cases=[
  {id:'zero',level:1,ms:0},
  {id:'forcedWhite',level:1,ms:75,fen:'7r/8/8/8/8/5k2/8/7K w - - 0 1',only:'h1g1'},
  {id:'forcedBlack',level:0,ms:100,fen:'7k/8/5K2/8/8/8/8/7R b - - 0 1',only:'h8g8'},
  {id:'promotion',level:0,ms:145,fen:'8/7P/8/3b4/8/8/2k5/K7 w - - 0 1'},
  {id:'enPassantAvailable',level:0,ms:110,moves:'e2e4 a7a6 e4e5 d7d5'},
  {id:'castlingAvailable',level:0,ms:120,moves:'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'},
  {id:'afterCastling',level:0,ms:90,moves:'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1'},
  {id:'checkmate',level:0,ms:50,fen:'7k/6Q1/5K2/8/8/8/8/8 b - - 1 1',terminal:true},
  {id:'stalemate',level:0,ms:50,fen:'7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',terminal:true},
  {id:'insufficient',level:0,ms:50,fen:'7k/8/8/8/8/8/8/4K3 w - - 0 1',terminal:true},
  {id:'recovered',level:1,ms:80,moves:'d2d4'},
  {id:'fresh',level:-1,ms:160,moves:'d2d4 d7d5 c2c4'}
 ];
 for(const key of ['stockfish','reckless','rodent','zahak','maia']){
  const session=new Search();
  const max=key==='maia'?9:21, rows=[];
  const suite=cases.slice();
  if(key==='stockfish')suite.push(
    {id:'whiteAdvantage',level:0,ms:220,sign:1,fen:'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'},
    {id:'blackAdvantage',level:0,ms:220,sign:-1,fen:'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1'}
  );
  try {
   for(const c of suite){
    const level=c.level===0?max:c.level<0?(max+1)/2:c.level;
    const scores=[];
    const board=c.fen?new Board(c.fen):new Board();
    if(c.moves)for(const m of c.moves.split(' '))board.move(m);
    const legal=board.moves({verbose:true}).map(uci);
    if(c.only)must(legal.length===1&&legal[0]===c.only,c.id+' incorrect forced-move fixture');
    if(c.id==='promotion')must(legal.length===4&&legal.every(m=>/^h7h8[nbqr]$/.test(m)),'Invalid promotion fixture');
    if(c.id==='enPassantAvailable')must(legal.includes('e5d6'),'Invalid en passant fixture');
    if(c.id==='castlingAvailable')must(legal.includes('e1g1'),'Invalid castling fixture');
    try{
     const move=await run(session,{key,level,ms:c.ms,fen:c.fen,moves:c.moves,score:v=>scores.push(v)});
     if(c.terminal)must(move==='0000'&&!scores.length,'Expected no move on terminal board, got '+move);
     else {
       must(legal.includes(move),'Illegal reply '+move+' on '+board.fen());
       board.move(move);
     }
     let value=null;
     if(c.sign){
      const last=scores.at(-1);
      must(last&&last.depth>=1,'No reference score');
      value=last.whiteCp??(Math.sign(last.mate)*30000);
      must(Number.isFinite(value)&&Math.sign(value)===c.sign,'Score from incorrect perspective '+value);
     }
     rows.push([c.id,level,move,...(c.sign?[value]:[])]);
     passed++;
    }catch(error){
     session.cancel();
     failures.push([key,c.id,level,String(error)]);
     await report({step:'directFailure',key,caseId:c.id,level,reason:String(error)});
    }
   }
  }finally{session.close();}
  await report({step:'directWorker',key,rows});
 }
 await report({step:'directSummary',passed,failures,elapsed:Math.round(performance.now()-started)});
 must(!failures.length&&passed===62,'Direct tests failed '+JSON.stringify(failures));
}