// The arm switch of the page against the rules of the firmware, line by line: arming, flying, disarming, every refusal and
// every end. The clock is simulated. No USB and no radio.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {Transmitter} from '../../web/radio/transmitter.mjs';
import {driveSession, benchLimit} from '../../web/radio/drive.mjs';

const tickMs = 10;
const rest = 'B2 # 1500 1500 1500 1000 0 0';

class Desk {
  constructor() {
    const session = driveSession();
    this.board = spawn(process.argv[2], [session.command], {stdio: ['pipe', 'pipe', 'inherit']});
    this.lines = createInterface({input: this.board.stdout})[Symbol.asyncIterator]();
    this.now = 0;
    this.sent = [];
    this.page = session.open(0);
  }
  async order(text) {
    this.board.stdin.write(text + '\n');
    const answers = [];
    for (;;) {
      const {value, done} = await this.lines.next();
      assert.ok(!done, 'The board stopped at ' + text);
      if (value === '.') return answers;
      answers.push(value);
    }
  }
  hear(lines) { for (const line of lines) this.page.line(line, this.now); }
  async send(line) {
    this.sent.push(line.trim());
    this.hear(await this.order('>' + line.trim()));
  }
  // The timer of the page. While it is late, the board and the drone go on.
  async pass(ms, late = false) {
    for (const end = this.now + ms; this.now < end;) {
      this.now += tickMs;
      this.hear(await this.order(String(1000 * tickMs)));
      const line = late ? '' : this.page.step(this.now);
      if (line) await this.send(line);
    }
  }
  async until(ready, ms = 6000) {
    for (const end = this.now + ms; !ready(this.page);) {
      assert.ok(this.now < end, ready + ' ' + JSON.stringify([this.page.reason, this.page.view(this.now)]));
      await this.pass(tickMs);
    }
  }
  last(count) { return this.sent.slice(-count).map(line => line.replace(/ \d{5}/, ' #')); }
  flick() { this.page.flick(this.now); }
  async droneIs(state) { assert.deepEqual(await this.order('?'), [state]); }
  close() { this.board.kill(); }

  async linked() { await this.until(page => page.objection === 'ready'); }
  async armed() {
    await this.linked();
    this.flick();
    await this.until(page => page.arm === 'armed');
    await this.droneIs('ARMED');
  }
  async disarmed() {
    await this.until(page => page.arm === 'disarmed');
    await this.droneIs('DISARMED');
  }
  async refuses(reason) {
    await this.until(page => page.arm === 'refused');
    assert.equal(this.page.refusal, reason);
    await this.pass(400);
    await this.droneIs('DISARMED');
    assert.equal(this.page.reason, null);
    assert.equal(this.last(1)[0], rest);
  }
  // The page takes arm back before it stops, as Transmitter.close does.
  async stops(reason) {
    this.page.stop(reason);
    const farewell = this.page.lastLine();
    assert.match(farewell, / 1500 1500 1500 1000 0 0\n$/);
    await this.send(farewell);
    await this.droneIs('ARMED');
    await this.pass(40);
    await this.droneIs('DISARMED');
    await this.order('>STOP');
  }
}

const scenarios = {
  async 'all 729 auxiliary combinations arrive at the receiver without changing arm or mode'(desk) {
    await desk.linked();
    const tx=new Transmitter(()=>{});
    const queue=[];
    const s=tx.session={kind:'c3',phase:'aux',send:async text=>queue.push(text)};
    await tx.handle(s,'AUXES 6');
    Object.assign(s,{plan:driveSession(),phase:'live',asked:true,bench:desk.page});
    for(let code=0;code<3**6;code++) {
      const levels=code.toString(3).padStart(6,'0').split('').map(Number);
      for(const [index,n] of levels.entries()) assert.ok(tx.setAux(index,n));
      // Let the transmitter coalesce changes. BX alone must never elicit an ACK.
      await new Promise(resolve=>setImmediate(resolve));
      for(const line of queue.splice(0)) assert.deepEqual(await desk.order('>'+line.trim()),[]);
      await desk.pass(80);
      const [channels]=await desk.order('?AUX');
      const us=channels.split(' ').map(Number);
      assert.equal(us.length,8);
      for(const [index,value] of [0,0,...levels].entries()) {
        const expected=1000+500*value;
        assert.ok(Math.abs(us[index]-expected)<=10,'AUX'+(index+1)+' for '+levels+' was '+us[index]+' us');
      }
      assert.equal(desk.page.reason,null);
    }
    assert.ok(tx.lowerAux());
    assert.deepEqual(queue,['BX 0 0 0 0 0 0\n']);
    await desk.send(queue[0]);
    await desk.pass(80);
    assert.ok((await desk.order('?AUX'))[0].split(' ').every(v=>Math.abs(+v-1000)<=10));
    await desk.droneIs('DISARMED');
  },
  async 'extended modes repeat real BF reports, HORIZON and AIR arm, mode changes keep throttle'(desk) {
    desk.page=driveSession().open(0,3);
    await desk.linked();
    for(const [index,report] of [[1,'HOR'],[2,'AIR']]){
      const page=desk.page;
      await desk.until(p=>p.objection==='ready');
      assert.ok(page.setMode(index));
      await desk.until(p=>p.view(desk.now).confirmation==='confirmed' && p.objection==='ready');
      assert.equal(page.mode,report+'*');
      desk.flick();
      await desk.until(p=>p.arm==='armed');
      await desk.droneIs('ARMED');
      page.demand.throttle=1100;
      await desk.pass(200);
      assert.ok(page.setMode(0));
      await desk.until(p=>p.mode==='ANGL');
      assert.equal(desk.last(1)[0],'B2 # 1500 1500 1500 1100 0 1');
      await desk.droneIs('ARMED');
      desk.flick();
      await desk.disarmed();
      await desk.pass(1000);
    }
  },

  async 'the switch arms, the sticks are free and stay below the limit, and the switch disarms'(desk) {
    await desk.armed();
    const asked = desk.sent.findIndex(line => line.endsWith(' 1'));
    assert.ok(desk.sent.slice(0, asked).every(line => / 1500 1500 1500 1000 0 0$/.test(line)));
    assert.ok(desk.sent.slice(asked).every(line => / 1500 1500 1500 1000 0 1$/.test(line)));
    Object.assign(desk.page.demand, {roll: 1700, pitch: 1300, yaw: 1600, throttle: benchLimit, horizon: true});
    await desk.pass(8000);
    assert.equal(desk.last(1)[0], 'B2 # 1700 1300 1600 1200 1 1');
    assert.match(desk.page.view(desk.now).mode, /^HOR$|^$/);
    await desk.droneIs('ARMED');
    desk.flick();
    await desk.pass(50);
    assert.equal(desk.last(1)[0], rest);
    await desk.droneIs('DISARMED');
    assert.equal(desk.page.arm, 'disarming');
    await desk.disarmed();
    assert.equal(desk.page.demand.throttle, 1000);
    desk.page.demand.horizon = false;
    await desk.pass(2000);
    desk.flick();
    await desk.until(page => page.arm === 'armed');
  },
  async 'one lost packet in five changes nothing'(desk) {
    await desk.order('!loss 0.2');
    await desk.armed();
    await desk.pass(20000);
    await desk.droneIs('ARMED');
    assert.equal(desk.page.arm, 'armed');
    desk.flick();
    await desk.disarmed();
  },
  async 'a weak link is refused'(desk) {
    await desk.linked();
    await desk.order('!loss 0.45');
    await desk.until(page => page.objection === 'link');
    desk.flick();
    await desk.until(page => page.arm === 'refused');
    assert.equal(desk.page.refusal, 'link');
  },
  async 'a missing battery reading is refused'(desk) {
    await desk.order('!powerless 1');
    await desk.until(page => page.objection === 'power');
    desk.flick();
    await desk.refuses('power');
  },
  async 'a drone that is blocked is refused, and the next flick asks again'(desk) {
    await desk.order('!blocked 1');
    await desk.linked();
    desk.flick();
    await desk.refuses('mode');
    await desk.order('!blocked 0');
    await desk.linked();
    desk.flick();
    await desk.until(page => page.arm === 'armed');
  },
  async 'a drone that does not arm is given up'(desk) {
    await desk.order('!stubborn 1');
    await desk.linked();
    desk.flick();
    await desk.refuses('limit');
  },
  async 'moved sticks and Horizon are refused before the board is asked'(desk) {
    await desk.linked();
    desk.page.demand.throttle = 1100;
    desk.flick();
    assert.equal(desk.page.refusal, 'center');
    await desk.pass(400);
    desk.page.demand.horizon = true;
    desk.flick();
    assert.equal(desk.page.refusal, 'mode');
    assert.ok(desk.sent.every(line => line.endsWith(' 0')));
  },
  async 'a stick that moves while the drone is asked takes the switch back'(desk) {
    await desk.linked();
    desk.flick();
    await desk.pass(150);
    assert.match(desk.sent.at(-1), / 1$/);
    desk.page.demand.roll = 1600;
    await desk.refuses('center');
    assert.ok(desk.sent.every(line => / 1500 1500 1500 1000 0 [01]$/.test(line)));
  },
  async 'a page that is late while it asks has to ask for the whole time again'(desk) {
    await desk.linked();
    desk.flick();
    await desk.until(page => page.raised);
    await desk.pass(200);
    await desk.pass(200, true);
    await desk.pass(280);
    assert.equal(desk.page.arm, 'asking');
    await desk.droneIs('DISARMED');
    await desk.until(page => page.arm === 'armed');
    await desk.droneIs('ARMED');
  },
  async 'asking again before the drone has reported is refused'(desk) {
    await desk.armed();
    desk.flick();
    await desk.pass(50);
    desk.flick();
    await desk.refuses('disarm');
  },
  async 'a drone that disarms itself lowers the switch'(desk) {
    await desk.armed();
    desk.page.demand.throttle = 1150;
    await desk.order('!crashed 1');
    await desk.refuses('dropped');
  },
  async 'every end by the page takes arm back before STOP'(desk) {
    await desk.armed();
    desk.page.demand.throttle = 1200;
    await desk.pass(200);
    await desk.stops('paused');
  },
  async 'a page that falls silent leaves the drone disarmed'(desk) {
    await desk.armed();
    await desk.pass(280, true);
    assert.equal(desk.page.reason, 'paused');
    await desk.pass(300, true);
    await desk.droneIs('DISARMED');
  },
  async 'a lost link ends the session'(desk) {
    await desk.armed();
    await desk.order('!silent 1');
    await desk.until(page => page.reason);
    assert.match(desk.page.reason, /lost|stopped/);
    await desk.pass(300, true);
    await desk.droneIs('DISARMED');
  },
  async 'failsafe ends the session'(desk) {
    await desk.armed();
    await desk.order('!failsafe 1');
    await desk.until(page => page.reason);
    assert.match(desk.page.reason, /unsafe|stopped/);
  },
  async 'the button of the board ends the session'(desk) {
    await desk.armed();
    await desk.order('!button 1');
    await desk.pass(20);
    assert.equal(desk.page.reason, 'stopped');
    await desk.pass(300, true);
    await desk.droneIs('DISARMED');
  },
};

for (const [name, scenario] of Object.entries(scenarios)) {
  const desk = new Desk();
  try { await scenario(desk); }
  catch (error) {
    error.message = name + ': ' + error.message;
    throw error;
  } finally { desk.close(); }
}
console.log('OK page and DRIVE65, ' + Object.keys(scenarios).length + ' sessions with a simulated drone, line by line');
