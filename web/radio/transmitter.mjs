import {Profile} from './profile.mjs';
import {Bench} from './bench.mjs';
import {deadline} from './link.mjs';

export const transmitters = Object.freeze({
  c3: {usbVendorId:0x303a, usbProductId:0x1001, id:'CONTROLS 1', title:'ESP32-C3'},
  esp8266: {usbVendorId:0x1a86, usbProductId:0x7523, id:'ESPFPV 1 ESP8266 TX-BENCH 2', title:'ESP8266'},
});
// What start() opens unless it is told otherwise: the disarmed bench.
const benchSession = Object.freeze({command:'BENCH65', ready:'BENCH65 READY 2', open:now => new Bench(now)});
const encoder = new TextEncoder();
const delay = ms => new Promise(resolve => setTimeout(resolve,ms));

// A port can be inspected without starting a radio session. Only start()
// proceeds past the verified identity, stored profile and preflight screen.
export class Transmitter {
  constructor(notify) {
    this.notify = notify;
    this.session = null;
  }
  get bench() { return this.session?.bench; }
  get active() { return Boolean(this.session?.asked && !this.session?.closing); }
  async open(serial, kind) {
    const board = transmitters[kind];
    if (this.session || !board) return;
    const {usbVendorId, usbProductId} = board;
    const s = this.session = {kind, board, phase:'select'};
    this.notify('select');
    try {
      s.port = await serial.requestPort({filters:[{usbVendorId,usbProductId}]});
      if (s !== this.session || s.closing) return;
      const info = s.port.getInfo();
      if (info.usbVendorId !== usbVendorId || info.usbProductId !== usbProductId) throw Error('wrong');
      this.notify('identify');
      await s.port.open({baudRate:115200, bufferSize:8192, flowControl:'none'});
      if (this.session !== s || s.closing) {
        await s.port.close();
        return;
      }
      s.open = true;
      s.writer = s.port.writable.getWriter();
      s.reader = s.port.readable.getReader();
      s.send = line => deadline(s.writer.write(encoder.encode(line)),s.asked ? 180 : 700);
      s.phase = kind === 'c3' ? 'probe' : 'identify';
      this.timeout(s, 'wrong');
      // T is the read-only C5 status request. A C3-style refusal is
      // required before sending any multi-letter command to Espressif USB.
      const initial = kind === 'c3' ? '\nT\n' : '\nID?\n';
      await s.send(initial);
      if (s.closing || s !== this.session) return;
      s.retry = setTimeout(() => {
        if (this.session === s && !s.closing && (s.phase === 'probe' || (s.phase === 'identify' && kind === 'esp8266')))
          s.send(initial).catch(() => this.fail(s,'removed'));
      },900);
      const decoder = new TextDecoder();
      let line = '', invalid = false;
      while (this.session === s && !s.closing) {
        const {value,done} = await s.reader.read();
        if (done) break;
        for (const ch of decoder.decode(value,{stream:true})) {
          if (s.closing || this.session !== s) return;
          if (ch === '\r') continue;
          if (ch === '\n') {
            if (invalid && s.asked) return this.close('invalid');
            if (!invalid && line) await this.handle(s,line);
            line = '';
            invalid = false;
          } else if (line.length < 192 && ch >= ' ' && ch <= '~') line += ch;
          else invalid = true;
        }
      }
      if (this.session === s && !s.closing) await this.close('removed');
    } catch (error) {
      await this.fail(s,error.name === 'NotFoundError' ? 'idle' : error.message === 'wrong' ? 'wrong'
        : error.message === 'timeout' ? 'timeout' : s.open ? 'removed' : 'busy');
    }
  }
  fail(s,reason) {
    if (this.session === s && !s.closing) return this.close(reason);
  }
  timeout(s,reason,ms=3200) {
    clearTimeout(s.limit);
    s.limit=setTimeout(() => this.fail(s,reason),ms);
  }
  async handle(s,line) {
    switch (s.phase) {
      case 'probe':
        if (line !== 'ERR command') return;
        clearTimeout(s.retry);
        s.phase = 'identify';
        return s.send('CONTROLS?\n');
      case 'identify':
        if (line !== s.board.id) {
          if (line === 'ERR command') return this.close('wrong');
          return;
        }
        clearTimeout(s.retry);
        s.phase = 'profile';
        this.timeout(s,'timeout');
        s.profile = new Profile(s.send, state => {
          clearTimeout(s.limit);
          if (state === 'saving') this.timeout(s,'timeout');
          this.notify(state);
        }, saved => {
          clearTimeout(s.limit);
          s.phase = 'ready';
          s.saved = saved;
          this.notify('ready');
        }, reason => this.fail(s,reason));
        return s.profile.check();
      case 'profile':
        return s.profile.line(line);
      case 'start':
        if (line === 'ERR command' && s.plan !== benchSession) return this.older(s);
        if (line !== s.plan.ready) return this.close(line === 'ERR bench' ? 'refused' : 'wrong');
        clearTimeout(s.limit);
        s.phase='search';
        s.bench=s.plan.open(performance.now());
        this.notify('search');
        s.clock=setInterval(() => this.tick(s),10);
        this.tick(s);
        break;
      case 'search':
      case 'live':
        s.bench.line(line,performance.now());
        if (s.bench.reason) return this.close(s.bench.reason);
        if (s.bench.moving && s.phase === 'search') {
          s.phase='live';
          this.notify('live');
        }
        break;
      case 'ready':
        if (line !== 'ELRSUID SET') return this.close('wrong');
        break;
    }
  }
  // An older program does not know the command of this session. Nothing was transmitted, so another one can start.
  older(s) {
    clearTimeout(s.limit);
    s.asked=false;
    s.older=true;
    s.phase='ready';
    s.release?.();
    this.notify('ready');
  }
  save(phrase) {
    const s=this.session;
    return Boolean(s && !s.closing && s.phase === 'profile' && s.profile.save(phrase));
  }
  start(confirmed,locks,plan=benchSession) {
    const s=this.session;
    if (!s || s.closing || s.phase !== 'ready' || confirmed !== true) return;
    s.phase='lock';
    s.plan=plan;
    const begin = lock => {
      if (this.session !== s || s.closing) return;
      if (!lock) return this.close('busy');
      s.asked=true;
      s.phase='start';
      this.notify('start');
      this.timeout(s,'timeout');
      const done=new Promise(resolve => { s.release=resolve; });
      s.send('\n'+plan.command+'\n').catch(() => this.fail(s,'removed'));
      return done;
    };
    if (locks) locks.request('esp-fpv-bench-v2',{ifAvailable:true},begin).catch(() => this.fail(s,'busy'));
    else begin(true);
  }
  tick(s) {
    if (this.session !== s || s.closing) return;
    try {
      const line=s.bench.step(performance.now());
      if (s.bench.reason) this.close(s.bench.reason);
      else if (line) s.send(line).catch(() => this.fail(s,'removed'));
    } catch { this.close('invalid'); }
  }
  async close(reason='idle') {
    const s=this.session;
    if (!s || s.closing) return;
    s.closing=true;
    clearTimeout(s.retry);
    clearTimeout(s.limit);
    clearInterval(s.clock);
    s.profile?.close();
    s.bench?.stop(reason);
    // Written before the page is painted, which takes time and can fail.
    const farewell=s.asked && s.send((s.bench?.lastLine?.() ?? '')+'STOP\n').catch(() => {});
    this.notify('closing');
    await farewell;
    try { await deadline(s.reader?.cancel(),400); } catch {}
    try { s.reader?.releaseLock(); } catch {}
    try { s.writer?.releaseLock(); } catch {}
    if (s.open) {
      try { await deadline(s.port.close(),800); } catch {}
    }
    // Cover the previous board's USB timeout and the C3 neutral tail.
    if (s.asked) await delay(550);
    s.release?.();
    if (this.session === s) {
      this.session=null;
      this.notify(reason);
    }
  }
}
