"""Run the original test suite against an extracted, checksum-verified production ZIP."""
import zipfile, shutil, sys, json
from pathlib import Path
root=Path('work/ChessA')
ext=root/'extension'
ext.rename(root/'extension-upstream')
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    z.extractall(ext)
manifest=json.loads((ext/'manifest.json').read_text())
assert manifest['version']=='3.3.28'
print('Test subject',manifest['name'],manifest['version'],manifest['browser_specific_settings'])
for p in (root/'tests').iterdir():print('Suite',p.name)
def edit(file,old,new):
    s=file.read_text()
    if old not in s:raise RuntimeError('Missing source anchor '+old)
    file.write_text(s.replace(old,new))

# The original suite matched literal source lines. Update those three checks
# for multiple range types and the additional pending-edit guard.
edit(root/'tests/background-race-regressions.test.js',r'if\(!changed\)displaySettings',r'if\(!changed&&!pendingKeys\.size\)displaySettings')
edit(root/'tests/clock-boost.test.js',r"""assert.match(js,/\$\('skill'\)\.max=\$\('engineType'\)\.value==='patricia'\?'21':'20'/);""","""assert(js.includes("$('skill').max=String(maxSkill(displayedEngine))"));
 assert(js.includes("key==='maia'?9:key==='patricia'||packagedProfiles.has(key)?21:20"));""")
edit(root/'tests/patricia-wasm.test.js',r"\['built-in','custom','patricia'\]",r"\['built-in','custom','patricia','maia','stockfish','rodent','zahak','reckless'\]")

