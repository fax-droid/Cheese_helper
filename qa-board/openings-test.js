const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const env={};for(const p of process.argv.slice(2))vm.runInNewContext(fs.readFileSync(p,'utf8'),env);
const api=env.ChessAOpenings,b=new env.ChessAPosition(),fen=b.fen();
for(const {id} of api.list){
 const pos=new env.ChessAPosition();
 for(let n=0;n<16;n++){const selected=api.pick(pos.fen(),[id],false,()=>0);if(!selected){assert(n>0);break}pos.move(selected.move);}
}
assert.equal(api.pick(fen,['italian'],true,()=>0),null);
assert.equal(api.pick(fen,['italian'],false,()=>.99),null);
assert.equal(api.pick(fen,[],false,()=>0),null);
console.log('PASS',api.list.length,'legal opening lines and optional bypass');
for(const knight of ['Nc3','Nd2']){
 const b=new env.ChessAPosition();
 for(const san of ['e4','c6','d4','d5',knight,'dxe4','Nxe4','Nf6','Ng5','h6'])b.move(san,{strict:true});
 assert.equal(api.pick(b.fen(),['alien'],false,()=>0).move,'g5f7');
 assert.equal(api.pick(b.fen(),['alien'],true,()=>0),null);
 assert.equal(api.pick(b.fen(),['alien'],false,()=>.9),null);
 b.move('Nxf7');b.move('Kxf7');
 assert.equal(api.pick(b.fen(),['alien'],false,()=>0).move,'g1f3');
}
console.log('PASS Alien Gambit via both Nc3 and Nd2');
// Compare the complete legal routes with and without observed castling
// rights, including positions in which the book calls for O-O.
function omitRights(fen){
 const parts=fen.split(' ');parts[2]='-';return parts.join(' ');
}
assert.equal(new Set(api.list.map(x=>x.id)).size,33);
let plies=0,castles=0;
for(const {id} of api.list){
 const pos=new env.ChessAPosition();
 for(let n=0;n<24;n++){
  const actual=pos.fen(),choice=api.pick(actual,[id],false,()=>0);
  if(!choice)break;
  const reduced=omitRights(actual);
  const fallback=api.pick(reduced,[id],false,()=>0,true);
  const move=pos.move(choice.move);plies++;
  if(move.san.startsWith('O-O')){
   castles++;assert.equal(fallback,null,id+' castle without rights');
  }else{
   assert.equal(fallback?.move,choice.move,id+' unknown rights '+n);
   new env.ChessAPosition(reduced).move(fallback.move);
  }
 }
}
assert.ok(castles>0);
console.log('PASS',plies,'opening plies,',castles,'unproven castles withheld');
const after=new env.ChessAPosition();after.move('e4');
const reduced=omitRights(after.fen());
assert.equal(api.pick(reduced,['najdorf'],false,()=>0),null);
assert.equal(api.pick(reduced,['najdorf'],false,()=>0,true).move,'c7c5');
assert.equal(api.pick(reduced,['najdorf'],true,()=>0,true),null);
assert.equal(api.pick(reduced,['london'],false,()=>0,true),null);
assert.equal(api.pick(fen.replace(/ 1$/,' 13'),['italian'],false,()=>0),null);
assert.equal(api.pick(fen,['italian'],false,()=>.8),null);
assert.equal(api.pick(fen,['italian'],false,()=>.7999).move,'e2e4');
const rolls=Array.from({length:100},(_,i)=>api.pick(reduced,['najdorf'],false,()=>i/100,true));
assert.equal(rolls.filter(Boolean).length,80);
const both=new Set();
for(const second of [0,.9999]){
 const stream=[0,second];
 both.add(api.pick(after.fen(),['najdorf','alien'],false,()=>stream.shift()).move);
}
assert.deepEqual([...both].sort(),['c7c5','c7c6']);
console.log('PASS 80/100 fixed rolls, two selections, unmatched positions, late positions and Chess960');
