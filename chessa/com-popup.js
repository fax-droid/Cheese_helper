// Keep a short, visible explanation even with Debug collapsed.
function practiceStatus(s){
 const hint=$('practiceStatus');
 if(!hint)return;
 const path=typeof s.tabUrl==='string'?s.tabUrl.replace(/^https?:\/\/[^/]+/,'').split(/[?#]/)[0]:'';
 let note='';
 if(!$('enabled').checked)note='Practice paused. Enable ChessA to resume.';
 else if(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?game(?:\/|$)/i.test(path))note='No practice board here. For bots, open Play → Computer.';
 else if(!path||!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:play\/computer|analysis|practice|puzzles?)(?:\/|$)/i.test(path))note='Open Play → Computer, Analysis or a solo puzzle.';
 else if(!$('automove').checked)note='Automove is off. Suggestions only.';
 else if(s.hours?.moves===false)note='Automove is outside your scheduled hours.';
 else if(s.gameFinished)note='Practice finished.';
 else if(!s.fen)note=s.live||'Waiting for the practice board…';
 else if(/\/play\/computer/.test(path)&&s.boardOrientation&&s.resolvedSide!==s.boardOrientation&&s.resolvedSide!=='both')
  note='Selected side differs from the bottom. Set Engine plays to Bottom of board for your pieces.';
 else if(/covered|outside the visible|dialog|intro|choose.*bot/i.test(s.lastError||''))note='Start the bot game and keep the board clear of dialogs.';
 else if(s.lastError)note=s.lastError;
 else{
  const side=s.fen.split(' ')[1]==='w'?'white':'black';
  note='Automove · '+(s.resolvedSide==='both'?'both sides':s.resolvedSide||'waiting')+' · '+(side===s.resolvedSide||s.resolvedSide==='both'?(s.thinking?'thinking':'your turn'):'waiting for '+side);
 }
 if(hint.textContent!==note)hint.textContent=note;
}
