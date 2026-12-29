import {hasColor} from './color.mjs';

// The monitor can recolor a monochrome picture. Capture always reads the original.
import {FieldDeinterlacer} from './deinterlace.mjs';

const palettes = {
  gray: [0x000000,0xffffff],
  color: [0x05051a,0x3b0f70,0xb5367a,0xfb8861,0xfcfdbf],
  night: [0x000000,0x0c4a16,0x35c14b,0xd9ffd9],
};

function palette(stops) {
  const rgb = new Uint8ClampedArray(256*4);
  for (let i=0; i<256; i++) {
    const position = i*(stops.length-1)/255;
    const n = Math.min(Math.floor(position),stops.length-2);
    for (let k=0; k<3; k++) {
      const shift = 16-8*k;
      const from = (stops[n] >> shift) & 255, to = (stops[n+1] >> shift) & 255;
      rgb[i*4+k] = from+(to-from)*(position-n);
    }
    rgb[i*4+3] = 255;
  }
  return new Uint32Array(rgb.buffer);
}

const tables = Object.fromEntries(Object.entries(palettes).map(([name,stops]) => [name,palette(stops)]));

// Four fractional bits prevent a steady area from getting stuck at a quantization
// step. Follow one-level flicker slowly, but replace large changes immediately.
const correction = Int16Array.from({length:8161}, (_,i) => {
  const d = i - 4080, t = Math.max(0,Math.min(1,(Math.abs(d)/16-17)/29));
  return Math.round(d*(.23+.77*t*t));
});

// A bright line moving vertically can also look like a scanline error.
// Compare a few columns with nearby rows from the previous observation.
function movedRow(live,seen,y,w,scaleY=1) {
  const {last,prior,visits}=live, radius=Math.ceil(visits.length/20);
  for(let k=Math.max(0,y-radius); k<=Math.min(visits.length-1,y+radius); k++) {
    const s=seen[scaleY===2 ? k>>1 : k];
    if (k===y || visits[k]<1+Number(!!s)) continue;
    const previous=s ? prior : last;
    let matches=0;
    for(let x=0; x<w; x+=4) {
      if (Math.abs(last[y*w+x]-previous[k*w+x])<=34) matches++;
    }
    if (matches>.7*Math.ceil(w/4)) return true;
  }
  return false;
}

// Only attenuate a newly discontinuous scanline when both adjacent same-field
// lines have arrived in this field and agree. The incoming samples remain valid.
function isolatedRow(levels,start,w,step=1) {
  const vw=step*w;
  let agreement=0, different=0;
  for (let i=start; i<start+w; i++) {
    const a=levels[i-vw], b=levels[i+vw], v=levels[i];
    if (Math.abs(a-b)<=34*16) {
      agreement++;
      if (Math.abs(v-a)>=51*16 && Math.abs(v-b)>=51*16) different++;
    }
  }
  return agreement>w*.8 && different>w*.65;
}

// A single spike must disagree with every same-field neighbour, including diagonals.
// Thin strokes, diagonal markings and boundaries keep their original pixels.
function despike(levels,i,w,v,step=1) {
  const vw=step*w;
  const a=levels[i-1], b=levels[i+1], c=levels[i-vw], d=levels[i+vw];
  const low=Math.min(a,b,c,d), high=Math.max(a,b,c,d);
  if (high-low>34*16 || (v>=low-68*16 && v<=high+68*16)) return v;
  if (Math.abs(v-levels[i-vw-1])<68*16 || Math.abs(v-levels[i-vw+1])<68*16 ||
      Math.abs(v-levels[i+vw-1])<68*16 || Math.abs(v-levels[i+vw+1])<68*16) return v;
  return (a+b+c+d-low-high+1)>>1;
}

export class PictureLook {
  constructor(liveInput=true) {
    this.liveInput=liveInput;
    this.palette = 'gray';
    this.auto = this.steady = false;
    this.histogram = new Uint32Array(256);
    this.colors = new Uint32Array(256);
    this.reset();
  }

  reset() {
    this.source = this.levels = this.low = this.seq = this.mode = this.live = this.deinterlace = this.rawWoven = this.rowBuf = this.blended = this.blendedLuma = null;
    this.interlaced = false;
    this.dirtyAll = false;
    this.halfRuns = null;
    this.first = Infinity;
    this.last = -1;
    this.samples = 0;
  }

  get active() { return this.palette !== 'gray' || this.auto || this.steady; }

  outputHeight(pic) {
    const wire = pic?.height || (pic?.rgba && pic.width ? pic.rgba.length / (4*pic.width) : 0);
    return pic?.interlaced ? wire * 2 : wire;
  }

  prepare(pic) {
    const wireH = pic.height || pic.rgba.length / (4*pic.width);
    const wantInterlaced = !!pic.interlaced;
    const upgraded = this.source === pic.rgba && !this.interlaced && wantInterlaced;
    if (this.source !== pic.rgba || upgraded) {
      const prevValid = upgraded ? this.valid : null;
      const prevLevels = upgraded ? this.levels : null;
      const prevTime = upgraded ? this.live?.time : null;
      this.reset();
      this.source = pic.rgba;
      this.interlaced = wantInterlaced;
      this.height = wantInterlaced ? wireH * 2 : wireH;
      this.valid = new Uint8Array(this.height);
      this.touched = new Uint8Array(this.height); // received since the last paint
      this.rebuild = new Uint8Array(this.height); // rows that this paint calculates again
      this.mended = new Uint8Array(this.height); // rows painted from their neighbors, until the next picture number
      this.blended = new Uint8Array(this.height); // rows deinterlaced from the newest field on the last paint
      this.blendedLuma = null;
      this.rowBuf = new Uint16Array(pic.width);
      if (wantInterlaced) {
        this.deinterlace = new FieldDeinterlacer(pic.width, this.height, true);
        this.rawWoven = this.deinterlace.curr;
        this.halfRuns = new Uint8Array(this.height);
        if (this.steady) {
          this.levels = new Uint16Array(pic.width * this.height);
          if (pic.four && this.liveInput) {
            this.live={last:new Uint8Array(pic.width * this.height),prior:new Uint8Array(pic.width * this.height),
              time:new Float64Array(this.height).fill(-Infinity),period:new Float32Array(this.height),
              jump:new Uint8Array(this.height),visits:new Uint8Array(this.height)};
          }
        }
        // Preserve rows already received before the first lower-half bit arrived.
        const w = pic.width, raw = pic.rgba;
        let seeded = false;
        for (let y=0; y<wireH; y++) {
          const present = prevValid ? prevValid[y] : (pic.seen ? pic.seen[y] : 0);
          if (!present) continue;
          const lowerNow = !!pic.rowLower?.[y];
          // During an upgrade, pic.rgba[y] may already hold the incoming lower half of row y.
          if (upgraded && lowerNow && !prevLevels) continue;
          const ry = upgraded ? (y << 1) : ((y << 1) | (lowerNow ? 1 : 0));
          const wOff = y * w * 4, rStart = ry * w;
          this.valid[ry] = 1;
          seeded = true;
          for (let x=0; x<w; x++) {
            const v = upgraded && lowerNow ? (prevLevels[y * w + x] + 8) >> 4 : raw[wOff + x * 4];
            this.rawWoven[rStart + x] = v;
            if (this.levels) this.levels[rStart + x] = prevLevels ? prevLevels[y * w + x] : v << 4;
            if (this.live) this.live.last[rStart + x] = this.live.prior[rStart + x] = v;
          }
          const t = upgraded && lowerNow ? (prevTime ? prevTime[y] : -Infinity) : (pic.arrival?.[y] ?? -Infinity);
          if (this.live) { this.live.visits[ry] = 1; this.live.time[ry] = t; }
          this.deinterlace.seed(ry, this.rawWoven, rStart, 1, t);
        }
        if (seeded) this.deinterlace.pass = 1;
        this.first = 0;
        this.last = this.height - 1;
      } else {
        this.valid = pic.seen ? pic.seen.slice() : new Uint8Array(this.height).fill(1);
      }
    }
    if (this.steady && !this.levels) {
      const len = pic.width * this.height;
      this.levels = new Uint16Array(len);
      if (this.interlaced) {
        for (let i=0; i<len; i++) this.levels[i] = this.rawWoven[i] << 4;
      } else {
        for (let i=0; i<len; i++) this.levels[i] = this.source[i*4] << 4;
        this.deinterlace = new FieldDeinterlacer(pic.width, this.height, false);
      }
      if (pic.four && this.liveInput) {
        this.live={last:new Uint8Array(len),prior:new Uint8Array(len),
          time:new Float64Array(this.height).fill(-Infinity),period:new Float32Array(this.height),
          jump:new Uint8Array(this.height),visits:new Uint8Array(this.height)};
      }
    }
    if (!this.steady) {
      this.levels = this.live = null;
      if (!this.interlaced) this.deinterlace = null;
    }
  }

  row(pic,y) {
    this.prepare(pic);
    const w = pic.width, raw = pic.rgba;
    const ry = this.interlaced ? (y << 1) | (pic.rowLower?.[y] ? 1 : 0) : y;
    const wireOff = y * w * 4;
    const fresh = !this.valid[ry];
    this.valid[ry] = 1;
    // Live chroma and interlaced weaving can use these rows even with luma filters disabled.
    this.first = Math.min(this.first,ry);
    this.last = Math.max(this.last,ry);
    this.touched[ry] = 1;
    if (this.interlaced) {
      const partner = ry ^ 1;
      // In Fast the field step and the lower bit can lock to the same parity.
      // A startup half must not survive forever. Tolerate one missing pass,
      // and count new visits, never an immediate duplicate or a paint.
      const d = this.deinterlace, runs = this.halfRuns;
      if (d.lastY !== ry) {
        runs[partner] = 0;
        if (runs[ry] < 3) runs[ry]++;
        if (runs[ry] === 3 && this.valid[partner]) {
          this.valid[partner] = 0;
          d.rowPass[partner] = -1;
          d.rowTime[partner] = NaN;
          d.visits[partner] = d.rowMoved[partner] = 0;
          if (this.live) {
            this.live.visits[partner] = this.live.jump[partner] = 0;
            this.live.time[partner] = -Infinity;
            this.live.period[partner] = 0;
          }
        }
      }
      if (!this.valid[partner]) {
        this.first = Math.min(this.first,partner);
        this.last = Math.max(this.last,partner);
        this.touched[partner] = 1;
      }
    }
    if (this.deinterlace) {
      const prevStep = this.deinterlace.stride;
      this.deinterlace.row(ry, raw, pic.arrival?.[y], wireOff, 4);
      if (this.deinterlace.stride !== prevStep) {
        this.dirtyAll = true;
        this.first = 0;
        this.last = this.height - 1;
      }
    }
    if (!this.active) return;
    this.samples++;
    const history = this.levels;
    if (!history) return;
    const step = this.deinterlace.stride;
    const start = ry * w, end = start + w;
    // deinterlace.curr already holds the incoming row packed at stride 1 in L1 cache.
    const packed = this.deinterlace.curr;
    if (this.live) {
      const {last,prior,jump,visits,time,period} = this.live;
      const vw = step * w, prevY = ry - step, count = visits[ry], now = pic.arrival?.[y];
      // A packet sequence can roll over in the middle of an edge. Keep only recent
      // same-field vertical evidence, independently of the field number.
      const timed = Number.isFinite(now), age = prevY >= 0 ? now - time[prevY] : Infinity;
      const above = prevY >= 0 && (timed ? age >= 0 && age <= 80 && visits[prevY] > 1 :
        (this.interlaced ? this.deinterlace.rowPass[prevY] === this.deinterlace.rowPass[ry] : pic.seen?.[prevY]));
      const dt = now - time[ry];
      const gap = timed && count > 0 && (dt >= 350 || (dt >= 110 && dt > 2.25 * period[ry]));
      if (timed) {
        if (dt > 5 && dt < 350) period[ry] = period[ry] ? period[ry] * .7 + dt * .3 : dt;
        else if (dt >= 350 || dt < 0) period[ry] = 0;
        time[ry] = now;
      }
      let jumps = 0, left = 0;
      for (let i=start; i<end; i++) {
        const a = packed[i], b = last[i], c = prior[i], old = history[i];
        const delta = a - (old >> 4);
        if (delta >= 51 || delta <= -51) jumps++;
        let target = a << 4;
        let snap = fresh || (gap && (delta >= 34 || delta <= -34));
        if (count >= 2 && (delta >= 17 || delta <= -17) && (a - b >= 34 || b - a >= 34) && (a - c >= 34 || c - a >= 34) && (b - c <= 34 && c - b <= 34)) {
          const dir = delta > 0 ? 1 : -1;
          const right = i + 1 < end ? packed[i + 1] - last[i + 1] : 0;
          const up = above ? last[i - vw] - prior[i - vw] : 0;
          // A moving edge gets the new level immediately. Only damp a
          // saturated outlier if it also disagrees with its same-field spatial peers.
          const isolated = (a === 0 || a === 255) && i > start && i + 1 < end && above &&
            Math.abs(a - packed[i - 1]) > 34 && Math.abs(a - packed[i + 1]) > 34 &&
            Math.abs(a - last[i - vw]) > 34 &&
            Math.min(Math.abs(a - packed[i - 1]), Math.abs(a - packed[i + 1])) < 221;
          const supported = dir * left >= 34 || dir * right >= 34 || dir * up >= 34;
          // Two 4-bit steps are often a moving low-contrast boundary.
          // Require a settled history plus a matching transition next to
          // this pixel, or an edge that advances by just one pixel.
          if (b === c && old === (b << 4) && Math.abs(a - b) === 34) {
            const l = i > start ? packed[i - 1] : -1, r = i + 1 < end ? packed[i + 1] : -1;
            if ((l === a && (left === a - b || r === b)) || (r === a && (right === a - b || l === b)) ||
                (above && up === a - b && last[i - vw] === a)) snap = true;
          }
          if (!snap && (Math.abs(delta) < 51 || isolated) && !supported) {
            const med = a + b + c - Math.min(a, b, c) - Math.max(a, b, c);
            target = (med * 3 + a) << 2;
          }
        }
        history[i] = snap ? a << 4 : old + correction[target - old + 4080];
        prior[i] = b;
        last[i] = a;
        left = a - b;
      }
      jump[ry] = count > 0 && jumps > w * .72 && pic.seen && !movedRow(this.live, pic.seen, ry, w, this.interlaced ? 2 : 1);
      visits[ry] = Math.min(3, count + 1);
      return;
    }
    for (let i=start; i<end; i++) {
      const next = packed[i] << 4, old = history[i];
      history[i] = fresh ? next : old + correction[next - old + 4080];
    }
  }

  // Incomplete fields need not share a sequence number. Sample the most recent
  // valid rows only, at most once per field's worth of new data in Smooth mode.
  contrast(pic) {
    const count = this.histogram, step = this.auto ? 1 : 4;
    const w = pic.width, omitOverlay = this.auto && w >= 8 && this.height >= 3;
    const interlaced = this.interlaced;
    const wireH = interlaced ? this.height >> 1 : this.height;
    // Use either the fixed-point denoised history or the matching Y bytes.
    // Contrast is independent of the smoothing switch and of USB vs replay.
    const values = this.levels || (interlaced ? this.rawWoven : this.source);
    const stride = (this.levels || interlaced) ? 1 : 4;
    const threshold = this.levels ? 136 * 16 : 136;
    // A narrow strip of live video cannot set the gain for a frozen
    // picture. Keep the last curve until at least half the rows return.
    const timed = this.liveInput && Number.isFinite(pic.lastAt) && pic.arrival;
    const cutoff = pic.lastAt - 350;
    if (timed && pic.recentRows(pic.lastAt, 350) < wireH / 2) return;
    count.fill(0);
    let total = 0;
    for (let y=0; y<this.height; y++) {
      const wy = interlaced ? y >> 1 : y;
      if (!this.valid[y] || (timed && timed[wy] <= cutoff)) continue;
      const start = y * w;
      for (let i=start; i<start+w; i+=step) {
        if (omitOverlay) {
          const j = i * stride, v = values[j];
          const l = i > start ? values[j - stride] : v, r = i + 1 < start + w ? values[j + stride] : v;
          const u = y > 0 && this.valid[y - 1] && (!timed || timed[interlaced ? (y - 1) >> 1 : y - 1] > cutoff) ? values[j - w * stride] : v;
          const d = y + 1 < this.height && this.valid[y + 1] && (!timed || timed[interlaced ? (y + 1) >> 1 : y + 1] > cutoff) ? values[j + w * stride] : v;
          if (Math.max(v, l, r, u, d) - Math.min(v, l, r, u, d) > threshold) continue;
        }
        count[this.levels ? this.levels[i] >> 4 : values[i * stride]]++;
        total++;
      }
    }
    if (!total || (!this.auto && total * step < w * this.height / 3)) return;
    const ignored = Math.floor(total * (this.auto && !omitOverlay ? .01 : .02));
    let low = 0, high = 255;
    for (let n=count[0]; n<=ignored && low<255; n+=count[low]) low++;
    for (let n=count[255]; n<=ignored && high>low; n+=count[high]) high--;
    const weight = this.low == null ? 1 : this.auto ? .10 : .20;
    this.low = this.low == null ? low : this.low + weight * (low - this.low);
    this.high = weight === 1 ? high : this.high + weight * (high - this.high);
  }

  map(pic) {
    const mode = this.auto ? (this.live ? 'auto-smooth' : 'auto') : this.steady ? 'smooth' : 'fixed';
    const changed = mode !== this.mode || this.lastPalette !== this.palette;
    if (mode !== this.mode) this.low = this.seq = null;
    const wireH = this.interlaced ? this.height >> 1 : this.height;
    const refresh = this.auto ? this.low == null || this.seq !== pic.seq : this.steady && this.samples >= wireH;
    if (!changed && !refresh) return false;
    if (refresh) {
      this.contrast(pic);
      this.seq = pic.seq;
      this.samples = 0;
    }
    this.mode = mode;
    this.lastPalette = this.palette;
    let from = 0, scale = 1;
    if (this.low != null) {
      const extent = this.high - this.low, center = (this.low + this.high) / 2;
      if (this.auto) {
        const range = Math.max(85, extent), keep = center * (1 - range / 255);
        from = keep + (this.low - keep) * Math.min(1, extent / 85);
        scale = 255 / range;
      } else {
        // Modest gain only. Do not stretch a flat field or amplify its noise.
        const weight = Math.max(0, Math.min(1, (extent - 34) / 51));
        scale = 1 + weight * Math.max(0, Math.min(.16, 232 / Math.max(1, extent) - 1));
        from = center * (1 - 1 / scale);
      }
    }
    const palette = tables[this.palette];
    let repaint = changed;
    for (let i=0; i<256; i++) {
      const color = palette[Math.max(0, Math.min(255, Math.round((i - from) * scale)))];
      if (color !== this.colors[i]) repaint = true;
      this.colors[i] = color;
    }
    return repaint;
  }

  paint(pic,output,incremental=false,colorAt=null,saturation=1) {
    this.prepare(pic);
    const full = this.map(pic) || this.dirtyAll || !incremental;
    this.dirtyAll = false;
    const interlaced = this.interlaced, scaleY = interlaced ? 2 : 1;
    const chroma = colorAt === null ? null : pic.chroma;
    const dirty = chroma?.takeBand(colorAt, scaleY);
    const step = this.deinterlace?.stride ?? 1;
    let top = full ? 0 : Math.min(Math.max(0, this.first - step), dirty?.top ?? Infinity);
    let bottom = full ? this.height : Math.max(Math.min(this.height, this.last + step + 1), dirty?.bottom ?? 0);
    this.first = Infinity;
    this.last = -1;
    const {valid,levels,source,colors,touched,rebuild,blended,rawWoven,rowBuf} = this, w = pic.width, vw = step * w;
    // Interlaced rows and the end of a field spread the band over most of the
    // picture. Inside it, only rows touched, same-field spike neighbors, moving
    // deinterlaced rows, or rows whose color changed need repainting.
    if (full) rebuild.fill(1);
    else {
      rebuild.fill(0);
      const deint = this.deinterlace;
      for (let y=top; y<bottom; y++) {
        if (this.mended[y] || blended[y] || chroma?.touched[interlaced ? y >> 1 : y]) rebuild[y] = 1;
        if (!touched[y]) continue;
        rebuild[y] = 1;
        if (y >= step) rebuild[y - step] = 1;
        if (y + step < this.height) rebuild[y + step] = 1;
        if (interlaced && chroma && chroma.referenceAt[y >> 1] !== -Infinity) {
          const p = y ^ 1;
          rebuild[p] = 1;
          if (p < top) top = p;
          if (p >= bottom) bottom = p + 1;
        }
      }
      if (step > 1 && deint) {
        for (let y=top; y<bottom; y++) {
          if (!rebuild[y] && valid[y] && deint.bracket(y, valid)) rebuild[y] = 1;
        }
      }
      if (interlaced) {
        const hi = bottom;
        for (let y=top; y<hi; y++) {
          if (!rebuild[y]) continue;
          const p = y ^ 1;
          if (valid[y] !== valid[p]) {
            rebuild[p] = 1;
            if (p < top) top = p;
            if (p >= bottom) bottom = p + 1;
          }
        }
      }
    }
    touched.fill(0);
    chroma?.touched.fill(0);
    if (top >= bottom) return null;
    const dest = new Uint32Array(output.buffer, output.byteOffset, output.length / 4);
    const hasChroma = !!(chroma && saturation && chroma.fresh(colorAt));
    let lumaOut = null;
    if (hasChroma && step > 1) lumaOut = this.blendedLuma ??= new Uint8Array(w * this.height);
    let mirrored = false;
    for (let y=top; y<bottom; y++) {
      if (!rebuild[y]) continue;
      const start = y * w, end = start + w;
      if (!valid[y]) {
        blended[y] = 0;
        if (interlaced && valid[y ^ 1]) mirrored = true;
        else dest.fill(tables.gray[0], start, end);
      } else if (!levels) {
        if (interlaced) {
          const span = this.deinterlace.bracket(y, valid);
          if (span) {
            blended[y] = 1;
            this.deinterlace.paintRawRow(rawWoven, start, span, colors, dest, lumaOut);
          } else {
            blended[y] = 0;
            for (let i=start; i<end; i++) dest[i] = colors[rawWoven[i]];
          }
        } else {
          blended[y] = 0;
          for (let i=start; i<end; i++) dest[i] = colors[source[4 * i]];
        }
      } else {
        const near = y >= step && y + step < this.height && valid[y - step] && valid[y + step];
        const same = interlaced ? this.deinterlace.sameField(y, step)
          : !!(pic.seen?.[y - step] && pic.seen[y] && pic.seen[y + step]);
        const fix = near && same && this.live?.jump[y] && !this.live.jump[y - step] && !this.live.jump[y + step] &&
          isolatedRow(levels, start, w, step);
        this.mended[y] = Number(!!fix);
        const span = step > 1 && !fix ? this.deinterlace.bracket(y, valid) : null;
        if (span) {
          blended[y] = 1;
          let modified = false;
          if (near) {
            const live = this.live, visitsMore = !!(live && live.visits[y] > 1);
            const liveLast = visitsMore ? live.last : null, livePrior = visitsMore ? live.prior : null;
            for (let i=start+1, x=1, left=levels[start], endM1=end-1; i<endM1; i++, x++) {
              const v = levels[i];
              const edge = v - left;
              left = v;
              if (edge > 1088 || edge < -1088) {
                if (visitsMore) {
                  const ld = liveLast[i] - livePrior[i];
                  if (ld <= 34 && ld >= -34) continue;
                }
                if (live && ((v >= 3536 && levels[i - 1] <= 544 && levels[i + 1] <= 544) ||
                  (v <= 544 && levels[i - 1] >= 3536 && levels[i + 1] >= 3536))) continue;
                const clean = despike(levels, i, w, v, step);
                if (clean !== v) {
                  if (!modified) { rowBuf.set(levels.subarray(start, end)); modified = true; }
                  rowBuf[x] = clean;
                }
              }
            }
          }
          this.deinterlace.paintRow(levels, start, span, colors, dest, modified ? rowBuf : null, lumaOut);
        } else {
          blended[y] = 0;
          if (!fix && !near) {
            for (let i=start; i<end; i++) dest[i] = colors[(levels[i] + 8) >> 4];
          } else {
            for (let i=start, left=levels[start]; i<end; i++) {
              let v = levels[i];
              const edge = v - left;
              left = v;
              if (fix && Math.abs(levels[i - vw] - levels[i + vw]) <= 34 * 16) {
                v = (v * 2 + 7 * (levels[i - vw] + levels[i + vw]) + 8) >> 4;
              } else if ((edge > 68 * 16 || edge < -68 * 16) && near && i + 1 < end) {
                const stable = this.live && this.live.visits[y] > 1 && Math.abs(this.live.last[i] - this.live.prior[i]) <= 34;
                const point = this.live && ((v >= 221 * 16 && Math.max(levels[i - 1], levels[i + 1]) <= 34 * 16) ||
                  (v <= 34 * 16 && Math.min(levels[i - 1], levels[i + 1]) >= 221 * 16));
                if (!stable && !point) v = despike(levels, i, w, v, step);
              }
              dest[i] = colors[(v + 8) >> 4];
            }
          }
        }
      }
    }
    if (mirrored) {
      // Mirror freshly painted gray partners before tinting so startup has no black or combed lines.
      for (let y=top; y<bottom; y++) {
        if (rebuild[y] && !valid[y] && valid[y ^ 1]) {
          const p = y ^ 1, pStart = p * w;
          dest.copyWithin(y * w, pStart, pStart + w);
          blended[y] = blended[p];
          if (lumaOut && blended[p]) lumaOut.copyWithin(y * w, pStart, pStart + w);
        }
      }
    }
    // Only blend pixels that were just rebuilt from gray in this callback.
    chroma?.apply(output, valid, colorAt, saturation, this.steady, top, bottom,
      interlaced ? rawWoven : source, rebuild, scaleY, source, lumaOut ? blended : null, lumaOut);
    return {top, height: bottom - top};
  }
}

// shown: called with the picture after every change on the screen, or with null when there is none.
export function setupLook(current,shown=()=>{}) {
  const panel = document.getElementById('imageDrawer');
  const overlay = document.getElementById('processed');
  const context = overlay.getContext('2d',{alpha:false});
  const look = new PictureLook(false);
  const choices = [...panel.querySelectorAll('[data-palette]')];
  const auto = document.getElementById('autoContrast'), steady = document.getElementById('denoise');
  const box = document.getElementById('signalColors'), toggle = document.getElementById('trueColor');
  const sat = document.getElementById('saturation');
  let pixels, sourceKind, useColor = true, wasTinted = false, available = false;

  function signalControls(picture,now) {
    const visible = (sourceKind==='live' || sourceKind==='file') && picture &&
      hasColor(picture.width,picture.height,picture.pal) && look.palette==='gray';
    const fresh = visible && !!picture.chroma?.fresh(now);
    const tinted = fresh && useColor;
    if (box.hidden===visible) box.hidden = !visible;
    if (available!==fresh || toggle.checked!==tinted) {
      toggle.disabled = !fresh;
      toggle.checked = tinted;
      document.getElementById('grayOnly').hidden = fresh;
      document.getElementById('saturationLine').hidden = !tinted;
      available = fresh;
    }
    return tinted;
  }

  function draw(picture,force=false) {
    refresh(picture,force);
    shown(picture?.width ? picture : null);
  }

  function refresh(picture,force) {
    const now=performance.now();
    // Whole signal lines already include the two fields and recovered
    // color. A second pass through the row filters would discard it.
    if (picture?.signal) {
      signalControls(null,now);
      overlay.hidden=true;
      return;
    }
    const tinted=signalControls(picture,now);
    const interlaced=!!picture?.interlaced;
    // Switching between gray and color invalidates the entire output.
    force ||= tinted!==wasTinted;
    wasTinted=tinted;
    if ((!look.active && !tinted && !interlaced) || !picture?.width) {
      overlay.hidden = true;
      if (!picture?.width) look.reset();
      else look.prepare(picture);
      return;
    }
    const outHeight = look.outputHeight(picture);
    if (!pixels || pixels.width !== picture.width || pixels.height !== outHeight) {
      overlay.width = picture.width;
      overlay.height = outHeight;
      pixels = context.createImageData(picture.width,outHeight);
      force = true;
    }
    const band=look.paint(picture,pixels.data,!force && !overlay.hidden,
      tinted?now:null,tinted?Number(sat.value)/100:1);
    if (band) context.putImageData(pixels,0,0,0,band.top,picture.width,band.height);
    overlay.hidden = false;
  }

  function change(palette) {
    look.palette = palette;
    look.auto = auto.checked;
    look.steady = steady.checked;
    for (const option of choices) option.setAttribute('aria-pressed',String(option.dataset.palette===palette));
    document.getElementById('colorNote').hidden = palette !== 'color';
    draw(current(),true);
  }
  for (const option of choices) option.onclick = () => change(option.dataset.palette);
  auto.onchange = steady.onchange = () => change(look.palette);
  toggle.onchange = () => {
    useColor = toggle.checked;
    document.getElementById('saturationLine').hidden = !useColor;
    draw(current(),true);
  };
  sat.oninput = () => {
    document.getElementById('saturationValue').value = sat.value+'%';
    draw(current(),true);
  };
  document.getElementById('resetImage').addEventListener('click',() => {
    useColor = true;
    sat.value = '100';
    document.getElementById('saturationValue').value = '100%';
    auto.checked = steady.checked = false;
    change('gray');
  });
  function begin(kind) {
    look.reset();
    sourceKind = kind;
    look.liveInput = kind==='live';
    wasTinted = false;
    signalControls(null,performance.now());
    steady.checked = look.steady = kind === 'live';
  }
  function expire(pic,now) {
    if (available && (!pic.chroma?.fresh(now) || (useColor && now>=pic.chroma.expiry))) draw(pic);
  }
  return {begin,draw,expire,row:(pic,y)=>look.row(pic,y)};
}
