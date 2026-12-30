"""ChessA 3.3.24 puzzle transition fixes, with regression cases for the upstream suite."""
from pathlib import Path

def patch(text):
    def edit(old,new):
        nonlocal text
        if text.count(old)!=1:
            raise ValueError('Puzzle patch anchor missing or ambiguous: '+old)
        text=text.replace(old,new,1)
    edit('function markPuzzleContinuation(tabId,gameKey){','function markPuzzleContinuation(tabId,gameKey,completedPlacement){')
    edit("placement:state.fen.split(' ')[0],startedAt:Date.now()", "placement:completedPlacement||state.fen.split(' ')[0],startedAt:Date.now()")
    edit("markPuzzleContinuation(tabId,observation.gameKey);","markPuzzleContinuation(tabId,observation.gameKey,observation.placement);")
    edit("gameKey:snap.postGameKey||'',reason:''","gameKey:snap.postGameKey||'',placement:snap.placement,reason:''")
    edit("const changedAfterContinue=pendingId&&!!snap.placement", "const changedAfterContinue=pendingId&&!snap.inputBusy&&!!snap.placement")
    edit("const replacedWithoutId=confirmedReplacement&&!isStablePuzzleId(pending.id);", """// The old metadata can disappear entirely after Continue. Require a second
 // complete, idle observation of the changed placement and the board key
 // computed by inspectLocalPage before clearing an earlier stable ID.
 const replacedWithoutId=confirmedReplacement&&
   (!isStablePuzzleId(pending.id)||id==='board:'+snap.placement);""")
    return text

def apply(root):
    root=Path(root)
    src=root/'extension'/'background.js'
    src.write_text(patch(src.read_text(encoding='utf-8')),encoding='utf-8')
    test=root/'tests'/'puzzle-transition.test.js'
    if test.exists():
        with test.open('a', encoding='utf-8') as f:f.write(TESTS)

TESTS=r"""
test('after Continue a missing metadata link yields to a confirmed stable replacement board',async()=>{
 const h=harness();
 const pos='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
 const next=snap('board:'+pos,{placement:pos,fen:pos+' w KQkq - 0 1'});
 h.ctx.nextSnapshot=next;
 h.run(`prefs.enabled=true;prefs.engineType='built-in';prefs.side='both';
 state.tabId=1;state.tabUrl='https://lichess.org/training';state.fen=${JSON.stringify(FEN)};
 activePuzzleIdentity='id:old12';markPuzzleContinuation(1,'/training|puzzle|id:old12');
 autoSelectTab=async()=>true;snapshot=async()=>nextSnapshot;`);
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),true);
 h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
 await h.run('poll()');
 assert.equal(h.run('puzzleTransitionPending'),null);
 assert.equal(h.run('activePuzzleIdentity'),'');
 assert.equal(h.run('puzzleOpeningIdentity'),next.puzzleIdentity);
 h.run(`observedFen=${JSON.stringify(next.fen)};observedCount=1;observedAt=Date.now()-1000;`);
 await h.run('poll()');
 assert.equal(h.run('state.thinking'),true);
 assert.equal(h.run('lastFen'),next.fen);
});
test('a held piece and a mismatched board key cannot confirm a missing puzzle ID',()=>{
 const h=harness(),pos='k7/8/8/8/8/8/8/KR6';
 h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};activePuzzleIdentity='id:old12';
 markPuzzleContinuation(1,'/training|puzzle|id:old12');`);
 for(const s of [snap('board:'+pos,{placement:pos,inputBusy:true}),snap('board:other',{placement:pos})]){
   h.ctx.handlePuzzleTransition(s,1,'/training');
   h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
   h.ctx.handlePuzzleTransition(s,1,'/training');
   assert.notEqual(h.run('puzzleTransitionPending'),null);
 }
});
test('completed placement without turn information outranks stale cached FEN for Continue',()=>{
 const h=harness(),pos='k7/8/8/8/8/8/8/KR6';
 h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};activePuzzleIdentity='id:old12';
 markPuzzleContinuation(1,'/training|puzzle|id:old12',${JSON.stringify(pos)});`);
 assert.equal(h.run('puzzleTransitionPending.placement'),pos);
 const waiting=snap('id:old12',{placement:pos,fen:''});
 h.ctx.handlePuzzleTransition(waiting,1,'/training');
 h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
 h.ctx.handlePuzzleTransition(waiting,1,'/training');
 assert.notEqual(h.run('puzzleTransitionPending'),null);
});
"""
if __name__=='__main__':
    import sys
    apply(sys.argv[1])
