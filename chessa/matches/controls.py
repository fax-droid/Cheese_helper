"""Reference-only control. Recover hidden UCI settings against a fixed ladder."""
from pathlib import Path
import sys,json
shard=int(sys.argv[1])
root=Path('chessa/matches')
anchors=[1320,1550,1800,2050,2300,2600,2900,3190]
# Same four-lane playing conditions and rules as the production test.
# Each lane gets six starts, for three color pairs per opponent setting.
plan=dict(starts=json.load(open(root/'starts.json')),ms=100,anchors=anchors,lanes=[
    [dict(key='control',level=anchors[shard],initial=2250,pairs=6,scaled=False,offset=i*6)] for i in range(4)])
js=(root/'arena.js').read_text()
def swap(old,new):
    global js
    assert js.count(old)==1,old
    js=js.replace(old,new)
swap('const {lanes,starts,ms}=JOB;', 'const {lanes,starts,ms,anchors}='+json.dumps(plan)+';')
swap('const s=new ChessASearch()', 'const control=await makeAnchor();const s=new ChessASearch()')
swap('++id;',"""++id;
     return (await uci(control,'position fen '+fen,'go movetime '+ms)).move;""")
swap('await choose(first,[first]);',"""await control.exchange(['setoption name UCI_LimitStrength value true','setoption name UCI_Elo value '+level,'isready'],ready);
     await choose(first,[first]);""")
swap('await judge.exchange(', "await control.exchange(['ucinewgame','isready'],ready);await judge.exchange(")
swap('s.close();aux.close();','control.close();s.close();aux.close();')
js=js[:js.index('const elo=')]+'const elo=anchors[index%8];\n'+js[js.index('for(const color of'):]
Path('test.js').write_text(js)
out=Path('control-'+str(shard)+'.jsonl')
def save(item):
    if item['step']=='pair':
        with out.open('a') as f:print(json.dumps(item,separators=(',',':')),file=f)
        print('CONTROL',item['level'],item['index'],item['elo'],item['score'],flush=True)
    else:print(item,flush=True)
sys.argv=['probe.py','base.zip','test.js']
code=Path('qa3326/probes.py').read_text().replace('time.monotonic()-start<180','time.monotonic()-start<800').replace("print('Popup',item,flush=True)","save(item)")
exec(compile(code,'probe','exec'))
assert len(out.read_text().splitlines())==24
