// Decoder for the C5VRX groundstation USB row format. See README.md for the wire reference.
import {Tuner, caption} from './tuner.mjs';

const table = Uint16Array.from({length: 256}, (_, n) => {
  let r = n << 8;
  for (let i = 0; i < 8; i++) r = (r << 1) ^ ((r & 0x8000) ? 0x1021 : 0);
  return r;
});

export function crc16(data, start = 0, end = data.length) {
  let result = 0xffff;
  for (let i = start; i < end; i++) result = ((result << 8) & 0xffff) ^ table[(result >> 8) ^ data[i]];
  return result;
}

const word = (bytes, at) => bytes[at] | bytes[at + 1] << 8;
const MAX_PACKET = 10 + 1024 + 2;

// Keep at most one partial packet between reads. A damaged length can never reserve
// memory, and a failed CRC cannot hide a complete packet nested in the damaged one.
export class Stream {
  constructor(onRow, onText = () => {}) {
    this.row = onRow;
    this.line = onText;
    this.storage = new Uint8Array(8192 + MAX_PACKET);
    this.good = this.bad = this.invalid = 0;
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
            if (flags > 3 || !width || width > 1024 || !height || height > 625 ||
                y >= height || (four && width % 2)) {
              this.invalid++;
            } else {
              const check = at + 10 + (four ? width / 2 : width);
              if (check + 2 > this.length) break;
              if (crc16(b, at + 2, check) === word(b, check)) {
                // After a damaged row, a valid packet restores the console boundary too.
                if (this.discardLine) {
                  this.text = '';
                  this.discardLine = false;
                }
                this.good++;
                this.row({seq, width, height, y, four, pal: !!(flags & 2), pixels: b.subarray(at + 10, check)});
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

// A frame is sent one row at a time, in arbitrary order. Keep the last pixels
// visible as a new frame arrives, but count only unique rows of the same frame.
export class Picture {
  constructor() {
    this.frames = 0;
    this.rows = 0;
    this.changed = false;
    this.width = 0;
  }
  put({seq, width, height, y, four, pal, pixels}) {
    if (width !== this.width || height !== this.height || pal !== this.pal || this.four !== four) {
      Object.assign(this, {width, height, pal, four, seq: -1});
      this.rgba = new Uint8ClampedArray(width * height * 4);
      for (let i = 3; i < this.rgba.length; i += 4) this.rgba[i] = 255;
      this.seen = new Uint8Array(height);
    }
    if (this.seq !== seq) {
      this.seen.fill(0);
      this.seq = seq;
      this.rows = 0;
    }
    if (!this.seen[y]) {
      this.seen[y] = 1;
      if (++this.rows === height) this.frames++;
    }
    let j = y * width * 4;
    for (let x = 0; x < width; x++, j += 4) {
      const v = four ? ((pixels[x >> 1] >> (x & 1 ? 0 : 4)) & 15) * 17 : pixels[x];
      this.rgba[j] = this.rgba[j+1] = this.rgba[j+2] = v;
    }
    this.changed = true;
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
    this.tuner = new Tuner(send);
    this.epoch = 0;
    this.owned = false;
    this.confirmed = false;
    this.known = false;
    this.observed = false;
    this.sentStart = false;
    this.closed = false;
  }
  get channel() { return caption(this.tuner.current); }
  row(now) {
    if (this.closed || this.tuner.busy) return;
    this.epoch = this.tuner.epoch;
    this.tuner.enable(true);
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
    this.tuner.line(text,now);
    if (/^USBVIDEO on\b/.test(text)) {
      this.confirmed = true;
    } else if (/^USBVIDEO refused\b/.test(text)) {
      this.tuner.enable(false);
      this.phase = 'refused';
      this.confirmed = false;
      return;
    } else if (/^USBVIDEO off\b/.test(text)) {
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
    this.tuner.enable(false);
    if (this.owned && this.confirmed) this.send('V');
  }
}
