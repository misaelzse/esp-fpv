import assert from 'node:assert/strict';
import test from 'node:test';
import {LINE_WIDTH, LineDecoder, SIGNAL, phases} from '../signal-line.mjs';
import {Stream, crc16} from '../stream.mjs';

// The coder of the board (video/firmware/src/phase_code.c) with the same words.
const codes = {
  16: {bits: 4, phase: 160, speed: 128, lengths: [1, 3, 5, 7, 8, 8, 8, 8, 8, 8, 8, 8, 7, 6, 5, 2]},
  32: {bits: 5, phase: 192, speed: 96, lengths: [2, 2, 5, 6, 7, 7, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 7, 7, 7, 7, 6, 4, 2]},
};
for (const code of Object.values(codes)) {
  code.words = [];
  let word = 0;
  for (let length = 1; length <= 8; length++, word <<= 1)
    code.lengths.forEach((b, e) => { if (b === length) code.words[e] = (word++).toString(2).padStart(length, '0'); });
}
function encode(values, steps) {
  const code = codes[steps];
  let text = values[0].toString(2).padStart(code.bits, '0'), at = values[0] << 8, speed = 0;
  for (let k = 1; k < values.length; k++) {
    at += speed;
    const error = values[k] - (at + 128 >> 8) & steps - 1, signed = (error ^ steps / 2) - steps / 2;
    text += code.words[error];
    at += signed * code.phase;
    speed += signed * code.speed;
  }
  text = text.padEnd(Math.ceil(text.length / 8) * 8, '0');
  return Uint8Array.from(text.match(/.{8}/g), byte => parseInt(byte, 2));
}

// A line of a transmitter: ire(sample from the sync edge) -> packet.
const FIRST = 196, IRE = 1.94 / 40 / 40, BLANK = -.3 / 40;          // turns in a sample
let state = 1;
const chance = () => (state = state * 48271 % 2147483647) / 2147483647;
const noise = () => .02 * Math.sqrt(-2 * Math.log(chance())) * Math.cos(2 * Math.PI * chance());
function line(ire, edge = 0, steps = 16) {
  let phase = chance();
  const turns = [];
  for (let n = 0; n < FIRST + SIGNAL.values * SIGNAL.stride + 4; n++) turns.push((phase += BLANK + ire(n - edge) * IRE) + noise());
  const values = Array.from({length: SIGNAL.values}, (_, k) => {
    const n = FIRST + k * SIGNAL.stride;
    return Math.floor((turns[n] + turns[n + SIGNAL.pair]) / 2 * steps + .5) & steps - 1;
  });
  return {values, packet: {pal: false, first: FIRST, edge, sync: (BLANK - 40 * IRE) * 5, blank: BLANK * 5, payload: encode(values, steps), fine: steps === 32}};
}
const wave = (n, phase = 0) => Math.sin(2 * Math.PI * 315 / 88 / 40 * n + phase);
const burst = n => n >= 212 && n < 312 ? 20 * wave(n, Math.PI) : 0;
const active = n => n >= 388 && n < 2468;
// next: the line below, for a decoder that compares the two.
function show(ire, edge, next = null) {
  const rgba = new Uint8ClampedArray(LINE_WIDTH * 4), sum = new Float64Array(rgba.length), decoder = new LineDecoder();
  const own = LineDecoder.line(), below = LineDecoder.line();
  for (let k = 0; k < 80; k++) {
    assert.ok(decoder.read(line(ire, edge).packet, own));
    if (next) assert.ok(decoder.read(line(next, .7).packet, below));
    decoder.paint(own, next && below, rgba);
    if (k >= 40) rgba.forEach((v, i) => { sum[i] += v / 40; });        // the levels have settled
  }
  return x => [...sum.subarray(x * 4, x * 4 + 3)];
}
const mean = (at, from, to) => [0, 1, 2].map(c => {
  let sum = 0;
  for (let x = from; x < to; x++) sum += at(x)[c];
  return sum / (to - from);
});

test('the words give back every phase, and a missing byte is noticed', () => {
  for (const steps of [16, 32]) {
    const {values, packet} = line(n => burst(n) + (active(n) ? 50 + 45 * Math.sin(n / 9) : 0), 0, steps);
    const out = new Float32Array(SIGNAL.values);
    assert.ok(phases(packet.payload, packet.fine, out));
    assert.deepEqual([...out].map(v => v * steps), values);
    assert.equal(phases(packet.payload.subarray(0, -1), packet.fine, out), false);
  }
});

test('gray steps keep their level without a burst', () => {
  const at = show(n => active(n) ? Math.floor((n - 388) / 260) * 100 / 7 : 0);
  for (let step = 0; step < 8; step++) {
    const [r, g, b] = mean(at, step * 80 + 15, step * 80 + 65);
    assert.ok(Math.abs(g - step * 255 / 7) < 7, `step ${step}: ${g}`);
    assert.ok(Math.abs(r - g) < .01 && Math.abs(g - b) < .01);
  }
});

test('color bars come back in their colors, and the brightness has no carrier', () => {
  const bars = [[191, 191, 191], [191, 191, 0], [0, 191, 191], [0, 191, 0], [191, 0, 191], [191, 0, 0], [0, 0, 191], [0, 0, 0]];
  const at = show(n => {
    if (!active(n)) return burst(n);
    const [r, g, b] = bars[Math.floor((n - 388) / 260)].map(v => v / 2.55);
    const y = .299 * r + .587 * g + .114 * b;
    return y + (b - y) / 2.03 * wave(n) + (r - y) / 1.14 * wave(n, Math.PI / 2);
  });
  bars.forEach((bar, k) => {
    const seen = mean(at, k * 80 + 25, k * 80 + 55);
    seen.forEach((v, c) => assert.ok(Math.abs(v - bar[c]) < 20, `bar ${k}: ${seen.map(Math.round)} for ${bar}`));
  });
});

test('a fraction of a sample at the sync edge does not move the picture', () => {
  const edgeAt = edge => {
    const at = show(n => active(n) && n > 1400 ? 80 : 0, edge);
    let x = 300;
    while (at(x)[1] < 102) x++;
    return x - (at(x)[1] - 102) / (at(x)[1] - at(x - 1)[1]);
  };
  assert.ok(Math.abs(edgeAt(0) - edgeAt(1.5)) < .5);
});

test('the line below tells fine strokes from color', () => {
  // Strokes as narrow as half a turn of the color carrier, white on black, and a red area.
  const stroke = n => active(n) && n > 700 && n < 1500 ? (Math.floor((n - 700) / 5.6) % 2 ? 80 : 0) : 0;
  const red = {y: 22.4, u: -11, v: 46};
  const signal = half => n => {
    if (n >= 1700 && active(n)) return red.y + red.u * wave(n, half) + red.v * wave(n, half + Math.PI / 2);
    return n < 312 ? (half ? -1 : 1) * burst(n) : stroke(n);
  };
  const tint = at => {
    let sum = 0;
    for (let x = 120; x < 320; x++) { const [r, g, b] = at(x); sum += Math.max(r, g, b) - Math.min(r, g, b); }
    return sum / 200;
  };
  const contrast = at => {
    let sum = 0;
    for (let x = 120; x < 320; x++) sum += Math.abs(at(x)[1] - at(x + 1)[1]);
    return sum / 200;
  };
  const alone = show(signal(0)), both = show(signal(0), 0, signal(Math.PI));
  assert.ok(tint(both) < tint(alone) / 4, `${tint(both)} for ${tint(alone)}`);
  assert.ok(contrast(both) > contrast(alone) * 2, `${contrast(both)} for ${contrast(alone)}`);
  const [r, g, b] = mean(both, 480, 560);
  assert.ok(r > 160 && g < 40 && b < 40, `${[r, g, b].map(Math.round)}`);
});

test('the burst steadies a misplaced edge without moving two clocked neighbors apart', () => {
  for (const steps of [16, 32]) {
    const decoder = new LineDecoder(), row = LineDecoder.line();
    let before = 0, after = 0, held = 0;
    for (let n = 0; n < 64; n++) {
      const field = n + 240 & 255, lower = !!(field & 1), error = 1.5 * Math.sin(n * 1.7);
      let last = null;
      for (let y = 0; y < 8; y++) {
        const edge = (.25 + y * 2 / 9) % 2;
        const rotation = Math.PI * (y - (field + Number(lower)) / 2);
        const {packet} = line(k => k >= 212 && k < 312 ? -20 * wave(k, rotation) : active(k) ? 50 : 0,
          edge - error, steps);
        assert.ok(decoder.read({...packet, edge, field, lower, y}, row));
        const shift = 388 - row.origin - row.start * SIGNAL.stride;
        assert.ok(Math.abs(shift) < 2.5);
        if (n > 8) {
          before += error ** 2;
          after += (error - shift) ** 2;
          if (last !== null && Math.abs(last - shift) < 1e-6 && Math.abs(shift) > .01) held++;
        }
        last = shift;
      }
    }
    assert.ok(after < before * .6, [steps, before, after].join(' '));
    assert.ok(held > 120, String(held));
    const {packet} = line(burst, .75, steps);
    decoder.read({...packet, field: 180, lower: false, y: 4}, row);
    assert.equal(row.start, (388 - row.origin) / SIGNAL.stride);
    decoder.read({...packet, pal: true, field: 181, lower: true, y: 4}, row);
    assert.equal(row.start, (420 - row.origin) / SIGNAL.stride);
  }
});

test('an exact clock stays fixed despite noisy bursts and a counter wrap', () => {
  for (const steps of [16, 32]) {
    const decoder = new LineDecoder(), row = LineDecoder.line();
    for (let n = 0; n < 40; n++) {
      const field = n + 240 & 255, lower = !!(field & 1);
      for (let y = 0; y < 8; y++) {
        const edge = (Math.round((.25 + (n * 525 + Number(lower) + y * 2) / 9) * 256) & 511) / 256;
        const rotation = Math.PI * (y - (field + Number(lower)) / 2) + .5 * Math.sin(n + 2 * y);
        const {packet} = line(k => k >= 212 && k < 312 ? -20 * wave(k, rotation) : 0, edge, steps);
        assert.ok(decoder.read({...packet, field, lower, y}, row));
        assert.equal(row.start, (388 - row.origin) / SIGNAL.stride);
      }
    }
  }
});

test('the stream hands lines over between text and rows, whatever the pieces are, and refuses damaged ones', () => {
  const {packet} = line(n => burst(n) + (active(n) ? 40 : 0));
  const u16 = v => [v & 255, v >> 8 & 255], level = v => u16(Math.round(v / 2.5 * 65536));
  const head = [0xc5, 0x57, 9, 7, ...u16(123), ...u16(packet.payload.length), ...u16(FIRST), ...u16(-64), ...level(packet.sync), ...level(packet.blank)];
  const whole = Uint8Array.from([...head, ...packet.payload, 0, 0]);
  whole.set(u16(crc16(whole, 2, whole.length - 2)), whole.length - 2);
  const damaged = whole.slice();
  damaged[40] ^= 4;
  const text = [...'STATUS a\n'].map(c => c.charCodeAt(0));
  const bytes = Uint8Array.from([...text, ...whole, ...damaged, ...whole, ...text]);
  for (const size of [1, 7, 64, bytes.length]) {
    const lines = [], texts = [];
    const stream = new Stream(() => assert.fail(), t => texts.push(t), null, l => lines.push({...l, payload: [...l.payload]}));
    for (let at = 0; at < bytes.length; at += size) stream.push(bytes.subarray(at, at + size));
    assert.equal(lines.length, 2);
    assert.equal(stream.bad, 1);
    assert.deepEqual(texts.slice(0, 1), ['STATUS a']);
    const [l] = lines;
    assert.deepEqual([l.coded, l.pal, l.lower, l.field, l.y, l.first, l.edge], [true, false, true, 7, 123, FIRST, -.25]);
    assert.ok(Math.abs(l.sync - packet.sync) < 1e-4 && Math.abs(l.blank - packet.blank) < 1e-4);
    assert.deepEqual(l.payload, [...packet.payload]);
  }
});

test('a short overdriven white stroke stays white, dark detail and noisy rows stay as received', () => {
  for (const steps of [16, 32]) {
    function showStroke(length, left, right, noisy = false, inside = () => 192) {
      const value = [0], blank = -3 / 16, sync = blank - 40 / 256;
      for (let k = 0; k < SIGNAL.values - 1; k++) {
        const ire = k === 199 ? left : k === 200 + length ? right :
          k >= 200 && k < 200 + length ? inside(k - 200) : noisy && k % 2 ? 80 : 16;
        value.push((value[k] + (blank + ire / 256) * steps) & steps - 1);
      }
      const d = new LineDecoder(), r = LineDecoder.line();
      assert.ok(d.read({first: FIRST, edge: 0, sync, blank, fine: steps === 32, payload: encode(value, steps)}, r));
      return [...r.ire.slice(200, 200 + length)];
    }
    assert.deepEqual(showStroke(3, 128, 144), [192, 192, 192]);
    assert.deepEqual(showStroke(1, 128, 144), [-64]);
    assert.deepEqual(showStroke(3, 128, 32), [-64, -64, -64]);
    assert.deepEqual(showStroke(3, 128, 144, true), [-64, -64, -64]);
    assert.deepEqual(showStroke(6, 128, 144), Array(6).fill(-64));
    const wide = (n, inside, noisy = false) => showStroke(n, 128, 144, noisy, inside);
    for (const n of [6, 10, 21, 24]) {
      assert.deepEqual(wide(n, () => 176), Array(n).fill(176));
      assert.deepEqual(wide(n, () => 0), Array(n).fill(0));
      assert.deepEqual(wide(n, () => -32), Array(n).fill(-32));
      assert.deepEqual(wide(n, () => 176, true), Array(n).fill(-80));
      assert.equal(wide(n, j => j ? 176 : -48)[1], -80);
    }
    assert.deepEqual(wide(25, () => 176), Array(25).fill(-80));
    assert.deepEqual(showStroke(9, 160, 48, false, () => 176), Array(9).fill(-80));
    assert.deepEqual(showStroke(12, 160, 48, false, () => 176), Array(12).fill(176));
    assert.deepEqual(showStroke(12, 48, 160, false, () => 176), Array(12).fill(176));
    assert.deepEqual(showStroke(12, 160, 0, false, () => 176), Array(12).fill(-80));
  }
});

test('either row can suppress false color on white strokes without changing brightness', () => {
  for (const steps of [16, 32]) {
    const d = new LineDecoder(), rgba = new Uint8ClampedArray(LINE_WIDTH * 4);
    function read(stroke, sign) {
      const row = LineDecoder.line(), blank = -3 / 16, values = [0];
      let phase = 0;
      for (let k = 0; k < SIGNAL.values - 1; k++) {
        const carrier = sign * wave(k * SIGNAL.stride);
        let ire = k < 30 ? -20 * carrier : 48 + 28 * carrier;
        if (stroke && k >= 199 && k <= 212) ire = k === 199 || k === 212 ? 144 : 176;
        phase += blank + ire / 256;
        values.push(Math.round(phase * steps) & steps - 1);
      }
      const packet = {first: FIRST, edge: 0, sync: blank - 40 / 256, blank, fine: steps === 32, payload: encode(values, steps)};
      assert.ok(d.read(packet, row) && row.color);
      return row;
    }
    const colored = read(false, 1), white = read(true, 1), below = read(true, -1);
    const magnitude = k => Math.hypot(d.u[k], d.v[k]);
    d.paint(colored, null, rgba);
    const original = d.luma.slice(), far = magnitude(160);
    const color = Array.from(d.u, (_, k) => magnitude(k));
    assert.ok(magnitude(205) > 12 && far > 12);
    // Identical burst directions disable the comb so we can compare luma exactly.
    d.paint(colored, white, rgba);
    assert.deepEqual(d.luma, original);
    assert.equal(magnitude(205), 0);
    assert.equal(magnitude(160), far);
    // The color carrier on the far side of each edge is still present.
    for (const k of [194, 217]) assert.equal(magnitude(k), color[k]);
    for (const start of [186, 213]) {
      let fade = 0;
      for (let k = start; k < start + 13; k++) {
        const part = magnitude(k) / color[k];
        if (part > .1 && part < .95) fade++;
      }
      assert.equal(fade, 2);
    }
    for (const [a, b] of [[white, null], [colored, below], [below, colored]]) {
      d.paint(a, b, rgba);
      assert.equal(magnitude(205), 0);
      assert.ok(magnitude(160) > 12);
    }
    d.paint(colored, null, rgba);
    assert.ok(magnitude(205) > 12);
  }
});
