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