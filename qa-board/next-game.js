// A dismissed modal, a stale button and a replacement button can all occur
// without changing URL. Keep the same board and move audit for each game.
window.hits=[];
window.finishRound=(style,position,legal)=>{
 const com=!!window.updatePosition;
 const panel=document.createElement('section');
 panel.id='follow-test';
 const result=com?'White wins':'1-0';
 if(com){
  panel.id='board-layout-sidebar';
  panel.innerHTML=style==='score'?
   '<wc-simple-move-list><span class="game-result">1-0</span></wc-simple-move-list><div class="game-over-actions"></div>':
   '<div data-cy="game-over-header">White wins</div><div class="game-over-actions"></div>';
  document.body.append(panel);
 }else{
  panel.innerHTML='<div class="result-wrap"><p class="result">'+result+'</p></div><div class="follow-up"></div>';
  document.querySelector('.round__app').append(panel);
 }
 const controls=panel.lastElementChild;
 const add=(parent,label,hit)=>{
  const button=document.createElement('button');
  button.textContent=label;
  button.onclick=()=>hits.push(hit);
  parent.append(button);return button;
 };
 const nav=document.createElement('nav');
 panel.before(nav);
 add(nav,'Next tournament game','unrelated');
 add(controls,'New game','hidden').style.visibility='hidden';
 add(controls,'New game','disabled').setAttribute('aria-disabled','true');
 add(controls,'Rematch','offer');
 const play=()=>{
  const button=add(controls,com?'New\nGame (3 min)':'New game','start');
  if(style==='score'&&com){
   button.dataset.cy='game-over-new-game-button';
   button.textContent='3 | 2';
  }
  button.addEventListener('click',()=>{
   // The old board can remain visible during matchmaking.
   panel.remove();nav.remove();
   setTimeout(()=>com?window.updatePosition(position,legal):window.updateRound(position,legal),550);
  });
 };
 if(style==='stale'){
  const stale=add(controls,'New game','stale');
  stale.addEventListener('click',()=>{
   panel.hidden=true;
   setTimeout(()=>panel.hidden=false,850);
  });
  window.replaceStale=()=>{stale.remove();play()};
 }else if(style==='late'){
  if(!com)controls.replaceChildren();
  setTimeout(play,1950);
 }else play();
};
