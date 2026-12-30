"""Keep the opening override separate from any synthetic FEN counters."""
def apply(bg,edit):
    edit(bg," out.source='Rendered board / '",r""" // Only a full FEN or a complete opening scoresheet can establish the
 // move number. An engine FEN with placeholder counters is not evidence.
 const fields=found?found.split(/\s+/):[];
 out.openingMove=fields.length===6 ? Number(fields[5]) : null;
 if(out.fen && (out.openingMove===null || out.openingMove<=3)){
   const list=gameScope.querySelector('r7lv dv2x, .round__moves');
   if(list && !list.querySelector('aux8:nth-of-type(6), move:nth-of-type(6)')){
     const rows=[...list.querySelectorAll('aux8, move')];
     const n=rows.length;
     const active=rows.filter(el=>el.classList.contains('bfCf')||el.classList.contains('active'));
     const numbers=[...list.querySelectorAll('ukxz, index')];
     const complete=n>=1 && n<=5 && numbers.length===Math.ceil(n/2) &&
       numbers.every((el,i)=>Number(String(el.textContent).trim().replace(/\.+$/,''))===i+1) &&
       rows.every(el=>!['','…','...'].includes(String(el.textContent).trim())) &&
       (!active.length||(active.length===1 && active[0]===rows[n-1]));
     if(complete && out.fen.split(' ')[1]===(n%2?'b':'w')){
       out.openingLine=rows.map(el=>String(el.textContent).trim().slice(0,20));
     }
   }
 }
 out.source='Rendered board / '""")
    edit(bg,"  if(snap.fen!==lastFen){", """  if(snap.fen!==lastFen || state.analyzed960!==state.chess960 || (prefs.bongcloud && !playingRound.used && state.openingMove!==snap.openingMove)){""")
    # Keep metadata current even if the opening switch is off.
    edit(bg,"  if(snap.fen===lastFen)positionDetectedAt=0;", """  state.analyzed960=state.chess960;
  state.openingMove=snap.openingMove;
  if(snap.fen===lastFen)positionDetectedAt=0;""")
    edit(bg,"if(Number(fields[5]||1)<=3&&all.includes(target))", """const white=fields[1]==='w';
  const rank=fields[0].split('/')[white?7:0].replace(/[1-8]/g,n=>' '.repeat(Number(n)));
  const moveNo=fen===state.fen && state.openingMove!==undefined ? state.openingMove : Number(fields[5]);
  if(Number.isInteger(moveNo)&&moveNo>=1&&moveNo<=3&&rank[4]===(white?'K':'k')&&all.includes(target))""")
    edit(bg," state.live+=' · remaining analysis '", """ state.live=state.live.split(' · remaining analysis ')[0].replace(/ · Automove off$/,'');
 state.live+=' · remaining analysis '""")
    edit(bg,"if(!prefs.automove&&waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}", """if(!prefs.automove&&waitingTimer){
      clearTimeout(waitingTimer);waitingTimer=null;waitingPlan=null;
      state.live=state.live.split(' · remaining analysis ')[0].replace(/ · Automove off$/,'')+' · Automove off';
    }""")
    edit(bg," snap.confidence='recovered';",""" snap.openingMove=state.openingMove??null;
 snap.confidence='recovered';""")
    edit(bg,"function recoverConfirmedPosition(snap,gamePath){", """// Validate the short SAN history against the current board before trusting
// the opening number. During a redraw the list can lag behind the pieces.
let checkedOpeningKey='',checkedOpeningMove=null,checkedKings=[];
function openingNumber(snap){
 if(!snap.openingLine)return snap.openingMove??null;
 const key=JSON.stringify([snap.fen,snap.openingLine]);
 if(key===checkedOpeningKey){snap.validatedKings=checkedKings;return checkedOpeningMove;}
 checkedOpeningKey=key;checkedOpeningMove=snap.openingMove??null;checkedKings=[];
 try{
  const board=new ChessAPosition();
  const kings=[];
  for(const san of snap.openingLine){
   const move=board.move(san,{strict:true});
   if(!move)return checkedOpeningMove;
   if(move.piece==='k')kings.push(move.from+move.to);
  }
  const actual=board.fen().split(' '),expected=snap.fen.split(' ');
  if(actual[0]===expected[0]&&actual[1]===expected[1]&&(checkedOpeningMove===null||checkedOpeningMove===Number(actual[5]))){checkedOpeningMove=Number(actual[5]);snap.validatedKings=checkedKings=kings;}
 }catch(_ignored){return checkedOpeningMove;}
 return checkedOpeningMove;
}
function recoverConfirmedPosition(snap,gamePath){""")
    edit(bg,"  if(lastFen&&snap.confidence==='estimated'", """  snap.openingMove=openingNumber(snap);
  if(lastFen&&snap.confidence==='estimated'""")
    edit(bg,"if((previousChess960&&(!normalStart||forcedChess960))",r"""if(/chess960/i.test(location.pathname||'') ||
     !!document.querySelector?.('[data-variant="chess960"], .variant-chess960') ||
     (previousChess960&&(!normalStart||forcedChess960))""")
