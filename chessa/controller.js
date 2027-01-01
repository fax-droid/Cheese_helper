
// The full-strength reference score and selected playing model have independent
// workers. Store no score from the level-limited move search.
const packedEngines={human:'Maia Hybrid',maia:'Maia',stockfish:'Stockfish 19',rodent:'Rodent V',zahak:'Zahak',reckless:'Reckless'};
let packedGeneration=0,packedPlay=null,packedEval=null,packedHistory=[];
function maiaModel(level,random=Math.random){
 const target=(Math.max(1,Math.min(21,level))-1)*.4;
 const base=Math.floor(target);
 return 1+base+(random()<target-base?1:0);
}
function isPacked(key){return Object.hasOwn(packedEngines,key);}
function usesPackedPlayer(key,frc){return isPacked(key);}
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
// A short or cold reference search can overlook castling mate. Verify this
// rare case exactly on the variant board before asking a projected model.
function matingCastle(position,moves){
 for(const move of moves){
  if(move.flag!=='castle')continue;
  const next=ChessMoveCheck.move(position,move);
  if(ChessMoveCheck.inCheck(next)&&!ChessMoveCheck.legal(next).length)return ChessMoveCheck.uci(move);
 }
 return '';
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
  const hybrid=key==='human',usesMaia=hybrid||key==='maia';
  // For engines with no Chess960 move generator, propose non-castling moves
  // on the identical placement. The native 960 engine arbitrates castles.
  const adapt=frc&&key!=='stockfish';
  const position=adapt?fen.split(' ').map((s,i)=>i===2?'-':s).join(' '):fen;
  const history=usesMaia?(adapt?[position]:maiaHistory(position)):null;
  const model=hybrid?ChessAHuman.maiaLevel(skill):key==='maia'?maiaModel(skill):null;
  const board=ChessMoveCheck.fenRead(fen,frc),moves=ChessMoveCheck.legal(board);
  const legal=moves.map(ChessMoveCheck.uci);
  const mate=frc&&matingCastle(board,moves);
  if(mate&&active()){
   receiveEngineResult({id,move:mate,bestMove:mate,cp:board.t===1?30000:-30000,
    depth:1,nodes:moves.length,engineName:name,packedChoice:doPlay?mate:'',
    packedKey:key,packedLevel:skill,model:null,route:'Chess960 · verified castling mate'});
   return;
  }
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
  let play=null;
  if(doPlay&&!same){
   const proposal=(packedPlay??=new ChessASearch()).run({key:hybrid?'maia':key,fen:position,
    level:model??skill,ms:time,history,frcMoves:adapt?undefined:frcMoves});
   play=adapt?proposal.catch(()=>null):proposal;
  }
  let [best,chosen]=await Promise.all([full,play]);
  let route='';
  if(adapt&&doPlay){
   const castle=ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen,true)).some(m=>m.flag==='castle'&&ChessMoveCheck.uci(m)===best);
   route='Chess960 assisted';
   if(castle||!legal.includes(chosen)){
    chosen=best;
    route=castle?'Chess960 · Stockfish castle':'Chess960 · Stockfish legal fallback';
   }
  }
  if(hybrid&&doPlay&&legal.includes(chosen))
   chosen=ChessAHuman.choose({level:skill,fen:position,maia:chosen,best,legal});
  if(!active())return;
  if(!legal.includes(best)||play&&!legal.includes(chosen))throw Error('Position and local engine disagree about a legal move.');
  if(!result)throw Error('No reference score was returned.');
  receiveEngineResult({id,move:best,bestMove:best,...result,engineName:name,
   packedChoice:doPlay?(same?best:chosen):'',packedKey:key,packedLevel:skill,model,route});
 }catch(e){
  if(!active())return;
  cancelPackedSearch();
  receiveEngineResult({id,error:name+' · '+String(e?.message||e)});
 }
}
