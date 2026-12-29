// Decoder for the C5VRX groundstation USB row format. See README.md for the wire reference.
import {Tuner, caption} from './tuner.mjs';

// table[256 * k + n] is the remainder of byte n followed by k zero bytes, so
// that one step can take four bytes.
const table = new Uint16Array(1024);
for (let n = 0; n < 256; n++) {
  let r = n << 8;
  for (let i = 0; i < 8; i++) r = (r << 1) ^ ((r & 0x8000) ? 0x1021 : 0);
  table[n] = r;
}
for (let n = 256; n < 1024; n++) table[n] = table[n - 256] << 8 ^ table[table[n - 256] >> 8];

export function crc16(data, start = 0, end = data.length) {
  let result = 0xffff, i = start;
  for (; i + 4 <= end; i += 4) {
    result = table[768 + (result >> 8 ^ data[i])] ^ table[512 + (result & 255 ^ data[i + 1])] ^
      table[256 + data[i + 2]] ^ table[data[i + 3]];
  }
  for (; i < end; i++) result = ((result << 8) & 0xffff) ^ table[(result >> 8) ^ data[i]];
  return result;
}

const word = (bytes, at) => bytes[at] | bytes[at + 1] << 8;
const MAX_PACKET = 10 + 1024 + 2;

// Keep at most one partial packet between reads. A damaged length can never reserve
// memory, and a failed CRC cannot hide a complete packet nested in the damaged one.
export class Stream {
  constructor(onRow, onText = () => {}, onColor = null) {
    this.row = onRow;
    this.color = onColor;
    this.line = onText;
    this.storage = new Uint8Array(8192 + MAX_PACKET);
    this.good = this.colorRows = this.bad = this.invalid = 0;
    this.boundary();
  }

  // When replaying a recording, its last byte may be inside a partial row.
  // Discard this fragment before resuming from an unrelated first byte.
  boundary() {
    this.length = 0;
    this.text = '';
    this.discardLine = false;
  }

  push(data) {
    const b = this.storage;
    for (let off = 0; off < data.length; off += 8192) {
      const part = data.subarray(off, off + 8192);
      b.set(part, this.length);
      this.length += part.length;
      let at = 0;
      while (at < this.length) {
        if (b[at] === 0xc5) {
          if (at + 2 > this.length) break;
          if (b[at + 1] === 0x56) {
            if (at + 10 > this.length) break;
            const flags = b[at + 2], seq = b[at + 3], y = word(b, at + 4);
            const width = word(b, at + 6), height = word(b, at + 8);
            const four = !!(flags & 1);
            // Optional C5 chroma comes after a luma row. Its 40 bytes describe
            // 160 pixels. Never count chroma as a picture or a tuning lock.
            const chroma = (flags === 5 || flags === 7) && width === 160 &&
              height === (flags === 7 ? 144 : 120);
            if ((!chroma && flags > 3) || !width || width > 1024 || !height || height > 625 ||
                y >= height || (four && width % 2)) {
              this.invalid++;
            } else {
              const check = at + 10 + (chroma ? 40 : four ? width / 2 : width);
              if (check + 2 > this.length) break;
              if (crc16(b, at + 2, check) === word(b, check)) {
                // After a damaged row, a valid packet restores the console boundary too.
                if (this.discardLine) {
                  this.text = '';
                  this.discardLine = false;
                }
                const row = {seq, width, height, y, four, pal: !!(flags & 2), pixels: b.subarray(at + 10, check)};
                if (chroma) {
                  this.colorRows++;
                  this.color?.(row);
                } else {
                  this.good++;
                  this.row(row);
                }
                at = check + 2;
                continue;
              }
              this.bad++;
            }
            this.discardLine = true;
          }
        }
        const c = b[at++];
        if (c === 10) {
          if (!this.discardLine && this.text) this.line(this.text);
          this.text = '';
          this.discardLine = false;
        } else if (c !== 13 && !this.discardLine) {
          if (c >= 32 && c < 127 && this.text.length < 1536) this.text += String.fromCharCode(c);
          else this.discardLine = true;
        }
      }
      b.copyWithin(0, at, this.length);
      this.length -= at;
    }
  }
}

// Pack one whole RGBA pixel at a time in the same byte order as ImageData.
// Both 4-bit luminance nibbles share a byte on the USB wire.
const grayBytes=new Uint8Array(256*4);
for (let v=0;v<256;v++) {
  grayBytes.fill(v,v*4,v*4+3);
  grayBytes[v*4+3]=255;
}
const gray8=new Uint32Array(grayBytes.buffer);
const gray4=Uint32Array.from({length:16},(_,v)=>gray8[v*17]);

// A frame is sent one row at a time, in arbitrary order. Keep the last pixels
// visible as a new frame arrives, but count only unique rows of the same frame.
export class Picture {
  constructor() {
    this.chroma = null;
    this.awaitColor = -1;
    this.frames = 0;
    this.rows = 0;
    this.totalRows = 0;
    this.changed = false;
    this.width = 0;
  }
  // A continuously refreshed field may never include every row with the
  // same sequence number. This is throughput, not a count of distinct images.
  get equivalents() { return this.height ? this.totalRows / this.height : 0; }
  get drawnEquivalents() { return this.height ? this.drawnRows / this.height : 0; }
  // Multiple visits to y before a single canvas upload only show the last
  // received line. Old rows inside a dirty rectangle also don't count.
  uploaded() {
    if (!this.pendingRows) return;
    this.drawnRows+=this.pendingRows;
    this.pendingRows=0;
    this.pending.fill(0);
  }
  // Count positions, not packets. One very busy line cannot make a stale
  // image look healthy. Age starts when JS receives the end of the row.
  recentRows(now,span=100) {
    let n=0;
    if (this.arrival) for (const t of this.arrival) if (t<=now && now-t<span) n++;
    return n;
  }
  refreshState(now) {
    if (!Number.isFinite(this.lastAt)) return '';
    if (now-this.lastAt>=400) return 'paused';
    if (now-this.firstAt<450) return '';
    // Avoid a flashing warning when coverage hovers around half a picture.
    const refreshed=this.recentRows(now,350);
    this.partial=refreshed<this.height*(this.partial ? .65 : .5);
    return this.partial?'partial':'';
  }
  put({seq, width, height, y, four, pal, pixels}, receivedAt) {
    if (width !== this.width || height !== this.height || pal !== this.pal || this.four !== four) {
      Object.assign(this, {width, height, pal, four, seq: -1});
      this.rgba = new Uint8ClampedArray(width * height * 4);
      this.words = new Uint32Array(this.rgba.buffer);
      this.words.fill(gray8[0]);
      this.seen = new Uint8Array(height);
      this.arrival = new Float64Array(height).fill(-Infinity);
      this.pending = new Uint8Array(height);
      this.drawnRows=this.pendingRows=0;
      this.firstAt=receivedAt;
      this.partial=false;
      this.chroma = null;
      this.totalRows = 0;
    }
    ++this.totalRows;
    if (!this.pending[y]) {
      this.pending[y]=1;
      this.pendingRows++;
    }
    this.lastAt=receivedAt;
    this.chroma?.remember(y,this.arrival[y],this.rgba,receivedAt);
    this.arrival[y]=receivedAt??-Infinity;
    this.awaitColor = y;
    if (this.seq !== seq) {
      this.seen.fill(0);
      this.seq = seq;
      this.rows = 0;
    }
    if (!this.seen[y]) {
      this.seen[y] = 1;
      if (++this.rows === height) this.frames++;
    }
    const start=y*width, words=this.words;
    if (four) {
      for (let x=0; x<width; x+=2) {
        const pair=pixels[x>>1];
        words[start+x]=gray4[pair>>4];
        words[start+x+1]=gray4[pair&15];
      }
    } else {
      for (let x=0; x<width; x++) words[start+x]=gray8[pixels[x]];
    }
    this.changed = true;
  }

  putColor({seq, width, height, y, pal, pixels}, now) {
    if (width!==160 || width!==this.width || height!==this.height || pal!==this.pal ||
        height!==(pal?144:120) || seq!==this.seq || y!==this.awaitColor ||
        y<0 || y>=height || pixels.length!==40 || !Number.isFinite(now)) return false;
    this.awaitColor = -1;
    this.chroma ??= new ChromaPlane(height,this.arrival);
    this.chroma.put(y,pixels,now,this.rgba);
    return true;
  }
}

const chromaAge=350;
// Permit split USB reads without carrying old color into a moving patch.
const pairWindow=15;
function cellY(rgba,i) {
  return (rgba[i]+rgba[i+4]+rgba[i+8]+rgba[i+12]+2)>>2;
}
function colorTrust(rgba,i,previous) {
  const delta=Math.abs(cellY(rgba,i)-previous);
  return Math.min(1,Math.max(0,(48-delta)/24));
}
// OSD outlines and thin white strokes share a chroma sample with up to
// three background pixels. Fade only the last quantization step at each end.
const colorGain=Float32Array.from({length:256},(_,y)=>Math.min(1,y/17,(255-y)/17));
const tapLeft=new Uint8Array(160), tapRight=new Uint8Array(160), tapMix=new Float32Array(160);
for (let x=0;x<160;x++) {
  const pos=Math.max(0,Math.min(39,(x-1.5)*.25));
  tapLeft[x]=pos;
  tapRight[x]=Math.min(39,tapLeft[x]+1);
  tapMix[x]=pos-tapLeft[x];
}
function sameMotion(samples,prev,x,i,shift,delta) {
  const d=((samples[x]>>shift)&15)-((prev[i]>>shift)&15);
  return Math.abs(d)>=2 && delta*d>0;
}

// Only present on firmware that sends colour packets. Keep the decoded luma
// untouched for recording and detection. Storage is bounded by image height.
export class ChromaPlane {
  constructor(height,arrival=null) {
    this.arrival=arrival;
    this.at = new Float64Array(height).fill(-Infinity);
    this.period = new Float32Array(height);
    this.expanded = new Array(height);
    this.tmpBlue = new Float64Array(40);
    this.tmpRed = new Float64Array(40);
    this.ready = new Uint8Array(height);
    this.values = new Uint8Array(height*40);
    this.luma = new Uint8Array(height*40);
    this.near = new Float64Array(height).fill(-Infinity);
    this.referenceAt = new Float64Array(height).fill(-Infinity);
    this.reference = new Uint8Array(height*40);
    this.blue = new Float32Array(height*40);
    this.red = new Float32Array(height*40);
    this.touched = new Uint8Array(height); // rows whose color changed since the last paint
    this.last = -Infinity;
    this.firstDirty=Infinity;
    this.lastDirty=-1;
    this.expiry=Infinity;
  }
  invalidate(y) {
    this.ready[y]=0;
    this.touch(y);
    this.firstDirty=Math.min(this.firstDirty,y);
    this.lastDirty=Math.max(this.lastDirty,y);
  }
  // A chroma line also shades nearby Y-only rows. Before replacing one,
  // keep its own co-timed brightness. A different line across a horizontal
  // edge would be a poor motion reference. Do not rebase on repeated Y.
  remember(y,when,rgba,next) {
    const age=next-this.at[y];
    if (age>pairWindow && age<chromaAge) this.invalidate(y);
    const t=this.near[y];
    if (this.at[y]===t || this.referenceAt[y]===t || Math.abs(when-t)>pairWindow) return;
    this.referenceAt[y]=t;
    const start=y*40;
    for (let i=start;i<start+40;i++) this.reference[i]=cellY(rgba,i*16);
  }
  put(y,data,now,rgba) {
    const dt = now-this.at[y];
    const reset=dt<0 || dt>=chromaAge || (dt>=110 && dt>2.25*this.period[y]);
    if (dt>0 && dt<chromaAge) this.period[y]=dt;
    else if (dt!==0) this.period[y]=0;
    // One update per measured cell, independent of the browser paint cadence.
    // A new burst after a gap or a moving edge replaces history immediately.
    // In flat areas retain fractional nibbles for small variations.
    const {blue,red,luma} = this;
    for (let x=0;x<40;x++) {
      const i=40*y+x, p=16*i, b=data[x]>>4, r=data[x]&15;
      const level=rgba ? cellY(rgba,p) : 0;
      const shift=Math.max(Math.abs(b-blue[i]),Math.abs(r-red[i]));
      let mix;
      if (reset || Math.abs(level-luma[i])>=30) mix=1;
      else if (shift>=3.5) {
        // A lone, one-packet burst error is not a moving color boundary.
        // A matching adjacent change or the next measurement confirms it.
        const prev=this.values, db=b-(prev[i]>>4), dr=r-(prev[i]&15);
        const s=Math.abs(db)>=Math.abs(dr)?4:0, d=s?db:dr;
        const confirmed=Math.abs(d)<=2 ||
          (x>0 && sameMotion(data,prev,x-1,i-1,s,d)) ||
          (x<39 && sameMotion(data,prev,x+1,i+1,s,d));
        mix=confirmed?1:.20;
      } else if (dt>=140 || shift>=2.5) mix=.60;
      else {
        // A repeated shade with matching or steady neighbors is likely real.
        // Accept small sustained changes faster than isolated color noise.
        const sample=data[x], prev=this.values;
        const stable=shift>.30 && sample===prev[i] &&
          (x===0 || data[x-1]===sample || data[x-1]===prev[i-1]) &&
          (x===39 || data[x+1]===sample || data[x+1]===prev[i+1]);
        mix=stable ? .50 : shift>=1.5 ? .30 : .21;
      }
      blue[i]+=mix*(b-blue[i]);
      red[i]+=mix*(r-red[i]);
      luma[i]=level;
    }
    this.values.set(data,40*y); // The stream's receive slab can be reused now.
    this.invalidate(y);
    this.last = this.at[y] = now;
    this.near.fill(now,Math.max(0,y-4),y+5);
    this.expiry=Math.min(this.expiry,now+chromaAge);
  }
  // A sample colors up to four rows on each side, as far as the next measured row.
  touch(y) {
    const {at,touched} = this;
    touched[y]=1;
    for (const step of [-1,1]) {
      for (let k=y+step; Math.abs(k-y)<=4 && at[k]===-Infinity; k+=step) touched[k]||=1;
    }
  }
  fresh(now) { return now >= this.last && now-this.last < chromaAge; }
  // Each measured row is a neighbor for up to eight additional Y rows.
  // Expand it once per update. Keep the two axes independent of contrast,
  // saturation and output luma. A 30-row NTSC chroma plane uses 75 KiB here.
  expand(y,steady,source) {
    const delayed=source && this.arrival && this.arrival[y]>this.at[y]+pairWindow;
    const mode=(steady?2:1)+(delayed?2:0);
    if (this.ready[y]===mode) return this.expanded[y];
    const row=this.expanded[y]??=new Float64Array(320);
    let base=y*40, {blue,red,values}=this;
    if (delayed) {
      // A moving cell must stop tinting both its horizontal and vertical
      // neighbors. Weigh its contribution before either interpolation.
      for (let x=0;x<40;x++) {
        const i=base+x, trust=colorTrust(source,16*i,this.luma[i]);
        this.tmpBlue[x]=8+((steady?blue[i]:values[i]>>4)-8)*trust;
        this.tmpRed[x]=8+((steady?red[i]:values[i]&15)-8)*trust;
      }
      blue=this.tmpBlue;
      red=this.tmpRed;
      base=0;
    }
    for(let x=0;x<160;x++) {
      const l=base+tapLeft[x],r=base+tapRight[x],u=tapMix[x];
      if (steady || delayed) {
        row[x]=blue[l]*(1-u)+blue[r]*u;
        row[160+x]=red[l]*(1-u)+red[r]*u;
      } else {
        const p=values[l],q=values[r];
        row[x]=(p>>4)*(1-u)+(q>>4)*u;
        row[160+x]=(p&15)*(1-u)+(q&15)*u;
      }
    }
    this.ready[y]=mode;
    return row;
  }
  // A sample may affect the four rows above and below. Expiration changes
  // the same band even if another part of the picture still has color.
  takeBand(now) {
    let first=this.firstDirty,last=this.lastDirty;
    this.firstDirty=Infinity;
    this.lastDirty=-1;
    if (now>=this.expiry) {
      this.expiry=Infinity;
      for (let y=0; y<this.at.length; y++) {
        const t=this.at[y];
        if (t===-Infinity) continue;
        if (t+chromaAge>now) this.expiry=Math.min(this.expiry,t+chromaAge);
        else {
          this.at[y]=-Infinity;
          this.touched[y]=2; // its surroundings follow when all expired rows are known
          first=Math.min(first,y);
          last=Math.max(last,y);
        }
      }
    }
    for (let y=0; y<this.touched.length; y++) if (this.touched[y]===2) this.touch(y);
    return last<0?null:{top:Math.max(0,first-4),bottom:Math.min(this.at.length,last+5)};
  }
  // Samples are centred on groups of four pixels. Only interpolate close
  // measured lines. Missing or expired colour falls back to the received Y.
  apply(output,valid,now,saturation,steady=false,topY=0,bottomY=this.at.length,source=null,rows=null) {
    if (!this.fresh(now) || !saturation) return;
    const scale = saturation * 255 / 16;
    const {at,arrival} = this;
    const minTime = now - chromaAge;
    for (let y=topY;y<bottomY;y++) {
      if (!valid[y] || (rows && !rows[y])) continue;
      let above=y, below=y;
      while (above>=0 && y-above<=4 && at[above]<=minTime) above--;
      while (below<at.length && below-y<=4 && at[below]<=minTime) below++;
      const top=above>=0 && y-above<=4, bottom=below<at.length && below-y<=4;
      if (!top && !bottom) continue;
      if (!top) above=below;
      if (!bottom) below=above;
      const f = above===below ? 0 : (y-above)/(below-above);
      const a=this.expand(above,steady,source),b=above===below?a:this.expand(below,steady,source);
      const stamp=Math.max(at[above],at[below]);
      const baseline=above!==y && source && arrival && arrival[y]>stamp+pairWindow &&
        this.referenceAt[y]===stamp ? this.reference : null;
      // Judge the original sample before contrast affects the display.
      // Four pixels share each motion weight, just as on the wire.
      const original=source||output;
      let i=y*160*4, factor=scale;
      for (let x=0;x<160;x++,i+=4) {
        if (baseline && (x&3)===0) {
          factor=scale*colorTrust(source,i,baseline[i>>4]);
        }
        const level=output[i], gain=colorGain[original[i]]*factor;
        if (!gain) continue;
        const cb=(a[x]+(b[x]-a[x])*f-8)*gain;
        const cr=(a[160+x]+(b[160+x]-a[160+x])*f-8)*gain;
        output[i]=level+1.402*cr;
        output[i+1]=level-.344136*cb-.714136*cr;
        output[i+2]=level+1.772*cb;
      }
    }
  }
}

const sizes = {fast:'160x144/120',normal:'240x216/180',sharp:'320x288/240'};
const steps = ['auto','fast','normal','sharp'];

// The C5 reports a new format even when changing auto to the same fixed size.
// P is relative. Never repeat it on a timeout. p returns to a known auto state.
class Profiles {
  constructor(send) {
    this.send=send;
    this.version=null;
    this.reset();
  }
  reset() {
    this.early=null;
    this.mode=this.pending=null;
    this.auto=this.test=this.failed=false;
  }
  get supported() { return this.version>=10 && this.mode!==null; }
  identify(version,now) {
    if (this.version===version) return;
    // Already-streaming receivers can send the format before the first
    // STATUS. Only the first identification in this session can use it.
    const early=this.early;
    this.reset();
    this.version=version;
    if (version>=10 && early) this.observe(early,now);
  }
  observe(text,now) {
    if (this.version!==null && this.version<10) return;
    const row=text.match(/^USBVIDEO on (\d+x\d+\/\d+) (?:4|8)bit mode=(fast|normal|sharp) auto=([01]) test=([01])\s*$/);
    const rate=text.match(/^USBVIDEO_RATE mode=(fast|normal|sharp) auto=([01]) test=([01]) rows=\d+\b/);
    if (/^USBVIDEO on \d+x/.test(text)) this.early=null;
    if (row && row[1]!==sizes[row[2]]) return;
    const info=row?.slice(2) || rate?.slice(1);
    if (!info) return;
    if (this.version===null) {this.early=text; return;}
    const [mode,automatic,test]=info;
    this.mode=mode;
    this.auto=automatic==='1';
    this.test=test==='1';
    if (!this.pending) {this.failed=false; return;}
    const {goal,expected,previous}=this.pending;
    const actual=this.auto?'auto':mode;
    if (this.test || (actual!==expected && actual!==previous)) {
      this.pending=null;
      this.failed=true;
      return;
    }
    if (actual!==expected) return; // A late report for the previous size.
    this.pending=null;
    if (actual!==goal) this.request(goal,now);
  }
  request(goal,now) {
    if (!this.supported || this.test || this.failed || this.pending ||
        !steps.includes(goal)) return false;
    const previous=this.auto?'auto':this.mode;
    if (goal===previous) return false;
    // P advances exactly one position. Go back via p instead of wrapping
    // or assuming that the board accepted an earlier relative step.
    const idx=steps.indexOf(previous);
    const expected=steps.indexOf(goal)>idx?steps[idx+1]:'auto';
    this.pending={goal,expected,previous,since:now,queried:false};
    this.send(expected==='auto'?'p':'P');
    return true;
  }
  tick(now) {
    const op=this.pending;
    if (!op) return;
    if (now-op.since>=4000) {this.pending=null; this.failed=true;}
    else if (now-op.since>=1500 && !op.queried) {op.queried=true; this.send('T');}
  }
}

// The relative size keys are safe only after the same confirmation used by
// the buttons. Apply one preference per connection, even if STATUS repeats.
export class VideoSize {
  constructor(rx, store) {
    this.rx = rx;
    this.key = 'esp-fpv.video.size';
    this.store = store;
    this.initial = 'fast';
    try {
      const saved = store?.getItem(this.key);
      if (steps.includes(saved)) this.initial = saved;
    } catch {} // Storage can be read-only or unavailable in private windows.
  }
  choose(goal, now) {
    if (!this.rx.chooseProfile(goal,now)) return false;
    this.initial = null;
    this.remember = goal;
    return true;
  }
  sync(now, recording) {
    if (!this.initial && !this.remember) return;
    const rx = this.rx, p = rx.profiles;
    if (rx.closed || rx.phase === 'refused' || p.failed || p.test || recording) {
      this.initial = this.remember = null;
      return;
    }
    if (!p.supported || !rx.confirmed || p.pending || rx.tuner.busy || rx.tuner.trial) return;
    if (this.remember) {
      // Only save a choice the board actually reached. Multi-step commands
      // announce intermediate sizes too.
      if ((p.auto ? 'auto' : p.mode) === this.remember) {
        try { this.store?.setItem(this.key,this.remember); } catch {}
      }
      this.remember = null;
    }
    if (this.initial) {
      const goal = this.initial;
      this.initial = null;
      // Earlier revisions can stay on their current monochrome format.
      if (p.version >= 14) rx.chooseProfile(goal,now);
    }
  }
}

// Count incoming whole pictures independently of how many times the browser
// can repaint. The two fractional row rates describe transport and display.
export class PictureRates {
  constructor(now = 0) { this.reset(now); }
  reset(now, frames = 0, received = 0, painted = 0) {
    this.last = now;
    this.frames = frames;
    this.received = received;
    this.painted = painted;
    this.complete = this.input = this.display = null;
  }
  sample(pic, now) {
    const elapsed = now - this.last;
    if (elapsed < 1000 || !pic.height) return;
    const hz = 1000 / elapsed;
    this.complete = (pic.frames - this.frames) * hz;
    this.input = (pic.totalRows - this.received) / pic.height * hz;
    this.display = (pic.drawnRows - this.painted) / pic.height * hz;
    this.last = now;
    this.frames = pic.frames;
    this.received = pic.totalRows;
    this.painted = pic.drawnRows;
  }
}

// Only the USB video extension responds to T with USBVIDEO. A shared VID/PID,
// random bytes or a generic boot message are never enough to toggle streaming.
export class Receiver {
  constructor(send, started = 0) {
    this.send = send;
    this.start = started;
    this.lastRow = -Infinity;
    this.queried = -Infinity;
    this.attempts = 0;
    this.phase = 'identify';
    this.tuner = new Tuner(send, {tryVideo:true});
    this.profiles = new Profiles(send);
    this.epoch = 0;
    this.owned = false;
    this.confirmed = false;
    this.known = false;
    this.observed = false;
    this.sentStart = false;
    this.closed = false;
  }
  get channel() { return caption(this.tuner.current); }
  chooseProfile(goal,now) {
    return !this.closed && this.confirmed && !this.tuner.busy && !this.tuner.trial &&
      this.profiles.request(goal,now);
  }
  row(now) {
    if (this.closed || this.tuner.busy) return;
    this.epoch = this.tuner.epoch;
    this.tuner.enable(true);
    this.tuner.picture();
    this.lastRow = now;
    this.known = this.observed = this.confirmed = true;
    this.phase = 'video';
  }
  line(text, now) {
    if (this.closed) return;
    if (/^(C5VRX5 |HB t_s=\d+ stage=\S+ gain=\d+ menu=\d+ startup=\d+ busy=\d+|USBVIDEO (?:on|off|depth=|refused))/.test(text)) {
      this.known = true;
    }
    if (!this.known) return;
    // The @ key has a different meaning or is unsupported on other builds.
    // Only explicit C5VRX firmware fields enable named channel commands.
    const advertised = text.match(/^C5VRX5 version=(\S+)/)?.[1] ||
      text.match(/^STATUS channel=[RABEFL][1-8] freq=\d{4}\b.*\bfw=(\S+)/)?.[1];
    if (advertised) {
      const revision = advertised.match(/^\d+\.\d+\.\d+-usbvideo(\d+)(?:\+[a-z0-9.-]+)?$/i);
      this.tuner.named = !!revision && Number(revision[1]) >= 3;
      const version=revision ? Number(revision[1]) : 0;
      this.profiles.identify(version,now);
    }
    this.tuner.line(text,now);
    if (text.startsWith('USBVIDEO')) this.profiles.observe(text,now);
    if (/^USBVIDEO on\b/.test(text)) {
      this.confirmed = true;
    } else if (/^USBVIDEO refused\b/.test(text)) {
      this.profiles.reset();
      this.tuner.enable(false);
      this.phase = 'refused';
      this.confirmed = false;
      return;
    } else if (/^USBVIDEO off\b/.test(text)) {
      this.profiles.reset();
      this.confirmed = false;
      // "off frames=..." can be transient during a mode change. Only use
      // the explicit depth response, and never toggle twice on a lost ACK.
      if (this.attempts > 0 && this.phase !== 'refused' && !this.observed && !this.sentStart && /^USBVIDEO off depth=(4|8)bit\b/.test(text)) {
        this.sentStart = true;
        this.owned = true;
        this.send('V');
      }
    }
    this.tick(now);
  }
  tick(now) {
    if (this.closed || this.phase === 'refused') return;
    if (!this.known) {
      this.phase = now - this.start >= 12000 ? 'unknown' : 'identify';
      return;
    }
    if (this.tuner.ready !== this.confirmed) this.tuner.enable(this.confirmed);
    this.profiles.tick(now);
    this.tuner.tick(now);
    if (this.epoch !== this.tuner.epoch) {
      this.lastRow = -Infinity;
      this.epoch = this.tuner.epoch;
    }
    if (this.attempts === 0 || (!this.confirmed && this.attempts < 3 && now - this.queried >= 3000)) {
      this.queried = now;
      this.attempts++;
      this.send('T');
    }
    if (now - this.lastRow < 1500) this.phase = 'video';
    else if (this.confirmed || this.observed) this.phase = 'noSignal';
    else if (this.attempts >= 3 && now - this.queried >= 3000) this.phase = 'noVideo';
    else this.phase = 'waiting';
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.profiles.reset();
    this.tuner.enable(false);
    if (this.owned && this.confirmed) this.send('V');
  }
}

// Receiver statistics only. There is no polling or extra write to the board.
// Firmware's USBVIDEO_RATE pictures= counts rows / height. The visible FPS
// counter always uses PictureRates.complete, never the row-equivalent number.
export class VideoLinkStats {
  constructor(now) { this.reset(now); }
  reset(now) {
    this.at=now;this.bytes=0;this.kBps=null;this.rateAt=this.offsetAt=-Infinity;
    this.offset=this.device=null;
  }
  receive(bytes,now) {
    this.bytes+=bytes;
    const delay=now-this.at;
    if(delay<1000) return;
    this.kBps=delay<2500?Math.round(this.bytes/delay):null;
    this.bytes=0;this.at=now;
  }
  report(line,tuner,now) {
    if(/^USBVIDEO_RATE /.test(line)) {
      const m=/\brows=(\d{1,6}) pictures=(\d{1,3}\.\d) kBps=(\d{1,6}) full=(\d{1,6}) stale=(\d{1,6})(?: |$)/.exec(line);
      if(m) {
        this.device={rows:+m[1],equivalents:+m[2],kBps:+m[3],full:+m[4],stale:+m[5]};
        this.rateAt=now;
      }
    } else if(line.startsWith('STATUS ')) {
      const m=/^STATUS channel=([RABEFL][1-8]) freq=(\d{4})\b.*?\boffset_khz=([+-]?\d{1,5})(?: |$)/.exec(line);
      if(m && tuner?.current?.id===m[1] && tuner.current.mhz===+m[2] && !tuner.busy) {
        this.offset=+m[3];this.offsetAt=now;
      }
    }
  }
  read({tuner,rx,rates,drawn,pic,epoch},now) {
    if(!rx?.confirmed || tuner?.busy || tuner?.epoch!==epoch) return null;
    const signal=tuner.reading(now);
    const current=drawn && now-pic.lastAt<400 && now-rates.last<1800;
    const device=now-this.rateAt<2400?this.device:null;
    return {session:this,epoch,frequency:tuner.current?.mhz,channel:tuner.current?.id,
      signal:!rx.profiles?.test && signal?.estimated===false?signal.value:null,
      fps:current?rates.complete:null,kBps:now-this.at<1800?this.kBps:null,
      offset:now-this.offsetAt<4500?this.offset:null,device};
  }
}
