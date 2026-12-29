// Motion-adaptive deinterlacing for multi-field C5 row streams (spread 2 or 3).
// Preserves all static lines untouched and blends only moving comb teeth from
// the bracketing rows of the newest field.

const MAX_STRIDE = 3;
const STRIDE_CONFIRM = 4;
const FIELD_GAP_MS = 6;
const SAME_FIELD_MS = 4;
const COMB_START = 24 * 16;
const COMB_FULL = 51 * 16;
const COMB_SPAN = COMB_FULL - COMB_START;
const MOTION_MIN = 34;
const EDGE_MOTION = 51;
const MATCH_MAX = 34;

export class FieldDeinterlacer {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.stride = 1;
    this.lastY = -1;
    this.runStep = 0;
    this.runCount = 0;
    this.pass = 0;
    this.curr = new Uint8Array(width * height);
    this.prev = new Uint8Array(width * height);
    this.visits = new Uint8Array(height);
    this.rowPass = new Int32Array(height).fill(-1);
    this.rowTime = new Float64Array(height).fill(NaN);
    this.span = {startA: 0, startB: 0, wA: 1, wB: 1, div: 2, hasSelf: false, hasA: false, hasB: false};
  }

  row(y, rgba, arrival = NaN) {
    const w = this.width, start = y * w;
    if (this.lastY >= 0) {
      if (y > this.lastY) {
        const dy = y - this.lastY;
        if (dy >= 1 && dy <= MAX_STRIDE) {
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
    if (this.stride === 1 && Number.isFinite(arrival) && this.height >= 180) {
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

    const {curr, prev} = this;
    for (let x = 0, i = start; x < w; x++, i++) {
      prev[i] = curr[i];
      curr[i] = rgba[i * 4];
    }
    if (this.visits[y] < 2) this.visits[y]++;
  }

  // Returns precomputed bracketing row offsets of the newest field for an older-field
  // row y, or null if y already belongs to the newest field or lacks two-sided support.
  bracket(y, valid) {
    const step = this.stride;
    if (step <= 1 || y <= 0 || y >= this.height - 1) return null;
    const {rowPass, rowTime, visits} = this;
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
    const ty = rowTime[y], tA = rowTime[yA];
    if (Number.isFinite(ty) && Number.isFinite(tA) && Math.abs(tA - ty) < FIELD_GAP_MS) return null;
    const s = this.span, w = this.width;
    s.startA = yA * w;
    s.startB = yB * w;
    s.wA = yB - y;
    s.wB = y - yA;
    s.div = yB - yA;
    s.hasSelf = visits[y] >= 2;
    s.hasA = visits[yA] >= 2;
    s.hasB = visits[yB] >= 2;
    return s;
  }

  // Blends one older-field pixel toward its newest-field vertical interpolation
  // only when it forms a vertical comb tooth backed by temporal motion.
  blendPixel(levels, i, x, v, s) {
    const iA = s.startA + x;
    const iB = s.startB + x;
    const a = levels[iA], b = levels[iB];
    // Preserve monotonic vertical edges; only comb teeth stick out past both neighbors.
    if ((v - a) * (v - b) <= 0) return v;
    const bob = s.div === 2 ? (a + b + 1) >> 1 : ((s.wA * a + s.wB * b + 1) / 3) | 0;
    const diff = bob - v;
    const ad = diff < 0 ? -diff : diff;
    if (ad < COMB_START) return v;

    const {curr, prev} = this;
    const ci = curr[i];
    const mSelf = s.hasSelf ? Math.abs(ci - prev[i]) : 0;
    const mA = s.hasA ? Math.abs(curr[iA] - prev[iA]) : 0;
    const mB = s.hasB ? Math.abs(curr[iB] - prev[iB]) : 0;
    if (mSelf < MOTION_MIN && mA < MOTION_MIN && mB < MOTION_MIN) return v;

    // Static 1-px OSD strokes over a moving background disagree with both old and new
    // neighbors, whereas a stale comb tooth matched the bracketing field before it moved.
    if (mSelf < MOTION_MIN) {
      const staleTooth = mA >= MOTION_MIN && mB >= MOTION_MIN &&
        (Math.abs(ci - prev[iA]) <= MATCH_MAX || Math.abs(ci - prev[iB]) <= MATCH_MAX);
      const edgeTooth = !staleTooth && (mA >= EDGE_MOTION || mB >= EDGE_MOTION) &&
        Math.abs(ci - (mA >= mB ? prev[iA] : prev[iB])) <= MATCH_MAX;
      if (!staleTooth && !edgeTooth) return v;
    }

    if (ad >= COMB_FULL) return bob;
    return v + ((diff * (ad - COMB_START) / COMB_SPAN) | 0);
  }
}
