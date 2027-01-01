"""Add five offline players to the repaired ChessA build while retaining Patricia 5.1."""
from pathlib import Path
import json,shutil,hashlib,sys,subprocess
here=Path(__file__).parent
root=Path('work/ChessA')
ext=root/'extension'
pack=ext/'chessa-pack'
assets=Path('webext/engines')
tiny=sys.argv[1]=='compact'
m=json.loads((ext/'manifest.json').read_text())
m['description']='Private Chessground practice with Chess960, Maia Hybrid, preferred openings, clock-aware analysis and daily schedules.'
for cs in m['content_scripts']:cs['exclude_matches']=['*://*.chess.com/*']
for asset in ('human.js','openings.js'):
    shutil.copyfile(here/asset,ext/asset)
# Only the relevant measurements ship, and no player data or external requests.
def load_tables(name):
    reference=json.loads((here/name).read_text())
    tables={key:reference[key] for key in ('built-in','patricia','maia','rodent','zahak')}
    for key in ('human','stockfish','reckless'):
        tables[key]=reference[key+'-full']
    assert len(tables)==8 and all(len(v)==21 for v in tables.values())
    return json.dumps(tables,separators=(',',':'))
human=ext/'human.js'
human.write_text('globalThis.ChessACalibration='+load_tables('rapid.json')+';\n'+
                 'globalThis.ChessAScale='+load_tables('rapid-scale.json')+';\n'+human.read_text())
scripts=m['background']['scripts']
scripts[-1:-1]=['chessa-pack/engines/chess.js','chessa-pack/player.js','chessa-pack/search.js','human.js','openings.js']
(ext/'manifest.json').write_text(json.dumps(m,indent=2))
for p in (here/'ui').glob('popup.*'):shutil.copyfile(p,ext/p.name)
def edit(file,old,new):
    s=file.read_text()
    if old not in s:raise RuntimeError('Missing source anchor '+old)
    file.write_text(s.replace(old,new))
bg=ext/'background.js'
shutil.copyfile(here/'board-watch.js',ext/'board-watch.js')
edit(bg,"['built-in','custom','patricia'].includes(values.engineType)","['built-in','custom','patricia','maia','stockfish','rodent','zahak','reckless'].includes(values.engineType)")
edit(bg,"s.engineType==='patricia'?21:20","s.engineType==='maia'?9:(s.engineType==='patricia'||isPacked(s.engineType)?21:20)")
edit(bg,"function resetEngine(){","function resetEngine(){cancelPackedSearch(true);")
edit(bg," seq++;\n if(waitingTimer)"," seq++;cancelPackedSearch();\n if(waitingTimer)")
edit(bg,"if(prefs.engineType==='custom'){analyzeCustom","""if(usesPackedPlayer(prefs.engineType,state.chess960)){void runPackedSearch(seq,lastFen,effectiveThinkForPosition);}
  else if(prefs.engineType==='custom'){analyzeCustom""")
edit(bg,"else if(prefs.engineType==='patricia'){\n   if(!patriciaSession)","""else if(prefs.engineType==='patricia'||(state.chess960&&isPacked(prefs.engineType)&&prefs.engineType!=='stockfish')){
   if(!patriciaSession)""")
edit(bg,"if(sideMatches(lastFen)&&prefs.skill<=20){","if(prefs.engineType==='patricia'&&sideMatches(lastFen)&&prefs.skill<=20){")
edit(bg,"if(prefs.engineType==='patricia'&&prefs.skill<=20){","""if(usesPackedPlayer(prefs.engineType,state.chess960)){
   const r=lastAnalysisResult;
   state.suggestion='';
   if(r.packedKey!==prefs.engineType||r.packedLevel!==prefs.skill||!r.packedChoice)return;
   const bong=prefs.bongcloud?selectPlayedMove(r,state.fen,20,Math.random,true):null;
   const override=bong&&/^Bongcloud/.test(bong.method);
   state.suggestion=override?bong.move:r.packedChoice;
   state.strengthMethod=(override?'Bongcloud · ':'')+packedEngines[r.packedKey]+(r.packedKey==='maia'?' '+(1000+100*r.packedLevel):' level '+r.packedLevel);
  }else if(isPacked(prefs.engineType)&&state.chess960){
   const choice=selectPlayedMove(lastAnalysisResult,state.fen,20,Math.random,prefs.bongcloud);
   state.suggestion=choice.move;
   state.strengthMethod='Chess960 · Patricia 5.1 full-strength fallback';
  }else if(prefs.engineType==='patricia'&&prefs.skill<=20){""")
edit(bg,"if(prefs.engineType==='patricia')restartPatriciaMoveAtCurrentPosition();","""if(prefs.engineType==='patricia')restartPatriciaMoveAtCurrentPosition();
     if(usesPackedPlayer(prefs.engineType,state.chess960)&&old.skill!==prefs.skill){
       cancelPackedSearch();seq++;lastCompleted='';lastAnalysisResult=null;queued=false;state.thinking=false;
       state.suggestion='';waitingPlan=null;
       if(waitingTimer){clearTimeout(waitingTimer);waitingTimer=null;}
     }""")
edit(ext/'postgame.js',"if (prefs.wpOnWin && winner===side)actions.push('wp');","if (winner===side && (prefs.ggOnWin || prefs.wpOnWin))actions.push(prefs.ggOnWin?'gg':'wp');")
import opening_patch
opening_patch.apply(bg,edit)
edit(ext/'move-check.js','toPlacement,deadPosition};','toPlacement,deadPosition,inCheck};')
import round_patch
round_patch.apply(bg,edit)
import tempo_patch
tempo_patch.apply(bg,edit)
with bg.open('a') as f:f.write('\n'+(here/'tempo.js').read_text()+'\n')
with bg.open('a') as f:f.write('\n'+(here/'round-state.js').read_text()+'\n'+(here/'king-walk.js').read_text()+'\n')
with bg.open('a') as f:f.write('\n'+(here/'give-back.js').read_text()+'\n'+(here/'controller.js').read_text())
pack.mkdir()
for name in ['player.js','search.js']:shutil.copyfile(here/name,pack/name)
for name in ('maia.js','policy-worker.js','unpack.js','weights-rans.js','stockfish-worker.js'):
    shutil.copyfile(Path('webbuild')/name,assets/name)
edit(assets/'chess.js','globalThis.Chess=','globalThis.ChessAPosition=')
shutil.copyfile('webbuild/NOTICES.txt',pack/'NOTICES.txt')
# All playing engines, reference scores and level tables are full precision.
sys.path.insert(0,'webbuild')
from compact import pack as compress
from maia_policy import prepare as export_policy
_,policy_size=export_policy(assets,tiny)
assert policy_size==1208716
if tiny:
    with (pack/'NOTICES.txt').open('a') as f:
        f.write('\nCompact exports the nine Maia move policies without unused evaluation tensors. Full-strength evaluation uses the identical Stockfish 19 model in both builds.\n')
# Avoid an additional Deflate pass when it would grow already coded data.
edit(root/'rebuild_upload.py',"with ZipFile(dest,'w'", "import zlib\nwith ZipFile(dest,'w'")
edit(root/'rebuild_upload.py','  out.writestr(zi,data,compress_type=ZIP_DEFLATED,compresslevel=9)',"""  if rel.endswith(('.bin','.pb.gz')) and len(zlib.compress(data,9))>=len(data):
   out.writestr(zi,data,compress_type=0)
  else:out.writestr(zi,data,compress_type=ZIP_DEFLATED,compresslevel=9)""")

compress(assets)
assert len(list(assets.glob('maia-*.pb.gz')))==9
shutil.copytree(assets,pack/'engines')
print('Game engines installed',list(p.name for p in assets.iterdir()))

# The original suite matched literal source lines. Update those three checks
# for multiple range types and the additional pending-edit guard.
edit(root/'tests/background-race-regressions.test.js',r'if\(!changed\)displaySettings',r'if\(!changed&&!pendingKeys\.size\)displaySettings')
edit(root/'tests/clock-boost.test.js',r"""assert.match(js,/\$\('skill'\)\.max=\$\('engineType'\)\.value==='patricia'\?'21':'20'/);""","""assert(js.includes("$('skill').max=String(maxSkill(displayedEngine))"));
 assert(js.includes("key==='custom'?20:21"));""")
edit(root/'tests/patricia-wasm.test.js',r"\['built-in','custom','patricia'\]",r"\['built-in','custom','patricia','maia','stockfish','rodent','zahak','reckless','human'\]")

# Bundled players now share a 21-step slider. Keep the low clamp and fixed
# evaluation checks, and assert both the new ceiling and custom UCI's limit.
edit(root/'tests/depth-and-guard.test.js','assert.equal(q.skill,20);',"""assert.equal(q.skill,21);
 for(const key of ['built-in','stockfish','maia','human','patricia','rodent','zahak','reckless','custom']){
  const top=b.run("normalizeSettings({engineType:'"+key+"',skill:99})");
  assert.equal(top.engineType,key);
  assert.equal(top.skill,key==='custom'?20:21);
 }""")
