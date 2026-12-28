// One B2 session. RX-only observations from the C6 never enter this state.
// A command is generated only after a verified BENCH65 READY 2 response.
export const neutral = Object.freeze({roll:1500, pitch:1500, yaw:1500, throttle:1000, horizon:false});

export function controlLine(sequence, value) {
  const {roll, pitch, yaw, throttle, horizon} = value;
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 99999 ||
      ![roll,pitch,yaw].every(v => Number.isInteger(v) && v >= 1300 && v <= 1700) ||
      !Number.isInteger(throttle) || throttle < 1000 || throttle > 1193 ||
      typeof horizon !== 'boolean' || value.arm ||
      (sequence === 1 && (roll !== 1500 || pitch !== 1500 || yaw !== 1500 || throttle !== 1000 || horizon)))
    throw Error('frame');
  // ARM is always low on both transmitters in the browser.
  return ['B2', String(sequence).padStart(5,'0'), roll, pitch, yaw, throttle, Number(horizon), 0].join(' ')+'\n';
}

const ack = /^BA2 ([1-9]\d{0,4}) ([01]) 0 0 (ready|settle|link|center|mode|power|disarm|slow|limit) 0$/;
const numbers = /^(B[LRBVIS])((?: -?\d{1,10})+)$/;
const inRange = (v, lo, hi) => v >= lo && v <= hi;

export class Bench {
  constructor(now) {
    this.began = this.lastStep = now;
    this.linkAt = this.replyAt = this.batteryAt = this.modeAt = this.sentAt = -Infinity;
    this.sequence = this.frames = this.links = 0;
    this.waiting = this.confirmed = this.moving = false;
    this.demand = {...neutral};
    this.reason = null;
  }
  stop(reason) {
    this.reason ??= reason;
    this.demand = {...neutral};
    this.moving = false;
  }
  // Timers are independent of redraws and of changes to the input values.
  check(now) {
    if (this.reason) return false;
    if (now < this.lastStep || now - this.lastStep >= 180) this.stop('paused');
    else if (this.waiting && now - this.sentAt >= 180) this.stop('timeout');
    else if (now - this.began >= 600000) this.stop('ended');
    else if (!this.moving && now - this.began >= 20000) this.stop('notFound');
    else if (this.moving && (now - this.replyAt >= 350 || now - this.linkAt >= 1660 || !this.quality))
      this.stop('lost');
    return !this.reason;
  }
  step(now) {
    if (!this.check(now)) return;
    this.lastStep = now;
    if (this.sequence === 99999) this.stop('ended');
    if (this.reason || this.waiting || now - this.sentAt < 40) return;
    this.sentAt = now;
    this.waiting = true;
    return controlLine(++this.sequence, this.moving ? this.demand : neutral);
  }
  line(s, now) {
    if (!this.check(now)) return;
    if (s.startsWith('BEND') || s.startsWith('ERR ') || s === 'STOPPED') return this.stop('stopped');
    if (s.startsWith('BA2')) {
      const match = ack.exec(s);
      if (!match || !this.waiting || +match[1] !== this.sequence) return this.stop('invalid');
      this.waiting = false;
      this.confirmed = match[2] === '1';
      if (this.moving && !this.confirmed) return this.stop('lost');
      if (this.confirmed && this.links >= 2 && now - this.linkAt < 1660 &&
          now - this.replyAt < 350 && this.quality > 0) this.moving = true;
      return;
    }
    if (s.startsWith('BF ')) {
      if (!/^BF (ANGL|HOR|ACRO|AIR|RTH|PASS|POSH|ALTH|CHIR)[!?*]$/.test(s)) return this.stop('unsafe');
      this.mode = s.slice(3);
      this.modeAt = now;
      return;
    }
    const match = numbers.exec(s);
    if (!match) {
      // Only the periodic diagnostic counters are optional.
      if (!/^(BD|BM)( -?\d{1,10})+$/.test(s)) this.stop('invalid');
      return;
    }
    const v = match[2].trim().split(' ').map(Number);
    switch (match[1]) {
      case 'BL':
        if (v.length !== 6 || v[0] <= this.frames || !inRange(v[1],0,127) ||
            !inRange(v[2],0,127) || !v[1] && !v[2] || !inRange(v[3],0,100) ||
            !inRange(v[4],-128,127)) return this.stop('invalid');
        if (v[5] !== 1) return this.stop('mismatch');
        if (now - this.linkAt >= 1660) this.links = 0;
        this.links++;
        this.quality = v[3];
        this.linkAt = this.replyAt = now;
        this.frames = v[0];
        if (this.moving && !this.quality) this.stop('lost');
        break;
      case 'BR':
        if (v.length !== 1 || v[0] <= this.frames) return this.stop('invalid');
        this.frames = v[0];
        this.replyAt = now;
        break;
      case 'BB':
      case 'BV': {
        const volts = match[1] === 'BB' ? v[0]/10 : v[1]/100;
        if (v.length !== 4 || !inRange(volts,0,6553.5)) return this.stop('invalid');
        this.volts = volts;
        this.batteryAt = now;
        break;
      }
      case 'BS':
        if (v.length !== 2 || !inRange(v[0],0,32) || !inRange(v[1],0,4294967295)) return this.stop('invalid');
        break;
      case 'BI':
        if (v.length !== 3 || v.some(n => !inRange(n,-32768,32767))) return this.stop('invalid');
        break;
    }
  }
  view(now) {
    return {
      quality: !this.reason && now - this.linkAt < 1660 ? this.quality : null,
      mode: !this.reason && now - this.modeAt < 1600 ? this.mode : '',
      volts: !this.reason && now - this.batteryAt < 2400 ? this.volts : null,
      ready: this.moving && !this.reason,
      frames: this.frames, sequence: this.sequence,
    };
  }
}
