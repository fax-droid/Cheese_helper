"""Verify every continuation against the original score sheet before replay."""
from pathlib import Path
from collections import Counter
import json

def key(row,g):
    return tuple(row[k] for k in ('key','level','scaled','index','elo'))+(g['color'],)

extra={}
files=sorted(Path('continued').glob('continued-*.jsonl'))
assert len(files)==20
for path in files:
    for line in path.read_text().splitlines():
        item=json.loads(line)
        g=item['game']
        k=key(item,g)
        assert k not in extra
        extra[k]=g

for folder in ['games','control']:
    ends=Counter()
    for path in sorted(Path(folder).glob('*.jsonl')):
        updated=[]
        for line in path.read_text().splitlines():
            row=json.loads(line)
            for i,g in enumerate(row['games']):
                if g['reason']!='cap':continue
                played=extra.pop(key(row,g))
                assert len(played['moves'])>160 and played['moves'][:160]==g['moves']
                assert played['scores'][:19]==g['scores']
                row['games'][i]=played
                ends[played['reason']]+=1
            row['score']=sum(g['points'] for g in row['games'])/2
            updated.append(json.dumps(row,separators=(',',':')))
        path.write_text('\n'.join(updated)+'\n')
    print('EXTENDED',folder,sum(ends.values()),dict(ends))
    if folder=='games':assert sum(ends.values())==1560
assert not extra
