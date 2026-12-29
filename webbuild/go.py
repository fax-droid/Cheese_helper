#!/usr/bin/env python3
"""Build bundled Rodent V 1.2 and Zahak 10.0 for a classic Firefox worker.

Run from repository root with Python 3, Git, Go 1.25, and Node 20+.
Only source acquisition needs a connection. Go runs with proxy and cgo off.
A matching source ZIP for redistribution is written outside the extension.
"""
from pathlib import Path
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path.cwd()
OUT = ROOT / 'webext' / 'engines'
SRC = ROOT / 'work' / 'go-wasm-source'
PINS = {
    'rodent': ('nescitus/Rodent-V', 'b53ffaf670590932957cb63b7b6d871f6f33b7d8'),
    'zahak': ('amanjpro/zahak', '72ff8066e2d8348d8d3847fab62c4a6b8344240d'),
}
ENV = dict(os.environ, CGO_ENABLED='0', GOENV='off', GOPROXY='off',
           GOWORK='off', GOTOOLCHAIN='local', GOSUMDB='off')
for key in ('GOOS', 'GOARCH', 'GOFLAGS', 'GOAMD64'):
    ENV.pop(key, None)

def run(cwd, *args, wasm=False):
    env = dict(ENV, GOARCH='wasm', GOOS='js') if wasm else ENV
    subprocess.run(args, cwd=cwd, env=env, check=True, timeout=600)

def obtain(path, repo, commit):
    path.mkdir()
    run(path, 'git', 'init', '-q')
    run(path, 'git', 'fetch', '-q', '--depth=1', '--no-tags',
        'https://github.com/' + repo + '.git', commit)
    run(path, 'git', 'checkout', '-q', '--detach', 'FETCH_HEAD')
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=path, text=True).strip()
    if head != commit:
        raise RuntimeError('Source revision mismatch ' + repo)

def change(path, old, new):
    source = path.read_text(encoding='utf-8')
    if source.count(old) != 1:
        raise RuntimeError(f'Unexpected source in {path} for {old!r}')
    path.write_text(source.replace(old, new), encoding='utf-8')

# One global per worker. Search never runs on Firefox's UI thread. The engine
# caller must also validate the returned move against its own current position.
COMMON = r'''
func cheeseCall(_ js.Value, args []js.Value) (out interface{}) {
    defer func() {
        if p := recover(); p != nil {
            out = map[string]interface{}{"ok": false, "error": fmt.Sprint(p)}
        }
    }()
    if len(args) != 3 || args[0].Type() != js.TypeString ||
        args[1].Type() != js.TypeNumber || args[2].Type() != js.TypeNumber {
        panic("Expected FEN, milliseconds and level")
    }
    fen,ms,level := args[0].String(),args[1].Int(),args[2].Int()
    if ms < 1 || ms > 60000 || level < 1 || level > 21 {
        panic("Invalid search limits")
    }
    fields := strings.Fields(fen)
    if len(fields)!=6 || len(fen)>128 || (fields[1]!="w" && fields[1]!="b") ||
       strings.Count(fields[0],"K")!=1 || strings.Count(fields[0],"k")!=1 {
        panic("Expected a complete standard chess FEN")
    }
    ranks := strings.Split(fields[0],"/")
    if len(ranks)!=8 { panic("Invalid rank count") }
    for _,rank := range ranks {
        n := 0
        for _,ch := range rank {
            if ch>='1' && ch<='8' { n+=int(ch-'0')
            } else if strings.ContainsRune("PNBRQKpnbrqk",ch) { n++
            } else { panic("Invalid placement") }
        }
        if n!=8 { panic("Invalid rank") }
    }
    if fields[2]!="-" {
        for _,ch := range fields[2] {
            if !strings.ContainsRune("KQkq",ch) { panic("Unsupported castling rights") }
        }
    }
    ep := fields[3]
    if ep!="-" && (len(ep)!=2 || ep[0]<'a' || ep[0]>'h' || (ep[1]!='3' && ep[1]!='6')) {
        panic("Invalid en passant field")
    }
    hm,err1:=strconv.Atoi(fields[4])
    fm,err2:=strconv.Atoi(fields[5])
    if err1!=nil || err2!=nil || hm<0 || hm>255 || fm<1 || fm>65535 {
        panic("Invalid FEN counters")
    }
    move,score,depth := cheeseSearch(strings.Join(fields," "), ms,level)
    if move=="" || move=="0000" { panic("No legal move returned") }
    return map[string]interface{}{"ok":true, "move":move, "score":score, "depth":depth}
}

func main() {
    cheeseInit()
    js.Global().Set("cheeseGoMove",js.FuncOf(cheeseCall))
    select{}
}
'''

RODENT = r'''
package main

import (
    "fmt"
    "strconv"
    "strings"
    "syscall/js"
)

var cheeseState *SearchState
var cheeseLevel int

func cheeseInit() {
    numThreads=1
    if !nnueInitEmbedded() || !nnue.Loaded { panic("Rodent network missing") }
    allocTT(4)
    cheeseState = &SearchState{tt:&mainTT, isMainThread:true}
    IsBenchMode = true
}

func cheeseSearch(fen string, ms, level int) (string,int,int) {
    var p Pos
    parseFEN(&p,fen)
    if level!=cheeseLevel {
        clearTT()
        cheeseState.clearHistory()
        cheeseLevel=level
    }
    limitStrength = level < 21
    engineElo = 800 + (level-1)*110
    softTimeLimit,hardTimeLimit = int64(ms),int64(ms)
    pondering = false
    think(&p,[]*SearchState{cheeseState},maxPly-1)
    if cheeseState.completedMove == 0 {return "",0,0}
    return moveToStr(cheeseState.completedMove),cheeseState.completedScore,cheeseState.completedDepth
}
'''

ZAHAK = r'''
package main

import (
    "fmt"
    "strconv"
    "strings"
    "syscall/js"
    "time"
    "github.com/amanjpro/zahak/engine"
    "github.com/amanjpro/zahak/search"
    "github.com/amanjpro/zahak/uci"
)

var cheeseBand int
func cheeseInit() {}

func cheeseSearch(fen string, ms, level int) (string,int,int) {
    // Zahak provides seven real networks. Each supports three search budgets.
    band := 1+(level-1)/3
    if cheeseBand != band {
        uci.CheeseLevel(band)
        if cheeseBand != 0 { engine.TranspositionTable=engine.NewCache(engine.DEFAULT_CACHE_SIZE) }
        cheeseBand=band
    }
    game := engine.FromFen(fen)
    runner := search.NewRunner(1)
    defer runner.CancelFunc()
    e := runner.Engines[0]
    e.Position = game.Position()
    e.Ply = game.MoveClock()
    budget := int64((ms*(1+(level-1)%3)+2)/3)
    runner.AddTimeManager(&search.TimeManager{StartTime:time.Now(),HardLimit:budget,SoftLimit:budget,IsPerMove:true})
    runner.Search(search.MAX_DEPTH,-2,-1)
    if runner.Move()==engine.EmptyMove {return "",0,0}
    return runner.Move().ToString(),int(runner.Score()),runner.CheeseDepth()
}
'''

def rodent(path):
    # The upstream scalar implementation is complete. Its dispatch wrappers
    # refer to AVX2 declarations excluded on js/wasm even in unreachable code.
    net = path / 'nnue.go'
    uci = path / 'uci.go'
    for f in (net, uci):
        change(f, '"golang.org/x/sys/cpu"', '')
    change(uci, 'if cpu.X86.HasAVX2 {', 'if false {')
    change(path/'go.mod', 'require golang.org/x/sys v0.47.0', '')
    change(net, 'var hasAVX2 bool\n\nfunc init() {\n\thasAVX2 = cpu.X86.HasAVX2\n}', '')
    source, count = re.subn(
        r'^(func nnue\w+\([^\n]*\) \{)\n\tif !hasAVX2 \{\n\t\t([^\n]+)\n\t\treturn\n\t\}.*?^\}',
        r'\1\n\t\2\n}', net.read_text(encoding='utf-8'), flags=re.M | re.S)
    if count != 9:
        raise RuntimeError('Unexpected Rodent NNUE dispatch layout')
    net.write_text(source, encoding='utf-8')
    change(path/'main.go','func main() {','func cheeseOriginalMain() {')
    change(path/'root.go','if bestMove != 0 {','if IsBenchMode { ss.completedMove=bestMove; return }\n\tif bestMove != 0 {')
    change(path/'root.go','if singleOptionValue[NodesLimit] > 0 {','if !IsBenchMode && singleOptionValue[NodesLimit] > 0 {')
    change(path/'search.go','ss.nodes&timeoutTestPeriod != 0','ss.nodes&(timeoutTestPeriod&63) != 0')
    (path/'cheese_js.go').write_text(RODENT+COMMON, encoding='utf-8')
    return '.'

def zahak(path):
    # Run the pinned generator on the build host so all seven weight sets
    # are linked into the final WASM. The search runs in the browser.
    run(path,'go','run','-ldflags','-X main.netPath=default.nn -X main.Version=10.0','netgen/nn.go')
    change(path/'zahak/main.go','func main() {','func cheeseOriginalMain() {')
    change(path/'engine/cache.go','const DEFAULT_CACHE_SIZE = 128','const DEFAULT_CACHE_SIZE = 8')
    uci = path/'uci/uci.go'
    types = path/'search/types.go'
    with uci.open('a', encoding='utf-8') as out:
        out.write('\nfunc CheeseLevel(level int) { switchToLevel(level) }\n')
    with types.open('a', encoding='utf-8') as out:
        out.write('\nfunc (r *Runner) CheeseDepth() int { return int(r.depth) }\n')
    # A synchronous worker cannot wait for the JS event loop to deliver Go's
    # context timer. Poll monotonic elapsed time via the engine's timeout path.
    change(types,'if (e.nodesVisited % 2048) == 0 {', '''if (e.nodesVisited % 64) == 0 {
        if e.startDepth > 1 && time.Since(e.TimeManager().StartTime).Milliseconds() >= e.TimeManager().HardLimit {
            panic(errTimeout)
        }''')
    change(path/'search/search.go','go r.Engines[i].ParallelSearch(', 'r.Engines[i].ParallelSearch(')
    change(path/'search/search.go','r.SendBestMove()', '// Caller reads r.Move()')
    change(path/'search/search.go','e.SendPv(e.parent.pv, e.score, iterationDepth)', '// Result retained in Runner')
    (path/'zahak/cheese_js.go').write_text(ZAHAK+COMMON, encoding='utf-8')
    return './zahak'

WORKER = r"""'use strict';
// A single module per classic Worker. Terminate the worker to cancel a search.
importScripts('wasm_exec.js');
let chosen, loaded;
async function initialize(engine) {
  const go = new Go();
  const response = await fetch(new URL(engine+'.wasm', self.location.href));
  if (!response.ok) throw new Error(engine+' WebAssembly unavailable');
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer(),go.importObject);
  const completed = go.run(instance);
  if (typeof self.cheeseGoMove !== 'function') {
    await completed;
    throw new Error(engine+' initialization failed');
  }
  completed.catch(e=>{ console.error(engine+' runtime exited', e); });
}
self.onmessage = async ({data}) => {
  const {engine, fen, moveMs=750, level=21, id} = data || {};
  try {
    if (engine!=='rodent' && engine!=='zahak') throw new Error('Unknown Go engine');
    if (chosen && engine!==chosen) throw new Error('Use a new worker to change engine');
    if (!Number.isInteger(level) || !Number.isInteger(moveMs) || level<1 || level>21 ||
        moveMs<1 || moveMs>60000 || typeof fen!=='string') throw new Error('Invalid search options');
    chosen=engine;
    if (!loaded) loaded=initialize(engine);
    await loaded;
    const r = self.cheeseGoMove(fen, moveMs, level);
    if (!r.ok || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(r.move)) {
      throw new Error(r.error || 'Invalid move returned by '+engine);
    }
    self.postMessage({...r, id, engine});
  } catch (e) {
    self.postMessage({id,engine,ok:false,error:String(e.message||e)});
  }
};
"""

SMOKE = r"""'use strict';
const fs = require('node:fs'), vm = require('node:vm');
const {pathToFileURL} = require('node:url');
const assert = require('node:assert/strict');
globalThis.crypto ??= require('node:crypto').webcrypto;
globalThis.self = globalThis;
globalThis.location = { href:pathToFileURL(process.cwd()+'/go-worker.js').href };
globalThis.importScripts = name => vm.runInThisContext(fs.readFileSync(name,'utf8'), {filename:name});
globalThis.fetch = async url => new Response(fs.readFileSync(url));
let result;
globalThis.postMessage = data => { result=data; };
importScripts('go-worker.js');
const engine = process.argv[2];
(async()=>{
  for (const [id,level,fen,legal] of [
    [0,1,'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',/^([a-h]2[a-h][34]|[bg]1[acfh]3)$/],
    [1,21,'7k/8/5K2/8/8/8/8/7R b - - 0 1',/^h8g8$/],
    [2,11,'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',/^([a-h]7[a-h][56]|[bg]8[acfh]6)$/]
  ]) {
    result=null;
    await self.onmessage({data:{id,engine,level,fen,moveMs:150}});
    console.log('Go WASM smoke', JSON.stringify(result));
    assert(result && result.ok, result?.error);
    assert.equal(result.id,id);
    assert.match(result.move,legal);
    assert(Number.isFinite(result.score) && result.depth>=1);
  }
  process.exit(0);
})().catch(err=>{console.error(err);process.exit(1)});
"""

def save_source(path, key, repo, commit):
    SRC.mkdir(exist_ok=True, parents=True)
    with zipfile.ZipFile(SRC/(key+'-wasm-source.zip'), 'w', compression=zipfile.ZIP_DEFLATED) as z:
        z.write(Path(__file__).resolve(), 'build_go_wasm.py')
        z.writestr('ORIGIN.txt', f'https://github.com/{repo}/tree/{commit}\n'
                   'Changes for Cheese Firefox consist of a JS worker entry point, scalar-only dispatch, '
                   'worker-safe timing, and smaller hash tables. Run python3 build_go_wasm.py '
                   'to fetch pinned upstream sources and reproduce both WASM builds.\n')
        for p in sorted(path.rglob('*')):
            if '.git' not in p.parts and p.is_file():
                z.write(p, key+'/'+p.relative_to(path).as_posix())

def main():
    OUT.mkdir(exist_ok=True, parents=True)
    goroot = Path(subprocess.check_output(['go','env','GOROOT'], env=ENV, text=True).strip())
    shutil.copyfile(goroot/'lib/wasm/wasm_exec.js',OUT/'wasm_exec.js')
    shutil.copyfile(goroot/'LICENSE',OUT/'go-LICENSE.txt')
    (OUT/'go-worker.js').write_text(WORKER,encoding='utf-8')
    manifest = {}
    with tempfile.TemporaryDirectory(prefix='cheese-gowasm-') as tmp:
        smoke = Path(tmp)/'smoke.cjs'
        smoke.write_text(SMOKE,encoding='utf-8')
        for key,(repo,commit) in PINS.items():
            path = Path(tmp)/key
            print('Building', key, commit, flush=True)
            obtain(path,repo,commit)
            package = {'rodent':rodent,'zahak':zahak}[key](path)
            target = OUT/(key+'.wasm')
            run(path,'go','build','-trimpath','-pgo=off','-buildvcs=false',
                '-ldflags=-s -w -buildid=', '-o',str(target), package, wasm=True)
            shutil.copyfile(path/'LICENSE', OUT/(key+'-LICENSE.txt'))
            run(OUT,'node',str(smoke),key)
            save_source(path,key,repo,commit)
            manifest[key] = {'source':f'https://github.com/{repo}/tree/{commit}',
                'bytes':target.stat().st_size, 'sha256':hashlib.sha256(target.read_bytes()).hexdigest()}
    (OUT/'go-builds.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')

if __name__ == '__main__':
    main()
