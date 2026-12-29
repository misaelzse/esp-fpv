// Motion-adaptive deinterlacing for multi-field and woven 480/576-line C5 streams.
// Preserves all static lines and static OSD untouched; blends only moving comb teeth
// from the bracketing rows of the newest field.

const MAX_STRIDE = 6;
const STRIDE_CONFIRM = 4;
const FIELD_GAP_MS = 6;
const SAME_FIELD_MS = 4;
const COMB_START = 24 * 16;
const COMB_FULL = 51 * 16;
const COMB_INV = Math.round(65536 / (COMB_FULL - COMB_START));
const MOTION_MIN = 34;
const EDGE_MOTION = 51;
const MATCH_MAX = 20;

// Fixed-point reciprocals for linear interpolation across spans 2..6 (exact for 12-bit luma).
const DIV_INV = [0, 65536, 32768, 21846, 16384, 13108, 10923];

export class FieldDeinterlacer {
  constructor(width, height, interlaced = false) {
    this.width = width;
    this.height = height;
    this.interlaced = interlaced;
    this.stride = interlaced ? 2 : 1;
    this.lastY = -1;
    this.runStep = 0;
    this.runCount = 0;
    this.pass = 0;
    this.curr = new Uint8Array(width * height);
    this.prev = new Uint8Array(width * height);
    this.visits = new Uint8Array(height);
    this.rowMoved = new Uint8Array(height);
    this.rowPass = new Int32Array(height).fill(-1);
    this.rowTime = new Float64Array(height).fill(NaN);
    this.span = {
      startA: 0, startB: 0, wA: 1, wB: 1, div: 2, inv: 32768,
      hasSelf: false, hasA: false, hasB: false,
    };
  }

  // Copies one incoming row from either an RGBA buffer (rawStride=4) or packed luma (rawStride=1).
  row(y, rawBytes, arrival = NaN, rawOffset = y * this.width * 4, rawStride = 4) {
    const w = this.width, start = y * w;
    if (this.lastY >= 0) {
      if (y > this.lastY) {
        const dy = y - this.lastY;
        const minStep = this.interlaced ? 2 : 1;
        if (dy >= minStep && dy <= MAX_STRIDE) {
          if (dy === this.runStep) {
            if (++this.runCount >= STRIDE_CONFIRM) this.stride = dy;
          } else {
            this.runStep = dy;
            this.runCount = 1;
          }
        } else if (dy > MAX_STRIDE) {
          this.runCount = 0;
        }
      } else if (y < this.lastY) {
        this.pass++;
      }
    }
    this.lastY = y;
    this.rowPass[y] = this.pass;
    this.rowTime[y] = Number.isFinite(arrival) ? arrival : NaN;

    // Fallback for streams that present rows sequentially with inter-field timestamps.
    if (!this.interlaced && this.stride === 1 && Number.isFinite(arrival) && this.height >= 180) {
      const t1 = y >= 1 ? this.rowTime[y - 1] : NaN;
      const t2 = y >= 2 ? this.rowTime[y - 2] : NaN;
      if (Number.isFinite(t1) && Number.isFinite(t2) &&
          Math.abs(arrival - t1) >= FIELD_GAP_MS && Math.abs(arrival - t2) < SAME_FIELD_MS) {
        this.stride = 2;
      } else if (y >= 3) {
        const t3 = this.rowTime[y - 3];
        if (Number.isFinite(t1) && Number.isFinite(t2) && Number.isFinite(t3) &&
            Math.abs(arrival - t1) >= FIELD_GAP_MS && Math.abs(arrival - t2) >= FIELD_GAP_MS &&
            Math.abs(arrival - t3) < SAME_FIELD_MS) {
          this.stride = 3;
        }
      }
    }

    const {curr, prev, visits} = this;
    let moved = 0;
    for (let x = 0, i = start, p = rawOffset; x < w; x++, i++, p += rawStride) {
      const old = curr[i], next = rawBytes[p];
      prev[i] = old;
      curr[i] = next;
      const d = next - old;
      if (d >= MOTION_MIN || d <= -MOTION_MIN) moved = 1;
    }
    this.rowMoved[y] = visits[y] >= 1 ? moved : 0;
    if (visits[y] < 2) visits[y]++;
  }

  // Seeds an already-received row during a one-time upgrade from 240 to 480 woven rows.
  seed(y, rawBytes, rawOffset, rawStride = 4, arrival = NaN) {
    const w = this.width, start = y * w;
    const {curr, prev} = this;
    for (let x = 0, i = start, p = rawOffset; x < w; x++, i++, p += rawStride) {
      curr[i] = prev[i] = rawBytes[p];
    }
    this.visits[y] = 1;
    this.rowPass[y] = this.pass;
    this.rowTime[y] = Number.isFinite(arrival) ? arrival : NaN;
  }

  // Checks whether y and its same-field vertical neighbors arrived in the same field pass.
  sameField(y, step) {
    const p = this.rowPass[y];
    return p >= 0 && this.rowPass[y - step] === p && this.rowPass[y + step] === p;
  }

  // Returns precomputed bracketing row offsets of the newest field for an older-field
  // row y, or null if y belongs to the newest field, lacks two-sided support, or is static.
  bracket(y, valid) {
    const step = this.stride;
    if (step <= 1 || y <= 0 || y >= this.height - 1) return null;
    const {rowPass, rowTime, rowMoved, visits} = this;
    const myPass = rowPass[y];
    if (myPass < 0) return null;
    const radius = step - 1;
    const lo = Math.max(0, y - radius), hi = Math.min(this.height - 1, y + radius);
    let newest = myPass;
    for (let k = lo; k <= hi; k++) {
      if (valid[k] && rowPass[k] > newest) newest = rowPass[k];
    }
    if (newest === myPass) return null;
    let yA = -1, yB = -1;
    for (let k = y - 1; k >= lo; k--) {
      if (valid[k] && rowPass[k] === newest) { yA = k; break; }
    }
    for (let k = y + 1; k <= hi; k++) {
      if (valid[k] && rowPass[k] === newest) { yB = k; break; }
    }
    if (yA < 0 || yB < 0) return null;
    if (!rowMoved[y] && !rowMoved[yA] && !rowMoved[yB]) return null;
    const ty = rowTime[y], tA = rowTime[yA];
    if (Number.isFinite(ty) && Number.isFinite(tA) && Math.abs(tA - ty) < FIELD_GAP_MS) return null;
    const div = yB - yA;
    if (div > MAX_STRIDE) return null;
    const s = this.span, w = this.width;
    s.startA = yA * w;
    s.startB = yB * w;
    s.wA = yB - y;
    s.wB = y - yA;
    s.div = div;
    s.inv = DIV_INV[div];
    s.hasSelf = visits[y] >= 2;
    s.hasA = visits[yA] >= 2;
    s.hasB = visits[yB] >= 2;
    return s;
  }

  // Blends a single row of 12-bit levels directly into RGBA dest words (hot path).
  // When srcRow differs from levels (despiked/mended temporary row), reads v from srcRow[x].
  // When lumaOut is provided, records the deinterlaced pre-contrast 8-bit luma for chroma gain.
  paintRow(levels, start, s, colors, dest, srcRow = null, lumaOut = null) {
    const w = this.width, {curr, prev} = this;
    const src = srcRow || levels;
    const wA = s.wA, wB = s.wB, div = s.div, inv = s.inv;
    const hasSelf = s.hasSelf, hasA = s.hasA, hasB = s.hasB;
    const halfDiv = div >> 1;
    const closeA = div === 2 || wA > wB, closeB = div === 2 || wB > wA;
    for (let x = 0, si = srcRow ? 0 : start, i = start, iA = s.startA, iB = s.startB; x < w; x++, si++, i++, iA++, iB++) {
      let v = src[si];
      const a = levels[iA], b = levels[iB];
      const va = v - a, vb = v - b;
      // Preserve monotonic vertical edges; only comb teeth stick out past both neighbors.
      if ((va ^ vb) >= 0 && va !== 0 && vb !== 0) {
        const bob = a === b ? a : (div === 2 ? (a + b + 1) >> 1 : ((wA * a + wB * b + halfDiv) * inv) >> 16);
        const diff = bob - v;
        const ad = diff < 0 ? -diff : diff;
        if (ad >= COMB_START) {
          const ci = curr[i];
          let blend = false;
          if (hasSelf) {
            const dSelf = ci - prev[i];
            blend = dSelf >= MOTION_MIN || dSelf <= -MOTION_MIN;
          }
          if (!blend) {
            const dA = hasA ? curr[iA] - prev[iA] : 0;
            const dB = hasB ? curr[iB] - prev[iB] : 0;
            const mA = dA < 0 ? -dA : dA;
            const mB = dB < 0 ? -dB : dB;
            if (mA >= MOTION_MIN || mB >= MOTION_MIN) {
              // Static OSD strokes over a moving background disagree with both old and new
              // neighbors, whereas a stale comb tooth matched the bracketing field before it moved.
              const pA = prev[iA], pB = prev[iB];
              const matchA = ci - pA <= MATCH_MAX && pA - ci <= MATCH_MAX;
              const matchB = ci - pB <= MATCH_MAX && pB - ci <= MATCH_MAX;
              blend = (mA >= MOTION_MIN && mB >= MOTION_MIN && (matchA || matchB)) ||
                (mA >= EDGE_MOTION && closeA && matchA) ||
                (mB >= EDGE_MOTION && closeB && matchB);
            }
          }
          if (blend) {
            v = ad >= COMB_FULL ? bob : v + (((diff * (ad - COMB_START)) * COMB_INV) >> 16);
          }
        }
      }
      const v8 = (v + 8) >> 4;
      if (lumaOut) lumaOut[i] = v8;
      dest[i] = colors[v8];
    }
  }

  // Raw 8-bit variant for interlaced weaving when temporal smoothing (Smooth) is off.
  paintRawRow(rawWoven, start, s, colors, dest, lumaOut = null) {
    const w = this.width, {curr, prev} = this;
    const wA = s.wA, wB = s.wB, div = s.div, inv = s.inv;
    const hasSelf = s.hasSelf, hasA = s.hasA, hasB = s.hasB;
    const halfDiv = div >> 1;
    const closeA = div === 2 || wA > wB, closeB = div === 2 || wB > wA;
    const start8 = COMB_START >> 4, full8 = COMB_FULL >> 4, inv8 = Math.round(65536 / (full8 - start8));
    for (let x = 0, i = start, iA = s.startA, iB = s.startB; x < w; x++, i++, iA++, iB++) {
      let v = rawWoven[i];
      const a = rawWoven[iA], b = rawWoven[iB];
      const va = v - a, vb = v - b;
      if ((va ^ vb) >= 0 && va !== 0 && vb !== 0) {
        const bob = a === b ? a : (div === 2 ? (a + b + 1) >> 1 : ((wA * a + wB * b + halfDiv) * inv) >> 16);
        const diff = bob - v;
        const ad = diff < 0 ? -diff : diff;
        if (ad >= start8) {
          const ci = curr[i];
          let blend = false;
          if (hasSelf) {
            const dSelf = ci - prev[i];
            blend = dSelf >= MOTION_MIN || dSelf <= -MOTION_MIN;
          }
          if (!blend) {
            const dA = hasA ? curr[iA] - prev[iA] : 0;
            const dB = hasB ? curr[iB] - prev[iB] : 0;
            const mA = dA < 0 ? -dA : dA;
            const mB = dB < 0 ? -dB : dB;
            if (mA >= MOTION_MIN || mB >= MOTION_MIN) {
              const pA = prev[iA], pB = prev[iB];
              const matchA = ci - pA <= MATCH_MAX && pA - ci <= MATCH_MAX;
              const matchB = ci - pB <= MATCH_MAX && pB - ci <= MATCH_MAX;
              blend = (mA >= MOTION_MIN && mB >= MOTION_MIN && (matchA || matchB)) ||
                (mA >= EDGE_MOTION && closeA && matchA) ||
                (mB >= EDGE_MOTION && closeB && matchB);
            }
          }
          if (blend) {
            v = ad >= full8 ? bob : v + (((diff * (ad - start8)) * inv8) >> 16);
          }
        }
      }
      if (lumaOut) lumaOut[i] = v;
      dest[i] = colors[v];
    }
  }
}
