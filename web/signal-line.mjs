// Decodes a whole signal line from the C5, from the color burst through the active picture.
import {SIGNAL,LINE_WIDTH} from './signal-packet.mjs';
export {SIGNAL,LINE_WIDTH} from './signal-packet.mjs';

const RATE = 8;                                   // values in a microsecond
const FREQUENCIES = SIGNAL.values - 1;
const ACTIVE_SAMPLES = 2080, ACTIVE = {ntsc: 388, pal: 420}; // from the sync edge
const SUBCARRIER = 315 / 88 / RATE;               // turns in a value, NTSC
const BURST = {middle: 262, values: 19, ire: 20}; // sample from the sync edge; 19 values hold whole turns of both mixing products
const BOX = 9;                                    // 4.03 turns of the subcarrier: both of its mixing products vanish
const TAPS = 12, PHASES = 32;

// Words by the next 8 bits: the lowest bits of the error, and the length of its word.
function wordTable(lengths) {
  const error = new Uint8Array(256), bits = new Uint8Array(256);
  let word = 0;
  for (let length = 1; length <= 8; length++, word <<= 1)
    lengths.forEach((b, e) => {
      if (b !== length) return;
      const from = word++ << 8 - length;
      error.fill(e, from, from + (1 << 8 - length));
      bits.fill(length, from, from + (1 << 8 - length));
    });
  return {error, bits};
}
const coarse = {bits: 4, phase: 160, speed: 128, words: wordTable([1, 3, 5, 7, 8, 8, 8, 8, 8, 8, 8, 8, 7, 6, 5, 2])};
const fine = {bits: 5, phase: 192, speed: 96, words: wordTable(
  [2, 2, 5, 6, 7, 7, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 7, 7, 7, 7, 6, 4, 2])};

// Mean phases in turns. False when the words do not end with the last value.
export function phases(bytes, isFine, out) {
  const {bits, phase, speed: toSpeed, words} = isFine ? fine : coarse, half = 1 << bits - 1, lowest = 2 * half - 1;
  let value = bytes[0] >> 8 - bits, next = bits, speed = 0, at = value << 8;
  const end = bytes.length * 8, turn = 1 / (2 * half);
  out[0] = value * turn;
  for (let k = 1; k < SIGNAL.values; k++) {
    const i = next >> 3, window = (bytes[i] << 8 | bytes[i + 1]) >> 8 - (next & 7) & 255;
    const e = words.error[window];
    next += words.bits[window];
    if (next > end) return false;
    at = at + speed | 0;
    value = e + (at + 128 >> 8) & lowest;
    out[k] = value * turn;
    const signed = (e ^ half) - half;
    at += signed * phase;
    speed += signed * toSpeed;
  }
  return end - next < 8;
}

// vidcap.c centers two signed 4-bit samples in each byte. In diagnostic
// packets the C5 has not converted that pair into phase. Use the same
// 256-entry table and circular midpoint as phase_code.c, retaining all
// eight phase bits on the computer.
const iqPhase=Uint8Array.from({length:256},(_,b)=>{
  const i=((b>>4)^8)-8+.5, q=((b&15)^8)-8+.5;
  return Math.round(Math.atan2(q,i)*128/Math.PI)&255;
});
export function samplePhases(bytes, out) {
  if (bytes.length!==SIGNAL.sampleBytes) return false;
  for (let k=0, p=SIGNAL.from+SIGNAL.lead; k<SIGNAL.values; k++,p+=SIGNAL.stride) {
    const a=iqPhase[bytes[p]];
    const delta=(iqPhase[bytes[p+SIGNAL.pair]]-a)<<24>>24;
    out[k]=((a+((delta+1)>>1))&255)/256;
  }
  return true;
}

// Interpolation between the values. It lifts what the mean of a value takes from fine detail, up to 3.3 MHz.
const kernel = (() => {
  const table = new Float32Array(PHASES * TAPS);
  const wanted = f => {
    const x = Math.PI * f / RATE, loss = (x ? Math.sin(x) / x : 1) * Math.cos(2 * Math.PI * f * .025);
    return (f < 3.3 ? 1 : f < 3.95 ? .5 + .5 * Math.cos(Math.PI * (f - 3.3) / .65) : 0) / loss;
  };
  for (let phase = 0; phase < PHASES; phase++) {
    let sum = 0;
    for (let k = 0; k < TAPS; k++) {
      const t = k - (TAPS / 2 - 1) - phase / PHASES;      // in values
      let h = 0;
      for (let f = .025; f < 4; f += .05) h += wanted(f) * Math.cos(2 * Math.PI * f / RATE * t);
      h *= .54 + .46 * Math.cos(Math.PI * t / (TAPS / 2));
      table[phase * TAPS + k] = h;
      sum += h;
    }
    for (let k = 0; k < TAPS; k++) table[phase * TAPS + k] /= sum;
  }
  return table;
})();

const carrier = {re: new Float32Array(FREQUENCIES), im: new Float32Array(FREQUENCIES)};
for (let k = 0; k < FREQUENCIES; k++) {
  carrier.re[k] = Math.cos(2 * Math.PI * SUBCARRIER * k);
  carrier.im[k] = Math.sin(2 * Math.PI * SUBCARRIER * k);
}

// Mean of the BOX values around each one.
function smooth(from, to) {
  const half = BOX >> 1, n = from.length;
  let sum = 0;
  for (let k = 0; k < half; k++) sum += from[k];
  for (let k = 0; k < n; k++) {
    if (k + half < n) sum += from[k + half];
    if (k - half - 1 >= 0) sum -= from[k - half - 1];
    to[k] = sum / BOX;
  }
}

const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v;

// The burst gives an independent check on the NTSC sync edge. Remove the half turn per row
// and the alternation of the two fields before comparing it to recent lines at that height.
const RADIANS = 2 * Math.PI * SUBCARRIER / SIGNAL.stride;    // radians per 25 ns
class BurstTiming {
  constructor() {
    this.bands = Array.from({length: 15}, () => ({x: 0, y: 0, count: 0, field: -1}));
    this.field = -1;
    this.uncertain = 0;
  }

  shift(packet, line) {
    const {field, lower, y, edge} = packet;
    const ref = this.bands[y >> 4];
    if (!ref || field === undefined || y === undefined || line.burstHeight < 6 || line.burstHeight > 28) {
      this.field = -1;
      return 0;
    }
    const quadrant = (field + (lower ? 1 : 0) + 2 * y) & 3, sign = quadrant & 2 ? -1 : 1;
    const p = line.phase, x = sign * (quadrant & 1 ? -p.im : p.re), z = sign * (quadrant & 1 ? p.re : p.im);
    if (((field - ref.field) & 255) > 16) ref.count = 0;

    // The clock advances 2542 + 2/9 samples from row to row. The board reports only the
    // remainder modulo two. Keep a single shift while that clock runs undisturbed.
    const gap = y - this.row, fields = (field - this.field) & 255;
    // Each field advances 525 half lines. The lower half begins one half line later.
    // A noisy burst alone should never move an otherwise exact sampling clock.
    const step = edge - this.edge - (fields * 525 + Number(lower) - Number(this.lower) + 2 * gap) / 9;
    const error = Math.abs(step - 2 * Math.round(step / 2));
    if (this.field >= 0 && fields <= 1 && error > .3) this.uncertain = 96;
    else if (this.uncertain) this.uncertain--;
    const steady = !fields && lower === this.lower && gap > 0 && gap <= 4 && error < .11;
    let shift = 0;
    if (steady) shift = this.last;
    else if (this.uncertain && ref.count >= 8) {
      const size = Math.hypot(ref.x, ref.y);
      if (size > .25) {
        // Use the sine of the phase difference so there is no jump across the turn.
        const dot = x * ref.x + z * ref.y, cross = z * ref.x - x * ref.y;
        const trust = Math.min(1, (size - .25) / .25, (.99 - size) / .1);
        shift = Math.max(0, trust) * 1.3 * cross / (RADIANS * (size + .3 * dot));
      }
    }
    ref.field = field;
    ref.count = Math.min(ref.count + 1, 32);
    ref.x += (x - ref.x) / ref.count;
    ref.y += (z - ref.y) / ref.count;
    this.field = field;
    this.lower = lower;
    this.row = y;
    this.edge = edge;
    this.last = shift;
    return shift;
  }
}

// What one line holds before brightness and color are told apart. The carrier runs from the sync edge, so that
// neighboring lines can be compared.
class Line {
  constructor() {
    for (const name of ['ire', 're', 'im', 'base', 'weight']) this[name] = new Float32Array(FREQUENCIES);
  }
}

// A wider white bar can wrap to a nearly constant level well below the sync tip.
// Accept at most 3 microseconds with no more than one coarse phase step of variation.
function flatBar(ire, k, end, unit) {
  if (end - k > 24) return false;
  let low = ire[k], high = low, sum = 0;
  for (let j = k; j < end; j++) {
    high = Math.max(high, ire[j]);
    low = Math.min(low, ire[j]);
    sum += ire[j];
  }
  return high < -55 && sum < -70 * (end - k) && high - low <= unit / 16 + .01;
}

// On a long flat bar one shoulder can be a partially sampled edge. Short holes still
// need two bright ends. Busy or noisy lines can have the same transitions.
function recoverWhite(ire, unit) {
  const first = 38, last = 453;    // midpoints inside the 52 microseconds of NTSC video
  let checked = false;
  for (let k = first + 1; k < last; k++) {
    if (ire[k - 1] <= 20 || ire[k] >= -30 || ire[k + 1] >= -30) continue;
    let end = k + 2;
    while (end <= last && ire[end] < -30) end++;
    const shoulder = end - k >= 10 ? 20 : 90;
    if (end <= last && Math.min(ire[k - 1], ire[end]) > shoulder && Math.max(ire[k - 1], ire[end]) > 120 &&
        (end - k <= 5 || flatBar(ire, k, end, unit))) {
      if (!checked) {
        let change = 0;
        for (let j = first + 1; j <= last; j++) change += Math.min(80, Math.abs(ire[j] - ire[j - 1]));
        if (change > 24 * (last - first)) return;
        checked = true;
      }
      for (let j = k; j < end; j++) ire[j] += unit;
    }
    k = end;
  }
}

// On the far side of a white edge, test eight turns of the color carrier.
// Require at least 12 IRE of carrier and half of the variation around the mean.
function stableColor(ire, k, direction) {
  const count = 2 * BOX, end = k + direction * (count - 1);
  if (end < 38 || end > 453) return false;
  let x = 0, y = 0, sum = 0, square = 0;
  for (let i = 0; i < count; i++, k += direction) {
    const v = ire[k];
    if (v < -32 || v > 125) return false;
    x += v * carrier.re[k];
    y += v * carrier.im[k];
    sum += v;
    square += v * v;
  }
  const energy = 2 * (x * x + y * y);
  return energy > 12 * 12 * count * count / 2 && energy > .5 * (count * square - sum * sum);
}

// Leave a margin for the filter response except toward sustained color.
// Even there, keep a bright shoulder that was only partly sampled.
const COLOR_MARGIN = 5;
function muteStroke(line, start, end) {
  const {ire, weight} = line;
  let left = start - COLOR_MARGIN, right = end + COLOR_MARGIN;
  if (stableColor(ire, left, -1)) left = start - Number(ire[start - 1] > 110);
  if (stableColor(ire, right, 1)) right = end + Number(ire[end + 1] > 110);
  weight[left - 2] = Math.min(weight[left - 2], .85);
  weight[left - 1] = Math.min(weight[left - 1], .4);
  for (let j = left; j <= right; j++) weight[j] = 0;
  weight[right + 1] = .4;
  weight[right + 2] = .85;
}

// A bright stroke can wrap below the sync tip. Compare one carrier turn apart
// so a normal color crest by itself does not look like a sharp brightness step.
function colorWeight(line, unit) {
  const {ire, weight} = line, peak = Math.min(150, 45 + unit / 2);
  weight.fill(1);
  let start = -1, end = -1;
  for (let k = 38; k <= 453; k++) {
    const value = ire[k];
    if (value >= -60 && value < peak) {
      if (value <= 110 || k < 40 || k > 451) continue;
      if (value - Math.min(ire[k - 2], ire[k + 2]) < 95 || Math.max(ire[k - 1], ire[k + 1]) < 95) continue;
    }
    // Merge overlapping margins before testing the surface on each side.
    if (k - end > 2 * COLOR_MARGIN) {
      if (start >= 0) muteStroke(line, start, end);
      start = k;
    }
    end = k;
  }
  if (start >= 0) muteStroke(line, start, end);
}

export class LineDecoder {
  constructor() {
    this.values = new Float32Array(SIGNAL.values);
    this.spare = new Float32Array(FREQUENCIES);
    this.luma = new Float32Array(FREQUENCIES);
    this.u = new Float32Array(FREQUENCIES);
    this.v = new Float32Array(FREQUENCIES);
    this.levels = null;           // sync and blanking over the last lines, turns in a value
    this.burst = 0;               // its height over the last lines, IRE
  }

  static line() { return new Line(); }

  // First step: from the packet to a Line. False for damaged words.
  read(packet, line) {
    const {values} = this, {ire} = line;
    const raw=packet.coded===false;
    if (packet.first!==(raw ? -SIGNAL.lead : SIGNAL.from) ||
        !(Math.abs(packet.edge)<=2) || !(packet.blank>packet.sync)) return false;
    if (raw) {
      if (packet.fine || !samplePhases(packet.payload,values)) return false;
    } else if (!phases(packet.payload, packet.fine, values)) return false;
    const levels = this.follow(packet.sync, packet.blank), unit = 40 / (levels.blank - levels.sync);
    // A change of half a turn and more has two readings. The one nearer to the middle of the picture's range counts.
    const middle = levels.blank + 45 / unit;
    for (let k = 0; k < FREQUENCIES; k++) {
      const change = values[k + 1] - values[k];
      ire[k] = (change - Math.round(change - middle) - levels.blank) * unit;
    }
    // Only the smaller FM swings have shown this wrap on white (1.0 to 1.6 MHz sync to blanking).
    if (!packet.pal && unit > 200 && unit < 320) recoverWhite(ire, unit);
    if (!packet.pal) colorWeight(line, unit);
    // Samples from the sync edge to the middle of the first frequency.
    line.origin = SIGNAL.from - packet.edge + SIGNAL.pair / 2 + SIGNAL.stride / 2;
    line.start = ((packet.pal ? ACTIVE.pal : ACTIVE.ntsc) - line.origin) / SIGNAL.stride;
    line.color = !packet.pal && this.findColor(line);
    if (line.color) line.start -= this.timing.shift(packet, line) / SIGNAL.stride;
    else this.timing.field = -1;
    return true;
  }

  follow(sync, blank) {
    const l = this.levels;
    if (!l || Math.abs(sync - l.sync) + Math.abs(blank - l.blank) > .08) {
      this.timing = new BurstTiming();
      return this.levels = {sync, blank};
    }
    l.sync += (sync - l.sync) / 16;
    l.blank += (blank - l.blank) / 16;
    return l;
  }

  // The burst, and what lies around the color carrier: re and im, half its height, in IRE.
  findColor(line) {
    const {ire, re, im, base} = line, {spare} = this;
    const from = Math.round((BURST.middle - line.origin) / SIGNAL.stride) - (BURST.values >> 1);
    let a = 0, b = 0;
    for (let k = from; k < from + BURST.values; k++) { a += ire[k] * carrier.re[k]; b -= ire[k] * carrier.im[k]; }
    const size = Math.hypot(a, b), height = 2 * size / BURST.values;
    line.burstHeight = height;
    this.burst = this.burst ? this.burst + (height - this.burst) / 32 : height;
    if (this.burst < 4 || height < 3) return false;
    const turn = 2 * Math.PI * SUBCARRIER * line.origin / SIGNAL.stride, c = Math.cos(turn), s = -Math.sin(turn);
    line.phase = {re: (a * c - b * s) / size, im: (a * s + b * c) / size};       // of the burst
    line.turn = {re: c, im: s};
    for (let k = 0; k < FREQUENCIES; k++) {
      const x = ire[k] * carrier.re[k], y = -ire[k] * carrier.im[k];
      re[k] = x * c - y * s;
      im[k] = x * s + y * c;
    }
    smooth(re, spare); smooth(spare, re);
    smooth(im, spare); smooth(spare, im);
    smooth(ire, spare); smooth(spare, base);
    return true;
  }

  // Second step: the pixels of a line. With its neighbor of the same half, fine strokes and color come apart: the
  // carrier of the color is turned by half from one line to the next, a stroke is not.
  paint(line, neighbor, rgba) {
    const {luma, u, v} = this;
    if (!line.color) { this.draw(line.ire, false, line.start, rgba); return; }
    const {ire, re, im, phase: p, turn: t} = line;
    const other = neighbor?.color ? neighbor : null;
    // Both lines are laid on each other by their bursts: that is finer than the sync edges are.
    let c = 0, s = 0, trust = 0;
    if (other) {
      const q = other.phase;
      c = -(p.re * q.re + p.im * q.im);
      s = -(p.im * q.re - p.re * q.im);
      trust = c > .5 ? 1 : 0;
    }
    const gain = 2 * BURST.ire / Math.max(this.burst, 8);
    const own = line.weight, paired = neighbor?.weight || own;
    for (let k = 0; k < FREQUENCIES; k++) {
      let x = re[k], y = im[k];
      if (trust) {
        const ox = other.re[k] * c - other.im[k] * s, oy = other.re[k] * s + other.im[k] * c;
        // Where the picture itself changes between the lines, the line alone decides.
        const apart = Math.abs(line.base[k] - other.base[k]), share = apart < 8 ? 1 : apart > 24 ? 0 : (24 - apart) / 16;
        x -= share * (x + ox) / 2;
        y -= share * (y + oy) / 2;
      }
      // Back on the carrier of this line, and off the brightness.
      const cr = x * t.re + y * t.im, ci = y * t.re - x * t.im;
      luma[k] = ire[k] - 2 * (cr * carrier.re[k] - ci * carrier.im[k]);
      // Only restore color where both neighbors allow it. Brightness stays untouched.
      const color = -gain * Math.min(own[k], paired[k]);
      u[k] = color * (x * p.re + y * p.im);            // the burst lies at -U
      v[k] = color * (y * p.re - x * p.im);
    }
    this.draw(luma, true, line.start, rgba);
  }

  draw(luma, color, start, rgba) {
    const {u, v} = this, step = ACTIVE_SAMPLES / SIGNAL.stride / LINE_WIDTH;
    for (let x = 0, p = 0; x < LINE_WIDTH; x++, p += 4) {
      const at = start + (x + .5) * step, i = Math.floor(at), part = at - i;
      const h = Math.floor(part * PHASES) * TAPS, first = i - (TAPS / 2 - 1);
      let y = 0;
      for (let k = 0; k < TAPS; k++) {
        const j = first + k;
        y += kernel[h + k] * luma[j < FREQUENCIES ? j : FREQUENCIES - 1];
      }
      y *= 2.55;
      if (color) {
        const j = Math.min(i, FREQUENCIES - 2);
        const b = 2.55 * (u[j] + (u[j + 1] - u[j]) * part), r = 2.55 * (v[j] + (v[j + 1] - v[j]) * part);
        rgba[p] = clamp(y + 1.14 * r);
        rgba[p + 1] = clamp(y - .395 * b - .581 * r);
        rgba[p + 2] = clamp(y + 2.03 * b);
      } else {
        rgba[p] = rgba[p + 1] = rgba[p + 2] = clamp(y);
      }
      rgba[p + 3] = 255;
    }
  }
}
