# ChessA Home 3.5.7 · Engine strength

Both Firefox editions use the same local players. In the popup, choose **Match Elo** or **Chess.com Rapid** to change the comparison shown for all 21 levels. This changes only the display. **Rapid scale** changes the playing policy. No data leaves the add-on for rating lookups.

**Match Elo** compares game results against Stockfish 19 UCI strength settings at 100 ms. **Chess.com Rapid** compares average move quality against anonymized human groups at a 100 ms engine budget. The scales answer different questions. Neither establishes an account rating or tournament Elo. Estimates depend on the machine, time limit and positions. They exclude Chess960, openings, King walk, material returns, Bongcloud and custom engines.

The ≈ marker indicates an estimate rounded to 25 points. The ≤ and ≥ markers indicate an estimate at or beyond the supported comparison range. Small differences and ties are common. The popup shows the game record and a 90% range for the selected level. For the Built-in engine the match results fall below the weakest reference setting. The Rapid comparison and individual game records help distinguish levels there. Of 303 distinct profiles, 103 reached a comparison limit. For the other 200, the median 90% interval spans 275 points. Patricia levels 1 through 19 show no reliable upward progression in these matches and share an ordered fit of 2400. This does not establish that the settings are equivalent. The [full CSV](ratings.csv) also gives the bounded individual match fit before any pooling. Boundary columns use −1 for the lower limit, 0 for an interior estimate and 1 for the upper limit.

## Match Elo · native

| Level | Built-in | Patricia 5.1 | Stockfish 19 | Maia | Maia Hybrid | Reckless 0.9 | Rodent V | Zahak |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | ≤1320 | ≈2400 | ≈1325 | ≤1320 | ≤1320 | ≈1575 | ≈2250 | ≤1320 |
| 2 | ≤1320 | ≈2400 | ≈1350 | ≈1350 | ≈1325 | ≈1775 | ≈2250 | ≤1320 |
| 3 | ≤1320 | ≈2400 | ≈1650 | ≈1400 | ≈1375 | ≈1900 | ≈2350 | ≤1320 |
| 4 | ≤1320 | ≈2400 | ≈1750 | ≈1400 | ≈1425 | ≈2275 | ≈2450 | ≤1320 |
| 5 | ≤1320 | ≈2400 | ≈1975 | ≈1400 | ≈1425 | ≈2550 | ≈2450 | ≈1350 |
| 6 | ≤1320 | ≈2400 | ≈2150 | ≈1400 | ≈1425 | ≈2675 | ≈2475 | ≈1350 |
| 7 | ≤1320 | ≈2400 | ≈2350 | ≈1425 | ≈1425 | ≈2675 | ≈2550 | ≈1350 |
| 8 | ≤1320 | ≈2400 | ≈2600 | ≈1425 | ≈1425 | ≈2675 | ≈2575 | ≈1350 |
| 9 | ≤1320 | ≈2400 | ≈2650 | ≈1450 | ≈1475 | ≈2675 | ≈2575 | ≈1450 |
| 10 | ≤1320 | ≈2400 | ≈2700 | ≈1450 | ≈1550 | ≈2700 | ≈2625 | ≈1450 |
| 11 | ≤1320 | ≈2400 | ≈2725 | ≈1450 | ≈1600 | ≈2700 | ≈2650 | ≈1500 |
| 12 | ≤1320 | ≈2400 | ≈2775 | ≈1450 | ≈1675 | ≈2775 | ≈2650 | ≈1575 |
| 13 | ≤1320 | ≈2400 | ≈2775 | ≈1450 | ≈1750 | ≈2775 | ≈2650 | ≈1625 |
| 14 | ≤1320 | ≈2400 | ≈2775 | ≈1475 | ≈2050 | ≈2775 | ≈2675 | ≈1650 |
| 15 | ≤1320 | ≈2400 | ≈2875 | ≈1475 | ≈2050 | ≈2775 | ≈2675 | ≈1700 |
| 16 | ≤1320 | ≈2400 | ≈2875 | ≈1475 | ≈2050 | ≈2775 | ≈2675 | ≈1700 |
| 17 | ≤1320 | ≈2400 | ≈2900 | ≈1475 | ≈2325 | ≈2925 | ≈2675 | ≈1800 |
| 18 | ≤1320 | ≈2400 | ≈2950 | ≈1475 | ≈2400 | ≈2925 | ≈2675 | ≈1900 |
| 19 | ≤1320 | ≈2400 | ≈2975 | ≈1475 | ≈2600 | ≈2925 | ≈2675 | ≈1900 |
| 20 | ≤1320 | ≈2450 | ≈3175 | ≈1525 | ≈2625 | ≈2925 | ≈2675 | ≈2350 |
| 21 | ≤1320 | ≈2750 | ≥3190 | ≈1525 | ≈2700 | ≈2925 | ≈2825 | ≈2350 |

## Chess.com Rapid comparison · native

| Level | Built-in | Patricia 5.1 | Stockfish 19 | Maia | Maia Hybrid | Reckless 0.9 | Rodent V | Zahak |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | ≤275 | ≥2550 | ≈1400 | ≈1300 | ≈1300 | ≈2300 | ≥2550 | ≈400 |
| 2 | ≤275 | ≥2550 | ≈1900 | ≈1350 | ≈1425 | ≈2500 | ≥2550 | ≈425 |
| 3 | ≤275 | ≥2550 | ≈2050 | ≈1400 | ≈1425 | ≈2500 | ≥2550 | ≈425 |
| 4 | ≤275 | ≥2550 | ≈2400 | ≈1425 | ≈1500 | ≥2550 | ≥2550 | ≈625 |
| 5 | ≈325 | ≥2550 | ≈2425 | ≈1450 | ≈1525 | ≥2550 | ≥2550 | ≈700 |
| 6 | ≈375 | ≥2550 | ≈2500 | ≈1500 | ≈1625 | ≥2550 | ≥2550 | ≈725 |
| 7 | ≈400 | ≥2550 | ≈2550 | ≈1525 | ≈1675 | ≥2550 | ≥2550 | ≈975 |
| 8 | ≈425 | ≥2550 | ≥2550 | ≈1575 | ≈1775 | ≥2550 | ≥2550 | ≈975 |
| 9 | ≈475 | ≥2550 | ≥2550 | ≈1600 | ≈1825 | ≥2550 | ≥2550 | ≈1025 |
| 10 | ≈525 | ≥2550 | ≥2550 | ≈1600 | ≈1850 | ≥2550 | ≥2550 | ≈1400 |
| 11 | ≈575 | ≥2550 | ≥2550 | ≈1600 | ≈1900 | ≥2550 | ≥2550 | ≈1500 |
| 12 | ≈600 | ≥2550 | ≥2550 | ≈1600 | ≈2075 | ≥2550 | ≥2550 | ≈1550 |
| 13 | ≈625 | ≥2550 | ≥2550 | ≈1600 | ≈2150 | ≥2550 | ≥2550 | ≈2025 |
| 14 | ≈675 | ≥2550 | ≥2550 | ≈1600 | ≈2325 | ≥2550 | ≥2550 | ≈2125 |
| 15 | ≈700 | ≥2550 | ≥2550 | ≈1625 | ≈2400 | ≥2550 | ≥2550 | ≈2175 |
| 16 | ≈725 | ≥2550 | ≥2550 | ≈1650 | ≈2525 | ≥2550 | ≥2550 | ≈2200 |
| 17 | ≈775 | ≥2550 | ≥2550 | ≈1700 | ≥2550 | ≥2550 | ≥2550 | ≈2250 |
| 18 | ≈825 | ≥2550 | ≥2550 | ≈1750 | ≥2550 | ≥2550 | ≥2550 | ≈2325 |
| 19 | ≈875 | ≥2550 | ≥2550 | ≈1800 | ≥2550 | ≥2550 | ≥2550 | ≥2550 |
| 20 | ≈925 | ≥2550 | ≥2550 | ≈1825 | ≥2550 | ≥2550 | ≥2550 | ≥2550 |
| 21 | ≈950 | ≥2550 | ≥2550 | ≈1875 | ≥2550 | ≥2550 | ≥2550 | ≥2550 |

## Match Elo · Rapid scale

| Level | Built-in | Patricia 5.1 | Stockfish 19 | Maia | Maia Hybrid | Reckless 0.9 | Rodent V | Zahak |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 |
| 2 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 |
| 3 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 |
| 4 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 |
| 5 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≈1350 |
| 6 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≈1350 |
| 7 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 |
| 8 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≈1325 | ≤1320 |
| 9 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≈1325 | ≤1320 |
| 10 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≈1325 | ≤1320 |
| 11 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≤1320 | ≈1325 | ≤1320 |
| 12 | ≤1320 | ≈1400 | ≈1350 | ≤1320 | ≤1320 | ≤1320 | ≈1375 | ≤1320 |
| 13 | ≤1320 | ≈1400 | ≈1375 | ≤1320 | ≈1475 | ≈1425 | ≈1375 | ≤1320 |
| 14 | ≤1320 | ≈1400 | ≈1525 | ≤1320 | ≈1475 | ≈1425 | ≈1625 | ≈1400 |
| 15 | ≤1320 | ≈1500 | ≈1550 | ≈1350 | ≈1475 | ≈1425 | ≈1625 | ≈1400 |
| 16 | ≤1320 | ≈1650 | ≈1800 | ≈1400 | ≈1475 | ≈1600 | ≈1650 | ≈1425 |
| 17 | ≤1320 | ≈1650 | ≈1925 | ≈1450 | ≈1650 | ≈1600 | ≈1650 | ≈1500 |
| 18 | ≤1320 | ≈1650 | ≈1975 | ≈1450 | ≈1650 | ≈1600 | ≈1725 | ≈1525 |
| 19 | ≤1320 | ≈1650 | ≈1975 | ≈1450 | ≈1650 | ≈1600 | ≈1725 | ≈1625 |
| 20 | ≤1320 | ≈1650 | ≈1975 | ≈1450 | ≈1650 | ≈2100 | ≈1900 | ≈1925 |
| 21 | ≤1320 | ≈2750 | ≥3190 | ≈1525 | ≈2700 | ≈2925 | ≈2825 | ≈2350 |

## Chess.com Rapid comparison · Rapid scale

| Level | Built-in | Patricia 5.1 | Stockfish 19 | Maia | Maia Hybrid | Reckless 0.9 | Rodent V | Zahak |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | ≤275 | ≈375 | ≈400 | ≈375 | ≈375 | ≈375 | ≈375 | ≈375 |
| 2 | ≤275 | ≈475 | ≈500 | ≈425 | ≈425 | ≈475 | ≈450 | ≈425 |
| 3 | ≤275 | ≈575 | ≈550 | ≈500 | ≈500 | ≈575 | ≈550 | ≈425 |
| 4 | ≤275 | ≈700 | ≈700 | ≈600 | ≈600 | ≈650 | ≈650 | ≈625 |
| 5 | ≈325 | ≈775 | ≈725 | ≈675 | ≈700 | ≈750 | ≈725 | ≈700 |
| 6 | ≈375 | ≈850 | ≈850 | ≈750 | ≈750 | ≈825 | ≈775 | ≈725 |
| 7 | ≈400 | ≈950 | ≈950 | ≈825 | ≈850 | ≈900 | ≈875 | ≈775 |
| 8 | ≈425 | ≈1050 | ≈1050 | ≈900 | ≈875 | ≈1000 | ≈1000 | ≈825 |
| 9 | ≈475 | ≈1150 | ≈1175 | ≈950 | ≈925 | ≈1050 | ≈1025 | ≈875 |
| 10 | ≈525 | ≈1225 | ≈1175 | ≈975 | ≈1000 | ≈1100 | ≈1100 | ≈900 |
| 11 | ≈575 | ≈1450 | ≈1275 | ≈1000 | ≈1075 | ≈1300 | ≈1350 | ≈925 |
| 12 | ≈600 | ≈1450 | ≈1425 | ≈1125 | ≈1250 | ≈1450 | ≈1375 | ≈1025 |
| 13 | ≈625 | ≈1550 | ≈1650 | ≈1375 | ≈1400 | ≈1550 | ≈1525 | ≈1500 |
| 14 | ≈675 | ≈1650 | ≈1650 | ≈1450 | ≈1550 | ≈1625 | ≈1575 | ≈1525 |
| 15 | ≈700 | ≈1850 | ≈1950 | ≈1525 | ≈1625 | ≈1800 | ≈1725 | ≈1550 |
| 16 | ≈725 | ≈1975 | ≈1975 | ≈1575 | ≈1625 | ≈2025 | ≈1900 | ≈1800 |
| 17 | ≈775 | ≈2050 | ≈1975 | ≈1625 | ≈1700 | ≈2100 | ≈1950 | ≈1800 |
| 18 | ≈825 | ≈2150 | ≈2150 | ≈1675 | ≈1750 | ≈2100 | ≈1950 | ≈1900 |
| 19 | ≈875 | ≈2150 | ≈2175 | ≈1675 | ≈1800 | ≈2100 | ≈1950 | ≈1900 |
| 20 | ≈925 | ≈2150 | ≈2175 | ≈1675 | ≈1900 | ≈2150 | ≈2025 | ≈2100 |
| 21 | ≈950 | ≥2550 | ≥2550 | ≈1875 | ≥2550 | ≥2550 | ≥2550 | ≥2550 |

## Game tests

Firefox ran 11,304 games covering 168 native settings and 135 additional policies. Each native setting played 24 starts twice with colors reversed. Each distinct Rapid scale setting played the first 12 starts twice. The other 33 entries reuse identical native policies. The frozen [positions](starts.json) came from the archived sample, with a Stockfish 16 evaluation within 45 centipawns and a fullmove number of at least nine. No accounts or external boards were used.

Both sides requested 100 ms per move. The packaged move and depth limits still apply. The test sent the current position to each add-on engine, including up to eight positions for Maia. The reference opponent received the current game history. The first pair used the earlier Rapid estimate, bounded below at 1320, with 2750 used at the old upper limit. Subsequent opponents adapted to prior results within 1320–3190. Both colors of a pair faced the same setting.

Independent replay checked 1,092,933 plies and the recorded scores. There were 7129 checkmates and 1670 rule-based draws. A separate unrestricted Stockfish 19 worker evaluated every eighth ply from ply 16 using 5,000 nodes. Three consecutive scores favoring the same side by at least 1,000 centipawns or a mating score ended 2499 games by adjudication. The first 160-ply limit left 1,560 games unfinished, including 1,040 with at least a three-pawn advantage on the last evaluation. We continued every unfinished game and control with the same moves and opponent settings. Fresh workers restored the move history without the old search caches or random state. Pairings remained fixed. The continuations produced 640 more mates, 595 more rule-based draws and 319 more adjudications in the add-on games. The 41 unfinished Stockfish controls all concluded. At the extended limit of 400 plies, 6 games counted as draws and one of these still had at least a three-pawn advantage in the evaluation. Adjudication can overestimate conversion and the cap can hide winning positions.

For each pair the response is the mean of the two scores, with 1 for a win and 0.5 for a draw. Solve for rating R so total expected score equals total observed score using 1 / (1 + 10^((opponent − R)/400)). The 90% range inverts the score test on paired observations using the conservative Bernoulli variance per pair. It includes the displayed estimate and stops at the reference limits. These are approximate sampling ranges conditional on this protocol. They omit systematic calibration error.

The first two thirds of the pairs fit two models. We predicted scores on the last third (1884 pairs), keeping the actual opponent ratings. Mean squared errors were 0.1161101 for independent levels, 0.1125314 for adjacent levels pooled on reversals and 0.2064305 for the previous Rapid numbers used as a comparison on the same bounded scale. We selected the ordered fit and refit on all pairs. Adjacent settings whose ratings reversed share an estimate. The held-out section informed model selection. Rapid scale settings with zero variation retain the native estimates, so stepping into a level with added mistakes can still reduce strength.

### Stockfish controls

Another 384 games used eight fixed opponents to recover known Stockfish UCI settings under this protocol. Each setting played 48 games. The mean absolute difference between the bounded fit and the nominal setting was 148 points. This measures consistency within the Stockfish ladder. It cannot establish an external rating or remove the effect of short searches.

| UCI setting | Points / 48 | Recovered | 90% range within limits |
|---:|---:|---:|---:|
| 1320 | 7.5 | 1466 | 1320–1676 |
| 1550 | 10 | 1581 | 1380–1785 |
| 1800 | 20.5 | 2033 | 1833–2234 |
| 2050 | 19 | 1969 | 1769–2169 |
| 2300 | 18.5 | 1948 | 1748–2147 |
| 2600 | 30 | 2461 | 2249–2673 |
| 2900 | 41.5 | 3047 | 2818–3190 |
| 3190 | 43 | 3137 | 2898–3190 |

## Human comparison

We kept the [previous scoring method](../CALIBRATION.md) and tested 1,008 new positions (510 White to move, 498 Black to move), excluding the previous 168 test boards and all 64 reserved match positions. The reference fit excluded the old and new test sets, leaving 4594 human observations across 2541 anonymized player groups before band filtering. No personal identifiers ship. The original sample favors balanced positions and does not cover every phase of play.

We scored 36,307 legal alternatives using the original 6,000-node Stockfish 16 protocol. Built-in uses 16 samples per position and level. The Maia and Hybrid mixtures use all nine policy responses and 400 fixed quantiles. Rapid scale uses the exact expectation over legal alternatives with unchanged probabilities. Groups and test positions were resampled 1000 times. The median estimated standard error of mean loss across native profiles changed from 0.3072 to 0.1485 percentage points (51.7% lower). 168 of 168 settings had lower sampling error. This measures stability of the loss statistic. It does not measure an improvement in actual rating accuracy.

Five-fold validation held out human player groups. The mean absolute error for 43 held-out band means was 168 points. Among 43 player groups with at least twelve qualifying moves, it was 419 points. The earlier analysis reported 166 and 344 points respectively on different samples. The expanded test reduces variability in measured engine move loss. It does not show a reduction in human rating error.

| Rapid band | Observations | Groups | Mean rating | Move loss in pp |
|---:|---:|---:|---:|---:|
| 0–299 | 51 | 39 | 263 | 16.3263 |
| 300–599 | 566 | 375 | 438 | 11.4208 |
| 600–899 | 425 | 238 | 770 | 8.082 |
| 900–1199 | 792 | 439 | 1069 | 6.4072 |
| 1200–1499 | 845 | 469 | 1346 | 5.8647 |
| 1500–1799 | 942 | 547 | 1644 | 4.4365 |
| 1800–2099 | 437 | 238 | 1918 | 3.5993 |
| 2100–2399 | 188 | 98 | 2274 | 3.63 |
| 2400–2699 | 302 | 110 | 2553 | 2.5887 |

## Evidence

[Games](https://github.com/fax-droid/Cheese_helper/actions/runs/53301219302) · [Controls](https://github.com/fax-droid/Cheese_helper/actions/runs/53301693224) · [New positions](https://github.com/fax-droid/Cheese_helper/actions/runs/53301413245) · [Endgames](https://github.com/fax-droid/Cheese_helper/actions/runs/53304835018) · [Independent replay and fits](https://github.com/fax-droid/Cheese_helper/actions/runs/53304922389)

The audit run contains game records, score sheets, aggregate tables and per-position loss arrays while the artifacts remain available. The [match tables](matches.json) and [Rapid comparisons](move-quality.json) stay in source. The automated workflows pin the engine bundle by SHA-256. Repeating the human comparison requires the archived inputs with the original digests. Wall-clock searches, engine randomness and CPU contention can change individual games.
