# ChessA v3.3.20 validation — configurable low-clock speed-up

## Change summary
- Migrated the old fixed 10-second / 2× option without changing its checkbox
  or saved preference key (`halveAtTen`).
- Added `clockBoostThreshold` (1–600 seconds, default 10) and `clockBoostDivisor`
  (integer 1–10, default 2) to the same prefs normalization, persistence and popup.
- Analysis time and **independent** randomized waiting interval are divided by
  the chosen factor after the threshold is reached; the latch survives increments.
- Both new sliders are disabled when the checkbox is off. Release-time settings
  changes reset analysis rather than submitting a move from old timing settings.

## Executed checks
- JavaScript individual-file runner: **37/38 files clean**, **256 passing
  assertions**, zero assertion failures. The previously known `dom.test.js` file
  timed out because of a lingering timer and is **not** counted as a clean exit.
- New focused clock/UI tests: **20/20** (clock rules, timing, branding).
- Native helper/installer suite: **11/11 passed**.
- Patricia WASM smoke test: **passed**, including UCI stop handling and perft(4).
- Native Patricia levels 1, 2, 21: **passed**.
- Patricia Chess960 castling smoke test: **passed**.
- `python3 -m unittest discover` stalled in the long experimental
  `test_recompile_review.ReviewedBuild.test_profiles` test and does not count as
  a successful full Python run.
- A graphical Chromium popup check was attempted but blocked/hung in this
  environment. Popup wiring is covered by source/runtime tests; **not**
  verified in a real Firefox popup.

## Limitations
- No live Lichess session, Android Firefox device, AMO signing or submission.
- This release does not change Patricia WASM, its networks, or the move validator.
