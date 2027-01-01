"""Source for both 3.5.1 editions, with the original input and upstream projects."""
from pathlib import Path
import zipfile,subprocess,hashlib,os
with zipfile.ZipFile('ChessA_3.5.1_Sources.zip','w',zipfile.ZIP_DEFLATED) as out:
    for folder in ('webbuild','chessa','qa3326','qa-board','qa-extra'):
        for f in Path(folder).rglob('*'):
            if f.is_file() and '__pycache__' not in f.parts:out.write(f)
    for f in ('.github/workflows/chessa-plus.yml','native/download_engines.py','native/requirements.txt','tools/continuation.py'):
        out.write(f)
    out.write(next(Path('.').glob('ChessA_3.3.24*.zip')),compress_type=zipfile.ZIP_STORED)
    archive=Path('upstream.zip')
    subprocess.run(['curl','-fsSL','--retry','4','https://github.com/fax-droid/Cheese_helper/releases/download/v1.7.1/Cheese_Plus_1.7.1_Sources.zip','-o',str(archive)],check=True)
    assert hashlib.sha256(archive.read_bytes()).hexdigest()=='e20a05fb71969c4e2408618f0cce0f6184a850c90da24a6dcf113a6488828af0'
    with zipfile.ZipFile(archive) as source:
        for name in source.namelist():
            if name.startswith('upstream/'):
                out.writestr(name,source.read(name),compress_type=zipfile.ZIP_DEFLATED if name.endswith('.nnue') else zipfile.ZIP_STORED)
    out.writestr('BUILD.txt',"""ChessA 3.5.1
See .github/workflows/chessa-plus.yml for the build and test environment.
Start from a clean copy of this folder for each edition. The original bundle
includes the original reviewable Patricia 5.1 source, test suite and add-ons.
chessa/prepare.py extracts the source and checks it against the release.
Upstream archives and licenses are included. The build downloads the pinned
originals, using the Stockfish.js v19.0.2 single-thread binary distribution.
See upstream/stockfish.js.tar.gz for Stockfish.js build.js and original sources.
Use Ubuntu 24.04, Python 3.12, Git, curl, Node 24, Go 1.25, stable Rust,
clang + wasm-ld, g++, binaryen, numpy and selenium.

rustup target add wasm32-unknown-unknown
python3 webbuild/go.py
python3 webbuild/assets.py
python3 webbuild/reckless.py
python3 webbuild/maia.py
python3 chessa/prepare.py 3.5.1
# For compact only
python3 chessa/plus.py compact
# For full instead of the previous command
# python3 chessa/plus.py full
cd work/ChessA
node --test --test-reporter=tap --test-force-exit tests/*.test.js
python3 rebuild_upload.py
python3 rebuild_upload.py --android-standalone

The two ZIPs are in work/ChessA/distribution. The universal and standalone
editions have different IDs. Full and compact are alternatives with the same
IDs. Both editions restore the original Stockfish 19 and Reckless modules.
Compact removes unused Maia evaluation fields only. All nine Maia move policies
are preserved. See chessa/RELEASE.md for verification and usage.
Chess960 uses the selected Stockfish, Patricia or built-in player directly.
Other bundled profiles suggest non-castling moves. Stockfish 960 controls
castling, supplies a legal fallback and evaluates without strength limits. qa-board includes
client integration tests, with source revisions pinned in the workflow.
Each package losslessly stores the original Stockfish and Reckless weights. No model
downloads are needed by the extension.
Include board time defaults on. An observed local turn change starts the
analysis budget. Turning this off keeps the full engine time after detection.
The random pause follows the analysis, including any search overrun. Input
and network latency, cold starts, manual interaction, animation and low time
can still affect elapsed clock time. Debug reports the last confirmed move.
King walk preloads a separate worker when enabled. If it is still starting
or cannot confirm safety in time, normal play continues.
King walk uses the bundled Stockfish to compare a king step or clearance
against an unrestricted reference. It skips overrides in check, at five seconds
or less, or on missing scores. The relative target rotates by 180 degrees.
A short search cannot guarantee a draw or win. King walk and Bongcloud
are mutually exclusive with Give back material. The target and settings persist. Arrival is tracked
per side and square in memory while this game is retained.
Use python3 chessa/com.py work/dist to generate the Chess.com practice
package from a Universal ZIP in that directory. The IDs are independent.
Dynamic play uses the visible clocks. Both daily schedules follow device time.
Opening preferences apply only to standard positions. Rapid move-quality
comparisons use held-out positions and a 100 ms analysis setting. Read
chessa/CALIBRATION.md for the samples, fit, accuracy and limits. These
are offline estimates. No Chess.com account is used by ChessA.
Build revision """+os.environ.get('GITHUB_SHA','local')+'\n')
