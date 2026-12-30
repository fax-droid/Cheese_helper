# Patricia WASM strength notes

Runtime changes in v3.3.4:
- Full-strength worker always uses Skill_Level=21, MultiPV=1 and Move_Overhead=0.
- Hash is selected for the configured analysis budget: 8 MiB at <=250 ms, 16 MiB at 251-1000 ms, 32 MiB above 1000 ms.
- Reduced-level worker uses 8 MiB up to 500 ms and 16 MiB above that.
- The profile is based on direct benchmarks of the packaged Patricia 5.1 WASM build against a long native Patricia 5.1 reference. At short/sub-second budgets, larger 64+ MiB tables did not improve move agreement and usually reduced nodes/depth.
- Move_Overhead remains 0 so the user-selected analysis time is not silently shortened.

Compiler-level opportunities that remain for a future rebuild:
1. Add an explicit WebAssembly SIMD128 implementation to Patricia's NNUE vector primitives.
2. Rebuild/link with -O3 -flto and benchmark -ffast-math against the reference engine.
3. Measure a fixed WebAssembly heap versus ALLOW_MEMORY_GROWTH.
4. Remove or reduce Asyncify/yield overhead only after preserving stop/cancel correctness.

I tested root-parallel and multi-worker consensus approaches and did not ship them because they did not outperform a single tuned Patricia worker against the native reference suite.
