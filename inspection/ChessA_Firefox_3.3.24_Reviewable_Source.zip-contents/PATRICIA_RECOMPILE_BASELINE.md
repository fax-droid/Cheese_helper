# Patricia 5.1 WASM baseline for the full recompile

This report is the acceptance baseline for the Patricia binary currently shipped
with ChessA Firefox.  Candidate recompiles must beat these measurements while
passing the correctness/skill tests.

## Five-position mean

| Search budget | Mean NPS | Mean completed depth |
| ---: | ---: | ---: |
| 120 ms | 250,111 | 10.8 |
| 500 ms | 266,860 | 13.6 |
| 1500 ms | 282,376 | 16.4 |

The JSON files `benchmark_120ms.json`, `benchmark_500ms.json`, and
`benchmark_1500ms.json` contain the individual position results.

## Correctness baseline

- UCI initialization: pass
- start-position perft 4 = 197281: pass
- timed and depth-limited searches: pass
- MultiPV: pass
- stop/cancellation smoke test: pass (10 ms observed in this run)
- `ucinewgame`: pass
- checkmate / `bestmove 0000`: pass
- native Skill_Level 1, 2 and 21: pass

These figures are environment-specific.  Compare candidate builds on the same
machine/runtime; do not compare raw NPS across unrelated systems.
