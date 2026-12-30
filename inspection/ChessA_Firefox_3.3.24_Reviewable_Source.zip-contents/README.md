# ChessA for Firefox 3.3.24

ChessA 3.3.17 adds an independent optional puzzle failure fallback. ChessA 3.3.14 stops engine analysis and move submission when a game ends, including draws caused by insufficient mating material. Result checks now run even when post-game options are disabled. Existing Chess960, desktop popup sizing and other features are retained.

See **CHESS960_IMPLEMENTATION.md** for Chess960 details, and **V3.3.10_MERGE_REVIEW.md** for the previous branch comparison and Android device-testing limitations.

This package keeps the proven Patricia 5.1 WASM engine embedded in the add-on and
prepares a controlled full-engine recompile without changing the working chess
binary prematurely.


## Optional puzzle failure fallback (3.3.17)

**Puzzle failure fallback** is a separate checkbox, **off by default**. When
Automove tries to play an incorrect puzzle move (rejected by the board), or
four *actual* move-submission attempts fail on the same unchanged puzzle,
ChessA can press **View solution** and then wait for **Continue training /
Next puzzle**. An intercepted attempt while the mouse is held does **not**
count as a failed submission.

This feature does not require Auto New Game. If Auto New Game is enabled,
a fallback's successful Next action contributes to that feature's optional
quota. Once Auto New Game itself is off, the fallback remains independently
available. Disable the checkbox at any time to cancel remaining fallback
steps. The fallback never runs on live games or non-Lichess URLs.

It checks the puzzle ID, page path, original board, and enabled settings
before clicking. After opening the solution, it waits for the next-puzzle
control and rechecks puzzle identity. When a reliable puzzle ID is absent
and the solution changes the board, it stops rather than risk clicking on
another puzzle. An absent View solution control also leaves the existing
move-retry behavior in place.

**Testing limitation:** browser DOM simulation and engine smoke tests passed,
but this change has not been verified with physical Firefox or Android
interactions against a live Lichess puzzle session.

## Chess960 (Fischer Random)

ChessA supports castling where the king and rooks begin on nonstandard files.
The board inspector recognizes Shredder-FEN file-letter rights, unusual X-FEN
KQkq castling layouts, and full Chess960 starting layouts. The popup has an
optional **Force Chess960** checkbox for ambiguous positions such as Chess960
start position 518, which is visually identical to standard chess.

Patricia 5.1 WASM uses `UCI_Chess960` for these positions and returns
king-to-rook UCI moves. The built-in engine and move verifier follow the same
convention. The desktop custom UCI bridge requires an engine that advertises
`UCI_Chess960` if that variant is selected. Android uses the bundled engines,
not the Windows native helper.

Chess960 castling sends the king onto its castling rook, as required by
Lichess Chess960. Standard chess remains unchanged when the variant is off.
When a board does not expose exact FEN, castling rights are estimated from
rendered pieces and previous tracked history; for uncertain midgame setups,
showing an exact FEN or using a fresh start improves correctness. Real-device
Android and a signed Firefox/Lichess interaction test remain outstanding.

## Auto New Game limit

The optional Auto New Game limit counts only successful automatic continuations
(normal new game, accepted rematch, or tournament continuation). Failed/missing
controls do not consume the count. When the configured limit is reached, Auto
New Game disables itself and stays disabled until the user explicitly enables it
again; re-enabling resets the counter.

When the limiter itself is off, no quota counter is accumulated or restored.
Invalid numeric limits are clamped to the documented 1–999 range.

## User-visible runtime improvement

Patricia's adaptive transposition-table size now follows the actual per-position
thinking budget.  If the configurable low-clock rule shortens the analysis time,
the already-loaded Patricia worker can retune its hash in place instead of
continuing with the long-search memory profile.

## Recompile preparation

`recompile-candidate/` contains the experimental Patricia source.  It currently
adds:

- explicit WebAssembly SIMD128 NNUE operations;
- configurable stop/yield polling;
- an LTO/fast-math Asyncify-compatible build profile;
- a synchronous direct WASM API intended to eliminate Asyncify entirely;
- a candidate worker design for the direct API.

`source/engine/` remains the source corresponding to the Patricia binary that is
actually bundled in `extension/engine/`.

See `RECOMPILE_PLAN.md` and `PATRICIA_RECOMPILE_BASELINE.md` before replacing the
shipping engine.


## Code-cleanup audit
The 3.3.6 runtime removes legacy/dead paths while preserving all current features.

## Turn recovery in Chess960 (v3.3.14)

When a tab resumes without the last-move highlights, ChessA identifies the turn from Lichess's `.rclock.running` (or the no-clock `.rclock-turn` badge). It can also read the complete visible move history on legacy round layouts. When the same previously confirmed board is temporarily remounted without turn indicators, ChessA reuses its own prior FEN for that same game only. If these sources are absent for a changed position, ChessA reports uncertainty instead of guessing a move. No engine binary or chess rules are modified.

### 3.3.15 puzzle / input recovery

With Auto New Game enabled, ChessA also advances from a completed training puzzle via its visible Continue control. The existing Stop after limiter counts these successful puzzle continuations too. On temporary pointer interference (piece dragging or right-click arrows), Automove retries the same calculated move with bounded backoff while the position stays unchanged; it never replays a move for a changed board.

### 3.3.16 recheck improvements

Human mouse/button activity is now recovered if a release event was missed outside the document; returning mouse motion with buttons=0 or a window mouseup clears the held state. Ordinary hover alone does not postpone Automove. Puzzle Continue also uses the stable puzzle ID link shown by current Lichess when present; fallback board fingerprints remain for pages without that link.

### v3.3.18 puzzle transition reliability

ChessA now tracks the current puzzle ID separately from the tab URL. Auto New Game and the independent Puzzle Failure Fallback stop using the previous puzzle immediately after a Continue click, then resume only once the next puzzle has been identified and its board is stable. If Lichess omits turn highlights on the opening board, the puzzle-solving side can be recovered from the board orientation after a settling delay. A missing/unchanged puzzle identity is never blindly assumed to be a new puzzle.

These are test-harness verified improvements; neither desktop Firefox/Lichess nor Android was tested interactively in this release environment.

## 3.3.22 — Emergency clock timing safeguard

When the optional low-clock speed-up is enabled and the selected player clock is
within its final 20 seconds, ChessA gives an emergency limit to newly started
engine searches and any already queued post-analysis move. Each is limited to
at most half of the *currently observed* remaining clock time so a long
user-configured analysis or random delay does not silently run past flag fall.
The lower configured duration is still used; emergency handling never makes
existing durations longer. An already running search is not forcibly stopped.

A red `rclock.emerg` clock is an active warning, **not** proof that the game
has ended. The option remains independent of Auto New Game and puzzles and
remains OFF by default. Its saved trigger/divisor settings are unchanged.

## 3.3.21 — Low-clock cross-feature audit

- Tested 1,920 combinations of engine selection, side, orientation, standard chess/Chess960,
  Automove on/off, game-ended state, threshold and divisor; checked pending move
  cancellation and puzzle transitions.
- Fixed a genuine timing gap: when the selected clock reaches the speed-up threshold
  **after** an automatic move has been queued, its remaining wait now accelerates.
  This retains the same random delay sample and credits elapsed wait time; it
  does not enqueue duplicate moves. Already-running engine searches are not forcibly
  canceled mid-search; the reduced budget applies when the next analysis starts.
- Finished games cannot reactivate low-clock mode simply because the page keeps
  displaying a low clock value.
- Preserved the prior clock speed-up defaults and all other settings.

## 3.3.20 — Configurable low-clock speed-up

The existing low-clock speed-up checkbox now has two controls immediately below
it: **Activate at or below** (1–600 seconds remaining) and **Divide both times by**
(1–10×). Defaults remain **10 seconds** and **2×**, retaining the previous behavior
for users who already enabled the old 10-second speed-up. Both controls are disabled
when the checkbox is off. They affect the selected side's analysis time and the
independent random move-delay interval, not the base settings shown above.

The configured multiplier begins applying to **new calculations** once the selected
clock reaches the threshold. As before, it remains active for that game even if
an increment temporarily raises the clock. It resets for a new game or when the
option is disabled. The settings are shared by desktop and Android packages and
are persisted across popup reopenings.

## 3.3.19 — Automove cross-mode verification

A broader test matrix revealed two confirmed problems in v3.3.18:

- Game-result scanning could misinterpret active draw-offer notices as a completed game. This prematurely stopped Automove. Only explicit draw results and result scores now qualify.
- A new puzzle could replace the old puzzle with the same board/FEN between background scans, permitting an old queued move to be submitted to the new puzzle. The input preflight now rechecks stable puzzle identity immediately before both input methods. The tracked-tab URL is also checked for continuity.

The engine binaries, move generation, move strength, analysis timing, UI behavior, existing settings, Firefox extension identifier, and native UCI host identity are unchanged. See TEST_RESULTS_3.3.19.md for coverage and limitations.


## 3.3.23 — Resolving duplicate add-on ID uploads

Previous Desktop and Android packages had the same Gecko add-on ID, which is
correct for a single extension, but AMO rejects that ID when one of the builds
is submitted as a *new, separate* add-on. Choose the appropriate packaging mode:

1. **Existing ChessA listing**: `python rebuild_upload.py` creates a universal
   Desktop + Android version 3.3.23 with the existing extension ID. Upload it
   using the **existing listing → Upload New Version** workflow. Do not use
   Submit a New Add-on. Its `nativeMessaging` permission is optional, so Android
   does not need to support the native messaging API. Desktop users selecting
   Custom UCI / Test helper are asked for permission. Firefox Android 142+ is
   declared in `gecko_android`.
2. **A truly separate Android listing**: `python rebuild_upload.py
   --android-standalone` creates a new Android build with the NEW persistent ID
   `chessa-android-f50ad6e9b92448ed@local.invalid`. Submit it as a new add-on;
   it will not update or share extension-local settings with the desktop
   listing. Keep this ID for all future Android-standalone updates.

Don't upload the complete outer bundle to AMO. Upload just the inner ZIP with
`manifest.json` at the ZIP root. AMO signing/review and live Firefox Android
installation have not been performed here.

## Puzzle Continue recovery (3.3.24)

After a successful automated Continue click, ChessA treats the old puzzle as
finished until a new puzzle is confirmed. Normally a new puzzle ID confirms
this. Some page transitions render a new, unfinished position before the
metadata link changes; v3.3.24 also recognizes that state after two separate
board observations at least 65 ms apart, provided the placement differs from
the previous solved puzzle. The engine, evaluation and automatic move logic
then restart. The same-position/same-ID case remains deliberately ambiguous;
ChessA will not guess and risk playing stale moves.

The debug/status text now distinguishes a Continue click from confirmed next
puzzle loading. Interactive Firefox/Android testing is still needed.
