const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const env={};
vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8'),env);
const h=env.ChessAHuman;
for(const key of ['human','maia','stockfish','reckless','rodent','zahak','patricia','built-in']){
 let last=0;
 for(let level=1;level<=21;level++){
  const n=h.estimate(key,level,21);
  assert(n>=last&&n>0);last=n;
  assert(h.maiaLevel(level)>=1&&h.maiaLevel(level)<=9);
  const position={fen:'x w - - 0 7',level,maia:'a2a3',best:'a2a4',legal:['a2a3','a2a4']};
  assert(position.legal.includes(h.choose(position)));
  assert.equal(h.choose({...position,maia:'bad'}),'a2a4');
 }
}
assert.equal(h.estimate('custom',11),null);
console.log('PASS 168 practice ratings, level selection, legal fallback');