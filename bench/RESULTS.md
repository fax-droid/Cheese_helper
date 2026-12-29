# Which build scored highest?

On 30 December 2026 (Berlin time), 15 source builds completed 180 games on Windows. The largest observed gap was for Reckless. Its x86-64-v3 executable won nine games, lost none and drew 15. For the other four engines the top two scores were only one or two points apart. These small samples leave substantial uncertainty.

Each family had its own Windows runner. The three builds of one release played one another from six openings, once in each color. Each build played 24 games. A win earns one point and a draw earns half a point. The target was 100 ms per move with one thread and 32 MiB hash where supported. The arena counted claimable draws and adjudicated unfinished games as draws after 160 additional half-moves. The cap count in each row is part of the draw total.

| Engine | Build | Points / 24 | Wins | Draws | Losses | Capped | Median nodes/s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Reckless 0.9.0 | x86-64-v3 | **16.5** | 9 | 15 | 0 | 1 | 502936 |
| Reckless 0.9.0 | x86-64-v2 | 10.5 | 2 | 17 | 5 | 6 | 297758 |
| Reckless 0.9.0 | x86-64 | 9 | 0 | 18 | 6 | 7 | 198071 |
| Stockfish 19 | sse41 | **13** | 2 | 22 | 0 | 3 | 714220 |
| Stockfish 19 | bmi2 | 12 | 2 | 20 | 2 | 4 | 947612 |
| Stockfish 19 | avx2 | 11 | 0 | 22 | 2 | 5 | 988978 |
| Rodent V 1.2 | v1 | **14** | 4 | 20 | 0 | 5 | 1339614 |
| Rodent V 1.2 | v2 | 12 | 3 | 18 | 3 | 3 | 1291959 |
| Rodent V 1.2 | v3 | 10 | 1 | 18 | 5 | 8 | 1294960 |
| Patricia 5.0 | v3 | **13** | 4 | 18 | 2 | 6 | 1974821 |
| Patricia 5.0 | v3-lto | 12 | 2 | 20 | 2 | 6 | 1979360 |
| Patricia 5.0 | v2 | 11 | 2 | 18 | 4 | 6 | 1440057 |
| Zahak 10.0 | v2 | **13** | 3 | 20 | 1 | 4 | 1444583 |
| Zahak 10.0 | v1 | 12 | 3 | 18 | 3 | 6 | 1419250 |
| Zahak 10.0 | v3 | 11 | 1 | 20 | 3 | 6 | 1337549 |

Of the 180 games, 142 were draws, including 38 that reached the move limit. Throughput is the median of up to three half-second searches sampled before play. The game scores show why nodes per second alone cannot identify the strongest build. Stockfish AVX2 searched the most nodes per second of its three builds and placed last in this short run.

The matches compare variants **within** each release. They do not establish an Elo ranking across engines. The installer uses upstream Windows releases. A local rebuild can behave differently on another CPU.

- [All 180 results, opening assignments, pinned source commits and timing data](results.json)
- [Compiler flags and build commands](build_variants.py)
- [Openings and match rules](arena.py)

For full PGNs and binary hashes, run the **Compare five engine releases** workflow in Actions. It saves those files in its result artifacts. The public summary here was reconstructed from the completed match logs. Every score was checked against the individual game results and color pairs.
