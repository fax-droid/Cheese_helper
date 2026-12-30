// Pure chess move verification helpers, used solely to predict the expected board.
'use strict';
var ChessMoveCheck=(()=>{
const DIR={n:[-33,-31,-18,-14,14,18,31,33],b:[-17,-15,15,17],r:[-16,-1,1,16],k:[-17,-16,-15,-1,1,15,16,17]};
const within=i=>i>=0&&i<128&&!(i&0x88);
const color=p=>p==='.'||!p?0:p===p.toUpperCase()?1:-1;
const square=i=>'abcdefgh'[i&7]+(8-(i>>4));
const idx=s=>(8-Number(s[1]))*16+'abcdefgh'.indexOf(s[0]);
const uci=m=>square(m.f)+square(m.t)+(m.prom||'');
function fenRead(str,forceChess960=false){
 const p=str.trim().split(/\s+/);if(p.length<4||!['w','b'].includes(p[1]))throw Error('Bad FEN');
 const b=Array(128).fill('.'), rows=p[0].split('/');if(rows.length!==8)throw Error('Bad ranks');
 rows.forEach((row,r)=>{let c=0;for(const x of row){if(/^[1-8]$/.test(x))c+=Number(x);else{if(!/^[PNBRQKpnbrqk]$/.test(x)||c>=8)throw Error('Bad piece');b[16*r+c++]=x;}}if(c!==8)throw Error('Bad rank size');});
 if(b.filter(x=>x==='K').length!==1||b.filter(x=>x==='k').length!==1)throw Error('Missing king');
 const rights=p[2];if(!/^(?:-|[KQkqA-Ha-h]{1,8})$/.test(rights))throw Error('Bad castling rights');
 const kings=[b.indexOf('K'),b.indexOf('k')],rooks=[-1,-1,-1,-1];
 let c=0,chess960=!!forceChess960||/[A-Ha-h]/.test(rights);
 const home=[112,0];
 // X-FEN KQkq may also describe a Chess960 board. Detect a nonstandard
 // castling king/rook, while preserving the normal 518/startpos convention.
 for(let s=0;s<2;s++){
  const k=kings[s],row=home[s],r=s?'r':'R',symbols=s?['k','q']:['K','Q'];
  if(k>>4 !== row>>4)continue;
  if(rights.includes(symbols[0])&&(k!==row+4||b[row+7]!==r))chess960=true;
  if(rights.includes(symbols[1])&&(k!==row+4||b[row]!==r))chess960=true;
 }
 for(let s=0;s<2;s++){
  const k=kings[s],row=home[s],r=s?'r':'R',file=k&7,sign=s?-1:1;
  for(const ch of rights==='-'?'':rights){
   if(s ? ch!==ch.toLowerCase(): ch!==ch.toUpperCase())continue;
   let rf=-1,wing=-1;
   const direct=/^[a-hA-H]$/.test(ch);
   if(direct){rf=row+'abcdefgh'.indexOf(ch.toLowerCase());wing=(rf&7)>file?0:1;}
   else if(ch===(s?'k':'K')||ch===(s?'q':'Q')){
    wing=(ch.toLowerCase()==='k'?0:1);
    if(!chess960)rf=row+(wing===0?7:0);
    else{
     // X-FEN K/Q refer to the outermost rook on the king's side.
     const files=Array.from({length:8},(_,i)=>i).filter(i=>b[row+i]===r&&(wing===0?i>file:i<file));
     if(files.length)rf=row+(wing===0?Math.max(...files):Math.min(...files));
    }
   }else continue;
   if(rf<0||rf===k)continue;
   const bit=1<<(s*2+wing);
   c|=bit;rooks[s*2+wing]=rf;
  }
 }
 return {b,t:p[1]==='w'?1:-1,c,rooks,chess960,ep:p[3]==='-'?-1:idx(p[3]),half:+p[4]||0,full:+p[5]||1};
}
function addCastles(s,f,out){
 if(inCheck(s))return;
 const side=s.t===1?0:1, row=side?0:112, rook=side?'r':'R';
 if((f>>4)!==(row>>4))return;
 for(let wing=0;wing<2;wing++){
  const bit=1<<(side*2+wing),rf=s.rooks?.[side*2+wing]??-1;
  if(!(s.c&bit)||rf<0||s.b[rf]!==rook||(rf>>4)!==(row>>4))continue;
  const kt=row+(wing===0?6:2),rt=row+(wing===0?5:3);
  const range=(a,b)=>{let result=[a];const d=Math.sign(b-a);while(a!==b){a+=d;result.push(a);}return result;};
  const kingPath=range(f,kt),rookPath=range(rf,rt);
  if(kingPath.some(x=>x!==f&&x!==rf&&s.b[x]!=='.')||
     rookPath.some(x=>x!==rf&&x!==f&&s.b[x]!=='.'))continue;
  // Check each king transit with the king and participating rook cleared.
  // Also check the final combined position via legal() after move().
  const empty=s.b.slice();empty[f]='.';empty[rf]='.';
  if(kingPath.slice(1).some(x=>{const next=empty.slice();next[x]=side?'k':'K';return attacked({b:next},x,-s.t);})){continue;}
  out.push({f,t:s.chess960?rf:kt,prom:'',flag:'castle',rf,rt,kt});
 }
}
function attacked(s,x,by){
 for(let f=0;f<128;f++){if(!within(f)||color(s.b[f])!==by)continue;
  const p=s.b[f].toLowerCase();
  if(p==='p'){if(x===f-16*by-1||x===f-16*by+1)return true;continue;}
  const ds=p==='q'?DIR.b.concat(DIR.r):DIR[p];
  for(const d of ds)for(let t=f+d;within(t);t+=d){if(t===x)return true;if(s.b[t]!=='.'||p==='n'||p==='k')break;}
 }return false;
}
const inCheck=(s,side=s.t)=>attacked(s,s.b.indexOf(side===1?'K':'k'),-side);
function move(s,m){
 const b=s.b.slice(),p=b[m.f],taken=m.flag==='castle'?'.':b[m.t];let c=s.c;
 if(m.flag==='castle'){
  b[m.f]='.';b[m.rf]='.';b[m.kt]=p;b[m.rt]=s.t===1?'R':'r';
 }else{
  b[m.f]='.';b[m.t]=m.prom?(s.t===1?m.prom.toUpperCase():m.prom):p;
  if(m.flag==='ep')b[m.t+16*s.t]='.';
 }
 if(p==='K')c&=~3;if(p==='k')c&=~12;
 for(let i=0;i<4;i++)if((p.toLowerCase()==='r'&&m.f===s.rooks?.[i])||
  (taken.toLowerCase()==='r'&&m.t===s.rooks?.[i]))c&=~(1<<i);
 return {b,t:-s.t,c,rooks:s.rooks,chess960:s.chess960,
  ep:p.toLowerCase()==='p'&&Math.abs(m.t-m.f)===32?(m.t+m.f)/2:-1,
  half:p.toLowerCase()==='p'||taken!=='.'||m.flag==='ep'?0:s.half+1,full:s.full+(s.t===-1?1:0)};
}
function pseudo(s,captures=false){
 const out=[];
 for(let f=0;f<128;f++){if(!within(f)||color(s.b[f])!==s.t)continue;
  const p=s.b[f].toLowerCase();
  const add=(t,flag='')=>{if(s.b[t].toLowerCase()==='k')return;
   if(p==='p'&&((t>>4)===0||(t>>4)===7))for(const prom of ['q','r','b','n'])out.push({f,t,prom,flag});
   else out.push({f,t,prom:'',flag});};
  if(p==='p'){
   const t=f-16*s.t;
   if(!captures&&within(t)&&s.b[t]==='.'){add(t);const u=t-16*s.t;if((f>>4)===(s.t===1?6:1)&&s.b[u]==='.')add(u);}
   else if(captures&&within(t)&&s.b[t]==='.'&&((t>>4)===0||(t>>4)===7))add(t);
   for(const d of [-1,1]){const u=t+d;if(!within(u))continue;
    if(color(s.b[u])===-s.t)add(u);
    else if(u===s.ep&&s.b[u]==='.'&&s.b[u+16*s.t]===(s.t===1?'p':'P'))add(u,'ep');}
  }else{
   const ds=p==='q'?DIR.b.concat(DIR.r):DIR[p];
   for(const d of ds)for(let t=f+d;within(t);t+=d){
    if(color(s.b[t])===s.t)break;
    if(!captures||s.b[t]!=='.')add(t);
    if(s.b[t]!=='.'||p==='n'||p==='k')break;
   }
   if(!captures&&p==='k')addCastles(s,f,out);
  }
 }
 return out;
}
function legal(s,captures=false){return pseudo(s,captures).filter(m=>!inCheck(move(s,m),s.t));}

// A FIDE dead position has no possible sequence of legal moves ending in mate.
// Do not confuse this with "cannot force mate": two knights, opposite-color
// bishops, or a minor piece on each side can still allow a cooperative mate.
function deadPosition(s){
 let knights=0,bishops=0,bishopShade=-1;
 for(let i=0;i<128;i++){
  if(!within(i))continue;
  const p=s.b[i].toLowerCase();
  if(p==='p'||p==='r'||p==='q')return false;
  if(p==='n'){if(++knights>1)return false;}
  if(p==='b'){
   bishops++;
   const shade=((i>>4)+(i&7))&1;
   if(bishopShade!==-1&&shade!==bishopShade)return false;
   bishopShade=shade;
  }
 }
 return knights===0 || (knights===1&&bishops===0);
}
function toPlacement(s){
 let rows=[];for(let r=0;r<8;r++){let line='',empty=0;for(let f=0;f<8;f++){const p=s.b[r*16+f];if(p==='.')empty++;else{if(empty){line+=empty;empty=0;}line+=p;}}if(empty)line+=empty;rows.push(line);}
 return rows.join('/');
}
return {fenRead,legal,uci,move,toPlacement,deadPosition};
})();
if(typeof module!=='undefined')module.exports=ChessMoveCheck;
