// Decode WR01 neural weight matrices. No executable code is transformed.
// Inputs may be subarrays. A supplied destination must have the exact size.
globalThis.decodeWeightsRans = function decodeWeightsRans(src, destination) {
  'use strict';
  function bad() { throw new Error('Invalid WR01 weight data'); }
  if (!(src instanceof Uint8Array) || src.length < 32) bad();
  const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
  if (view.getUint32(0, false) !== 0x57523031) bad();
  const size = view.getUint32(4, true), cols = view.getUint32(8, true);
  const nr = src[12], nc = src[13];
  if (!size || size > 134217728 || !cols || cols > 65536 || size % cols ||
      !nr || nr > 16 || !nc || nc > 16 || nr*nc > 128) bad();
  const rows = size / cols;
  let p = 14;
  const row = nr === 1 ? null : src.subarray(p, p += rows);
  const col = new Uint32Array(cols);
  if (nc > 1) {
    for (let j = 0; j < cols; ++j) {
      const c = src[p++];
      if (c >= nc) bad();
      col[j] = c << 12;
    }
  }
  // 12 bits cumulative start, 12 bits frequency minus one, 8 bits weight.
  const table = new Uint32Array(nr*nc*4096);
  for (let t = 0; t < nr*nc; ++t) {
    if (p+2 > src.length) bad();
    const count = view.getUint16(p, true);
    p += 2;
    if (count > 256 || p+3*count > src.length) bad();
    let sum = 0, prev = -1;
    for (let i = 0; i < count; ++i) {
      const symbol = src[p++], freq = view.getUint16(p, true);
      p += 2;
      if (symbol <= prev || !freq || sum+freq > 4096) bad();
      const entry = (sum << 20) | ((freq-1) << 8) | symbol;
      table.fill(entry, (t << 12)+sum, (t << 12)+sum+freq);
      prev = symbol;
      sum += freq;
    }
    if (sum !== 4096) bad();
  }
  if (p+16 > src.length) bad();
  const LOW = 1 << 23;
  function state() {
    const x = view.getUint32(p, true);
    p += 4;
    if (x < LOW || x >= 0x80000000) bad();
    return x;
  }
  let a = state(), b = state(), c = state(), d = state();
  const out = destination ?? new Uint8Array(size);
  if (!(out instanceof Uint8Array) || out.length !== size) bad();
  let q = 0;
  for (let r = 0; r < rows; ++r) {
    const group = row ? row[r] : 0;
    if (group >= nr || p > src.length) bad();
    const base = (group*nc) << 12;
    for (let j = 0; j < cols; j += 4) {
      const t0 = table[base + col[j+0] + (a & 4095)];
      out[q++] = t0;
      a = (a >>> 12) * (((t0 >>> 8) & 4095) + 1) + (a & 4095) - (t0 >>> 20);
      if (a < LOW) {
        a = (a << 8) | src[p++];
        if (a < LOW) a = (a << 8) | src[p++];
      }
      if (j+1 >= cols) break;
      const t1 = table[base + col[j+1] + (b & 4095)];
      out[q++] = t1;
      b = (b >>> 12) * (((t1 >>> 8) & 4095) + 1) + (b & 4095) - (t1 >>> 20);
      if (b < LOW) {
        b = (b << 8) | src[p++];
        if (b < LOW) b = (b << 8) | src[p++];
      }
      if (j+2 >= cols) break;
      const t2 = table[base + col[j+2] + (c & 4095)];
      out[q++] = t2;
      c = (c >>> 12) * (((t2 >>> 8) & 4095) + 1) + (c & 4095) - (t2 >>> 20);
      if (c < LOW) {
        c = (c << 8) | src[p++];
        if (c < LOW) c = (c << 8) | src[p++];
      }
      if (j+3 >= cols) break;
      const t3 = table[base + col[j+3] + (d & 4095)];
      out[q++] = t3;
      d = (d >>> 12) * (((t3 >>> 8) & 4095) + 1) + (d & 4095) - (t3 >>> 20);
      if (d < LOW) {
        d = (d << 8) | src[p++];
        if (d < LOW) d = (d << 8) | src[p++];
      }
    }
  }
  if (p !== src.length || q !== size || a !== LOW || b !== LOW || c !== LOW || d !== LOW)
    bad();
  return out;
};
