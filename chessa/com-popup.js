// Keep a short, visible explanation even with Debug collapsed.
function practiceStatus(s){
 const hint=$('practiceStatus');
 if(!hint)return;
 const path=typeof s.tabUrl==='string'?s.tabUrl.replace(/^https?:\/\/[^/]+/,'').split(/[?#]/)[0]:'';
 let note='';
 if(!$('enabled').checked)note='Practice paused. Enable ChessA to resume.';
 else if(!path)note='Open your home board.';
 else if(s.boardIssue)note=s.boardIssue;
 else if(s.gameFinished&&/waiting for (?:newgame continuation|the next game) control/i.test(s.postGame||'')&&!/\/puzzles?(?:\/|$)/i.test(path))note='Waiting for New Game. Skipping rematches.';
 else if(!$('automove').checked)note='Automove is off. Suggestions only.';
 else if(s.hours?.moves===false)note='Automove is outside your scheduled hours.';
 else if(s.gameFinished)note=s.postGame||'Practice finished.';
 else if(!s.fen)note=s.live||'Waiting for the practice board…';
 else if(!path.includes('/analysis')&&s.boardOrientation&&s.resolvedSide!==s.boardOrientation&&s.resolvedSide!=='both')
  note='Selected side differs from the bottom. Set Engine plays to Bottom of board for your pieces.';
 else if(/covered|outside the visible|dialog|intro|choose.*bot/i.test(s.lastError||''))note='Start the bot game and keep the board clear of dialogs.';
 else if(s.lastError)note=s.lastError;
 else{
  const side=s.fen.split(' ')[1]==='w'?'white':'black';
  note='Automove · '+(s.resolvedSide==='both'?'both sides':s.resolvedSide||'waiting')+' · '+(side===s.resolvedSide||s.resolvedSide==='both'?(s.thinking?'thinking':'your turn'):'waiting for '+side);
 }
 if(hint.textContent!==note)hint.textContent=note;
}
