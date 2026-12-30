# v3.3.8 regression validation — 1 November 2026

Base reviewed release: v3.3.7.

## Auto New Game limiter

Behavioral VM tests execute the real `background.js` state machine and cover:

- limiter disabled from startup: Auto New Game remains unlimited and no quota is accumulated;
- limiter disabled after partial quota use: count is cleared and Auto New Game remains enabled;
- cap reached: Auto New Game turns off exactly at the cap and remains off until explicitly re-enabled;
- disabling the limiter after reaching the cap does not silently re-enable Auto New Game;
- re-enabling Auto New Game resets the quota;
- enabling the limiter starts a fresh quota;
- failed/missing continuation controls do not consume quota;
- restart behavior with limiter disabled/enabled;
- malformed limits clamp to 1–999 (0 -> 1).

## Regression fixes

- Fixed a stale async tab scan that could reclaim tracking from a newer selected game tab.
- Fixed the limit-reached post-game diagnostic being overwritten by a generic completion message.
- Popup reflects normalized background settings only when doing so cannot overwrite a newer in-flight edit.

## Test results

- JavaScript regression suite: 149 passed, 0 failed.
- Python/native-helper suite: 13 passed, 0 failed.
- Patricia WASM smoke test passed: UCI initialization, perft 197281, bounded search,
  MultiPV, cooperative stop, resumed search, new game, and checkmate.
- Native Patricia level smoke passed for levels 1, 2, and 21.
- `build.sh` shell syntax passed.
- Python files compile successfully.
- Patricia WASM SHA-256 is unchanged from v3.3.7:
  `6708135c311511803af8d93e8ba9b26e22d9092a72e4a80105bf9108e7d52f25`.

## Not claimed

No real logged-in Firefox/Lichess browser session or AMO signing/submission was performed in this validation environment.
The tests exercise the add-on logic, DOM adapters with simulated page structures, packaged Patricia engine, and native-helper test harnesses.
