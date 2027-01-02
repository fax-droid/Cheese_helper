// A click can open a queue or merely offer a rematch. Keep the receipt
// across same-tab navigation until the next playable board is stable.
let nextGame=null;
function awaitNext(tab,origin,obs,generation){
 nextGame={tab,origin,path:obs.gameKey,placement:obs.placement||state.fen.split(' ')[0],
  board:obs.boardToken,gameId:obs.gameId,result:obs.result,generation,at:Date.now(),retryAt:Date.now()+3200};
 state.postGame='Waiting for the next game to start…';
 requestFastPoll(100);
}
async function waitingForNext(snap,tab,origin,path,press){
 const n=nextGame;
 if(!n)return false;
 const now=Date.now(),age=now-n.at;
 if(n.tab!==tab||n.origin!==origin||n.generation!==quotaGeneration||!prefs.autoNewGame||
    isPuzzlePage(state.tabUrl)||/\/analysis(?:\/|$)/i.test(path)||age>120000){
  nextGame=null;
  if(age>120000)state.postGame='No new game confirmed. The game counter is unchanged.';
  return false;
 }
 if(snap.gameFinished||snap.postGameResult){
  n.candidate='';
  // A stale control may be replaced during rendering. Try only a different
  // New Game button. Never repeat a rematch offer or cancel a running queue.
  if(now>=n.retryAt&&age<20000&&n.path===path&&n.result===snap.postGameResult&&
     snap.placement===n.placement&&snap.boardToken===n.board&&gamesAllowed()){
   n.retryAt=now+1200;
   try{
    const r=await browser.scripting.executeScript({target:{tabId:tab},world:'MAIN',func:press,
     args:[origin,'newgame',path,n.result,n.board||'',true]});
    if(r[0]?.result?.ok)n.retryAt=Infinity;
   }catch(_ignored){}
  }
  if(age<20000)requestFastPoll(450);
  return true;
 }
 const changed=snap.placement!==n.placement||path!==n.path||!!(snap.gameId&&n.gameId&&snap.gameId!==n.gameId);
 if(!snap.fen||!snap.placement||!changed||isDeadFen(snap.fen)){
  n.candidate='';
  if(age<8000)requestFastPoll(250);
  return true;
 }
 const key=[path,snap.boardToken,snap.fen].join('|');
 if(n.candidate!==key){n.candidate=key;n.seen=now;}
 if(now-n.seen<100){requestFastPoll(110);return true;}
 // A final mating move can render after the dialog closes.
 try{
  if(!ChessMoveCheck.legal(ChessMoveCheck.fenRead(snap.fen,snap.variant==='chess960')).length)return true;
 }catch(_ignored){return true;}
 nextGame=null;
 resetEngine();state.fen='';state.suggestion='';playingRound=null;
 state.postGame='New game confirmed.';
 if(prefs.autoNewGameLimitEnabled){
  state.autoNewGameCount=++autoNewGameCount;
  state.postGame+=' '+autoNewGameCount+'/'+prefs.autoNewGameLimit+'.';
  if(autoNewGameCount>=prefs.autoNewGameLimit){
   prefs.autoNewGame=false;state.autoNewGameLimitReached=true;
   state.postGame+=' Auto New Game stopped at the limit.';
  }
  await save();
 }
 requestFastPoll(5);
 return true;
}
