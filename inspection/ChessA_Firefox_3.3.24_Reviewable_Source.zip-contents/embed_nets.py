from pathlib import Path
import sys
base = Path(__file__).resolve().parent
root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else base / 'source/engine'
with (root / 'src/wasm_nets.h').open('w') as out:
    out.write('// Generated from the bundled original NNUE weights by embed_nets.py\n')
    for name, filename in [('nnue', 'fingolfin'), ('nnue2', 'finarfin'), ('nnue3', 'feanor')]:
        data = (root / f'nets/{filename}.nnue').read_bytes()
        out.write(f'alignas(64) const unsigned char g_{name}Data[] = {{\n')
        for i in range(0, len(data), 32):
            out.write(','.join(str(b) for b in data[i:i+32]) + ',\n')
        out.write('};\n')
