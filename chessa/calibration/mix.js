const fs=require('fs'),vm=require('vm');
const plan=JSON.parse(fs.readFileSync(0,'utf8'));
// All source positions are prefiltered and verified to be outside check.
const env={ChessAPosition:class {isCheck(){return false;}}};
for(const name of ['human','controller'])vm.runInNewContext(fs.readFileSync('chessa/'+name+'.js','utf8'),env);
const out={maia:[],'human-full':[],'human-compact':[]};
const h=env.ChessAHuman;
for(const k in out)for(let level=1;level<=21;level++){
 const row=[];
 for(const [i,fen] of plan.fens.entries()){
  const counts={},best=plan[k.split('-')[1]]?.[i];
  for(let n=0;n<400;n++){
   const random=()=>(n+.5)/400;
   const model=k==='maia'?env.maiaModel(level,random):h.maiaLevel(level);
   const maia=plan.models[model-1][i];
   const move=k==='maia'?maia:h.choose({level,fen,maia,best,legal:[maia,best],random});
   counts[move]=(counts[move]||0)+1;
  }
  row.push(counts);
 }
 out[k].push(row);
}
console.log(JSON.stringify(out));