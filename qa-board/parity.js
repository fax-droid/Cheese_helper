// Run inside the Firefox extension's worker harness. Do not query a website.
{
 const start='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 const games=[start,'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1','r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3'];
 const answers={maia:[],stockfish:[],reckless:[]},stats={};
 const search=new ChessASearch();
 const now=()=>performance.now();
 try{
  for(const key of ['maia','reckless']){
   const init=now();
   for(let level=1;level<=(key==='maia'?9:4);level++)for(const fen of games)
    answers[key].push(await search.run({key,fen,level,ms:200}));
   stats[key]=Math.round(now()-init);
  }
 }finally{search.close();}
 const t0=now(),player=new ChessAPlayer('stockfish');
 try{
  await player.exchange(['uci'],l=>l.trim()==='uciok'?true:undefined);
  await player.exchange(['setoption name Hash value 32','isready'],l=>l.trim()==='readyok'?true:undefined);
  stats.coldStockfish=Math.round(now()-t0);
  const runs=[];
  for(let n=0;n<3;n++)for(const fen of games){
   await player.exchange(['ucinewgame','isready'],l=>l.trim()==='readyok'?true:undefined);
   const t=now();
   let score,nodes;
   const move=await player.exchange(['position fen '+fen,'go depth 11'],line=>{
    if(/^bestmove /.test(line))return line.split(' ')[1];
    if(!/\bdepth 11\b/.test(line)||/upperbound|lowerbound/.test(line))return;
    score=line.match(/\bscore (?:cp|mate) (-?\d+)/)?.[1];
    nodes=line.match(/\bnodes (\d+)/)?.[1];
   });
   if(!score||!nodes)throw Error('Missing deterministic Stockfish result');
   answers.stockfish.push([move,score,nodes]);
   runs.push(Math.round(now()-t));
  }
  stats.searchMedian=runs.sort((a,b)=>a-b)[4];
 }finally{player.close();}
 await report({step:'parity',answers,stats});
}