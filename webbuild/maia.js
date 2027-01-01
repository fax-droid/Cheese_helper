/* SPDX-License-Identifier: GPL-3.0-or-later
 * Local Maia-1 policy inference for classic browser workers. No remote code.
 * Model format: CSSLab/maia-chess v1.0, LeelaChessZero/lc0 v0.32.1
 * (encoder.cc, network_legacy.cc, tables/policy_map.h and BLAS SE unit).
 * Provide trusted, packaged weights. History is ordered oldest to newest.
 * Legal moves must come from the rules engine for the final FEN.
 */
globalThis.maiaMove = (() => {
  'use strict';
  const unpackedBytes = 1738564, policyBytes = 1208716;
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const directions = [8, 9, 1, -7, -8, -9, -1, 7];
  const knights = [17, 10, -6, -15, -17, -10, 6, 15];
  const fail = why => { throw new Error('Maia-1: ' + why); };

  // Read only the protobuf wire types used by the nine original Maia nets.
  function fields(bytes) {
    if (!(bytes instanceof Uint8Array)) fail('missing network field');
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const result = Object.create(null);
    let at = 0;
    function integer() {
      let value = 0;
      for (let shift = 0; shift <= 28 && at < bytes.length; shift += 7) {
        const octet = bytes[at++];
        value += (octet & 127) * 2 ** shift;
        if (octet < 128) return value;
      }
      fail('invalid protobuf integer');
    }
    while (at < bytes.length) {
      const key = integer(), tag = key >>> 3, wire = key & 7;
      if (!tag) fail('invalid field number');
      let v;
      if (wire === 0) v = integer();
      else if (wire === 2) {
        const size = integer();
        if (at + size > bytes.length) fail('truncated model');
        v = bytes.subarray(at, at + size);
        at += size;
      } else if (wire === 5 && at + 4 <= bytes.length) {
        v = data.getFloat32(at, true);
        at += 4;
      } else fail('unsupported model encoding');
      (result[tag] ??= []).push(v);
    }
    return result;
  }

  function layer(block, index, length) {
    const f = fields(block[index]?.[0]), q = f[3]?.[0];
    const lo = f[1]?.[0], hi = f[2]?.[0];
    if (q?.length !== length * 2 || !Number.isFinite(lo) ||
        !Number.isFinite(hi) || hi < lo) fail('invalid tensor');
    const values = new Float32Array(length), scale = (hi - lo) / 65535;
    for (let i = 0; i < length; ++i) values[i] = lo + scale * (q[2*i] | q[2*i+1] << 8);
    return values;
  }

  // Kernel order is [out, in, row, column]. Fuse batch normalization once.
  function kernel(bytes, inputs, outputs = 64) {
    const b = fields(bytes), stride = inputs * 9;
    const w = layer(b, 1, outputs * stride);
    const bias = b[2] ? layer(b, 2, outputs) : new Float32Array(outputs);
    if (b[3]) {
      const mean = layer(b, 3, outputs), variance = layer(b, 4, outputs);
      const gamma = layer(b, 5, outputs), beta = layer(b, 6, outputs);
      for (let o = 0; o < outputs; ++o) {
        const k = gamma[o] / Math.sqrt(variance[o] + 1e-5);
        bias[o] = beta[o] + (bias[o] - mean[o]) * k;
        for (let j = o*stride; j < (o+1)*stride; ++j) w[j] *= k;
      }
    }
    return {w, bias, inputs};
  }

  function decode(bytes) {
    if (bytes.length !== unpackedBytes && bytes.length !== policyBytes) fail('invalid policy model size');
    const root = fields(bytes);
    const format = fields(fields(root[4]?.[0])[2]?.[0]);
    if ([1, 2, 4, 2, 2].some((v, i) => format[i+1]?.[0] !== v))
      fail('incompatible policy architecture');
    const model = fields(root[10]?.[0]);
    if (model[2]?.length !== 6) fail('unexpected residual block count');
    const blocks = model[2].map(bytes => {
      const b = fields(bytes), se = fields(b[3]?.[0]);
      return {
        first: kernel(b[1]?.[0], 64), second: kernel(b[2]?.[0], 64),
        reduce: layer(se, 1, 8*64), reduceBias: layer(se, 2, 8),
        expand: layer(se, 3, 128*8), expandBias: layer(se, 4, 128)
      };
    });
    return {stem: kernel(model[1]?.[0], 112), blocks,
            head: kernel(model[11]?.[0], 64), policy: kernel(model[3]?.[0], 64, 80)};
  }

  function pad(input) {
    const out = new Float32Array(input.length / 64 * 100);
    for (let i = 0; i < input.length; i += 8) {
      const base = (i >> 6)*100 + ((i >> 3) & 7)*10 + 11;
      for (let x = 0; x < 8; ++x) out[base+x] = input[i+x];
    }
    return out;
  }

  function dot3x3(x, k, channel, square) {
    let v = k.bias[channel], pos = (square >> 3)*10 + (square & 7);
    const w = k.w;
    let j = channel * k.inputs * 9;
    for (let i = 0; i < k.inputs; ++i, j += 9, pos += 100) {
      v += x[pos]*w[j] + x[pos+1]*w[j+1] + x[pos+2]*w[j+2]
         + x[pos+10]*w[j+3] + x[pos+11]*w[j+4] + x[pos+12]*w[j+5]
         + x[pos+20]*w[j+6] + x[pos+21]*w[j+7] + x[pos+22]*w[j+8];
    }
    return v;
  }

  let accel;
  function conv(input, k, relu = true) {
    if(accel){
      const array=(id,count)=>new Float32Array(accel.memory.buffer,accel.addr(id),count);
      array(0,11200).set(pad(input));
      array(1,64*112*9).set(k.w);
      array(2,64).set(k.bias);
      if(!accel.run(k.inputs,+relu))fail('invalid convolution');
      return array(3,4096).slice();
    }
    const out = new Float32Array(4096), x = pad(input);
    for (let c = 0; c < 64; ++c) {
      for (let s = 0; s < 64; ++s) {
        const v = dot3x3(x, k, c, s);
        out[c*64+s] = relu ? Math.max(v, 0) : v;
      }
    }
    return out;
  }

  function dense(x, w, bias, relu) {
    const y = new Float32Array(bias.length);
    for (let i = 0, k = 0; i < y.length; ++i) {
      let sum = bias[i];
      for (let j = 0; j < x.length; ++j) sum += x[j]*w[k++];
      y[i] = relu ? Math.max(0, sum) : sum;
    }
    return y;
  }

  function residual(input, block) {
    const y = conv(conv(input, block.first), block.second, false);
    const avg = new Float32Array(64);
    for (let c = 0; c < 64; ++c) {
      let sum = 0;
      for (let i = c*64; i < (c+1)*64; ++i) sum += y[i];
      avg[c] = sum / 64;
    }
    const hidden = dense(avg, block.reduce, block.reduceBias, true);
    const gate = dense(hidden, block.expand, block.expandBias, false);
    for (let c = 0; c < 64; ++c) {
      const scale = 1 / (1 + Math.exp(-gate[c]));
      for (let i = c*64; i < (c+1)*64; ++i)
        y[i] = Math.max(0, input[i] + scale*y[i] + gate[c+64]);
    }
    return y;
  }

  // Standard LC0 112-plane format. Every past board is represented from the
  // *current* player's side. For Black, reverse ranks but do not reverse files.
  function encode(history) {
    if (!Array.isArray(history) || history.length === 0) fail('no position history');
    const seen = new Set(), states = [];
    for (const fen of history) {
      if (typeof fen !== 'string') fail('expected FEN strings');
      const [layout, turn, rights, ep, half = '0'] = fen.trim().split(/\s+/);
      if (!/^[wb]$/.test(turn) || !rights || !ep || !/^\d+$/.test(half))
        fail('incomplete FEN');
      const key = [layout, turn, rights, ep].join(' ');
      states.push({layout, turn, rights, ep, half: Number(half), repeated: seen.has(key)});
      seen.add(key);
    }
    const now = states[states.length-1], black = now.turn === 'b';
    const pieces = black ? 'pnbrqkPNBRQK' : 'PNBRQKpnbrqk';
    const x = new Float32Array(112*64);
    function fill(plane, value = 1) { x.fill(value, plane*64, (plane+1)*64); }
    for (let i = 0; i < 8; ++i) {
      const n = states.length - 1 - i, p = states[Math.max(0,n)];
      // LC0's history-fill=fen_only leaves pregame planes empty.
      if (n < 0 && p.layout === start && p.turn === 'w' && p.rights === 'KQkq') break;
      const base = i*13;
      let rank = 7, file = 0;
      for (const ch of p.layout) {
        if (ch === '/') {
          if (file !== 8 || rank === 0) fail('invalid FEN rank');
          --rank;
          file = 0;
        } else if (ch >= '1' && ch <= '8') file += Number(ch);
        else {
          const plane = pieces.indexOf(ch);
          if (plane < 0 || file > 7) fail('invalid FEN square');
          x[(base+plane)*64 + (black ? 7-rank : rank)*8 + file++] = 1;
        }
      }
      if (rank !== 0 || file !== 8) fail('invalid FEN layout');
      if (p.repeated) fill(base+12);
      if (n < 0 && /^[a-h][36]$/.test(p.ep)) {
        const f = p.ep.charCodeAt(0) - 97;
        const ours = p.turn !== now.turn;
        const offset = (base + (ours ? 0 : 6))*64 + f;
        const dest = offset + (ours ? 24 : 32);
        if (x[dest]) {
          x[dest] = 0;
          x[offset + (ours ? 8 : 48)] = 1;
        }
      }
    }
    const order = black ? 'qkQK' : 'QKqk';
    for (let i = 0; i < 4; ++i) if (now.rights.includes(order[i])) fill(104+i);
    if (black) fill(108);
    fill(109, now.half);
    fill(111);
    return {x, black};
  }

  // LC0 convolutional policy uses 73 meaningful channels, padded to 80.
  // Knight promotions take the ordinary pawn ray. Castling targets the rook.
  function action(uci, black, x) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) fail('invalid UCI move');
    const from = uci.charCodeAt(0)-97, to = uci.charCodeAt(2)-97;
    const rank = black ? 8-Number(uci[1]) : Number(uci[1])-1;
    const square = rank*8 + from;
    let dx = to - from;
    const dy = (Number(uci[3])-Number(uci[1])) * (black ? -1 : 1);
    if (square === 4 && x[5*64+square] && dy === 0 && Math.abs(dx) === 2)
      dx = dx === 2 ? 3 : -4;
    const promotion = 'rbq'.indexOf(uci[4]);
    if (promotion >= 0) {
      if (dx < -1 || dx > 1 || dy !== 1 || rank !== 6) fail('invalid promotion');
      return [64+(dx+1)*3+promotion, square];
    }
    if (Math.abs(dx*dy) === 2) {
      const j = knights.indexOf(dx+8*dy);
      return [56+j, square];
    }
    const length = Math.max(Math.abs(dx), Math.abs(dy));
    if (!length || (dx && dy && Math.abs(dx) !== Math.abs(dy))) fail('invalid move geometry');
    const j = directions.indexOf(Math.sign(dx) + 8*Math.sign(dy));
    return [j*7+length-1, square];
  }

  function predict(net, history, legal) {
    if (!Array.isArray(legal)) fail('expected legal UCI list');
    if (!legal.length) return null;
    const {x, black} = encode(history);
    let y = conv(x, net.stem);
    for (const block of net.blocks) y = residual(y, block);
    const head = pad(conv(y, net.head));
    // Legal argmax is invariant under softmax. Compute only those final dots.
    let best = null, score = -Infinity;
    for (const uci of legal) {
      const [channel, square] = action(uci, black, x);
      const v = dot3x3(head, net.policy, channel, square);
      if (!Number.isFinite(v)) fail('non-finite policy score');
      if (v > score) { best = uci; score = v; }
    }
    return best;
  }

  async function unpack(raw) {
    if (!raw || typeof raw.byteLength !== 'number' || raw.byteLength > 2000000)
      fail('invalid model size');
    if (typeof DecompressionStream !== 'function') fail('gzip support unavailable');
    const stream = new Response(raw).body.pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader(), out = new Uint8Array(unpackedBytes);
    let used = 0;
    try {
      while (true) {
        const {value, done} = await reader.read();
        if (done) break;
        if (value.length > out.length - used) {
          await reader.cancel();
          fail('oversized model');
        }
        out.set(value, used);
        used += value.length;
      }
    } finally { reader.releaseLock(); }
    if (used !== out.length && used !== policyBytes) fail('truncated model');
    return out.subarray(0,used);
  }

  // Hold a single compiled model. A different byte object switches profiles.
  let previous, pending;
  async function prepare(raw) {
    if(!accel){
      const response=await fetch(new URL('maia.wasm',self.location.href));
      accel=(await WebAssembly.instantiate(await response.arrayBuffer())).instance.exports;
    }
    if (!pending || previous !== raw) {
      previous = raw;
      pending = unpack(raw).then(bytes => {
        const net = decode(bytes);
        return (history, legal) => predict(net, history, legal);
      });
    }
    const task = pending;
    try { return await task; }
    catch (error) {
      if (pending === task) { previous = undefined; pending = undefined; }
      throw error;
    }
  }
  async function maiaMove(gzipBytes, history, legal) {
    return (await prepare(gzipBytes))(history, legal);
  }
  maiaMove.prepare = prepare;
  return maiaMove;
})();
