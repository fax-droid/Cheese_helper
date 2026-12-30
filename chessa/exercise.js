// Run from the extension background. report() belongs to the test driver.
{
  const Board = globalThis.ChessAPosition;
  const Search = globalThis.ChessASearch;
  const runner = new Search();
  const check = (v, msg) => { if (!v) throw Error(msg); };
  const requireMove = (board, uci) => {
    const legal = board.moves({verbose:true}).map(m=>m.from+m.to+(m.promotion||''));
    check(legal.includes(uci), 'Illegal reply '+uci+' in '+board.fen());
    board.move(uci);
  };
  async function bounded(promise, ms = 50000) {
    let timer;
    try {
      return await Promise.race([promise,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('Search timeout '+ms)),ms);
      })]);
    } finally { clearTimeout(timer); }
  }
  const start = new Board();
  start.move('e4');
  const fen = start.fen();
  const puzzle = ['7k/8/5KQ1/8/8/8/8/8 w - - 0 1','8/8/8/8/8/5kq1/8/7K b - - 0 1'];
  try {
    for(const [key,level] of [...Array.from({length:9},(_,i)=>['maia',i+1]),
          ['patricia',21],['rodent',21],['zahak',21],['reckless',21],['stockfish',21]]) {
      const scores = [];
      const move = await bounded(runner.run({key,...(key==='maia'?{fen:'startpos',moves:['e2e4']}:{fen}),level,ms:key==='stockfish'?750:240,score:s=>scores.push(s)}));
      requireMove(new Board(fen),move);
      if(key==='maia')check(move===(level===9?'c7c5':'e7e5'),'Unexpected Maia model '+level+' reply '+move);
      if (key==='stockfish') {
        check(scores.some(s=>Number.isFinite(s?.whiteCp)||Number.isFinite(s?.mate)),
              'Stockfish had no numeric score '+JSON.stringify(scores.slice(-1)));
      }
      await report({step:'engine',key,level,move,scores:scores.length});
    }
    const stale = runner.run({key:'stockfish',fen,level:21,ms:6000}).then(
      result=>({result}),error=>({error:error?.name}));
    await new Promise(resolve=>setTimeout(resolve,30));
    runner.cancel();
    const fresh = runner.run({key:'patricia',fen:puzzle[0],level:21,ms:320});
    const old = await bounded(stale,5000);
    check(old.error==='AbortError','Cancelled search delivered a move '+old.result);
    requireMove(new Board(puzzle[0]),await bounded(fresh));
    await report({step:'cancelled',recovered:true});
    for(const pos of [...puzzle,puzzle[0]]) {
      const board=new Board(pos);
      const move=await bounded(runner.run({key:'stockfish',fen:pos,level:21,ms:450}));
      requireMove(board,move);
      check(board.isCheckmate(),'Missed mate in one '+pos+' '+move);
      const terminal=await bounded(runner.run({key:'stockfish',fen:board.fen(),level:21,ms:100}));
      check(terminal==='0000','Move returned after checkmate '+terminal);
      await report({step:'puzzle',fen:pos,move,terminal});
    }
    const draw=await bounded(runner.run({key:'maia',fen:'7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',level:5,ms:100}));
    check(draw==='0000','Move returned after stalemate '+draw);
    await report({step:'stalemate',move:draw});
  } finally { runner.close(); }
}
