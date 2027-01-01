"""Store the large NNUE matrices separately. Only WASM data sections change on disk."""
from pathlib import Path
import hashlib,json,subprocess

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
        section=at+1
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
                field=at
                n,at=read_var(data,at)
                yield at,n,addr,field,section,length
                at+=n
        at=end


def lane_pack(raw,width):
    # Signed LEB128 is a storage detail of the Stockfish feature transformer.
    # Split the lossless zigzag representation into fixed-width byte planes.
    import struct
    lo,hi=bytearray(),bytearray()
    acc=shift=0
    for b in raw:
        acc |= (b&127)<<shift
        shift+=7
        if b<128:
            v=acc-(1<<shift) if b&64 else acc
            if not -32768<=v<32768:return None
            z=(v<<1) ^ (v>>15)
            lo.append(z&255)
            hi.append(z>>8)
            acc=shift=0
    if shift or len(lo)%width:return None
    def code(data):return subprocess.check_output(['work/weight_rans',str(width)],input=data)
    a=code(lo)
    b=code(hi)
    print('LEB planes',len(lo),len(a),len(b))
    return struct.pack('<I',len(a))+a+b

def pack(folder):
    Path('work').mkdir(exist_ok=True)
    subprocess.run(['g++','-O3','-std=c++17','webbuild/weight_rans.cpp','-o','work/weight_rans'],check=True)
    for name in ['stockfish-19-single','reckless']:
        path=folder/(name+'.wasm')
        data=path.read_bytes()
        rows=list(segments(data))
        mem=bytearray(max(a+n for _,n,a,*_ in rows))
        for p,n,a,*_ in rows:mem[a:a+n]=data[p:p+n]
        matrices=[]
        if name=='reckless':
            start=max(rows,key=lambda s:s[1])[2]
            matrices=[(start,51351552,768,1),(start+51351552,11796480,768,2)]
        else:
            marker=b'COMPRESSED_LEB128'
            def after(pos):
                assert mem[pos:pos+17]==marker,(pos,mem[pos:pos+20])
                return pos+21+int.from_bytes(mem[pos+17:pos+21],'little')
            start=after(mem.index(marker))
            for height in (59808,4560):
                size=height*1024
                matrices.append((start,size,1024,1))
                start=after(start+size)
            size=after(start)-start-21
            matrices.append((start+21,size,1024,1))
        blocks=[]
        for i,(base,size,width,stride) in enumerate(matrices):
            for lane in range(stride):
                raw=mem[base+lane:base+size:stride]
                encoding=stride
                if name.startswith('stockfish') and i==2:
                    best=lane_pack(raw,width)
                    original=subprocess.check_output(['work/weight_rans',str(width)],input=raw+b'\0'*(-len(raw)%width))
                    print('LEB old vs planes',len(original),len(best) if best else None)
                    if best and len(best)<len(original):
                        compressed=best
                        encoding=0
                    else:
                        compressed=original
                        encoding=-1
                else:
                    compressed=subprocess.check_output(['work/weight_rans',str(width)],input=raw)
                file=f'{name}-{i}-{lane}.bin'
                (folder/file).write_bytes(compressed)
                print(file,len(raw),'->',len(compressed))

                blocks.append([file,base+lane-matrices[0][0],len(raw),encoding])
        patches=[]
        cuts=[]
        reduced=bytearray(data)
        def patch(field,value):
            _,end=read_var(data,field)
            patches.append([field,list(data[field:end])])
            for i in range(field,end):
                reduced[i]=(value&127)|(128 if i+1<end else 0)
                value>>=7
            assert not value
        for p,n,a,field,section,length in rows:
            removed=0
            for base,size,*_ in matrices:
                lo=max(a,base)
                hi=min(a+n,base+size)
                if hi>lo:
                    cuts.append([p+lo-a,hi-lo,lo-matrices[0][0]])
                    removed+=hi-lo
            if removed:patch(field,n-removed)
        patch(section,length-sum(c[1] for c in cuts))
        out=bytearray()
        cursor=0
        for p,n,_ in cuts:
            out.extend(memoryview(reduced)[cursor:p])
            cursor=p+n
        out.extend(reduced[cursor:])
        path.write_bytes(out)
        meta=dict(size=len(data),digest=hashlib.sha256(data).hexdigest(),cuts=cuts,patches=patches,blocks=blocks,
            length=matrices[-1][0]+matrices[-1][1]-matrices[0][0])
        (folder/(name+'.json')).write_text(json.dumps(meta,separators=(',',':')))
        print('Module',name,len(data),len(out),len(cuts),meta['digest'])
