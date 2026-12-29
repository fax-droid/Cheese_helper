"""Inspect the offline distribution. All measurements here are local to the CI runner."""
import zipfile,hashlib,sys
from pathlib import Path
import numpy as np
from collections import Counter
import zlib
def read_var(data,at):
    value=0
    shift=0
    while True:
        b=data[at]
        value |= (b&127)<<shift
        at+=1
        if b<128:return value,at
        shift+=7

def segments(data):
    at=8
    while at<len(data):
        tag=data[at]
        length,at=read_var(data,at+1)
        end=at+length
        if tag==11:
            count,at=read_var(data,at)
            for _ in range(count):
                flags,at=read_var(data,at)
                if flags==2: _,at=read_var(data,at)
                if flags!=1:
                    assert data[at]==65
                    addr,at=read_var(data,at+1)
                    assert data[at]==11
                    at+=1
                else:addr=None
                n,at=read_var(data,at)
                yield at,n,addr
                at+=n
        at=end

def entropy(vals):
    counts=np.bincount(vals)
    probs=counts[counts>0]/len(vals)
    return round(-np.sum(probs*np.log2(probs)),3)
def stats(data):
    a=np.frombuffer(data,dtype=np.uint8)
    sizes=[]
    for i in range(0,len(a),2**20):
        x=a[i:i+2**20]
        sizes.append(entropy(x))
    print('entropy',entropy(a),'per MiB',sizes)
    for begin in range(0,len(a),16*2**20):
        part=a[begin:begin+16*2**20]
        print('chunk',begin,len(part),'e',entropy(part),'e2',entropy(part[::2]),entropy(part[1::2]),'most',np.bincount(part).argsort()[-8:].tolist(),'zlib',len(zlib.compress(part.tobytes(),5)))
if __name__=='__main__':
    with zipfile.ZipFile(sys.argv[1]) as z:
        print('Uncompressed bytes',sum(f.file_size for f in z.infolist()))
        for f in z.infolist():
            if f.file_size<50000:continue
            print('SIZE',f.filename,f.file_size,f.compress_size)
            if f.filename.endswith('wasm') and f.file_size>20000000:
                d=z.read(f)
                segs=list(segments(d))
                print('segments',len(segs),sorted(segs,key=lambda x:-x[1])[:10])
                print('markers',[(s,d.find(s)) for s in (b'COMPRESSED_LEB128',b'LEB128',b'Network trained',b'Network created',b'NNUE')])
                stats(d)
