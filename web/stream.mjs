// Decoder for the C5VRX groundstation USB row format. See README.md for the wire reference.
import {Tuner, caption} from './tuner.mjs';
import {CELLS, ChromaPlane, fieldsOf, hasColor} from './color.mjs';
import {SignalMode} from './signal-mode.mjs';
import {readSignal, signalLength} from './signal-packet.mjs';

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
const MAX_ROW = 10 + 1024 + 2, MAX_SIGNAL = 16 + 2720 + 2;
const LOWER_HALF = 8; // the row of an interlaced picture lies half a row lower

// Keep at most one partial packet between reads. A damaged length can never reserve
// memory, and a failed CRC cannot hide a complete packet nested in the damaged one.
export class Stream {
  // onSignal takes whole lines of the received signal (signal-packet.mjs). Without it they are looked for as damaged rows.
  constructor(onRow, onText = () => {}, onColor = null, onSignal = null) {
    this.row = onRow;
    this.color = onColor;
    this.signal = onSignal;
    this.line = onText;
    this.storage = new Uint8Array(8192 + (onSignal ? MAX_SIGNAL : MAX_ROW));
    this.good = this.colorRows = this.signalLines = this.bad = this.invalid = 0;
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
            const lower = !!(b[at + 2] & LOWER_HALF), flags = b[at + 2] & ~LOWER_HALF, seq = b[at + 3], y = word(b, at + 4);
            const width = word(b, at + 6), height = word(b, at + 8);
            const four = !!(flags & 1);
            // Optional C5 chroma comes after a luma row and describes the whole
            // row. Never count chroma as a picture or a tuning lock.
            const chroma = (flags === 5 || flags === 7) && hasColor(width,height,flags === 7);
            if ((!chroma && flags > 3) || !width || width > 1024 || !height || height > 625 ||
                y >= height || (four && width % 2)) {
              this.invalid++;
            } else {
              const check = at + 10 + (chroma ? CELLS : four ? width / 2 : width);
              if (check + 2 > this.length) break;
              if (crc16(b, at + 2, check) === word(b, check)) {
                // After a damaged row, a valid packet restores the console boundary too.
                if (this.discardLine) {
                  this.text = '';
                  this.discardLine = false;
                }
                const row = {seq, width, height, y, four, lower, pal: !!(flags & 2), pixels: b.subarray(at + 10, check)};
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
          } else if (this.signal && b[at + 1] === 0x57) {
            if (at + 16 > this.length) break;
            const length = signalLength(b, at);
            if (at + length + 2 > this.length) break;
            if (length && crc16(b, at + 2, at + length) === word(b, at + length)) {
              if (this.discardLine) {
                this.text = '';
                this.discardLine = false;
              }
              this.signalLines++;
              this.signal(readSignal(b, at), b.subarray(at,at+length));
              at += length + 2;
              continue;
            }
            if (length) this.bad++; else this.invalid++;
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
  put({seq, width, height, y, four, lower, pal, pixels}, receivedAt) {
    if (width !== this.width || height !== this.height || pal !== this.pal || this.four !== four) {
      Object.assign(this, {width, height, pal, four, seq: -1});
      this.rgba = new Uint8ClampedArray(width * height * 4);
      this.words = new Uint32Array(this.rgba.buffer);
      this.words.fill(gray8[0]);
      this.seen = new Uint8Array(height);
      this.rowLower = new Uint8Array(height);
      this.interlaced = false;
      this.awaitLower = 0;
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
    const half = lower ? 1 : 0;
    if (half) this.interlaced = true;
    this.rowLower[y] = half;
    this.awaitColor = y;
    this.awaitLower = half;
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

  putColor({seq, width, height, y, lower, pal, pixels}, now) {
    if (width!==this.width || height!==this.height || pal!==this.pal ||
        !hasColor(width,height,pal) || seq!==this.seq || y!==this.awaitColor ||
        (lower ? 1 : 0)!==(this.awaitLower ?? 0) ||
        y<0 || y>=height || pixels.length!==CELLS || !Number.isFinite(now)) return false;
    this.awaitColor = -1;
    this.chroma ??= new ChromaPlane(width,height,this.arrival,fieldsOf(width,height,pal));
    this.chroma.put(y,pixels,now,this.rgba);
    return true;
  }
}

// Receivers up to usbvideo21 leave lines out in the two smaller sizes.
const sizes = {
  fast:['160x288/240','160x144/120'],
  normal:['240x288/240','240x216/180'],
  sharp:['320x288/240'],
};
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
    if (row && !sizes[row[2]].includes(row[1])) return;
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
  constructor(rx, store, mobile=false) {
    this.rx = rx;
    this.mobile = mobile;
    this.pressure = null;
    this.reduced = false;
    this.key = 'esp-fpv.video.size';
    this.store = store;
    this.initial = 'default';
    try {
      const saved = store?.getItem(this.key);
      if (steps.includes(saved)) this.initial = saved;
    } catch {} // Storage can be read-only or unavailable in private windows.
  }
  choose(goal, now) {
    if (!this.rx.chooseProfile(goal,now)) return false;
    this.initial = null;
    this.remember = goal;
    this.pressure = null;
    this.reduced = false;
    return true;
  }
  sync(now, recording, text='') {
    const rx = this.rx, p = rx.profiles;
    if (rx.closed || rx.phase === 'refused' || p.failed || p.test || recording) {
      this.initial = this.remember = this.pressure = null;
      return;
    }
    if (rx.lines?.busy || !p.supported || !rx.confirmed || p.pending || rx.tuner.busy || rx.tuner.trial) {
      this.pressure = null;
      return;
    }
    if (this.remember) {
      // Only save a choice the board actually reached. Multi-step commands
      // announce intermediate sizes too.
      if ((p.auto ? 'auto' : p.mode) === this.remember) {
        try { this.store?.setItem(this.key,this.remember); } catch {}
      }
      this.remember = null;
    }
    if (this.initial) {
      const goal = this.initial !== 'default' ? this.initial :
        p.version < 23 ? 'fast' : this.mobile ? 'auto' : 'sharp';
      this.initial = null;
      // Earlier revisions can stay on their current monochrome format.
      if (p.version >= 14) rx.chooseProfile(goal,now);
      return;
    }

    // 'full' counts rows rejected by USB in the past second, not a running
    // total. Never count render ticks, stale reports, or radio losses here.
    if (p.version < 23 || p.auto || p.mode==='fast' || rx.phase!=='video') {
      this.pressure = null;
      return;
    }
    if (!text.startsWith('USBVIDEO_RATE ')) return;
    const rate=text.match(/^USBVIDEO_RATE mode=(sharp|normal) auto=0 test=0 rows=\d+\b.*\bfull=(\d+)(?: |$)/);
    const run=this.pressure;
    if (!rate || rate[1]!==p.mode || !(Number(rate[2])>0)) {
      this.pressure = null;
    } else if (!run || run.mode!==p.mode || now-run.last>1700 || now<run.last) {
      this.pressure = {mode:p.mode, since:now, last:now, reports:1};
    } else if (now-run.last>=500) {
      run.last=now;
      if (++run.reports>=3 && now-run.since>=2000) {
        this.pressure = null;
        // A temporary downshift never replaces the preference on disk.
        if (rx.chooseProfile(p.mode==='sharp'?'normal':'fast',now)) this.reduced = true;
      }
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
    this.complete = pic.signal ? null : (pic.frames - this.frames) * hz;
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
    this.lines = new SignalMode(this);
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
    return !this.closed && !this.lines.busy && this.confirmed && !this.tuner.busy && !this.tuner.trial &&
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
      if (this.profiles.version!=null && this.profiles.version!==version) this.lines.reset();
      this.profiles.identify(version,now);
    }
    this.tuner.line(text,now);
    if (text.startsWith('USBVIDEO')) {
      this.lines.observe(text,now);
      this.profiles.observe(text,now);
    }
    if (/^USBVIDEO on\b/.test(text)) {
      this.confirmed = true;
    } else if (/^USBVIDEO refused\b/.test(text)) {
      this.profiles.reset();
      this.lines.reset();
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
    this.lines.tick(now);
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
    this.lines.close();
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
    this.temperatureAt=-Infinity;
  }
  receive(bytes,now) {
    this.bytes+=bytes;
    const delay=now-this.at;
    if(delay<1000) return;
    this.kBps=delay<2500?Math.round(this.bytes/delay):null;
    this.bytes=0;this.at=now;
  }
  report(line,tuner,now) {
    if (line.startsWith('TEMP ')) {
      const match=/^TEMP c=(-?\d{1,3})$/.exec(line);
      if (match && +match[1]>=-40 && +match[1]<=125) {
        this.temperature=+match[1];
        this.temperatureAt=now;
      }
    } else if(/^USBVIDEO_RATE /.test(line)) {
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
      temperature:now-this.temperatureAt<12000?this.temperature:null,
      width:current?pic.width:null,height:current?pic.height:null,
      fps:current?rates.complete:null,kBps:now-this.at<1800?this.kBps:null,
      offset:now-this.offsetAt<4500?this.offset:null,device};
  }
}
