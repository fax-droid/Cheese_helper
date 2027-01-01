import json,urllib.request,urllib.error,time
def fetch(url):
    try:
        req=urllib.request.Request(url,headers={'User-Agent':'ChessA rating study / contact github.com/fax-droid/Cheese_helper','Accept':'application/json'})
        with urllib.request.urlopen(req,timeout=14) as r:
            return json.load(r)
    except Exception as e:
        print(type(e).__name__,str(e)[:100]);return {}
for path in ['club/chess-com/members','club/team-usa/members','player/senseidanya/games/archives','player/gothamchess/games/2025/06','player/ohno­myqueen/games/archives'.replace(chr(173),''),'player/buildinghabits/games/archives']:
    data=fetch('https://api.chess.com/pub/'+path)
    print(path,[(k,len(v)) for k,v in data.items() if isinstance(v,list)],flush=True)
    time.sleep(1.1)
for url in ['https://api.kaggle.com/v1/datasets/list?search=chess.com','https://huggingface.co/api/datasets?search=chesscom']:
    data=fetch(url)
    print(url)
    for row in data[:24] if type(data)==list else []:
        print(row.get('ref',row.get('id')),row.get('title'),row.get('totalBytes'),row.get('licenseName'))
