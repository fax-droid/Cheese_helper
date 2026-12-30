# ChessA 3.3.22 — Red clock / Automove timing audit

## Diagnosis and scope

Lichess renders a clock in red by adding the `emerg` class while retaining
`running` for an active player. The source does not prove that this color
transition itself stops Automove. In ChessA 3.3.21, however, a user-selected
analysis budget plus a separate random move delay can exceed the remaining
clock time, even if a divisor activates. The deadline safety cap addresses
that concrete schedule hazard. A Firefox/Lichess live reproduction is still
outstanding; this is **not** proof every possible red-clock failure is solved.

## Changes

- Keep the existing 10-second / 2× toggle defaults and both sliders.
- With speed-up enabled and the selected clock between 0 and 20 seconds, the
  effective budget of a *new* search is capped at 50% of observed remaining
  clock time; the pending move wait is capped likewise. Smaller preexisting
  budgets remain unchanged.
- On subsequent clock snapshots, an existing wait can only be rescheduled
  earlier, preserving its original sampled random delay and move identity.
- Validate a replacement timer before clearing the existing one.
- Do not force-cancel a search already in progress or change engine binaries.

## Verified test results

- 267/267 JavaScript tests passed across all normally exiting test files
  (39 files). Includes 1,920 existing cross-mode clock/engine/variant cases
  and the new red-clock emergency tests, including no-boost red-clock submission and preservation of pending move identity.
- The separate DOM test file completed **33/33 passing subtests** but still
  did not exit before its 12-second timeout, consistent with the earlier
  known lingering-timer behavior. Do not count it as a successful process exit.
- Windows native helper/installer tests: 11/11 passed.
- Patricia WASM smoke test: passed, including perft(4)=197281 and UCI stop.
- Patricia Chess960 four-scenario smoke: passed.
- Engine WASM SHA256: 6708135c311511803af8d93e8ba9b26e22d9092a72e4a80105bf9108e7d52f25 (unchanged).
- Runtime diff compared to 3.3.21: background.js and manifest version only.

## Limits

- No full interactive Firefox/Lichess session or physical Android test was
  available. Emergent red clock DOM states were simulated from the actual
  Lichess clock markup, not observed live in the user's browser.
- Clock observations are limited by background polling/tab suspension.
- Running Patricia/Custom UCI searches are **not** forcibly interrupted if
  the threshold is crossed mid-search. Only new analyses and pending delays
  are subject to the tighter emergency cap.
- With low-clock speed-up disabled, saved timing settings remain exact;
  the emergency cap does not apply.
