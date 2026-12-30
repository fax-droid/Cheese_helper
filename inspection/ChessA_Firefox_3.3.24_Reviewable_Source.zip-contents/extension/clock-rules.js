'use strict';
// Parse the text shown in a Lichess-style game clock without consulting page APIs.
// Unsupported or ambiguous formats return null, so missing clocks cannot trigger
// the configured low-clock mode accidentally.
const ChessClockRules = Object.freeze({
 parse(raw){
  const text=String(raw??'').replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\s+/g,'').replace(',', '.');
  if(!text)return null;
  if(/^\d{1,3}:\d{2}(?:\.\d{1,2})?$/.test(text)){
   const [m,s]=text.split(':').map(Number);
   return s<60?m*60+s:null;
  }
  if(/^\d{1,2}:\d{2}:\d{2}(?:\.\d{1,2})?$/.test(text)){
   const [h,m,s]=text.split(':').map(Number);
   return m<60&&s<60?h*3600+m*60+s:null;
  }
  return null;
 },
 selectedSeconds(snap,choice,fen){
  if(!snap||!['white','black'].includes(snap.orientation))return null;
  let color=choice;
  if(color==='top')color=snap.orientation==='white'?'black':'white';
  if(color==='bottom')color=snap.orientation;
  if(color==='both'){
   const side=String(fen||'').split(' ')[1];
   color=side==='w'?'white':side==='b'?'black':'';
  }
  if(color!=='white'&&color!=='black')return null;
  const slot=color===snap.orientation?'clockBottom':'clockTop';
  return this.parse(snap[slot]);
 },
 // Both durations are divided independently; the default divisor keeps
 // existing installations' 10-second / 2x behavior unchanged.
 budget(ms,active,divisor=2){return Math.max(0,Math.floor((Number(ms)||0)/(active?divisor:1)));},
 delay(seconds,active,divisor=2){return Math.max(0,(Number(seconds)||0)/(active?divisor:1));}
});
