"""Keep the opening override separate from any synthetic FEN counters."""
def apply(bg,edit):
    edit(bg," out.source='Rendered board / '",r""" // Only a full FEN or a complete opening scoresheet can establish the
 // move number. An engine FEN with placeholder counters is not evidence.
 const fields=found?found.split(/\s+/):[];
 out.openingMove=fields.length===6 ? Number(fields[5]) : null;
 if(out.openingMove===null && out.fen){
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
     if(complete && out.fen.split(' ')[1]===(n%2?'b':'w'))out.openingMove=1+Math.floor(n/2);
   }
 }
 out.source='Rendered board / '""")
    edit(bg,"  if(snap.fen!==lastFen){", """  if(snap.fen!==lastFen || (prefs.bongcloud && state.openingMove!==snap.openingMove)){""")
    # Keep metadata current even if the opening switch is off.
    edit(bg,"  if(snap.fen===lastFen)positionDetectedAt=0;", """  state.openingMove=snap.openingMove;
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
