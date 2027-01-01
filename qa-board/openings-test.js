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