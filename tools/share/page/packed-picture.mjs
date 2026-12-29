// The picture as it travels: two pixels in a byte and one Cb/Cr byte for a fortieth of a row. The shader unpacks both,
// so a row costs one copy of its bytes.
export const COLOR_BYTES = 40;
export const NO_ROW = 0;
export const SAME_ROW = 128;                 // colored rows are stored as SAME_ROW + rows further down
const COLOR_AGE = 12;                         // pictures
const COLOR_REACH = 4;                        // rows between a row and the colored row it may borrow from

export class PackedPicture {
  constructor() {
    this.revision = 0;
    this.clear();
  }

  clear() {
    this.width = this.height = this.rowBytes = 0;
    this.pal = this.four = false;
    this.luma = this.color = this.colorNumber = this.colored = this.rows = null;
    this.number = this.newest = this.colorRow = -1;
    this.revision++;                          // the textures have to be made again
    this.settle();
  }

  // Forgets which rows changed, after they were drawn.
  settle() {
    this.first = this.colorFirst = Infinity;
    this.last = this.colorLast = -1;
  }

  shape(width, height, four, pal) {
    this.clear();
    Object.assign(this, {width, height, four, pal, rowBytes: four ? width / 2 : width});
    this.luma = new Uint8Array(this.rowBytes * height);
    this.color = new Uint8Array(COLOR_BYTES * height).fill(0x88);
    this.colorNumber = new Uint8Array(height);
    this.colored = new Uint8Array(height);
    this.rows = new Uint8Array(4 * height);   // seen, colored row above, below, weight of the one below
  }

  put(bytes, from, number, row, width, height, four, pal) {
    if (width !== this.width || height !== this.height || four !== this.four || pal !== this.pal) this.shape(width, height, four, pal);
    this.luma.set(bytes.subarray(from, from + this.rowBytes), row * this.rowBytes);
    this.rows[4 * row] = 1;
    this.first = Math.min(this.first, row);
    this.last = Math.max(this.last, row);
    this.number = number;
    this.colorRow = row;
    // The numbers go round at 256, and rows of the picture before may arrive late.
    if (this.newest < 0 || (number - this.newest & 255) < 128) this.newest = number;
  }

  // Color counts only directly after the brightness of the same row.
  putColor(bytes, from, number, row, width, height, pal) {
    const expected = number === this.number && row === this.colorRow && width === this.width && height === this.height && pal === this.pal;
    this.colorRow = -1;
    if (!expected) return;
    this.color.set(bytes.subarray(from, from + COLOR_BYTES), row * COLOR_BYTES);
    this.colorNumber[row] = number;
    this.colored[row] = 1;
    this.colorFirst = Math.min(this.colorFirst, row);
    this.colorLast = Math.max(this.colorLast, row);
  }

  // Notes for each row the nearest colored rows above and below, and how much the lower one counts.
  arrangeColor() {
    const {rows, colored, colorNumber, height, newest} = this;
    for (let row = 0; row < height; row++) {
      if (colored[row] && (newest - colorNumber[row] & 255) > COLOR_AGE) colored[row] = 0;
    }
    for (let row = 0, above = -Infinity, below = -1; row < height; row++) {
      if (colored[row]) above = row;
      if (below < row) for (below = row; below < height && !colored[below];) below++;
      const top = row - above <= COLOR_REACH, bottom = below < height && below - row <= COLOR_REACH;
      const upper = top ? above : bottom ? below : -1, lower = bottom ? below : upper;
      rows[4 * row + 1] = upper < 0 ? NO_ROW : SAME_ROW + upper - row;
      rows[4 * row + 2] = upper < 0 ? NO_ROW : SAME_ROW + lower - row;
      rows[4 * row + 3] = lower > upper ? Math.round(255 * (row - upper) / (lower - upper)) : 0;
    }
  }
}
