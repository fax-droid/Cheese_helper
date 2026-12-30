"""Lossy 3-bit scalar quantizer for Reckless 0.9's signed i8 threat table only.

Each output neuron gets an 8-entry codebook per 512 input features. Fit several
Lloyd initializations against the exact empirical histogram, then keep whichever
has least squared error after rounding to the model's integral representation.
The caller stores the piece weights and remaining network data losslessly.
"""
import struct
import numpy as np

WIDTH = 768
ROWS = 66864
GROUP = 512
MAGIC = b'RQ31'


def _centers(x):
    # Histograms let us update all 768 codebooks without iterating the entire
    # table for every refinement step. Values here are signed i8 plus 128.
    idx = np.arange(WIDTH, dtype=np.int32)[:, None]
    hist = np.bincount((256 * idx + x.T).ravel(), minlength=WIDTH * 256).reshape(WIDTH, 256)
    vals = np.arange(256, dtype=np.int64)
    def prefix(a):
        return np.pad(np.cumsum(a, axis=1, dtype=np.int64), ((0, 0), (1, 0)))
    count, sums, squares = prefix(hist), prefix(hist * vals), prefix(hist * vals * vals)
    mu = sums[:, -1:] / len(x)
    sigma = np.sqrt(np.maximum(0., squares[:, -1:] / len(x) - mu * mu))
    best = np.full((WIDTH, 1), np.iinfo(np.int64).max, dtype=np.int64)
    lut = np.zeros((WIDTH, 8), dtype=np.int32)
    edges = np.empty((WIDTH, 9), dtype=np.int32)
    edges[:, 0], edges[:, -1] = 0, 256
    for init in (
        (-2.15, -1.35, -.76, -.245, .245, .76, 1.35, 2.15),
        (-3.15, -1.78, -.83, -.28, .10, .68, 1.56, 3.15),
        (-1.68, -1.06, -.54, -.1, .30, .71, 1.15, 1.72),
    ):
        c = np.rint(mu + sigma * np.array(init)).clip(0, 255).astype(np.int32)
        for iteration in range(24):
            edges[:, 1:-1] = (c[:, :-1] + c[:, 1:]) // 2 + 1
            n = np.diff(count[idx, edges], axis=1)
            total = np.diff(sums[idx, edges], axis=1)
            update = np.where(n, (total + n // 2) // np.maximum(n, 1), c).astype(np.int32)
            if np.array_equal(update, c):
                break
            c = update
        edges[:, 1:-1] = (c[:, :-1] + c[:, 1:]) // 2 + 1
        n = np.diff(count[idx, edges], axis=1)
        total = np.diff(sums[idx, edges], axis=1)
        err = squares[:, -1:] + np.sum(c * (n * c - 2 * total), axis=1, keepdims=True)
        lut = np.where(err < best, c, lut)
        best = np.minimum(best, err)
    return lut


def pack_q3(raw):
    """Return (file_bytes, reconstructed_i8_bytes) for the threat matrix."""
    if len(raw) != WIDTH * ROWS:
        raise ValueError(f'Expected {ROWS * WIDTH} i8 threat weights, got {len(raw)}')
    weights = np.frombuffer(raw, dtype=np.int8).reshape(ROWS, WIDTH)
    packed = bytearray(struct.pack('<4sIII', MAGIC, ROWS, WIDTH, GROUP))
    recon = np.empty_like(weights)
    col = np.arange(WIDTH)
    shifts = np.arange(8, dtype=np.uint32) * 3
    error, power = 0, 0
    for start in range(0, ROWS, GROUP):
        x = weights[start:start+GROUP].astype(np.int32) + 128
        c = _centers(x)
        packed.extend((c - 128).astype(np.int8).tobytes())
        cuts = (c[:, :-1] + c[:, 1:]) // 2
        codes = np.zeros(x.shape, dtype=np.uint8)
        for k in range(7):
            codes += x > cuts[:, k]
        y = c[col, codes]
        recon[start:start+len(x)] = y - 128
        power += int(np.sum((x - 128)**2, dtype=np.int64))
        error += int(np.sum((x - y)**2, dtype=np.int64))
        # Little-endian triples contain eight row-major indices, low bits first.
        words = np.bitwise_or.reduce(codes.reshape(-1, 8).astype(np.uint32) << shifts, axis=1)
        packed.extend(words.astype('<u4', copy=False).view(np.uint8).reshape(-1, 4)[:, :3].tobytes())
    print('Reckless threat Q3 bytes', len(packed), 'RMSE', round((error / len(raw))**.5, 5),
          'relative RMS error', round((error / max(1, power))**.5, 6))
    return bytes(packed), recon.tobytes()
