// The picture out of whole signal lines: both halves of an interlaced camera in one picture, less noise where nothing
// moves, and no lines of an older moment where something does.
import {LINE_WIDTH, LineDecoder} from './signal-line.mjs';

const CALM = 10, MOVING = 34;                     // difference to the last visit, of 255: noise below, movement above
const LEAST_SHARE = .3;                           // of a new line where nothing moves
const FORGET = 400;                               // ms: an older line says nothing about movement
const SAME_MOMENT = 12;                           // ms: lines of one half that came in this time were taken together
const REACH = 12;                                 // rows between two lines of one moment that are still filled
const MARGIN = 6;                                 // of 255: what an older line may differ from its new neighbors

export class SignalPicture {
  constructor(onLine = null) {
    this.onLine = onLine;
    this.decoder = new LineDecoder();
    this.fresh = new Uint8ClampedArray(LINE_WIDTH * 4);
    this.held = null;                                                // the last packet: it may get a neighbor yet
    this.spare = [LineDecoder.line(), LineDecoder.line()];
    this.width = LINE_WIDTH;
    this.lines = this.damaged = 0;
    this.resize(240);
  }

  resize(rows) {
    // The held line is borrowed from the two-line pool. Drop its old geometry
    // without losing that buffer or carrying the old color clock into a new standard.
    if (this.held) this.spare.push(this.held.line);
    this.held = null;
    if (this.rows) this.decoder = new LineDecoder();
    this.rows = rows;
    this.height = rows * 2;
    this.rgba = new Uint8ClampedArray(this.width * this.height * 4);
    for (let i = 3; i < this.rgba.length; i += 4) this.rgba[i] = 255;
    this.exact = new Float32Array(this.width * this.height * 3);     // the lines as they came, with less noise
    this.motion = new Float32Array(this.width * this.height);        // 0 still .. 1 moving, when the line came
    this.at = new Float64Array(this.height).fill(-Infinity);
    this.previous = -1;
  }

  put(packet, now) {
    const rows = packet.pal ? 288 : 240;
    if (rows !== this.rows) this.resize(rows);
    const line = this.spare.pop();
    if (!this.decoder.read(packet, line)) { this.damaged++; this.spare.push(line); return false; }
    this.lines++;
    const next = {line, now, field: packet.field, y: packet.y, raw: packet.coded===false, lower: packet.lower, painted: false}, held = this.held;
    if (held) {
      const neighbor = held.field === next.field && held.lower === next.lower &&
        now - held.now < SAME_MOMENT && held.y + 1 === next.y;
      if (!held.painted) this.show(held, neighbor ? line : null);
      if (neighbor) this.show(next, held.line);
      this.spare.push(held.line);
    }
    this.held = next;
    return true;
  }

  // A scan can stop between two lines, including at end of file. Avoid
  // holding the last line forever or submitting a painted line a second time.
  flush() {
    if (!this.held) return;
    if (!this.held.painted) this.show(this.held, null);
    this.spare.push(this.held.line);
    this.held = null;
  }

  show(taken, neighbor) {
    const {now} = taken, row = taken.y * 2 + (taken.lower ? 1 : 0), above = this.previous;
    this.decoder.paint(taken.line, neighbor, this.fresh);
    taken.painted = true;
    this.mix(row, now - this.at[row] < FORGET);
    this.at[row] = now;
    // Every raw measurement can be more than a second apart. Keep
    // actual samples until that row returns, even across nearby pairs.
    if (!taken.raw && above >= 0 && row > above && row - above <= REACH && now - this.at[above] < SAME_MOMENT) this.fill(above, row);
    this.previous = row;
    this.onLine?.(row, now);
  }

  // Takes the decoded line in. Its share grows with the change since its last visit.
  mix(row, known) {
    const {width, fresh, exact, motion, rgba} = this, first = row * width;
    let moving = 0;
    for (let x = 0; x < width; x++) {
      const q = x * 4, e = (first + x) * 3, p = (first + x) * 4;
      let part = 1;
      if (known) {
        const change = .3 * (fresh[q] - exact[e]) + .59 * (fresh[q + 1] - exact[e + 1]) + .11 * (fresh[q + 2] - exact[e + 2]);
        moving += (change - moving) * .2;          // noise changes its sign from point to point, movement does not
        const size = Math.max(Math.abs(moving) * 2, Math.abs(change) * .5);
        part = size <= CALM ? 0 : size >= MOVING ? 1 : (size - CALM) / (MOVING - CALM);
      }
      motion[first + x] = part;
      const share = LEAST_SHARE + (1 - LEAST_SHARE) * part;
      for (let c = 0; c < 3; c++) rgba[p + c] = exact[e + c] += (fresh[q + c] - exact[e + c]) * share;
    }
  }

  // The rows between two lines of one moment show an older one. Where the two moved, those rows are kept within them.
  fill(above, below) {
    const {width, exact, motion, rgba} = this, a = above * width, b = below * width;
    for (let row = above + 1; row < below; row++) {
      const first = row * width, late = this.at[below] - this.at[row] > FORGET, part = (row - above) / (below - above);
      for (let x = 0; x < width; x++) {
        const moved = late ? 1 : Math.max(motion[a + x], motion[b + x], x ? motion[a + x - 1] : 0, x ? motion[b + x - 1] : 0);
        const p = (first + x) * 4, e = (first + x) * 3, i = (a + x) * 3, j = (b + x) * 3;
        for (let c = 0; c < 3; c++) {
          const old = exact[e + c];
          if (!moved) { rgba[p + c] = old; continue; }
          const u = exact[i + c], v = exact[j + c], low = Math.min(u, v) - MARGIN, high = Math.max(u, v) + MARGIN;
          const kept = late ? u + (v - u) * part : old < low ? low : old > high ? high : old;
          rgba[p + c] = old + (kept - old) * moved;
        }
      }
    }
  }
}
