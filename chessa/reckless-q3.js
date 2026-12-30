// Restore only the reduced-precision Reckless threat matrix into its original
// signed-byte representation. Payload order is row-major with 8 codes / 3 bytes.
'use strict';
self.decodeRecklessQ3 = (block, destination) => {
  const size = 66864 * 768;
  const header = new DataView(block.buffer, block.byteOffset, block.byteLength);
  if (block.length !== 16 + Math.ceil(66864 / 512) * 768 * 8 + size * 3 / 8 ||
      header.getUint32(0, false) !== 0x52513331 ||
      header.getUint32(4, true) !== 66864 || header.getUint32(8, true) !== 768 ||
      header.getUint32(12, true) !== 512 || destination.length !== size) {
    throw Error('Invalid Reckless Q3 threat matrix');
  }
  let src = 16, dst = 0;
  for (let first = 0; first < 66864; first += 512) {
    const table = src;
    src += 768 * 8;
    const rows = Math.min(512, 66864 - first);
    for (let row = 0; row < rows; ++row) {
      for (let i = table; i < table + 768 * 8; i += 64) {
        const word = block[src] | (block[src + 1] << 8) | (block[src + 2] << 16);
        src += 3;
        for (let k = 0; k < 8; ++k)
          destination[dst++] = block[i + k * 8 + ((word >>> (k * 3)) & 7)];
      }
    }
  }
  return destination;
};
