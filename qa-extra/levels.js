// Functional coverage of settings. This is not a playing-strength estimate.
{
 const s=new ChessASearch(), u=m=>m.from+m.to+(m.promotion||''),must=(v,msg)=>{if(!v)throw Error(msg)};
 const ep=['7k/8/4b3/3pP3/8/2n5/7r/K7 w - d6 0 2','k7/7R/2N5/8/3Pp3/4B3/8/7K b - d3 0 2'];
 const bad=[];
 try{
 for(const key of ['maia','stockfish','rodent','reckless','zahak']){
  const levels=key==='maia'?9:21;
  for(let level=1;level<=levels;level++){
   const fen=ep[level%2],legal=new ChessAPosition(fen).moves({verbose:true}).map(u);
   must(legal.length===1&&legal[0]===(level%2?'e4d3':'e5d6'),'bad fixture '+legal);
   try{const move=await s.run({key,fen,level,ms:200});must(move===legal[0],key+' '+level+' '+move)}catch(e){bad.push([key,level,''+e]);s.cancel()}
  }
  await report({step:'levels-ep',key,levels,bad:bad.filter(b=>b[0]===key)});
 }
 for(const i of [0,1,0,1]){
  const fen=i?'2rkr3/2p1p3/8/8/8/8/8/RK6 w A - 0 1':ep[0];
  const frcMoves=i?ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen,true)).map(ChessMoveCheck.uci):undefined;
  const move=await s.run({key:'stockfish',fen,level:21,ms:200,frcMoves});must(move===(i?'b1a1':'e5d6'),'transition '+move);
 }
 await report({step:'switch-960',count:4});must(!bad.length,JSON.stringify(bad));
 }finally{s.close()}
}