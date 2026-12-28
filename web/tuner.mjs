// Order and centre frequencies from C5VRX main/rf.c. R7 and F8 share a frequency.
export const bands = 'RABEFL';
const frequencies = [
  [5658, 5695, 5732, 5769, 5806, 5843, 5880, 5917],
  [5865, 5845, 5825, 5805, 5785, 5765, 5745, 5725],
  [5733, 5752, 5771, 5790, 5809, 5828, 5847, 5866],
  [5705, 5685, 5665, 5645, 5885, 5905, 5925, 5945],
  [5740, 5760, 5780, 5800, 5820, 5840, 5860, 5880],
  [5362, 5399, 5436, 5473, 5510, 5547, 5584, 5621],
];
export const channels = frequencies.flatMap((row, b) => row.map((mhz, i) => ({
  id: bands[b] + (i+1), band: bands[b], mhz, index: b*8+i,
})));
export const byName = name => channels.find(ch => ch.id === name);
export const caption = ch => ch ? ch.id + ' · ' + ch.mhz + ' MHz' : '';
const next = (ch, key) => key === 'b'
  ? channels[(ch.index+8) % channels.length]
  : channels[ch.index - ch.index%8 + (ch.index+1)%8];

function channelIn(text) {
  const match = text.match(/^(?:STATUS|CONTROL) channel=([RABEFL][1-8]) freq=(\d{4})\b/) ||
    text.match(/^(?:\[CHANNEL\]|\[VIDEO\] locked) ([RABEFL][1-8]) (\d{4}) MHz\b/);
  if (match) {
    const ch = byName(match[1]);
    if (ch.mhz === Number(match[2])) return ch;
  }
}

function candidate(text) {
  const match = text.match(/^SCAN candidate ([RABEFL][1-8]) (\d{4}) MHz video=(\d+) offset_khz=(-?\d+) quality=(\d+)\b/);
  if (!match) return;
  const ch = byName(match[1]), quality = Number(match[5]), offset = Math.abs(Number(match[4]));
  if (ch.mhz !== Number(match[2]) || offset > 3000 || quality > 100) return;
  return {ch, quality, offset};
}

function rank(hits, winner) {
  // Give the receiver's final choice precedence among overlapping channels.
  const possible = [...hits.values()].sort((a,b) =>
    Number(b.ch === winner) - Number(a.ch === winner) || b.quality - a.quality || a.offset - b.offset);
  const distinct = [];
  for (const hit of possible) {
    if (distinct.every(other => Math.abs(other.ch.mhz-hit.ch.mhz) >= 10)) distinct.push(hit);
  }
  return distinct.sort((a,b) => b.quality - a.quality);
}

export class Tuner {
  constructor(send) {
    this.send = send;
    this.ready = false;
    this.current = null;
    this.updated = -Infinity;
    this.target = null;
    this.scan = null;
    this.results = null;
    this.error = '';
    this.level = null;
    this.epoch = 0;
  }

  get busy() { return !!(this.scan || this.target); }

  reading(now) {
    return this.ready && !this.busy && now < this.level?.expires ? this.level : null;
  }

  enable(ready) {
    this.ready = ready;
    if (!ready) {
      this.scan = this.target = this.pending = this.level = null;
      this.error = '';
    }
  }

  select(id, now) {
    const target = byName(id);
    if (!this.ready || this.busy || !target) return false;
    this.error = '';
    if (this.current === target && now-this.updated < 5000) return true;
    this.target = target;
    this.steps = 0;
    this.level = null;
    this.epoch++;
    if (!this.current || now-this.updated >= 5000) {
      this.pending = {expected: null, since: now, queried: true};
      this.send('T');
    } else this.advance(now);
    return true;
  }

  advance(now) {
    if (this.current === this.target) {
      this.target = this.pending = null;
      return;
    }
    if (++this.steps > 12) return this.fail('tuning');
    const key = this.target.band === this.current.band ? 'c' : 'b';
    this.pending = {expected: next(this.current, key), since: now, queried: false};
    this.send(key);
  }

  search(now) {
    if (!this.ready || this.busy) return false;
    this.scan = {since: now, hits: new Map()};
    this.error = '';
    this.level = this.results = null;
    this.epoch++;
    this.send('s');
    return true;
  }

  fail(reason) {
    this.error = reason;
    this.target = this.pending = this.scan = this.level = this.current = null;
  }

  line(text, now) {
    if (this.scan) {
      // Status reports during a sweep refer to transient frequencies.
      const hit = candidate(text);
      if (hit) {
        const last = this.scan.hits.get(hit.ch.id);
        if (!last || last.quality < hit.quality) this.scan.hits.set(hit.ch.id,hit);
        return;
      }
      const end = text.match(/^SCAN result=(found|none_kept) channel=([RABEFL][1-8])(?:\s|$)/);
      if (!end) return;
      this.current = byName(end[2]);
      this.updated = now;
      this.results = {
        found: end[1] === 'found',
        channel: this.current,
        items: end[1] === 'found' ? rank(this.scan.hits,this.current) : [],
      };
      this.scan = null;
      return;
    }

    const channel = channelIn(text);
    if (channel) {
      const changed = channel !== this.current;
      if (changed) {
        if (this.current && !this.target) this.epoch++;
        this.level = null;
      }
      this.current = channel;
      this.updated = now;
      if (this.target && this.pending) {
        if (this.pending.expected && !changed) return;
        if (this.pending.expected && channel !== this.pending.expected) {
          // Another control may have changed the channel. Stop at the observed one.
          this.target = this.pending = null;
          this.error = 'tuning';
          return;
        }
        this.pending = null;
        if (channel === this.target) this.target = null;
      }
      if (this.busy) return;
      const raw = text.match(/\bsignal=(\d{1,3})\b/);
      if (raw && Number(raw[1]) <= 100) this.level = {value: +raw[1], expires: now+4500, estimated: false};
    } else if (!this.busy && this.current && /^(?:FIELD_DIAG t=\d+ |HB t_s=\d+ stage=live )/.test(text)) {
      if (this.reading(now)?.estimated === false) return;
      const freq = text.match(/\bfreq=(\d+)\b/);
      const gain = text.match(/\bgain=(\d{1,3})\b/);
      if (gain && +gain[1] <= 100 && (!freq || +freq[1] === this.current.mhz)) {
        const value = Math.min(100, Math.max(0, Math.round((80-Number(gain[1]))*100/60)));
        this.level = {value, estimated: true, expires: now + (text.startsWith('HB ') ? 5500 : 3000)};
      }
    }
  }

  tick(now) {
    if (!this.ready) return;
    if (this.scan && now-this.scan.since >= 30000) {
      this.fail('scan');
      this.send('T');
      return;
    }
    if (!this.target) return;
    if (!this.pending) return this.advance(now);
    const elapsed = now - this.pending.since;
    if (elapsed >= 5000) return this.fail('tuning');
    if (!this.pending.queried && elapsed >= 2000) {
      // Query a lost acknowledgement. Repeating b or c could skip the target.
      this.pending.queried = true;
      this.send('T');
    }
  }
}

// The example exercises the same console parser and has no USB transport.
export function exampleTuner(start) {
  let position = channels[0], due = start, key = '', measured = -Infinity, last = start;
  const tuner = new Tuner(k => { key = k; due = last + (k === 's' ? 2000 : 70); });
  const status = now => {
    const strength = Math.round(51 + 43 * Math.sin((now-start) * Math.PI/12000));
    tuner.line('STATUS channel='+position.id+' freq='+position.mhz+' signal='+strength, now);
    measured = now;
  };
  tuner.enable(true);
  status(start);
  return {tuner, tick(now) {
    last = now;
    if (key && now >= due) {
      if (key === 's') {
        tuner.line('SCAN candidate R4 5769 MHz video=88 offset_khz=350 quality=81 PAL',now);
        tuner.line('SCAN candidate R7 5880 MHz video=70 offset_khz=-600 quality=46 PAL',now);
        tuner.line('SCAN candidate B3 5771 MHz video=86 offset_khz=-1650 quality=80 PAL',now);
        tuner.line('SCAN candidate F8 5880 MHz video=69 offset_khz=-600 quality=45 PAL',now);
        position = byName('R4');
        tuner.line('SCAN result=found channel=R4',now);
      } else if (key !== 'T') position = next(position,key);
      key = '';
      status(now);
    }
    tuner.tick(now);
    if (!tuner.busy && now-measured >= 500) status(now);
  }};
}
