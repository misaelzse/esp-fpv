// One B2 session. RX-only observations from the C6 never enter this state.
// A command is generated only after a verified BENCH65 READY 2 response.
export const neutral = Object.freeze({roll:1500, pitch:1500, yaw:1500, throttle:1000, horizon:false, air:false});
const searchMs = 60000;
export const commandMs = 40;

export const modeNumber = value => value.air ? 2 : Number(value.horizon);
export function modeMatches(number, reported) {
  const name=reported.replace(/[!*?]$/,'');
  return number===0 ? name==='ANGL' : number===1 ? name==='HOR' :
    number===2 && (name==='AIR' || name==='ACRO');
}

export function controlLine(sequence, value) {
  const {roll, pitch, yaw, throttle, horizon} = value;
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 99999 ||
      ![roll,pitch,yaw].every(v => Number.isInteger(v) && v >= 1300 && v <= 1700) ||
      !Number.isInteger(throttle) || throttle < 1000 || throttle > 1193 ||
      typeof horizon !== 'boolean' || value.air || value.arm ||
      (sequence === 1 && (roll !== 1500 || pitch !== 1500 || yaw !== 1500 || throttle !== 1000 || horizon)))
    throw Error('frame');
  // ARM is always low on both transmitters in the browser.
  return ['B2', String(sequence).padStart(5,'0'), roll, pitch, yaw, throttle, Number(horizon), 0].join(' ')+'\n';
}

const ack = /^BA2 ([1-9]\d{0,4}) ([01]) 0 0 (ready|settle|link|center|mode|power|disarm|slow|limit) 0$/;
const numbers = /^(B[LRBVIS])((?: -?\d{1,10})+)$/;
const inRange = (v, lo, hi) => v >= lo && v <= hi;

// Betaflight src/main/fc/runtime_config.h, 30-bit armingDisableFlags_e.
// Unknown firmware layouts stay numeric. A status never authorizes an action.
const disableLabels = [
  ['Sin giroscopio','No gyro'],['Failsafe','Failsafe'],['Sin señal del receptor','Receiver lost'],
  ['Falta desarmar','Disarm required'],['Interruptor de failsafe','Failsafe switch'],
  ['Protección de despegue','Runaway protection'],['Impacto','Crash detected'],['Gas alto','Throttle high'],
  ['Inclinación','Tilted'],['Arranque en curso','Starting'],['Falta prearmado','Prearm required'],
  ['Carga de CPU','CPU load'],['Calibrando','Calibrating'],['CLI abierta','CLI open'],
  ['Menú OSD','OSD menu'],['BST','BST'],['Bloqueo MSP','MSP lock'],['PARALYZE','PARALYZE'],
  ['GPS','GPS'],['Rescate','Rescue'],['Telemetría DShot','DShot telemetry'],
  ['Reinicio pendiente','Reboot required'],['DShot bitbang','DShot bitbang'],
  ['Calibración del acelerómetro','Accelerometer calibration'],['Protocolo de motores','Motor protocol'],
  ['Modo tortuga','Turtle mode'],['Altura fija','Altitude hold'],['Posición fija','Position hold'],
  ['Piloto automático','Autopilot'],['Interruptor ARM activo','ARM switch active'],
];
export function flightStatus({mode,disable},tr) {
  if (!mode) return '—';
  if (mode.endsWith('*')) return tr('Desarmado · Listo','Disarmed · Ready');
  if (mode.endsWith('?')) return tr('Esperando GPS','Waiting for GPS');
  if (!mode.endsWith('!')) return tr('Armado','Armed');
  const blocked=tr('Bloqueado','Blocked');
  if (!disable?.mask) return blocked;
  const {count,mask}=disable;
  const reason = count===disableLabels.length && mask<2**count ?
    disableLabels.filter((label,i)=>mask & 2**i).map(pair=>tr(...pair)).join(' · ') :
    'MSP 0x'+mask.toString(16).toUpperCase();
  return blocked+' · '+reason;
}

export class Bench {
  constructor(now) {
    this.began = this.lastStep = now;
    this.linkAt = this.replyAt = this.batteryAt = this.modeAt = this.sentAt = -Infinity;
    this.attitudeAt = this.askedAt = -Infinity;
    this.temperatureAt = -Infinity;
    this.disableAt = this.cellsAt = this.percentAt = -Infinity;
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
    else if (!this.moving && now - this.began >= searchMs) this.stop('notFound');
    else if (this.moving && (now - this.replyAt >= 350 || now - this.linkAt >= 1660 || !this.quality))
      this.stop('lost');
    return !this.reason;
  }
  step(now) {
    if (!this.check(now)) return;
    this.lastStep = now;
    if (this.sequence === 99999) this.stop('ended');
    if (this.reason || this.waiting || now - this.sentAt < commandMs) return;
    this.sentAt = now;
    this.waiting = true;
    if (this.moving && this.requested !== modeNumber(this.demand)) {
      this.requested = modeNumber(this.demand);
      this.askedAt = now;
    }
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
      if (!this.mode.endsWith('!')) this.disableAt=-Infinity;
      this.modeAt = now;
      return;
    }
    if (s.startsWith('BT ')) {
      // Optional flight-controller diagnostics never acknowledge a command,
      // establish a link, or extend the life of a status or mode report.
      const data=/^BT (\d{1,3}) (\d{1,3})$/.exec(s);
      if (data && inRange(+data[1],1,150) && inRange(+data[2],0,100)) {
        this.temperature=+data[1];
        this.load=+data[2];
        this.temperatureAt=now;
      }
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
        this.rssi1 = v[1] ? -v[1] : null;
        this.rssi2 = v[2] ? -v[2] : null;
        this.snr = v[4];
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
        const msp = match[1] === 'BV';
        if (msp ? !inRange(v[0],0,255) || !inRange(v[2],-32768,32767) || !inRange(v[3],0,65535) :
            !inRange(v[1],0,65535) || !inRange(v[2],0,16777215) || !inRange(v[3],0,255))
          return this.stop('invalid');
        this.volts = volts;
        this.amps = msp ? v[2]/100 : v[1]/10;
        this.mah = msp ? v[3] : v[2];
        if (msp) {
          this.cells = v[0];
          this.cellsAt = now;
          if (!this.cells) this.percentAt=-Infinity;
        } else {
          this.percent = v[3]<=100 ? v[3] : null;
          this.percentAt = now;
        }
        this.batteryAt = now;
        break;
      }
      case 'BS':
        if (v.length !== 2 || !inRange(v[0],0,32) || !inRange(v[1],0,4294967295)) return this.stop('invalid');
        this.disable = {count:v[0],mask:v[1]};
        this.disableAt = now;
        break;
      case 'BI':
        if (v.length !== 3 || v.some(n => !inRange(n,-32768,32767))) return this.stop('invalid');
        // bench_listen.h transmits roll, pitch, yaw in 1/10000 radian.
        this.attitude = v.map(n => n * 180 / (Math.PI * 10000));
        this.attitudeAt = now;
        break;
    }
  }
  view(now) {
    const mode = !this.reason && now - this.modeAt < 1600 ? this.mode : '';
    const link = !this.reason && now - this.linkAt < 1660;
    const thermal = !this.reason && now-this.temperatureAt<20000;
    const power = !this.reason && now - this.batteryAt < 2400;
    const expected=modeNumber(this.demand);
    const sent=this.requested===expected;
    // Neither the local switch nor the board's USB acknowledgement is an
    // answer from the aircraft. Require fresh telemetry after sending.
    const confirmation = !this.moving ? '' :
      sent && this.modeAt >= this.askedAt && modeMatches(expected,mode) ? 'confirmed' :
      !sent || now - this.askedAt < 1600 ? 'requested' : 'unconfirmed';
    return {
      confirmation,
      searchSeconds: Math.max(0,Math.ceil((searchMs-(now-this.began))/1000)),
      attitude: !this.reason && this.moving && now-this.attitudeAt < 800 ? this.attitude : null,
      temperature: thermal ? this.temperature : null,
      load: thermal ? this.load : null,
      quality: link ? this.quality : null,
      rssi1: link ? this.rssi1 : null,
      rssi2: link ? this.rssi2 : null,
      snr: link ? this.snr : null,
      mode,
      disable: mode.endsWith('!') && now-this.disableAt < 1600 ? this.disable : null,
      volts: power ? this.volts : null,
      amps: power ? this.amps : null,
      watts: power ? this.amps*this.volts : null,
      mah: power ? this.mah : null,
      percent: power && now-this.percentAt < 2400 ? this.percent : null,
      cells: power && now-this.cellsAt < 2400 ? this.cells : null,
      ready: this.moving && !this.reason,
      frames: this.frames, sequence: this.sequence,
    };
  }
}
