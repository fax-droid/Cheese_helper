#!/usr/bin/env python3
"""Build a self-contained, single-thread Patricia 5 UCI worker for Cheese.

Run from the project root on Linux with em++ and Node 18+ installed.
The worker accepts newline-delimited plain UCI strings. Use terminate() to
interrupt a running search. A fresh worker is a fresh engine session.
"""
from pathlib import Path
import io
import re
import shutil
import subprocess
import tempfile
import time
import urllib.request
import zipfile

REV = "fff43612c6dcb824fc805cdd08c3db4c328a3627"  # Adam-Kulju/Patricia tag 5
URL = f"https://codeload.github.com/Adam-Kulju/Patricia/zip/{REV}"
OUT = Path("webext/engines").resolve()


def fetch():
    for attempt in range(3):
        try:
            with urllib.request.urlopen(URL, timeout=90) as r:
                return zipfile.ZipFile(io.BytesIO(r.read()))
        except (OSError, zipfile.BadZipFile):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def patch(root):
    # No CLI, filesystem, Syzygy or pthreads. Keep the release move generator,
    # full and human search, time management, TT, and all three NNUE networks.
    with fetch() as z:
        prefix = next(i[:-7] for i in z.namelist() if i.endswith("/LICENSE") and i.count("/") == 1)
        (root / "patricia.LICENSE.txt").write_bytes(z.read(prefix + "LICENSE"))
        for filename in z.namelist():
            if not filename.startswith(prefix + "engine/src/"):
                continue
            name = filename[len(prefix + "engine/src/"):]
            if not re.fullmatch(r"[a-z0-9_]+\.h", name):
                continue
            text = z.read(filename).decode().replace("\r\n", "\n")
            (root / name).write_text(text)
        with (root / "weights.h").open("w") as out:
            for symbol, net in (("g_nnueData","firefly"), ("g_nnue2Data","rw3"), ("g_nnue3Data","allie")):
                data = z.read(prefix + "engine/nets/" + net + ".nnue")
                if len(data) != 1184320:
                    raise ValueError(f"Incorrect Patricia 5 net size for {net}")
                print(f"alignas(64) static const unsigned char {symbol}[] =", file=out)
                for pos in range(0, len(data), 256):
                    print(r'"\x' + data[pos:pos+256].hex("\\", 1).replace("\\", "\\x") + '"', file=out)
                print(f";\nstatic_assert(sizeof({symbol})-1 == sizeof(NNUE_Params));", file=out)

    def revise(file, edits):
        path = root / file
        src = path.read_text()
        for start, end, replacement in edits:
            lo = src.index(start)
            hi = src.index(end, lo + len(start)) if end else len(src)
            src = src[:lo] + replacement + "\n" + src[hi:]
        path.write_text(src)

    revise("nnue.h", [
        ("#ifdef _MSC_VER", "constexpr size_t INPUT_SIZE", ""),
        ("INCBIN(nnue,", "const NNUE_Params &g_nnue =", '#include "weights.h"'),
    ])
    revise("utils.h", [
        ("#include <condition_variable>", "#include <stdio.h>", ""),
        ("#include <thread>", "#include <vector>", ""),
        ("typedef unsigned __int128", "struct ThreadInfo", ""),
        ("std::vector<std::thread> threads;", "int num_threads", ""),
        # Upper half of a 64 by 32 bit product. TT_size is at most 64 MiB / sizeof(TTBucket).
        ("return (uint128_t(hash)", "int entry_quality",
         "return ((hash >> 32) * TT_size + (((hash & 0xffffffffULL) * TT_size) >> 32)) >> 32;\n}"),
        ("class Barrier {", None, ""),
    ])
    revise("search.h", [
        ('#include "fathom/src/tbprobe.h"', "constexpr int NormalizationFactor",
         "constexpr TbResult TB_RESULT_FAILED=0xffffffffu, TB_WIN=4, TB_LOSS=0;"),
        ("TbResult probe_tb(", "bool out_of_time(",
         "TbResult probe_tb(Position&) { return TB_RESULT_FAILED; }"),
        ("if (thread_info.max_time < INT32_MAX / 3)", "if (thread_info.doing_datagen)", ""),
        ("search_end_barrier.arrive_and_wait();", "if (thread_info.thread_id", ""),
        ("int num_threads = thread_data.num_threads;", "thread_data.stop = false;", ""),
        ("void loop(int i)", None, ""),
    ])
    params = root / "params.h"
    params.write_text(params.read_text().replace("log(i) * log(n)", "log(std::max(i,1)) * log(std::max(n,1))"))
    uci = (root / "uci.h").read_text()
    (root / "levels.h").write_text(uci[uci.index("constexpr std::array<int, 20> skill_levels"):uci.index("void run_thread")])


BRIDGE = r"""
#include <emscripten/emscripten.h>
#include <atomic>
#include <algorithm>
#include <array>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <sstream>
#include <string>
#include <memory>
#include <vector>
#include <utility>
#include "search.h"
#include "human.h"
#include "levels.h"

static ThreadInfo state{};
static Position board{};
static bool valid = false;
static int previous_loss = -1;

extern "C" EMSCRIPTEN_KEEPALIVE void cheese_reset(int mb) {
    static bool first = true;
    if (first) { init_LMR(); init_bbs(); first = false; }
    if (mb > 0) resize_TT(std::clamp(mb,1,64));
    new_game(state, TT);
    previous_loss = -1;
    valid = false;
}

extern "C" EMSCRIPTEN_KEEPALIVE int cheese_position(const char* fen, const char* tail, int played) {
    valid = false;
    state.game_ply = played ? 7 : 6;
    state.search_ply = 0;
    std::memset(&state.game_hist, 0, sizeof(state.game_hist));
    set_board(board, state, std::string(fen));
    calculate(board);
    if (attacks_square(board, get_king_pos(board, !board.color), board.color)) return 0;
    std::istringstream input(tail);
    std::string token;
    while (input >> token) {
        if (state.game_ply >= GameSize-MaxSearchDepth-8) return 0;
        std::array<Move,ListSize> moves{};
        int count = legal_movegen(board, moves);
        Move pick = MoveNone;
        for (int i=0; i<count; ++i) {
            if (internal_to_uci(board,moves[i]) == token) { pick = moves[i]; break; }
        }
        if (pick == MoveNone) return 0;
        ss_push(board,state,pick);
        make_move(board,pick);
    }
    state.search_ply = 0;
    valid = true;
    return 1;
}

extern "C" EMSCRIPTEN_KEEPALIVE int cheese_go(int ms, int depth, int nodes, int level, int elo) {
    if (!valid) return -1;
    std::array<Move,ListSize> moves{};
    if (!legal_movegen(board,moves)) return 0;
    state.max_iter_depth = std::clamp(depth,1,MaxSearchDepth-1);
    state.max_nodes_searched = nodes > 0 ? uint64_t(nodes) : UINT64_MAX/2;
    state.max_time = std::clamp(ms,1,120000);
    state.opt_time = INT32_MAX/2;
    state.is_human = level < 21 || elo > 0;
    state.cp_loss = state.is_human ? 120 - (elo > 0 ? elo : skill_levels[std::clamp(level,1,20)-1])/25 : 0;
    if (previous_loss != state.cp_loss) {
        state.cp_accum_loss = 0;
        previous_loss = state.cp_loss;
    }
    state.start_time = std::chrono::steady_clock::now();
    if (state.is_human) search_human(board,state);
    else search_position(board,state,TT);
    std::fflush(stdout);
    return 1;
}
"""


WORKER = r"""
;(() => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  let fen = start, moves = "", level = 21, elo = 0, hash = 16, limited = false;
  const say = s => self.postMessage(String(s));
  const engine = Promise.resolve(createPatricia({
    print: say,
    printErr: s => say("info string Patricia: " + s),
    locateFile: f => new URL(f,self.location.href).href
  }));
  const integer = (x,lo,hi) => Math.max(lo,Math.min(hi,Number(x)||lo));
  function validFen(value) {
    const w=value.split(" "), ranks=w[0].split("/");
    if (w.length!==6 || ranks.length!==8 || !/^[wb]$/.test(w[1]) ||
        !/^(?:-|[KQkq]{1,4})$/.test(w[2]) || !/^(?:-|[a-h][36])$/.test(w[3]) ||
        !/^[0-9]{1,3}$/.test(w[4]) || Number(w[4])>255 || !/^[1-9]\d{0,6}$/.test(w[5])) return false;
    if ((w[0].match(/K/g)||[]).length!==1 || (w[0].match(/k/g)||[]).length!==1 ||
        /[pP]/.test(ranks[0]+ranks[7]) || (w[0].match(/[a-z]/ig)||[]).length>32) return false;
    if (!ranks.every(row=>/^[rnbqkpRNBQKP1-8]+$/.test(row) &&
          [...row].reduce((n,c)=>n+(Number(c)||1),0)===8)) return false;
    const squares = ranks.map(row=>row.replace(/\d/g,n=>".".repeat(Number(n))));
    for (const [k,r,ix,p] of [["K",7,7,"R"],["Q",7,0,"R"],["k",0,7,"r"],["q",0,0,"r"]]) {
      if (w[2].includes(k) && (squares[r][ix]!==p || squares[r][4]!== (r?"K":"k"))) return false;
    }
    if (w[3]!=="-") {
      const col=w[3].charCodeAt(0)-97, white=w[1]==="w";
      if (w[3][1]!== (white?"6":"3") || squares[white?2:5][col]!=="." ||
          squares[white?3:4][col]!== (white?"p":"P")) return false;
    }
    return true;
  }
  function handle(m,line) {
    const cmd=line.trim().replace(/\s+/g," ");
    if (cmd==="uci") {
      ["id name Patricia 5.0","id author Adam Kulju",
       "option name Hash type spin default 16 min 1 max 64",
       "option name Threads type spin default 1 min 1 max 1",
       "option name UCI_LimitStrength type check default false",
       "option name Skill_Level type spin default 21 min 1 max 21",
       "option name UCI_Elo type spin default 3001 min 500 max 3001","uciok"].forEach(say);
    } else if (cmd==="isready") say("readyok");
    else if (cmd==="ucinewgame") {
      m._cheese_reset(0); fen=start; moves="";
    } else if (cmd==="quit") self.close();
    else if (cmd.startsWith("setoption ")) {
      const a=/^setoption name (.+?) value (.+)$/i.exec(cmd);
      if (!a) return;
      const name=a[1].toLowerCase().replace(/[ _-]/g,""), v=a[2];
      if (name==="skilllevel" || name==="skill") {level=integer(v,1,21); elo=0; limited=level<21;}
      if (name==="ucielo") {elo=integer(v,500,3001); level=21; limited=elo<3001;}
      if (name==="ucilimitstrength") limited=/^(true|1|on)$/i.test(v);
      if (name==="hash") {hash=integer(v,1,64); m._cheese_reset(hash);}
    } else if (cmd.startsWith("position ")) {
      const a=/^position (startpos|fen (.+?))(?: moves(?: (.*))?)?$/.exec(cmd);
      fen=a ? (a[1]==="startpos"?start:a[2]):"";
      moves=a?.[3]||"";
    } else if (/^go(?: |$)/.test(cmd)) {
      const read=k=>Number((cmd.match(new RegExp("(?:^| )"+k+" ([0-9]+)(?: |$)"))||[])[1])||0;
      const ms=read("movetime")||Math.floor(read(fen.split(" ")[1]==="b"?"btime":"wtime")/30)||
        (read("depth")||read("nodes")?30000:750);
      if (!validFen(fen) || moves.length>12000 ||
          !m.ccall("cheese_position","number",["string","string","number"],
                   [fen,moves,Number(fen!==start)])) {
        say("info string Patricia: rejected position or illegal move history");
        say("bestmove 0000");
        return;
      }
      const result=m._cheese_go(integer(ms,1,120000),read("depth")||126,
        Math.min(read("nodes"),2147483647),limited?level:21,limited?elo:0);
      if (result<=0) say("bestmove 0000");
    }
  }
  let pending = engine.then(m=>{m._cheese_reset(hash);return m;});
  self.onmessage = ({data}) => {
    pending = pending.then(m=>{
      for (const line of String(data).split(/\r?\n/)) handle(m,line);
      return m;
    });
  };
  self.addEventListener("unhandledrejection",e=>{say("info string Patricia error: "+e.reason);});
})();
"""

SMOKE = r"""
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const lines=[];
const env={
  location:{href:"file:///patricia.js"}, URL, importScripts(){},
  performance:require("node:perf_hooks").performance, crypto:require("node:crypto").webcrypto,
  WebAssembly,TextDecoder,TextEncoder, console, setTimeout, clearTimeout,
  addEventListener(){}, moduleBytes:new Uint8Array(fs.readFileSync("patricia.wasm")),
  postMessage(s){lines.push(s);}
};
env.self=env;
const script=fs.readFileSync("patricia.js","utf8").replace("createPatricia({",
    "createPatricia({wasmBinary:self.moduleBytes,");
vm.runInNewContext(script,env);
env.onmessage({data:[
 "uci","isready","ucinewgame","setoption name Skill_Level value 1",
 "position startpos moves e2e4","go movetime 75",
 "setoption name Skill_Level value 21",
 "position fen rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
 "go depth 3","position startpos moves e2e5","go movetime 5"
].join("\n")});
const deadline=Date.now()+15000;
const timer=setInterval(()=>{
  const best=lines.filter(x=>x.startsWith("bestmove "));
  if(best.length<3 && Date.now()<deadline) return;
  clearInterval(timer);
  assert(lines.includes("uciok") && lines.includes("readyok"));
  assert(lines.some(s=>s.includes(" score cp ")));
  assert.match(best[0],/^bestmove (?:[a-h]7[a-h][56]|[bg]8[acfh]6)$/);
  assert.match(best[1],/^bestmove (?:[a-h]2[a-h][34]|[bg]1[acfh]3)$/);
  assert.equal(best[2],"bestmove 0000");
  console.log("Patricia UCI and WASM smoke tests passed",best);
},25);
"""


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        patch(root)
        (root / "worker.cpp").write_text(BRIDGE)
        flags = ["em++", "-std=c++20", "-O3", "-msimd128", "-fwrapv", "-fno-strict-aliasing",
                 "-Wno-overlength-strings", "--no-entry", "-sDYNAMIC_EXECUTION=0",
                 "-sMODULARIZE=1", "-sEXPORT_NAME=createPatricia", "-sENVIRONMENT=worker",
                 "-sALLOW_MEMORY_GROWTH=1", "-sINITIAL_MEMORY=67108864",
                 '-sEXPORTED_RUNTIME_METHODS=["ccall"]', "worker.cpp", "-o", "patricia.js"]
        # Emscripten renamed TOTAL_STACK to STACK_SIZE in the 3.1 series.
        settings = subprocess.run(["em++", "-sSTACK_SIZE=8388608", "-x", "c++", "-", "--no-entry",
                                   "-o", "probe.js"], cwd=root, input=b"", capture_output=True)
        stack = "-sSTACK_SIZE=8388608" if settings.returncode == 0 else "-sTOTAL_STACK=8388608"
        subprocess.run(flags+[stack], cwd=root, check=True)
        with (root / "patricia.js").open("a") as out:
            out.write(WORKER)
        (root / "smoke.cjs").write_text(SMOKE)
        subprocess.run(["node", "smoke.cjs"], cwd=root, check=True, timeout=30)
        for f in ("patricia.wasm", "patricia.js", "patricia.LICENSE.txt"):
            shutil.copyfile(root/f, OUT/f)
            print(f, (OUT/f).stat().st_size)


if __name__ == "__main__":
    build()
