/* Reproducible Patricia WASM benchmark harness.
 * Usage: node tests/benchmark-patricia-build.cjs [engine-js] [movetime-ms]
 * The engine JS must expose the current UCI/Asyncify createPatricia interface.
 */
const path=require('node:path');
const create=require(path.resolve(process.argv[2]||'extension/engine/patricia.js'));
const budget=Math.max(10,Number(process.argv[3]||250));
const fens=[
 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
 'r1bq1rk1/pp2b1pp/n1pp1n2/3P1p2/2P1p3/2N1P2N/PP2BPPP/R1BQ1RK1 b - - 2 10',
 '4rrk1/2p1b1p1/p1p3q1/4p3/2P2n1p/1P1NR2P/PB3PP1/3R1QK1 b - - 2 24',
 '8/8/1p2k1p1/3p3p/1p1P1P1P/1P2PK2/8/8 w - - 3 54',
];
let q=[],waiter=null,lines=[];
function send(s){if(waiter){const w=waiter;waiter=null;w(s);}else q.push(s)}
function wait(pred,ms=20000){return new Promise((res,rej)=>{const st=Date.now();const t=setInterval(()=>{const x=lines.find(pred);if(x){clearInterval(t);res(x)}else if(Date.now()-st>ms){clearInterval(t);rej(Error('timeout '+lines.slice(-5).join('|')))}},2)})}
(async()=>{
 const mod=await create({print:s=>lines.push(String(s)),printErr:()=>{},readCommand:()=>q.length?Promise.resolve(q.shift()):new Promise(r=>waiter=r)});mod.callMain([]);
 send('uci');send('isready');await wait(x=>x==='readyok');send('setoption name Skill_Level value 21');send('setoption name MultiPV value 1');send('setoption name Move_Overhead value 0');
 const rows=[];
 for(const fen of fens){
  lines=[];send('position fen '+fen);const start=performance.now();send('go movetime '+budget);await wait(x=>x.startsWith('bestmove '),budget+15000);const elapsed=performance.now()-start;
  const infos=lines.filter(x=>/^info\s/.test(x));const last=[...infos].reverse().find(x=>/\bnodes\s+\d+/.test(x))||'';
  const nodes=Number(/\bnodes\s+(\d+)/.exec(last)?.[1]||0),depth=Number(/\bdepth\s+(\d+)/.exec(last)?.[1]||0),best=/^bestmove\s+(\S+)/.exec(lines.find(x=>x.startsWith('bestmove '))||'')?.[1]||'';
  rows.push({budget_ms:budget,elapsed_ms:+elapsed.toFixed(1),nodes,depth,nps:elapsed?Math.round(nodes*1000/elapsed):0,best});
 }
 console.log(JSON.stringify({engine:path.resolve(process.argv[2]||'extension/engine/patricia.js'),budget_ms:budget,rows,mean_nps:Math.round(rows.reduce((a,x)=>a+x.nps,0)/rows.length),mean_depth:+(rows.reduce((a,x)=>a+x.depth,0)/rows.length).toFixed(2)},null,2));
 process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
