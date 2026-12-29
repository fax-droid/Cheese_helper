"""Build the pinned Reckless source as a dedicated single-thread WebAssembly worker."""
from pathlib import Path
import hashlib, subprocess, shutil, os

root=Path.cwd()
out=root/'webext/engines'
out.mkdir(parents=True,exist_ok=True)
src=root/'work/wasm-reckless'
src.parent.mkdir(exist_ok=True,parents=True)
def cmd(*args):
    subprocess.run(args,cwd=src,check=True)
if not src.exists():
    subprocess.run(['git','clone','--depth','1','-b','v0.9.0','https://github.com/codedeliveryservice/Reckless.git',str(src)],check=True)
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=src,text=True).strip()=='0e92358f5acd66e5ac77b1bf558202e47c515435'
net=src/'networks/v54-5478683c.nnue'
net.parent.mkdir(exist_ok=True)
cmd('curl','-fsSL','--retry','3','https://github.com/codedeliveryservice/RecklessNetworks/releases/download/networks/'+net.name,'-o',str(net))
assert hashlib.sha256(net.read_bytes()).hexdigest()=='5478683cb1bababde29ae8f29468a99846726548fc6a0ed54cac40ab6d38efbf'
def get(name):
    return subprocess.check_output(['git','show','HEAD:src/'+name+'.rs'],cwd=src,text=True)
def put(name, source):
    (src/'src'/(name+'.rs')).write_text(source)
s=get('threadpool')
s=s.replace('let workers = make_worker_threads(1);','let workers = vec![];')
s=s[:s.index('        std::thread::scope(')]+'''
        let td = self.main_thread();
        td.time_manager = time_manager;
        search::start(td, report, 1);
        shared.status.set(Status::STOPPED);
    }
}
'''+s[s.index('impl Index<usize>'):]
s=s[:s.index('fn make_thread_data(')]+'''
fn make_thread_data(shared: Arc<SharedContext>, _: &[WorkerThread]) -> Vec<Box<ThreadData>> {
    vec![Box::new(ThreadData::new(shared))]
}
'''
put('threadpool',s)
s=get('transposition')
s=s[:s.index('    std::thread::scope(')]+'    ptr.write_bytes(0,len);\n}\n'
put('transposition',s)
s=get('time').replace('use std::time::{Duration, Instant};','''use std::time::Duration;
#[link(wasm_import_module = "env")]
unsafe extern "C" { fn monotonic_ms() -> f64; }
#[derive(Clone,Copy)]
struct Instant(f64);
impl Instant {
    fn now()->Self { Self(unsafe{monotonic_ms()}) }
    fn elapsed(&self)->Duration { Duration::from_secs_f64(((Self::now().0-self.0)/1000.0).max(0.0)) }
}
''')
put('time',s)
put('uci',get('uci')+'''
#[unsafe(no_mangle)]
pub static mut INPUT: [u8; 256]=[0;256];
#[unsafe(no_mangle)]
pub static mut OUTPUT: [u8; 8]=[0;8];
#[unsafe(no_mangle)]
pub unsafe extern "C" fn play(n: usize, ms: u32, depth: u32)->usize {
    if n==0 || n>160 {return 0}
    crate::lookup::initialize();
    crate::nnue::initialize();
    let fen=std::str::from_utf8(&INPUT[..n]).unwrap();
    let shared=Arc::new(SharedContext::default());
    let mut pool=ThreadPool::new(shared.clone());
    let td=pool.main_thread();
    td.board=Board::from_fen(fen).unwrap();
    td.multi_pv=1;
    let limit=if depth>0 {Limits::Depth(depth as i32)} else {Limits::Time(ms as u64 + 15)};
    let tm=TimeManager::new(limit,td.board.fullmove_number(),0);
    pool.execute_searches(tm,Report::None,&shared);
    let td=pool.main_thread();
    let mv=td.root_moves[0].mv.to_uci(&td.board).to_string();
    OUTPUT[..mv.len()].copy_from_slice(mv.as_bytes());
    mv.len()
}
''')
os.environ["RUSTFLAGS"]="-C link-arg=-zstack-size=33554432 -C link-arg=--allow-undefined -C strip=symbols"
cmd("cargo","build","--release","--target","wasm32-unknown-unknown","--locked","--no-default-features")
shutil.copy2(src/'target/wasm32-unknown-unknown/release/reckless.wasm',out/'reckless.wasm')
shutil.copy2(src/'LICENSE',out/'reckless-LICENSE.txt')
cmd('node','-e',"""
const bytes=require('fs').readFileSync('../../webext/engines/reckless.wasm');
const e=new WebAssembly.Instance(new WebAssembly.Module(bytes),{env:{monotonic_ms:()=>performance.now()}}).exports;
const f=Buffer.from('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
new Uint8Array(e.memory.buffer,e.INPUT.value,f.length).set(f);
let n=e.play(f.length,180,0);
let move=Buffer.from(e.memory.buffer,e.OUTPUT.value,n).toString();
console.log('Reckless wasm',move);
if(!/^[a-h][1-8][a-h][1-8]/.test(move))process.exit(1)
""")
