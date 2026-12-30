# Patricia 5.1 WASM adaptive-hash benchmark

The packaged Patricia 5.1 WASM engine was compared against an equivalent native Patricia 5.1 reference on a small mixed-position suite.

Observed browser-WASM behavior:
- At ~120 ms, 8/16/32 MiB produced the same reference-move agreement in the sample; 8-32 MiB searched deeper/faster than 64+ MiB.
- At ~500 ms, 16 MiB produced the best average depth in the sample, while larger tables did not improve reference-move agreement.
- At ~1500 ms, 16 and 32 MiB tied on reference-move agreement in the sample; 32 MiB showed the highest node count among the tested completed profiles.

Selected profile in v3.3.4:
- <= 250 ms: 8 MiB
- 251-1000 ms: 16 MiB
- > 1000 ms: 32 MiB

This is intentionally smaller than native-engine defaults because the WebAssembly build is more sensitive to browser heap/cache overhead.

Experiments not shipped:
- Root-parallel candidate verification: failed to improve move agreement consistently and worsened at least one benchmark position.
- Multi-worker hash consensus: matched, but did not beat, a single tuned worker.
- Blind TT pondering: increased average reported depth but did not show a reliable move-quality gain in the reference suite.

The add-on therefore ships only the changes that passed both regression tests and move-quality checks.
