"""Extract only engine assets and the local worker interface from the pinned release."""
from pathlib import Path
import hashlib,zipfile,sys
def engine_assets(path):
    if hashlib.sha256(Path(path).read_bytes()).hexdigest()!='2c4242b3c020fd6f8b8225de23053a3f017da3d622bdcdbdbc798804d8a9c03c':
        raise ValueError('Incorrect engine pack digest')
    with zipfile.ZipFile(path) as z:
        assets={'chessa-pack/'+f:z.read(f) for f in z.namelist() if f.startswith('engines/') or f=='NOTICES.txt'}
        s=z.read('local.js').decode()
        source=s[s.index('class Player {'):s.index('function connect(){')]
        source=source.replace("getURL('engines/","getURL('chessa-pack/engines/")
        source="(()=>{'use strict';const uci=m=>m.from+m.to+(m.promotion||'');\n"+source+"globalThis.ChessAPlayer=Player;})();\n"
        assets['chessa-pack/player.js']=source.encode()
        f='chessa-pack/engines/chess.js'
        assert assets[f].startswith(b'globalThis.Chess=')
        assets[f]=assets[f].replace(b'globalThis.Chess=',b'globalThis.ChessAPosition=',1)
    return assets
if __name__=='__main__':
    with zipfile.ZipFile('engines.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
        for name,data in engine_assets(sys.argv[1]).items():
            z.writestr(name,data,compress_type=zipfile.ZIP_STORED if name.endswith(('.bin','.gz')) else zipfile.ZIP_DEFLATED)
