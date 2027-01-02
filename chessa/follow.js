// A tab can become active before its board mounts. Never let a late read
// from an old tab take ownership from the currently focused board.
let practiceTabTimer;
function revisit(id,n){
 clearTimeout(practiceTabTimer);
 if(n<5)practiceTabTimer=setTimeout(()=>followPracticeTab(id,n+1).catch(()=>{}),300*(n+1));
}
async function followPracticeTab(id,n=0){
 if(!Number.isInteger(id)||!prefs.enabled||!anyAllowed())return;
 if(id===state.tabId){if(!n)requestFastPoll(15);return;}
 const active=await getFocusedGameTab();
 if(active?.id!==id||!classifyGameTab(active.url).ok)return;
 if(movePending){revisit(id,n);return;}
 const found=await snapshot(id,active).catch(()=>null);
 if(!found?.placement||found.page!==active.url){revisit(id,n);return;}
 const check=await getFocusedGameTab();
 if(check?.id!==id||check.url!==active.url||state.tabId===id||!prefs.enabled||!anyAllowed())return;
 if(movePending){revisit(id,n);return;}
 releaseTabProtection().catch(()=>{});resetEngine();state.tabId=id;state.tabUrl=active.url;
 state.fen='';state.suggestion='';state.live='Following the selected board…';
 requestFastPoll(20);
}
browser.tabs.onUpdated.addListener((id,change,tab)=>{
 if(change.status==='complete'&&tab?.active)initialized.then(()=>followPracticeTab(id)).catch(()=>{});
});
