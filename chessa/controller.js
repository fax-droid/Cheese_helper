
// The full-strength reference score and selected playing model have independent
// workers. Store no score from the level-limited move search.
const packedEngines={maia:'Maia',stockfish:'Stockfish 19',rodent:'Rodent V',zahak:'Zahak',reckless:'Reckless'};
let packedGeneration=0,packedPlay=null,packedEval=null,packedHistory=[];
function isPacked(key){return Object.hasOwn(packedEngines,key);}
function usesPackedPlayer(key,frc){return isPacked(key)&&(!frc||key==='stockfish');}
function cancelPackedSearch(release=false){
 packedGeneration++;
 for(const engine of [packedPlay,packedEval]){
  if(release)engine?.close();
  else if(engine?.active)engine.cancel();
 }
 if(release){packedPlay=null;packedEval=null;packedHistory=[];}
}
function maiaHistory(fen){
 // Rebuild a contiguous legal history, never infer skipped plies.
 const now=fen.split(' ').slice(0,2).join(' ');
 if(packedHistory.at(-1)?.now!==now){
  let previous=packedHistory.at(-1);
  if(!previous&&fen.split(' ')[1]==='b'&&fen.split(' ')[5]==='1'){
   const board=new ChessAPosition();
   previous={fen:board.fen(),now:board.fen().split(' ').slice(0,2).join(' ')};
   packedHistory.push(previous);
  }
  const link=previous&&new ChessAPosition(previous.fen).moves({verbose:true})
   .find(m=>m.after.split(' ').slice(0,2).join(' ')===now);
  if(!link)packedHistory=[];
  packedHistory.push({now,fen,move:link&&link.from+link.to+(link.promotion||'')});
  if(packedHistory.length>8)packedHistory.shift();
 }
 return packedHistory.map(row=>row.fen);
}
async function runPackedSearch(id,fen,time){
 cancelPackedSearch();
 const generation=packedGeneration,key=prefs.engineType,skill=prefs.skill,frc=!!state.chess960;
 const active=()=>generation===packedGeneration&&id===seq&&state.fen===fen&&prefs.enabled&&
   !state.gameFinished&&!!state.chess960===frc&&prefs.engineType===key&&prefs.skill===skill;
 const name=packedEngines[key],reference=packedEngines.stockfish;
 state.engineName=name;
 state.live='Analyzing with '+reference+' · '+name+' for moves';
 try{
  const evaluation=packedEval??=new ChessASearch();
  const doPlay=sideMatches(fen),same=key==='stockfish'&&skill===21;
  const history=key==='maia'?maiaHistory(fen):null;
  const legal=ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen,frc)).map(ChessMoveCheck.uci);
  if(!legal.length){
   // No moves are legal, so castling rights have no effect on check status.
   const cols=fen.split(' ');cols[2]='-';
   const mate=new ChessAPosition(cols.join(' ')).isCheck();
   stopForTerminal(fen,mate?'Checkmate.':'Stalemate.');
   if(mate){state.cp=fen.split(' ')[1]==='w'?-30000:30000;state.whiteChance=state.cp>0?100:0;}
   return;
  }
  let result=null;
  const score=value=>{
   if(!active())return;
   const cp=Number.isFinite(value.mate)?(value.mate>0?30000:-30000):value.whiteCp;
   if(!Number.isFinite(cp))return;
   result={cp,depth:value.depth,nodes:value.nodes||0};
   state.cp=cp;state.evalFen=fen;state.whiteChance=chance(cp);
   state.depth=value.depth;state.engineNodes=result.nodes;
  };
  const frcMoves=frc?legal:undefined;
  const full=evaluation.run({key:'stockfish',fen,level:21,ms:time,score,frcMoves});
  const play=doPlay&&!same?(packedPlay??=new ChessASearch()).run({key,fen,level:skill,ms:time,history,frcMoves}):null;
  const [best,chosen]=await Promise.all([full,play]);
  if(!active())return;
  if(!legal.includes(best)||play&&!legal.includes(chosen))throw Error('Position and local engine disagree about a legal move.');
  if(!result)throw Error('No reference score was returned.');
  receiveEngineResult({id,move:best,bestMove:best,...result,engineName:name,
   packedChoice:doPlay?(same?best:chosen):'',packedKey:key,packedLevel:skill});
 }catch(e){
  if(!active())return;
  cancelPackedSearch();
  receiveEngineResult({id,error:name+' · '+String(e?.message||e)});
 }
}
