let turnSignal=null;
// Match state belongs to a game, not to an analysis worker. Keep the keys in
// memory only. Store the public game ID without any private player suffix.
const recentGames=new Map();
let playingRound=null;
function roundKey(tab,url,puzzle){
 let loc;
 try{loc=new URL(url);}catch(_e){return 'tab:'+tab;}
 const path=loc.pathname.replace(/\/+$/,'');
 if(isStablePuzzleId(puzzle))return loc.origin+'|puzzle|'+puzzle;
 const match=path.match(/^\/(?:game\/|embed\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?$/);
 if(match&&!['analysis','training','practice'].includes(match[1]))return loc.origin+'|round|'+match[1];
 return tab+'|'+loc.origin+'|'+path;
}
function observeRound(snap){
 const key=roundKey(state.tabId,state.tabUrl,activePuzzleIdentity);
 let game=recentGames.get(key);
 if(!game||game.finished){
  game={key,used:false,finished:false,offered:null};
  recentGames.set(key,game);
  if(recentGames.size>64)recentGames.delete(recentGames.keys().next().value);
 }
 playingRound=game;
 // A person can also play the suggested move by hand. Only a verified move
 // list leading to this board can confirm an earlier move without a receipt.
 if(snap.validatedKings?.length&&game.offered&&snap.validatedKings.includes(game.offered))game.used=true;
 state.bongcloudPlayed=game.used;
}
function markRoundFinished(){
 if(playingRound&&playingRound.key===roundKey(state.tabId,state.tabUrl,activePuzzleIdentity))playingRound.finished=true;
}
function snapshotMatches(snap,fen){
 return !!snap.fen&&samePosition(snap.confidence==='estimated'?clampEstimatedCastling(snap.fen,fen,'estimated'):snap.fen,fen);
}
// A quick legal reply can replace our target before the stable-board timer.
// Accept only positions reachable by a single legal reply. Never resend when
// the opponent has already moved or the original position was restored.
function replyValidator(fen,uci,variant){
 let replies;
 return snap=>{
  if(!snap.fen||snap.fen.split(' ')[1]!==fen.split(' ')[1])return false;
  try{
   if(!replies){
    const from=ChessMoveCheck.fenRead(fen,variant);
    const chosen=ChessMoveCheck.legal(from).find(m=>ChessMoveCheck.uci(m)===uci);
    if(!chosen)return false;
    const after=ChessMoveCheck.move(from,chosen);
    replies=new Set(ChessMoveCheck.legal(after).map(m=>ChessMoveCheck.toPlacement(ChessMoveCheck.move(after,m))));
   }
   return replies.has(snap.placement);
  }catch(_err){return false;}
 };
}
