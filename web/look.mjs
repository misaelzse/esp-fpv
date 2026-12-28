// The monitor can recolor a monochrome picture. Capture always reads the original.
const palettes = {
  gray: [0x000000,0xffffff],
  color: [0x05051a,0x3b0f70,0xb5367a,0xfb8861,0xfcfdbf],
  night: [0x000000,0x0c4a16,0x35c14b,0xd9ffd9],
};

function palette(stops) {
  const rgb = new Uint8ClampedArray(256*3);
  for (let i=0; i<256; i++) {
    const position = i*(stops.length-1)/255;
    const n = Math.min(Math.floor(position),stops.length-2);
    for (let k=0; k<3; k++) {
      const shift = 16-8*k;
      const from = (stops[n] >> shift) & 255, to = (stops[n+1] >> shift) & 255;
      rgb[i*3+k] = from+(to-from)*(position-n);
    }
  }
  return rgb;
}

const tables = Object.fromEntries(Object.entries(palettes).map(([name,stops]) => [name,palette(stops)]));

export class PictureLook {
  constructor() {
    this.palette = 'gray';
    this.auto = this.steady = false;
    this.histogram = new Uint32Array(256);
    this.reset();
  }

  reset() {
    this.source = this.levels = this.low = this.seq = null;
  }

  get active() { return this.palette !== 'gray' || this.auto || this.steady; }

  prepare(picture) {
    if (this.source !== picture.rgba) {
      this.reset();
      this.source = picture.rgba;
    }
    if (this.steady && !this.levels) {
      this.levels = new Uint16Array(this.source.length/4);
      for (let i=0; i<this.levels.length; i++) this.levels[i] = this.source[i*4] * 16;
    }
    if (!this.steady) this.levels = null;
  }

  // Blend small changes only once per received row. Motion replaces the old value.
  row(picture, y) {
    if (!this.steady) return;
    this.prepare(picture);
    const start = y*picture.width;
    for (let i=start; i<start+picture.width; i++) {
      const now = this.source[i*4]*16, delta = now-this.levels[i];
      const amount = Math.min(1,Math.abs(delta)/(48*16));
      this.levels[i] += Math.round(delta*(.30+.70*amount*amount));
    }
  }

  paint(picture, output) {
    this.prepare(picture);
    let from = 0, scale = 1;
    if (this.auto) {
      if (this.low == null || this.seq !== picture.seq) {
        const count = this.histogram;
        count.fill(0);
        for (let i=0; i<this.source.length; i+=4) count[this.source[i]]++;
        const ignored = Math.floor(this.source.length/400);
        let low = 0, high = 255;
        for (let n=count[0]; n<=ignored && low<255; n+=count[low]) low++;
        for (let n=count[255]; n<=ignored && high>low; n+=count[high]) high--;
        const fresh = this.low == null;
        this.low = fresh ? low : this.low + .10*(low-this.low);
        this.high = fresh ? high : this.high + .10*(high-this.high);
        this.seq = picture.seq;
      }
      const extent = this.high - this.low, range = Math.max(85,extent);
      const keep = (this.low+this.high)/2*(1-range/255);
      from = keep + (this.low-keep)*Math.min(1,extent/85);
      scale = 255/range;
    } else this.low = null;
    const table = tables[this.palette];
    for (let i=0; i<this.source.length; i+=4) {
      const value = this.levels ? this.levels[i/4] >> 4 : this.source[i];
      const j = Math.max(0,Math.min(255,Math.round((value-from)*scale)))*3;
      output[i] = table[j];
      output[i+1] = table[j+1];
      output[i+2] = table[j+2];
      output[i+3] = 255;
    }
  }
}

export function setupLook(current) {
  const panel = document.getElementById('imageDrawer');
  const overlay = document.getElementById('processed');
  const context = overlay.getContext('2d',{alpha:false});
  const look = new PictureLook();
  const choices = [...panel.querySelectorAll('[data-palette]')];
  const auto = document.getElementById('autoContrast'), steady = document.getElementById('denoise');
  let pixels;

  function draw(picture) {
    if (!look.active || !picture?.width) {
      overlay.hidden = true;
      look.reset();
      return;
    }
    if (!pixels || pixels.width !== picture.width || pixels.height !== picture.height) {
      overlay.width = picture.width;
      overlay.height = picture.height;
      pixels = context.createImageData(picture.width,picture.height);
    }
    look.paint(picture,pixels.data);
    context.putImageData(pixels,0,0);
    overlay.hidden = false;
  }

  function change(palette) {
    look.palette = palette;
    look.auto = auto.checked;
    look.steady = steady.checked;
    for (const option of choices) option.setAttribute('aria-pressed',String(option.dataset.palette===palette));
    document.getElementById('colorNote').hidden = palette !== 'color';
    draw(current());
  }
  for (const option of choices) option.onclick = () => change(option.dataset.palette);
  auto.onchange = steady.onchange = () => change(look.palette);
  document.getElementById('resetImage').addEventListener('click',() => {
    auto.checked = steady.checked = false;
    change('gray');
  });
  return {draw, row: (pic,y) => look.row(pic,y)};
}
