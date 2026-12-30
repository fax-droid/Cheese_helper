// Test-only event timestamps. No scheduling or move data is changed.
{
 const arm=armWaitingPlan,attempt=tryAutoMove;
 const timings=[];
 state.testTimings=timings;
 armWaitingPlan=function(plan){
  const before=Date.now();
  const r=arm(plan);
  timings.push({id:plan.requestId,arm:before,due:plan.armedDueAt,queued:plan.queuedAt,extra:plan.rawExtraDelayMs,
    analysis:plan.analysisAt,method:state.strengthMethod,move:plan.move,attempts:[]});
  return r;
 };
 tryAutoMove=function(...args){
   const row=timings.findLast(x=>x.id===args[3]);
   if(row)row.attempts.push(Date.now());
   return attempt(...args);
 };
}