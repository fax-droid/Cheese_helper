# ChessA 3.3.23 — AMO duplicate ID packaging audit

## Reproduced cause
The 3.3.22 desktop and Android archives both declared Gecko ID
`chess-pro-firefox-rebuild@local.invalid`. AMO requires a unique ID for each
*separate add-on listing*. Two packages with one ID must not be submitted as
independent add-ons. The existing add-on's Upload New Version workflow is
separate from Submit New Add-on.

## Release variants
- **Universal Update**: unchanged original Gecko ID; both desktop 140+ and
  Android 142+ target declarations; nativeMessaging moved from required to
  optional (explicitly requested by the popup only on desktop when Custom UCI
  or Test helper is selected). Intended for upload as a new version of the
  already-existing ChessA listing.
- **Android Standalone**: separate fixed ID
  `chessa-android-f50ad6e9b92448ed@local.invalid`, no nativeMessaging
  permission; intended only for a completely new Android listing.

## Verification
- Automated JavaScript regression: **304 subtests passed**, **0 failed**, across
  41 test files, of which 40 exited normally. `dom.test.js` completed 33 passing
  subtests but did not exit before its 9-second process timeout (legacy
  lingering timer; not counted as a clean run).
- New popup permission tests cover allowed, declined, Android-no-prompt cases.
- Both archives contain the same 19 runtime files except their manifest; one
  is allowed to request desktop Native Messaging, the other never does.
- No chess engine, position parsing, Automove, chess960, timing, or input bridge
  logic was changed from 3.3.22. Bundled Patricia WASM SHA256:
  `6708135c311511803af8d93e8ba9b26e22d9092a72e4a80105bf9108e7d52f25`.
- ZIP CRC integrity, manifest IDs, file parity, and source reproducibility are
  checked in the packaging script.

## Not verified
- Neither package was uploaded to AMO, signed, or installed on a real Android
  device or interactive Firefox session. AMO can still reject a *new* listing
  if its desired ID was already registered, or an *update* if uploaded under
  another account or if version 3.3.23 is already reserved.
- The optional nativeMessaging permissions interaction was validated in a
  mocked popup; the actual browser permission dialog remains untested.
