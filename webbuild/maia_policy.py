"""Export exactly the fields used for Maia policy inference, retaining all nine levels."""
import gzip, hashlib, json
from pathlib import Path
from compact import read_var

def var(x):
    return bytes([(x&127)|128])+var(x>>7) if x>127 else bytes([x])

def fields(data):
    off=0
    while off<len(data):
        start=off
        tag,off=read_var(data,off)
        wire=tag&7
        pos=off
        if wire==0: _,off=read_var(data,off)
        elif wire==2:
            size,pos=read_var(data,off)
            off=pos+size
        elif wire==5:off+=4
        else: raise ValueError('unsupported protobuf wire type')
        assert off<=len(data)
        yield tag>>3,data[start:off],data[pos:off]

def policy(data):
    outer=[]
    for tag,chunk,body in fields(data):
        if tag==10:
            subset=[(i,x) for i,x,b in fields(body) if i in (1,2,3,11)]
            assert sorted(i for i,_ in subset)==[1,2,2,2,2,2,2,3,11]
            core=b''.join(x for _,x in subset)
            outer.append(var((tag<<3)+2)+var(len(core))+core)
        elif tag==4:outer.append(chunk)
    assert len(outer)==2
    return b''.join(outer)

def prepare(folder,compact):
    keep={}
    sizes=set()
    for path in sorted(folder.glob('maia-*.pb.gz')):
        raw=path.read_bytes()
        src=gzip.decompress(raw)
        assert len(src)==1738564
        active=policy(src)
        sizes.add(len(active))
        out=gzip.compress(active,compresslevel=9,mtime=0) if compact else raw
        assert policy(gzip.decompress(out))==active
        keep[path.name]=hashlib.sha256(active).hexdigest()
        print('Maia policy',path.name,len(raw),len(out),len(active),keep[path.name])
        if compact:path.write_bytes(out)
    assert len(keep)==9 and len(sizes)==1
    return keep,sizes.pop()
if __name__=='__main__':prepare(Path('webext/engines'),True)
