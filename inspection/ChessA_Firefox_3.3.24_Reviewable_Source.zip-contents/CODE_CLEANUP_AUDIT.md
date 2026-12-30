# v3.3.6 code cleanup audit

Runtime code removed because it had no production consumer:

- obsolete `gameOrigin()` / `isGameTabUrl()` helpers and the async `verifyGameTab()` passthrough;
- duplicate standalone finished-game scanner (the normal board snapshot already carries the result);
- unused snapshot fields: `canPlay`, `methods`, `ourTurn`, `gameOver`, `replaying`;
- unused state fields: `running`, `lastObserved`;
- unused post-game retry counter;
- unused move-input `expected` parameter;
- unused `STANDARD` and piece-value constants from move verification;
- obsolete built-in-worker `skill`/`bongcloud` arguments and unused `chooseSkill()` implementation;
- unused popup `current` cache, unused helper element id, and unused `.primary` CSS rule;
- unused native-host `choose_rank()` fallback, `random` import, and unused request strength variable.

Intentionally retained even though they add code:

- MAIN-world Chessground input shim;
- stable-board confirmation and rollback verification;
- periodic/alarm polling fallbacks;
- broad HTTP/HTTPS host permissions, required for unknown intranet hostnames;
- GG/WP chat fallback and dynamic rematch/tournament continuation selectors;
- separate Patricia full-strength and native-level workers;
- Emscripten/Fathom/Patricia license files.

The cleanup does not remove a user-facing feature.
