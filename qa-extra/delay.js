{
 const samples=100000;
 for(const [a,b] of [[0,2],[0.1,0.9],[1.2,4.7],[0,0],[2,2]]){
  const bins=Array(10).fill(0);
  let min=Infinity,max=0,sum=0;
  const normalized=normalizeSettings({delayFrom:a,delayTo:b});
  for(let i=0;i<samples;i++){
   const ms=randomDelayMs(normalized.delayFrom,normalized.delayTo);
   if(ms<a*1000||ms>b*1000)throw Error('Delay out of range '+ms);
   min=Math.min(min,ms);max=Math.max(max,ms);sum+=ms;
   bins[a===b?0:Math.min(9,Math.floor((ms-a*1000)*10/((b-a)*1000)))]++;
  }
  await report({step:'delay',a,b,samples,min,max,mean:sum/samples,bins});
  if(a!==b&&bins.some(n=>Math.abs(n-samples/10)>samples*.006))throw Error('Nonuniform delays');
 }
}