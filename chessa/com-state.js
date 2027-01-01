// Trust a scoresheet only if every move is legal, starting at move one,
// and the last position exactly matches the current board. Reuse the
// validated prefix without replaying long games on every observer tick.
const practiceHistory=new Map();
function practiceSnapshot(id,snap){
 if(!snap?.placement||snap.confidence==='exact'||snap.variant==='chess960'||!snap.moves?.length)return snap;
 try{
  const key=id+'|'+snap.page+'|'+snap.boardToken;
  let cache=practiceHistory.get(key);
  if(!cache){
   if(practiceHistory.size>=8)practiceHistory.delete(practiceHistory.keys().next().value);
   cache={moves:[],board:new ChessAPosition()};
   practiceHistory.set(key,cache);
  }
  let same=0;
  while(same<cache.moves.length&&cache.moves[same]===snap.moves[same])same++;
  while(cache.moves.length>same){cache.board.undo();cache.moves.pop();}
  for(const san of snap.moves.slice(same)){
   if(!san||!cache.board.move(san,{strict:true}))return snap;
   cache.moves.push(san);
  }
  const fen=cache.board.fen(),fields=fen.split(' ');
  if(fields[0]!==snap.placement)return snap;
  if(snap.turnSource==='board turn'&&snap.fen?.split(' ')[1]!==fields[1])return snap;
  snap.fen=fen;snap.openingMove=Number(fields[5]);snap.error='';
  snap.confidence='exact';snap.turnSource='verified move list';
 }catch(_ignored){}
 return snap;
}

let practiceTabTimer=null;
async function followPracticeTab(id){
 const old=state.tabId;
 if(!Number.isInteger(id)||id===old||!prefs.enabled||!anyAllowed())return;
 
 if(movePending){if(!practiceTabTimer)practiceTabTimer=setTimeout(()=>{practiceTabTimer=null;getFocusedGameTab().then(t=>followPracticeTab(t?.id)).catch(()=>{});},350);return;}
 const active=await getFocusedGameTab();
 if(active?.id!==id||!classifyGameTab(active.url).ok)return;
 const found=await snapshot(id,active);
 if(!found?.placement||found.page!==active.url)return;
 const check=await getFocusedGameTab();
 if(check?.id!==id||check.url!==active.url||state.tabId!==old||!prefs.enabled||!anyAllowed())return;
 if(movePending){if(!practiceTabTimer)practiceTabTimer=setTimeout(()=>{practiceTabTimer=null;getFocusedGameTab().then(t=>followPracticeTab(t?.id)).catch(()=>{});},350);return;}
 releaseTabProtection().catch(()=>{});resetEngine();state.tabId=id;state.tabUrl=active.url;
 state.fen='';state.suggestion='';state.live='Following the selected practice board…';
 requestFastPoll(20);
}
