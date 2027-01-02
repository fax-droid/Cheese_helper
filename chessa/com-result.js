// Inlined into both the reader and the click handler. Recheck the same
// visible evidence immediately before using any post-game control.
function finishedBoard(black){
 const visible=el=>shown(el)&&!el.closest('[aria-hidden=true],[inert]');
 const read=el=>{
  const label=String(el||'').trim().replace(/\s+/g,' ').replace(/[–—−]/g,'-');
  if(/^(white|black|draw)$/i.test(label))return label.toLowerCase();
  if(/(?:^|\s)1\s*-\s*0(?:\s|$)|white (?:wins?|won|is victorious)|weiß (?:gewinnt|hat gewonnen)/i.test(label))return 'white';
  if(/(?:^|\s)0\s*-\s*1(?:\s|$)|black (?:wins?|won|is victorious)|schwarz (?:gewinnt|hat gewonnen)/i.test(label))return 'black';
  if(/draw|stalemate|remis|patt|(?:½|1\/2)\s*-\s*(?:½|1\/2)/i.test(label))return 'draw';
  if(/you (?:win|won)|du hast gewonnen/i.test(label))return black?'black':'white';
  if(/you (?:lose|lost)|du hast verloren/i.test(label))return black?'white':'black';
  return '';
 };
 const result=el=>{
  if(!el)return '';
  for(const node of [el,...el.querySelectorAll('[data-cy="game-over-header"],.game-over-modal-header-component,[data-result],h1,h2')]){
   if(!visible(node))continue;
   const value=read(node.dataset.result)||read(node===el?node.childElementCount?'':node.textContent:node.textContent);
   if(value)return value;
  }
  return read(el.innerText);
 };
 const modal='.game-over-modal-shell-container,.game-over-modal-container,.game-over-modal-content,.modal-game-over-component,[data-cy="game-over-modal-content"]';
 const header='[data-cy="game-over-header"],.game-over-modal-header-component';
 const side='#board-layout-sidebar,.board-layout-sidebar,.game-over-actions,.game-over-modal-buttons,[data-cy="game-over-actions"]';
 const marker=[...document.querySelectorAll(modal+','+header)].find(visible);
 const dialog=marker&&(marker.closest(modal+', [role="dialog"]')||marker.parentElement);
 const score=!/\/analysis(?:\/|$)/i.test(location.pathname)&&[...document.querySelectorAll('wc-simple-move-list .game-result,wc-move-list .game-result,.move-list .game-result')].find(el=>visible(el)&&result(el));
 const scopes=new Set([dialog,score?.closest(side+',wc-simple-move-list,wc-move-list,.move-list')]);
 if(marker||score)for(const el of document.querySelectorAll(side))if(visible(el))scopes.add(el);
 return {finished:!!(marker||score),winner:result(marker)||result(score),scopes:[...scopes].filter(el=>el&&el!==document.body&&el!==document.documentElement)};
}
