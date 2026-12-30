# ChessA for Firefox

ChessA keeps its original toolbar, Patricia 5.1, built-in engine, puzzle controls and optional desktop UCI support. Choose one package. Full and compact use the same add-on ID and version for each target.

| Edition | Desktop and Android, original ID | Separate Android ID |
| --- | --- | --- |
| 3.3.25 · Puzzle repair, original engines | [Universal](https://github.com/fax-droid/Cheese_helper/releases/download/chessa-3.3.25/ChessA_Firefox_Universal_Desktop_Android_3.3.25_UPDATE_EXISTING.zip) | [Standalone](https://github.com/fax-droid/Cheese_helper/releases/download/chessa-3.3.25/ChessA_Firefox_Android_Standalone_3.3.25_NEW_ID_AMO.zip) |
| 3.3.26 · Compact | [Universal](https://github.com/fax-droid/Cheese_helper/releases/download/chessa-3.3.26/ChessA_3.3.26_compact_Universal.zip) | [Standalone](https://github.com/fax-droid/Cheese_helper/releases/download/chessa-3.3.26/ChessA_3.3.26_compact_Android.zip) |
| 3.3.26 · Full | [Universal](https://github.com/fax-droid/Cheese_helper/releases/download/chessa-3.3.26/ChessA_3.3.26_full_Universal.zip) | [Standalone](https://github.com/fax-droid/Cheese_helper/releases/download/chessa-3.3.26/ChessA_3.3.26_full_Android.zip) |

These are unsigned Firefox ZIPs. On desktop, select **Load Temporary Add-on** in `about:debugging#/runtime/this-firefox`. Keep the ZIP intact. Mozilla signing is required for a permanent installation on regular Firefox. Use the existing ID if updating your installation. The Android-only build has its own ID and omits the native messaging permission.

## Choosing an engine

Open the ChessA toolbar popup and use **Engine**. Version 3.3.26 includes nine original Maia human-move networks, Rodent V, Zahak, Reckless and Stockfish, all offline. The Maia slider chooses training groups from 1100 to 1900. Native engine rating references are separate from WebAssembly strength. The five added engines use a full-strength Stockfish analysis worker independent of the selected move strength. Chess960 uses Patricia as a fallback for those engines. Use the original Patricia selection for adjustable Chess960 play.

**Compact** uses the upstream Stockfish 19 Lite single-thread network and replaces the Reckless threat matrix with three-bit quantized weights. Piece weights retain original precision. The compact builds can play different moves. **Full** restores and checks the original Stockfish and Reckless module bytes before starting those engines. Compact and full preserve all nine Maia networks.

The popup marks a material estimate with ≈ while a new engine evaluation loads. At zero time, engines still need initialization and at least one search. Android may suspend inactive tabs. Use on local practice boards or where assistance is permitted.

## Validation

The original 3.3.24 source and both Firefox IDs are taken from the uploaded bundle. The repair addresses puzzle transitions when metadata disappears after Continue, uses the observed final placement and excludes held-piece observations. The tests exercise a local Firefox board with a missing puzzle ID, the continuation limit, legal engine replies, interrupted searches, sliders, reopening, three successive mate-in-one checks and stalemate. Both manifests are installed in desktop Firefox in CI. Physical Android devices are not covered. Review the [build workflow](../.github/workflows/chessa-plus.yml) and [source archive](https://github.com/fax-droid/Cheese_helper/releases/download/chessa-3.3.26/ChessA_3.3.26_Sources.zip) for the full build steps.

[3.3.25 repair tests](https://github.com/fax-droid/Cheese_helper/actions/runs/52660992543) · [3.3.26 verification](https://github.com/fax-droid/Cheese_helper/actions/runs/52662172511) · [Package SHA-256 digests](https://github.com/fax-droid/Cheese_helper/releases/download/chessa-3.3.26/SHA256SUMS.txt)
