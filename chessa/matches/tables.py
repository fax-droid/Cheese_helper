"""Convert audited aggregates to the popup tables. Never change playing policy."""
import json
from pathlib import Path
here=Path(__file__).parent

def encode(tables):
    return json.dumps(tables,separators=(',',':'),allow_nan=False)
def scripts():
    games=json.loads((here/'matches.json').read_text())
    rapid=json.loads((here/'move-quality.json').read_text())
    policies=json.loads((here.parent/'rapid-scale.json').read_text())
    assert set(games)==set(rapid)=={'built-in','stockfish','patricia','rodent','human','maia','reckless','zahak'}
    for key in games:
        old=policies[key+'-full' if key in ['stockfish','human','reckless'] else key]
        for table in (games[key],rapid[key]):
            assert len(table)==2 and all(len(series)==21 for series in table)
        for i in range(21):
            p=rapid[key][1][i][5]
            assert p==old[i][5] and 0<=p<=1
            if i==20:assert p==0
            if not p:
                assert games[key][0][i]==games[key][1][i]
                assert rapid[key][0][i]==rapid[key][1][i][:5]
            for mode in [0,1]:
                r=rapid[key][mode][i]
                g=games[key][mode][i]
                assert len(r)==5+mode and len(g)==9
                assert sum(g[4:7])==(24 if mode and p else 48)
                assert 1320<=g[2]<=g[0]<=g[3]<=3190 and r[2]<=r[0]<=r[3]
    native={k:v[0] for k,v in rapid.items()}
    varied={k:v[1] for k,v in rapid.items()}
    human='globalThis.ChessACalibration='+encode(native)+';\n'
    human+='globalThis.ChessAScale='+encode(varied)+';\n'
    human+=(here.parent/'human.js').read_text(encoding='utf-8')
    popup="'use strict';\nglobalThis.ChessAMatches="+encode(games)+';\n'
    return human,popup
