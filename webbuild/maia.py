"""Compile Maia's 3x3 convolution for the in-browser policy network."""
from pathlib import Path
import subprocess
out=Path('webext/engines/maia.wasm')
out.parent.mkdir(exist_ok=True,parents=True)
c=r"""
static float input[11200], kernel[64*112*9], bias[64], result[4096];
#define EXPORT(name) __attribute__((export_name(#name)))
EXPORT(addr) float *addr(int n) { return n==0?input:n==1?kernel:n==2?bias:result; }
EXPORT(run) int run(int inputs,int relu){
  if(inputs!=64 && inputs!=112)return 0;
  for (int c=0;c<64;c++)for(int y=0;y<8;y++){
    double acc[8];
    for(int x=0;x<8;x++)acc[x]=bias[c];
    for(int i=0;i<inputs;i++){
      const float *w=kernel+(c*inputs+i)*9;
      const float *p=input+i*100+y*10;
      for(int x=0;x<8;x++){
        double v=0;
        for(int r=0;r<3;r++)for(int k=0;k<3;k++)v+=(double)p[x+r*10+k]*(double)w[r*3+k];
        acc[x]+=v;
      }
    }
    for(int x=0;x<8;x++)result[c*64+y*8+x]=relu&&acc[x]<0?0:(float)acc[x];
  }
  return 1;
}
"""
subprocess.run(['clang','-x','c','-','--target=wasm32','-O3','-msimd128','-ffp-contract=off',
    '-nostdlib','-Wl,--no-entry','-Wl,--export-memory','-Wl,--strip-all','-o',str(out)],input=c.encode(),check=True)
print('Maia compiled',out.stat().st_size)
