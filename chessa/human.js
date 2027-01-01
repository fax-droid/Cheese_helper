// Practice targets are product tuning labels, not measured pool ratings.
// Maia levels are human training groups, not ratings for a chess engine.
(()=>{
 const clamp=n=>Math.min(21,Math.max(1,Math.round(Number(n)||1)));
 const curves={
  maia:[700,825,950,1100,1250,1450],human:[700,950,1250,1550,1900,2250],
  'built-in':[400,650,900,1200,1550,1800],patricia:[800,1150,1500,1950,2400,2900],
  stockfish:[850,1200,1650,2000,2500,3100],reckless:[800,1150,1550,2000,2450,3000],
  rodent:[550,900,1250,1650,2100,2600],zahak:[600,950,1350,1750,2200,2700]
 };
 function estimate(key,level,scale){
  if(!Object.hasOwn(curves,key))return null;
  const n=key==='maia'&&scale!==21?1+(level-1)*2.5:level;
  const p=(clamp(n)-1)/4,i=Math.min(4,Math.floor(p)),a=curves[key];
  return 25*Math.round((a[i]+(a[i+1]-a[i])*(p-i))/25);
 }
 function maiaLevel(level){return Math.min(9,1+Math.round((clamp(level)-1)*.52));}
 function choose({level,fen,maia,best,legal,random=Math.random}){
  if(!Array.isArray(legal)||!legal.length)return null;
  if(!legal.includes(maia))return legal.includes(best)?best:legal[0];
  if(!legal.includes(best)||best===maia)return maia;
  const skill=(clamp(level)-1)/20;
  // Prefer learned policy in ordinary openings. Invest more calculation in
  // checks, promotions and low-material endings.
  let factor=+(fen.split(' ')[5]||1)<=6?.5:1;
  try{
   const b=new ChessAPosition(fen);
   if(b.isCheck()||best.length===5)factor=1.35;
   else if(fen.split(' ')[0].replace(/[^a-z]/ig,'').length<=10)factor=1.15;
  }catch(_err){}
  return random()<Math.min(.85,.75*skill*skill*factor)?best:maia;
 }
 globalThis.ChessAHuman={maiaLevel,choose,estimate};
})();