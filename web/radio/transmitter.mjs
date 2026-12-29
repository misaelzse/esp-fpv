import {Profile} from './profile.mjs';
import {Bench,commandMs} from './bench.mjs';
import {deadline} from './link.mjs';
import {PortReader} from '../port-reader.mjs';
import {serialTransport,discover} from '../usb.mjs';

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
  // A display or log failure must not interfere with the USB watchdog or stop.
  observe(method,...data) {
    try { this.observer?.[method]?.(...data); } catch { this.observer=null; }
  }
  get bench() { return this.session?.bench; }
  get active() { return Boolean(this.session?.asked && !this.session?.closing); }
  async open(serial, kind, {manual=false,previous=null,probeModes=false}={}) {
    const board = transmitters[kind];
    if (this.session || !board) return;
    const transport = serial.requestPort ? serialTransport(serial,kind) : serial;
    if (previous) {
      // An interrupted session may prepare the very same granted C3. No
      // scanning other handles, picker, fallback, or command to start it.
      if (kind!=='c3' || !serial.getPorts) return;
      const list=transport.list;
      transport.list=async()=> (await list()).filter(candidate=>candidate===previous);
      transport.choose=()=>{throw new DOMException('Not available','NotFoundError');};
    }
    const s = this.session = {kind, board, modes:2, phase:'select', cancel:new AbortController()};
    this.notify('select');
    try {
      const {port}=await discover(transport,kind,{
        manual,expected:board.id,signal:s.cancel.signal,
        onProbe:()=>this.notify('identify'),
      });
      if (this.session!==s || s.closing) {
        await port.close();
        return;
      }
      s.port=port;
      s.open = true;
      s.writer = s.port.writable.getWriter();
      s.reader = new PortReader(s.port);
      s.send = line => deadline(s.writer.write(encoder.encode(line)),s.asked ? 180 : 700);
      s.phase = 'profile';
      this.timeout(s,'timeout');
      s.profile = new Profile(s.send, state => {
        clearTimeout(s.limit);
        if (state === 'saving') this.timeout(s,'timeout');
        this.notify(state);
      }, async saved => {
        clearTimeout(s.limit);
        s.saved = saved;
        // Only DRIVE65 on the verified C3 has an extension. An unsupported
        // query on the original firmware returns one exact error line.
        if (kind==='c3' && probeModes) {
          s.phase='modes';
          await s.send('MODES?\n');
          if(this.session===s && !s.closing && s.phase==='modes') {
            // Some older programs silently ignore an unknown command.
            // After this deadline a late capability reply cannot enable Air.
            s.limit=setTimeout(()=>{
              if(this.session===s && !s.closing && s.phase==='modes') this.ready(s);
            },650);
          }
          return;
        }
        this.ready(s);
      }, reason => this.fail(s,reason));
      await s.profile.check();
      const decoder = new TextDecoder();
      let line = '', invalid = false, cut = false, cuts = 0;
      while (this.session === s && !s.closing) {
        const {value,done} = await s.reader.read();
        if (done) break;
        if (cuts !== s.reader.cuts) {
          cuts = s.reader.cuts;
          cut = true;
        }
        for (const ch of decoder.decode(value,{stream:true})) {
          if (s.closing || this.session !== s) return;
          if (ch === '\r') continue;
          if (ch === '\n') {
            if (invalid && !cut && s.asked) return this.close('invalid');
            if (!invalid && !cut && line) await this.handle(s,line);
            cut = false;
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
  ready(s) {
    clearTimeout(s.limit);
    s.phase='ready';
    this.notify('ready');
  }
  async handle(s,line) {
    switch (s.phase) {
      case 'modes':
        if (line==='MODES 3') s.modes=3;
        else if (line!=='ERR command' && line!=='MODES 2') return this.close('wrong');
        return this.ready(s);
      case 'profile':
        return s.profile.line(line);
      case 'start':
        if (line === 'ERR command' && s.plan !== benchSession) return this.older(s);
        if (line !== s.plan.ready) return this.close(line === 'ERR bench' ? 'refused' : 'wrong');
        clearTimeout(s.limit);
        s.phase='search';
        s.bench=s.plan.open(performance.now(),s.modes);
        this.observe('start',s.bench.began,s.board.title);
        this.notify('search');
        this.poll(s);
        break;
      case 'search':
      case 'live':
        s.bench.line(line,performance.now());
        if (s.bench.reason) return this.close(s.bench.reason);
        if (line.startsWith('BA2 ') && s.axes) {
          s.lastAck=s.bench.sequence;
          s.ackAt=performance.now();
          s.commandMs=s.ackAt-s.bench.sentAt;
          this.observe('channels',s.ackAt,s.axes);
        }
        else if (!line.startsWith('BA2 ')) this.observe('record',performance.now(),line);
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
      s.started=performance.now();s.maxGap=0;s.ackAt=s.lastAck=s.commandMs=undefined;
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
  // Poll the watchdog at most 10 ms apart. A fixed 10 ms interval used to
  // turn a check at 39.9 ms into a command at 50 ms. Keep a single timer
  // and aim its last check at the actual deadline of this command.
  poll(s) {
    this.tick(s);
    if(this.session!==s || s.closing || !s.bench) return;
    const remaining=commandMs-(performance.now()-s.bench.sentAt);
    const wait=s.bench.waiting || remaining<=0 ? 10 : Math.min(10,Math.ceil(remaining));
    s.clock=setTimeout(()=>this.poll(s),wait);
  }
  // A paint can run ahead of a timer in a busy foreground tab. Service an
  // overdue command first, with the same timeout and ACK checks as poll().
  // Defer a costly redraw if its measured cost would cross the next deadline.
  beforePicture(cost) {
    const s=this.session;
    if (!this.active || !s.bench || s.bench.waiting) return false;
    const remaining=commandMs-(performance.now()-s.bench.sentAt);
    if (remaining<=0) this.tick(s);
    return remaining>0 && cost>=4 && remaining<Math.min(10,cost);
  }
  tick(s) {
    if (this.session !== s || s.closing) return;
    try {
      const now=performance.now();
      s.maxGap=Math.max(s.maxGap,now-s.bench.lastStep);
      const line=s.bench.step(now);
      if (s.bench.reason) this.close(s.bench.reason);
      else if (line) {
        // Store only acknowledged channel requests, never a command or binding data.
        const [,,roll,pitch,yaw,throttle,mode,aux]=line.trim().split(' ');
        s.axes=[+roll,+pitch,+yaw,+throttle,+aux?2000:1000,1000+500*Number(mode)];
        s.send(line).catch(() => this.fail(s,'removed'));
      }
    } catch { this.close('invalid'); }
  }
  async close(reason='idle',cause=reason) {
    const s=this.session;
    if (!s || s.closing) return;
    s.closing=true;
    s.cancel?.abort();
    clearTimeout(s.limit);
    clearTimeout(s.clock);
    s.profile?.close();
    s.bench?.stop(reason);
    // Written before the page is painted, which takes time and can fail.
    const farewell=s.asked && s.send((s.bench?.lastLine?.() ?? '')+'STOP\n').catch(() => {});
    if (s.asked && this.onEnd) {
      const now=performance.now(),b=s.bench;
      try {
        this.onEnd({at:Date.now(),reason:cause,durationMs:now-s.started,
          maxGapMs:Math.max(s.maxGap,b?now-b.lastStep:0),lastAck:s.lastAck,ackAgeMs:now-s.ackAt,
          mode:b?.mode,telemetryAgeMs:now-b?.replyAt},s);
      } catch {} // Closing the device must not depend on storage or rendering.
    }
    if (s.bench) this.observe('stop');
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
