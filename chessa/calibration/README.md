# Rapid comparison experiment

These files run outside the add-on. The build reads the aggregate table in [rapid.json](../rapid.json). The extension never contacts the Chess.com Published Data API.

Start in the root of the source tree. Use Ubuntu 24.04 with the stock Stockfish 16 package, Node, Python with chess 1.11.2, numpy, Selenium and Firefox. Build the two Universal ZIPs using the release workflow and put them in the working directory. Use a fresh directory without ZIPs from older releases.

1. Run `python chessa/calibration/collect.py` once for a fresh public game sample, then `python chessa/calibration/eval.py`. This produces positions.json. The public archives change and new samples will differ. Respect the [Published Data API guidance](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it). Use your own contact in the request header. Leave time between samples. Stop if rate limited.
2. Run `python chessa/calibration/upper.py` for the targeted high-rating supplement. It appends observations without changing the engine test positions. The two samples have independent player group IDs.
3. Run `python chessa/calibration/probe.py JOB` separately for each job below. They may also run on independent machines using the same positions and builds. Set FIREFOX_PATH if Firefox cannot be located. The harness installs a temporary archive, then instruments a separate test copy to exercise the shipped workers. It sends results to loopback only. No account is needed.
4. Collect the files from out/ under one out/ directory. Run `python chessa/calibration/score.py` with the same version of Stockfish to create metrics.json. Finally run `python chessa/calibration/validate.py`. Each CALDATA line contains a profile and its 21 rows. See [the report](../CALIBRATION.md) for units and limitations. Anonymous FEN samples and engine responses are temporary research inputs and are excluded from builds.

```text
stockfish_full_1_11
stockfish_full_12_21
stockfish_compact_1_11
stockfish_compact_12_21
reckless_full_1_11
reckless_full_12_21
reckless_compact_1_11
reckless_compact_12_21
zahak_compact_1_11
zahak_compact_12_21
rodent_compact_1_11
rodent_compact_12_21
patricia_compact_1_11
patricia_compact_12_21
maia_compact_1_9
builtin_compact_1_1
```

For the optional Rapid scale, run `python chessa/calibration/choices.py` on those positions, then `python chessa/calibration/adjust.py` with the original metrics and choices. Its CALDATA rows have one extra field, the per-level probability of sampling the alternate legal-move policy. These go into rapid-scale.json. The two tables are deliberately separate.
