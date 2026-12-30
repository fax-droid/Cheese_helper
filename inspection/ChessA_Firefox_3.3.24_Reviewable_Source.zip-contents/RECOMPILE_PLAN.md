# Reviewed Patricia recompilation strategy — 3.3.5 baseline

STATUS: corrected experimental source and implementation plan; NOT a new compiled
engine. The user's attached AMO archive matches extension/ byte-for-byte. Neither
extension/ nor source/engine/ has changed. Emscripten is unavailable in this review
environment, so candidate C++ is not yet compile-validated or benchmarked.

## Context and invariants

The relevant decisions retrieved from Firefox ChessPro Reprogramming were checked
against this package's plan, changelog, source, strength notes and benchmark files.
Retrieval supplies relevant excerpts, not a complete verbatim chat transcript.

Preserve: bundled offline Patricia; no external user downloads or required native
installer; full-strength evaluation at Skill_Level=21/MultiPV=1/Move_Overhead=0;
independent native level 1–20 move selection; original networks and heuristics;
warm sessions; effective-budget adaptive Hash; idle-only deferred configuration;
clock halving; additive randomized wait; all side/orientation, Bongcloud fallback,
voice/manual play, promotion/verification, post-game and custom-UCI behavior.
Do not repeat rejected root-parallel/consensus approaches without new evidence.

## Findings and changes

1. The old baseline compiled recompile-candidate, already containing SIMD changes.
   FIXED: baseline now compiles source/engine with original flags and no LTO in C.
2. SIMD update used saturating 16-bit operations after EACH term. Shipping scalar
   sums all terms in int32 and clamps ONCE. For src=32760, add=100, subtract=100,
   outputs differ: shipping 32760 versus old candidate 32667.
   FIXED candidate: widen lanes to int32, add/subtract, then signed saturating narrow.
3. The x86-derived output kernel narrows a product to 16 bits before the dot product
   and reduces through int32; shipping scalar uses an int64 sum. Equivalence was
   unproven. FIXED: retain the scalar int64 output for WASM. A widening output SIMD
   kernel can be added separately after exact differential tests. These are general
   arithmetic counterexamples, not proof of a failure in a recorded game position.
4. fast-math is not a lossless assumption: search/pruning/timing/reduction code uses
   floating point. REMOVED from the conservative build matrix.
5. SIMD, LTO, heap and stop cadence were combined, making gains untraceable.
   FIXED: separate profiles; growth and original polling are defaults.
6. The direct build disables one yield but still reaches emscripten_sleep(10) in
   the node-limit branch. A synchronous worker also cannot process stop messages
   during search. Killing it loses TT/history, human cp_accum_loss and RNG/session
   state and adds startup work. BLOCKED direct profile pending lifecycle parity.
7. A fixed 128 MiB heap cannot support a 256 MiB Hash accepted by direct setter,
   even before other allocations. Fixed heap is experimental, not a default.
8. Historical five-position NPS is not a reproducible universal acceptance score.
   FIXED harness: explicit adaptive Hash, readiness barriers, clean new-game state,
   recorded FEN/settings. Added alternating-order repeated paired runner.

## Build matrix (implemented)

Run sequentially from this folder, using the compiler recorded in the original
report (Emscripten 4.0.23) for initial reproduction. Record compiler, LLVM/Binaryen,
OS/architecture, Node and Firefox versions. Treat a toolchain upgrade as another
experiment; confirm current toolchain support before AMO submission.

| Command profile | Source and difference |
| --- | --- |
| baseline | shipping source, -O3 -msimd128, Asyncify, growing heap |
| lto | shipping source plus -flto at C/C++ compile/link |
| simd | corrected candidate NNUE, original flags and stop mask |
| asyncify-lto | corrected SIMD plus LTO, growth, 1023 stop mask |
| stop-2048 / stop-4096 | asyncify-lto plus respective poll mask |
| fixed-heap | asyncify-lto plus fixed 128 MiB heap; memory gate required |
| direct | fails before compilation until unresolved parity issues are addressed |

Example: `bash build_wasm_profiles.sh asyncify-lto`.
Output remains under build/wasm; nothing is copied into extension automatically.
Generated network headers share a source path, so do not compile profiles in
parallel. Do not reduce search depth/time, weaken verification or change skill
logic to manufacture a performance gain.

## Correctness gates

- Rebuild the untouched baseline and compare generated outputs/network hashes.
- Add compiled differential tests invoking the ACTUAL scalar and SIMD functions:
  every supported add/sub count, signed extrema, cancellation, randomized lanes,
  incremental versus refreshed legal positions, and all networks. Require exact
  accumulator and evaluation equality. Python arithmetic tests only check the
  specification; they do not validate compiled WASM instructions.
- Standard perft 1–5: 20, 400, 8902, 197281, 4865609; add independently verified
  castling, check evasions, en-passant and underpromotion test positions.
- Full-strength fixed-depth/fixed-node parity with equal settings and clean state:
  moves, scores, PVs and nodes. Fixed-time results can differ after acceleration.
- All 21 skills, including state across several moves. For stochastic tests use
  test-only controlled RNG or distributions, never freeze production randomness.
- UCI readiness, MultiPV, score/mate sign, zero-time bounded search, stop/new search,
  repeated cancellation, stale IDs, deferred options, new game, clock halving,
  reconfiguration and both simultaneous workers.

## Measurement and promotion

Historical 120/500/1500 ms means were 250111/266860/282376 NPS and 10.8/13.6/16.4
depth. Preserve these as historical context; the updated harness sets Hash and
resets history explicitly, so rerun both controls rather than comparing to them.

Screening command:
`node tests/compare-patricia-builds.cjs build/wasm/baseline/patricia.js build/wasm/asyncify-lto/patricia.js 7 > comparison.json`

This runner alternates process order, stores individual results and paired ratios.
It is SCREENING, not proof of strength. For release extend coverage to >=30 diverse
positions plus a holdout set; budgets 0/50/120/250/500/1000/1500 and 15000 ms stress;
cold startup, warm runtime/empty TT, and continuous game sessions; single and dual
workers. Record wall/CPU time, budget overshoot, depth, nodes, score/move quality,
memory peak and p50/p95/p99 stop latency. Test actual installed moz-extension
workers on minimum-supported and current Firefox, not only Node or local HTTP.

Suggested predeclared gates: all correctness checks pass; paired median NPS gain
>=5% and 95% interval above 1; no position-family median loss >3%; p95 cancellation
no worse than control by >10 ms and p99 <=100 ms in the agreed environment; p95
budget overshoot no worse by >10 ms; no startup/memory regression >5% without review.
These are proposed thresholds, NOT observed performance or universal guarantees.
Use tactical quality and paired games too: NPS/depth alone does not prove Elo gain.
At fixed time a faster engine usually searches more; fixed-work tests measure CPU
savings. Do not claim CPU reductions solely from improved NPS.

## Direct API research (deferred)

Audit every reachable asynchronous import, not just the UCI loop; repair node-limit
waiting; validate FEN/input limits and allocations; reconcile UCI setup including
its game_ply=6; preserve history/skill/RNG behavior; emit complete score/PV/mate
records and stale request IDs. Its object protocol needs a dedicated equivalent
benchmark, since the current UCI harness cannot run it.
Prefer investigating a resumable search that yields with state intact. Worker
termination remains an emergency fallback, not equivalent normal cancellation.
Shared-memory atomics/JSPI need separate Firefox/CSP/compatibility proof. Do not
relax web-page security headers or add remote code to support them.

## AMO and release provenance

Keep manifest at ZIP root, all engine assets local, licenses intact, same CSP and
permissions. Provide exact build environment, pinned dependencies, upstream
provenance, modified-engine patches, NNUE hashes and generated JS/WASM hashes.
Rebuild twice in clean environments and compare assets. Retain source explaining
modified engine provenance; do not label it an unchanged approved third-party
library. Validate final ZIP with current addons-linter/web-ext and installed
Firefox tests. Source build reproducibility and AMO approval are separate gates.
Broad permissions, page-input shim and native messaging disclosure still need
review; compiler changes do not certify existing behavior. No upload/signing or
publication is performed in this handoff.

References checked 2026-11-01:
- https://emscripten.org/docs/porting/asyncify.html
- https://emscripten.org/docs/optimizing/Optimizing-Code.html
- https://emscripten.org/docs/tools_reference/settings_reference.html
- https://extensionworkshop.com/documentation/publish/source-code-submission/
- https://extensionworkshop.com/documentation/publish/add-on-policies/

HANDOFF RULE: report source fixes, compiled correctness, benchmark evidence and
shipment separately. Retain shipping 3.3.5 until all gates pass. See
REVIEW_VALIDATION.md for this review's actual verification results.
