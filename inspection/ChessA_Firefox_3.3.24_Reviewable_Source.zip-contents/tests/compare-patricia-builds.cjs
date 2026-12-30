'use strict';
// Paired, alternating-order independent-process comparison. No binary promotion.
// node tests/compare-patricia-builds.cjs baseline.js candidate.js [repetitions=7] [budgets=50,120,250,500,1000,1500]
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const [base,candidate]=process.argv.slice(2,4);
if(!base||!candidate)throw Error('Supply baseline.js and candidate.js');
const repeats=Number(process.argv[4]||7);
const budgets=(process.argv[5]||'50,120,250,500,1000,1500').split(',').map(Number);
if(!Number.isInteger(repeats)||repeats<2||repeats>100||budgets.some(x=>!Number.isFinite(x)||x<10||x>15000))throw Error('Invalid benchmark settings');
const files={baseline:path.resolve(base),candidate:path.resolve(candidate)};
const runs=[];
for(const budget of budgets)for(let i=0;i<repeats;i++){
 for(const name of i%2?['candidate','baseline']:['baseline','candidate']){
  const start=performance.now();
  const r=spawnSync(process.execPath,[path.join(__dirname,'benchmark-patricia-build.cjs'),files[name],String(budget)],{encoding:'utf8',timeout:Math.max(60000,budget*10+30000),maxBuffer:4*1024*1024});
  if(r.error||r.status!==0)throw Error(`${name}: ${r.error||r.stderr||r.stdout}`);
  runs.push({name,repeat:i,budget_ms:budget,process_elapsed_ms:performance.now()-start,result:JSON.parse(r.stdout)});
 }
}
function median(xs){xs=[...xs].sort((a,b)=>a-b);const n=xs.length;return n%2?xs[n>>1]:(xs[n/2-1]+xs[n/2])/2}
const summary=budgets.map(budget=>{
 const a=runs.filter(r=>r.budget_ms===budget&&r.name==='baseline');
 const b=runs.filter(r=>r.budget_ms===budget&&r.name==='candidate');
 const ratios=a.map((r,i)=>b[i].result.mean_nps/r.result.mean_nps);
 return {budget_ms:budget,paired_median_nps_ratio:median(ratios),min_ratio:Math.min(...ratios),max_ratio:Math.max(...ratios),baseline_median_depth:median(a.map(r=>r.result.mean_depth)),candidate_median_depth:median(b.map(r=>r.result.mean_depth))};
});
console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,files,repeats,mode:'screening-only; not strength proof or release approval',summary,runs},null,2));
