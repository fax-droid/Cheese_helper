// The packager embeds one table per edition. Report measured Rapid move-quality
// comparisons with support limits. Human/reference and engine uncertainty remain.
(()=>{
 const clamp=n=>Math.min(21,Math.max(1,Math.round(Number(n)||1)));
 function reading(key,level,scale=false){
  const curves=scale?globalThis.ChessAScale:globalThis.ChessACalibration;
  if(!curves||!Object.hasOwn(curves,key))return null;
  const [rating,edge,lo,hi,loss,rate=0]=curves[key][clamp(level)-1];
  return {rating,edge,lo,hi,loss,rate};
 }
 function estimate(key,level){return reading(key,level)?.rating??null;}
 function label(key,level,scale=false){
  const r=reading(key,level,scale);
  if(!r)return 'Unrated';
  return (r.edge===1?'≥ ':r.edge===-1?'≤ ':'≈ ')+r.rating;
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
 function adjust(pos,legal,rate,random=Math.random){
  if(!(rate>0)||!legal.length||random()>=rate)return null;
  const weight=m=>1+Number(pos.b[m.t]!=='.')+Number(m.prom==='q');
  let sample=random()*legal.reduce((s,m)=>s+weight(m),0);
  for(const move of legal)if((sample-=weight(move))<0)return move;
  return legal.at(-1);
 }
 globalThis.ChessAHuman={maiaLevel,choose,estimate,reading,label,adjust};
})();