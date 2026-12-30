## 3.3.24 — Puzzle Continue recovery after stale metadata

- Fix confirmed deadlock: after pressing puzzle Continue, if the replacement unfinished board appears while Lichess still displays the previous puzzle ID, a pending transition previously kept `state.gameFinished=true` and blocked all new evaluation and Automove.
- Accept a *different* board placement after two time-separated observations following a recorded successful Continue click. Keep the old-puzzle guard while completion controls remain visible; do not infer a new puzzle from a single animated frame or unrelated tab.
- Keep existing behavior when the puzzle ID updates normally. Without a trustworthy new ID or changed board, decline to guess and report the pending/timeout state.
- Improve debug wording: clicking Continue is reported separately from confirmation that the next puzzle appeared.
- Unchanged engine, Chess960, clock and move input implementations; only the puzzle transition/post-game status controller is modified.

## 3.3.23 — Firefox Android duplicate add-on ID distribution fix

- Correctly separate updating one existing AMO add-on from registering a new
  Android listing. The old Desktop and Android archives shared the same ID.
- Universal build declares both desktop and Android compatibility and moves
  desktop-only `nativeMessaging` to an optional permission, requested from an
  explicit Custom UCI or Test helper UI interaction.
- Separate Android-only AMO submission build uses a fixed, different Gecko ID.
- No chess engine, move verification, Automove, or clock timing logic changes.

## 3.3.22 — Red / emergency clock Automove timing safeguard

- Cross-checked the red clock with current Lichess clock rendering: `.emerg` is a time-warning CSS class, **not** a finished-game signal. Verified that a red clock with `running` and 0:09.8 still yields an active position/turn.
- When low-clock speed-up is enabled and the selected clock is within its final 20 seconds, cap *newly started* engine thinking and the remaining pending move delay to at most half the observed remaining time. This prevents user-selected long waits from becoming later than the flag fall. It does not change the selected divisor, and never overrides the disabled speed-up setting.
- Re-evaluate the safety cap on each clock snapshot, including after the first speed-up activation, and only advance a pending timer. Do not redraw the random wait or submit duplicate moves.
- Validate re-arming conditions **before** cancelling an existing waiting timer, so a rejected replacement cannot strand the old timer.
- Add live-looking red-clock DOM test, repeated emergency-clock countdown tests, and disabled/default/game-mode regression checks. This is a timing safety improvement, not a claim of reproducing all reports from a real Firefox/Lichess session.
- Bundled Patricia WASM, Chess960 engine/move verifier, popup, input bridge and Windows UCI helper unchanged.

## 3.3.21 — Clock speed-up integration regression audit

- Fixed low-clock threshold crossing during an existing Automove waiting timer.
  The pending move reschedules from its original enqueue instant and sampled
  random delay, so elapsed waiting is not lost and the move is not duplicated.
- Do not show speed-up active on positions already marked terminal.
- 1,920 cross-mode budget/threshold scenarios and additional targeted interruption,
  puzzle transition, and cancelation tests. No engine or input-bridge changes.
- Retained standard/Chess960 support, puzzle automation, native helper ABI,
  AMO Gecko ID, and the default 10-second / 2× configuration.

## 3.3.20 — Configurable low-clock activation and divisor

- Add sliders below the existing clock speed-up toggle: a 1–600-second
  clock-remaining threshold and a 1–10× divisor for both analysis time and
  independent random move waiting time.
- Preserve saved 10-second / 2× behavior, including its checkbox setting and
  one-way latch through clock increments until the game changes.
- Keep settings inactive when unchecked and disable both sliders in the popup.
- Restart analysis safely when clock speed-up settings are changed; unchanged
  Chess960, puzzle, and engine code continues to use the same move logic.
- Add targeted threshold/divisor, migration, no-clock/disabled, and popup
  wiring regressions; no engine binaries were modified.

## 3.3.19 — Cross-mode Automove audit

- Prevent active-game draw-offer text from being mistaken for a final draw, and validate draw evidence again before any post-game click.
- Prevent a queued Automove from being submitted to another puzzle with the same FEN when the puzzle ID changed before its next poll. Guard both input preflight snapshots.
- Abort a stale move when tab URL changed before submission.
- Add 20 focused regression subtests and a 480-case mode matrix, 200 post-game setting combinations, 80 clock/turn mappings, 1920 Chess960 root cross-checks, and 112 castling-specific WASM comparisons.
- No chess engine or move-selection changes.

## 3.3.18 — Puzzle transition / Automove recovery

- Reset per-puzzle engine/terminal/turn/castling/retry state when a new Lichess puzzle ID appears, even when the URL and FEN do not change.
- After a confirmed Continue/Next click, stop replaying the previous finished board and wait for a new puzzle identity or verifiable replacement board. An unconfirmed transition times out safely without replaying an old move.
- Avoid interpreting mixed DOM frames while the new puzzle ID appears before old completion controls disappear.
- Allow a brief settling window for a new puzzle's DOM-inferred turn, then use the solver orientation if the last-move highlights are absent or demonstrably stale. Existing exact FEN, clocks, and turn badges retain priority; no such inference is used for normal games or later puzzle moves.
- Make FEN recovery identity-aware on puzzle pages and avoid reapplying previous puzzle's estimated castling history to a new puzzle.
- Preserve separately switchable Puzzle Failure Fallback, Auto New Game quota, desktop/Android compatibility, and the unchanged Patricia binary.

## 3.3.17 — Optional puzzle solution-and-continue fallback

- Add separate **Puzzle failure fallback** toggle, disabled by default and
  independent of Auto New Game. If Automove cannot submit the chosen puzzle
  move after four real failed dispatches, or the input is rejected, the addon
  can press View solution and then proceed to the next puzzle.
- Ignore mouse-held/preflight deferrals when counting failed input attempts.
- Require the exact puzzle page, a matching puzzle ID (or unchanged board
  fingerprint where no ID is available), unchanged game/permission state,
  and visible Lichess controls before either click.
- Wait for a Next puzzle control after requesting the solution, without
  repeatedly pressing View solution. Cancel on navigation, puzzle change, or
  disabling the toggle. Never use the fallback on live games.
- Keep the original Auto New Game limiter accounting when both options are
  enabled. The fallback can still operate independently when Auto New Game
  is disabled.
- Preserve Patricia WASM and the Windows UCI host compatibility identity.

## 3.3.16 — Recheck of puzzle identity and mouse release recovery

- Prevent stuck human-input state when a right-click arrow drag or piece grab ends outside the page and Firefox omits the pointerup/mouseup event. Track subsequent trusted mouse/pointer moves and window-level releases; clear stale state when the page is hidden.
- Do not treat ordinary no-buttons mouse hover as an active interaction, ensuring Auto Move is not needlessly deferred.
- Use the puzzle ID link displayed in Lichess’s `.puzzle__side__metas .infos.puzzle` where available, rather than relying solely on board placement. Recheck it immediately before puzzle Continue to avoid stale actions.
- Added true event-driven regression tests for missed release, window release, visibility change, synthetic-event isolation, mouse hover, repeated failed move attempts, and stale puzzle identity.
- Keep the bundled Patricia WASM and native host identity unchanged.


## 3.3.15 — Puzzle continuation and resilient board input

- Auto New Game now recognizes an already-completed Lichess puzzle's visible **Continue/Continue training/Next puzzle** control on puzzle/training pages. It shares the existing continuation quota. An unfinished puzzle, analysis-page Continue-from-here, or stale puzzle never qualifies.
- On an unchanged position, failed DOM moves may retry using the already-computed move with increasing delay (up to 6 seconds), instead of getting stuck until Automove is toggled. A mouse drag or right-click arrow holds the input until the human releases the board.
- Rechecks the game, side, exact position, settings generation, and move before any retries. Terminal positions, tab changes, and disabled Automove cancel retries. The engine and bundled Patricia WASM are unchanged.
- Maintains Chess960, standard chess, Firefox Android test build, popup sizing, and existing post-game controls.
- Tested by automated simulation; a real Firefox/Lichess session and Android hardware check remain pending.

# ChessA v3.3.14 — Chess960 turn recovery after idle tabs

- Fix resumed Chess960 games stalling when last-move highlights are unavailable.
- Determine the active player from the visible Lichess `.rclock.running` clock, including flipped boards; use the rendered no-clock turn badge when applicable.
- Retain last-move highlights for en passant reconstruction, but do not allow stale marks to override the active clock.
- Use complete move-list parity where supported, without inferring from a piece color or board orientation alone.
- Recover the exact last confirmed FEN when a remounted board has an unchanged placement and the same game URL, never for changed positions or completed games.
- Keep existing built-in/Patricia/Custom UCI engines, Chess960 castling, popup CSS, draw handling, and Auto New Game unchanged.

## 3.3.13 — End-of-game and insufficient-material draw fix

- Stop the built-in engine at dead positions, including bare kings, lone bishop or knight, and bishops exclusively on the same square color.
- Treat the website's game-result indicator as authoritative whether or not GG, WP, Auto New Game, or the clock booster is enabled.
- Cancel pending WASM/native searches and timers, discard stale engine responses, and refuse manual/automatic submissions after a finished game.
- Preserve correct continuation on a genuinely new game, and preserve existing Chess960 and popup fixes.
- Avoid incorrectly declaring positions with possible checkmate sequences (two knights, opposite-color bishops, bishop-plus-knight, pawns, rooks or queens) as automatic draws.

## 3.3.12 — Desktop popup sizing fix

- Prevent Firefox action popup from collapsing to a thin line by removing viewport-relative max-width, anchoring desktop body at 348px width and 540px height, and using internal vertical scrolling.
- Keep the Android full-page popup responsive using an Android-specific HTML class.
- Preserve Chess960 support, existing extension ID, engine binaries, and all previous features.

# v3.3.11 — Chess960/Fischer Random support

- Added Chess960 FEN/X-FEN/Shredder-FEN castling-right support to both the built-in engine and the verification engine.
- Handled king-to-rook UCI encoding and special castling geometry, including king-stays-put and king/rook swap positions.
- Added initial-position Chess960 detection and a Force Chess960 popup override for ambiguous layouts.
- Configured Patricia 5.1 WASM with UCI_Chess960 per position; switching to standard resets the UCI option.
- Configured the desktop native UCI helper to refuse Chess960 when the custom engine does not advertise the option.
- Added Chess960 castling tests and a bundled WASM cross-check across 112 distinct layouts.
- Preserved stable extension/native-host IDs and unchanged Patricia WASM binary.

# v3.3.10

- Renamed the user-facing addon identity from Chess Pro to ChessA while preserving the existing Gecko extension ID and native-messaging host ID for upgrade/helper compatibility.
- Merged the stronger 3.3.9 desktop/Android regression branch with its six additional async settings, post-game, quota, initialization, tab, and Automove race fixes.
- Retained the dedicated Firefox Android build, responsive popup, platform-aware tab handling, and automatic Custom UCI to Patricia migration on Android.
- Raised the Android test package minimum to Firefox 142 so the declared data-collection permission uses Firefox Android's built-in consent flow.
- Patricia 5.1 WASM remains byte-identical; no search-strength or timing reduction was introduced.

# v3.3.8

- Added behavioral regression coverage for the Auto New Game continuation limit.
- The disabled limiter now keeps no hidden continuation quota and cannot affect unlimited Auto New Game.
- Fixed limit normalization so 0 clamps to 1 instead of silently becoming 5.
- Preserved the useful limit-reached post-game status instead of overwriting it immediately.
- Fixed an async tab-selection race where an older scan could reclaim tracking from a newly selected game tab.
- The popup now reflects normalized settings returned by the background without overwriting newer in-flight user edits.

# v3.3.7

- Added an optional Auto New Game continuation limit.
- Only successful automatic continuations consume the limit.
- Reaching the limit disables Auto New Game and persists the disabled state.
- Re-enabling Auto New Game resets the counter.

# v3.3.6 — code cleanup audit

- Removed dead hostname helper wrappers left over from earlier compatibility builds.
- Removed unused board-snapshot fields and state bookkeeping.
- Removed a duplicate standalone post-game result scanner; the normal board snapshot already supplies the verified result.
- Removed unused built-in-engine skill/Bongcloud parameters and the obsolete worker-side strength sampler.
- Removed unused move-check constants, popup state, CSS, and custom-UCI bridge fallback code.
- Removed an unused move-input parameter.
- No user-facing feature was intentionally removed; strength selection remains in the background controller.
