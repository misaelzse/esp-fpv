import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Drive, driveLine, driveSession, benchLimit} from '../radio/drive.mjs';
import {neutral} from '../radio/bench.mjs';
import {BenchInputs} from '../radio/sticks.mjs';
import {armGuard, armLook} from '../radio/arm-switch.mjs';
import {armTexts} from '../radio/arm-texts.mjs';
import {Transmitter} from '../radio/transmitter.mjs';

// A session and a board that answers each command as told, on a clock that a test moves.
class Desk {
  constructor() {
    this.page = new Drive(0);
    this.now = this.frames = 0;
    this.sent = [];
  }
  // One command and its answer: linked, asking, armed, reason. The drone reports its link with each of them.
  exchange(answer = '1 0 0 ready') {
    this.now += 40;
    const line = this.page.step(this.now);
    assert.ok(line, String(this.page.reason));
    this.sent.push(line);
    this.page.line('BL ' + ++this.frames + ' 52 0 91 4 1', this.now);
    this.page.line('BA2 ' + Number(line.split(' ')[1]) + ' ' + answer + ' 0', this.now);
    return line;
  }
  flick() { this.page.flick(this.now); }
  linked() {
    this.exchange('0 0 0 link');
    this.exchange('1 0 0 center');
    this.exchange();
    assert.equal(this.page.moving, true);
    return this;
  }
  asking() {
    this.linked().flick();
    this.exchange();
    assert.match(this.exchange('1 1 0 ready'), / 1500 1500 1500 1000 0 1\n$/);
    return this;
  }
  armed() {
    this.asking().exchange('1 1 1 ready');
    this.exchange('1 1 1 armed');
    assert.equal(this.page.arm, 'armed');
    return this;
  }
}

test('a command holds the limit of the session and never a stick beyond it', () => {
  assert.equal(driveLine(1, neutral, 1200, false), 'B2 00001 1500 1500 1500 1000 0 0\n');
  assert.equal(driveLine(99999, {...neutral, roll: 1000, yaw: 2000, throttle: 1200, horizon: true}, 1200, true),
    'B2 99999 1000 1500 2000 1200 1 1\n');
  for (const wrong of [{throttle: 1201}, {throttle: 999}, {roll: 2001}, {pitch: 999}, {yaw: NaN}, {yaw: 1500.5}, {horizon: 1}])
    assert.throws(() => driveLine(2, {...neutral, ...wrong}, 1200, false));
  for (const sequence of [0, 100000, 1.5]) assert.throws(() => driveLine(sequence, neutral, 1200, false));
  assert.throws(() => driveLine(1, neutral, 1200, 1));
  assert.deepEqual([driveSession().command, benchLimit], ['DRIVE65 1200', 1200]);
});
test('arm is off at the start and the switch does nothing before the drone answers', () => {
  const desk = new Desk();
  desk.flick();
  desk.exchange('0 0 0 link');
  assert.equal(desk.page.arm, 'disarmed');
  desk.linked().exchange();
  assert.ok(desk.sent.every(line => line.endsWith(' 1000 0 0\n')));
});
test('only the word of the board that the drone has confirmed makes it armed', () => {
  const desk = new Desk().asking();
  for (let i = 0; i < 20; i++) {
    desk.exchange('1 1 1 ready');
    assert.equal(desk.page.arm, 'asking');
  }
  desk.exchange('1 1 1 armed');
  assert.equal(desk.page.arm, 'armed');
  Object.assign(desk.page.demand, {throttle: 1150, roll: 1600});
  assert.match(desk.exchange('1 1 1 armed'), / 1600 1500 1500 1150 0 1\n$/);
});
test('the switch waits until the board has seen the sticks at rest', () => {
  const desk = new Desk().linked();
  desk.flick();
  for (let i = 0; i < 8; i++) assert.match(desk.exchange('1 0 0 center'), / 0\n$/);
  desk.exchange();
  assert.match(desk.exchange('1 1 0 ready'), / 1\n$/);
});
test('the next command after a flick down is at rest with arm low, until the drone has reported', () => {
  const desk = new Desk().armed();
  desk.page.demand.throttle = 1200;
  desk.exchange('1 1 1 armed');
  desk.flick();
  desk.page.demand.throttle = 1200;
  assert.match(desk.exchange('1 0 0 disarm'), / 1500 1500 1500 1000 0 0\n$/);
  assert.equal(desk.page.arm, 'disarming');
  desk.exchange('1 0 0 link');
  assert.equal(desk.page.arm, 'disarming', 'a weak link hides that the drone has not reported');
  desk.exchange('1 0 0 ready');
  assert.equal(desk.page.arm, 'disarmed');
});
test('a refusal lowers the switch, says why, and the next flick begins with arm low', () => {
  for (const reason of ['link', 'mode', 'power', 'slow', 'limit', 'disarm']) {
    const desk = new Desk().asking();
    desk.exchange('1 0 0 ' + reason);
    assert.deepEqual([desk.page.arm, desk.page.refusal], ['refused', reason]);
    desk.flick();
    assert.match(desk.exchange(), / 0\n$/);
    assert.match(desk.exchange('1 1 0 ready'), / 1\n$/);
  }
  const desk = new Desk().armed();
  desk.exchange('1 0 0 disarm');
  assert.deepEqual([desk.page.arm, desk.page.refusal], ['refused', 'dropped']);
});
test('a drone that is armed without being asked, or that does not obey, ends the session', () => {
  const surprise = new Desk().linked();
  surprise.page.line('BF ANGL', surprise.now);
  assert.equal(surprise.page.reason, 'unsafe');
  const deaf = new Desk().armed();
  deaf.flick();
  deaf.page.line('BF ANGL', deaf.now + 10);
  assert.equal(deaf.page.reason, null);
  while (deaf.now < 2200) deaf.exchange('1 0 0 disarm');
  deaf.page.line('BF ANGL', deaf.now);
  assert.equal(deaf.page.reason, 'unsafe');
});
test('answers that do not fit the last command end the session', () => {
  for (const answer of ['BA2 9 1 0 0 ready 0', 'BA2 4 1 1 0 ready 0', 'BA2 4 1 0 1 ready 0', 'BA2 4 1 0 0 maybe 0', 'BA2 4']) {
    const desk = new Desk().linked();
    desk.page.step(desk.now + 40);
    desk.page.line(answer, desk.now + 41);
    assert.equal(desk.page.reason, 'invalid', answer);
  }
});
test('a late page, a silent board and a silent drone end the session', () => {
  const late = new Desk().armed();
  assert.equal(late.page.step(late.now + 251), undefined);
  assert.equal(late.page.reason, 'paused');
  const silent = new Desk().armed();
  for (let ms = 40; ms < 320; ms += 10) silent.page.step(silent.now + ms);
  assert.equal(silent.page.reason, 'timeout');
  const lost = new Desk().armed();
  lost.page.line('BA2 7 0 0 0 link 0', lost.now);
  assert.ok(lost.page.reason);
});
test('an end takes arm back in a last command, and there is none before the first', () => {
  assert.equal(new Drive(0).lastLine(), '');
  const desk = new Desk().armed();
  desk.page.demand.throttle = 1200;
  desk.page.stop('paused');
  const number = String(desk.sent.length + 1).padStart(5, '0');
  assert.equal(desk.page.lastLine(), 'B2 ' + number + ' 1500 1500 1500 1000 0 0\n');
  assert.equal(desk.page.arm, 'disarming');
});
test('numbers begin again after 99999', () => {
  const desk = new Desk().linked();
  desk.page.sequence = 99998;
  assert.match(desk.exchange(), /^B2 99999 /);
  assert.match(desk.exchange(), /^B2 00001 /);
});
test('an older program is offered the disarmed session, and transmits nothing for this one', () => {
  const said = [], sent = [];
  const device = new Transmitter(state => said.push(state));
  device.session = {phase: 'ready', send: async line => sent.push(line)};
  device.start(true, null, driveSession());
  device.handle(device.session, 'ERR command');
  assert.deepEqual([said.at(-1), device.session.older, device.active], ['ready', true, false]);
  device.start(true, null);
  assert.deepEqual(sent, ['\nDRIVE65 1200\n', '\nBENCH65\n']);
  clearTimeout(device.session.limit);
});
test('every state and reason has words in both languages', async () => {
  const source = await readFile(new URL('../radio/drive.mjs', import.meta.url), 'utf8');
  const reasons = /\(ready\|armed\|([a-z|]+)\)/.exec(source)[1].split('|').concat('dropped');
  for (const lang of ['es', 'en']) {
    for (const refusal of reasons) {
      const {word, note, up} = armLook({ready: true, arm: 'refused', refusal, limit: 1200}, false, lang);
      assert.ok(word && note && !up, lang + ' ' + refusal);
      assert.ok(armLook({ready: true, arm: 'disarmed', objection: refusal}, false, lang).note || refusal === 'dropped');
    }
    for (const arm of ['asking', 'armed', 'disarming'])
      assert.ok(armLook({ready: true, arm, switchUp: arm !== 'disarming'}, false, lang).note);
    assert.match(armLook(undefined, false, lang).limit, /20 %/);
    assert.deepEqual(Object.keys(armTexts[lang].reasons), Object.keys(armTexts.en.reasons));
  }
});
test('the page calls the drone armed or disarmed only while a report of the drone says so', () => {
  const desk = new Desk().asking();
  const words = (after = 0) => {
    const view = desk.page.view(desk.now + after);
    return [armLook(view, false, 'en').word, armGuard(view, 'en').split(' · ')[0]];
  };
  assert.deepEqual(words(), ['Asking…', 'Asking…']);
  desk.page.line('BF ANGL', desk.now);
  desk.exchange('1 1 1 armed');
  assert.deepEqual(words(), ['ARMED', 'ARMED']);
  assert.deepEqual(words(1599 - 40), ['ARMED', 'ARMED']);
  assert.deepEqual(words(1600), ['No report', 'No report']);
  desk.exchange('1 0 0 limit');
  desk.exchange('1 0 0 disarm');
  assert.deepEqual(words(), ['Refused', 'Disarming…'], 'a refusal does not make it disarmed');
  desk.exchange();
  assert.deepEqual(words(), ['Refused', 'Disarmed']);
  assert.equal(armGuard({mode: 'ANGL*'}, 'en'), 'Disarmed · Bench only', 'the disarmed bench');
});
test('without a session the page does not call the drone disarmed', () => {
  assert.equal(armGuard(undefined, 'en'), 'No session · Bench only');
  assert.match(armLook(undefined, false, 'en').note, /Connect the board/);
  assert.match(armLook(undefined, false, 'en', true).note, /Hold it until the motors stop/);
});
test('the last command and STOP are written before the page is painted, also when that fails', async () => {
  const desk = new Desk().armed(), order = [];
  const device = new Transmitter(state => { order.push(state); throw Error('paint'); });
  device.session = {phase: 'live', asked: true, bench: desk.page, send: async line => { order.push(line); }};
  await assert.rejects(device.close('stopped'), /paint/);
  assert.match(order[0], /^B2 \d{5} 1500 1500 1500 1000 0 0\nSTOP\n$/);
  assert.equal(order[1], 'closing');
});
test('throttle stays while armed and returns to rest otherwise', () => {
  const input = new BenchInputs();
  input.held.add('KeyW');
  for (let ms = 0; ms <= 400; ms += 16) input.tick(ms, undefined, true);
  const raised = input.axes.throttle;
  assert.ok(raised > .3);
  input.held.clear();
  assert.equal(input.tick(420, undefined, true).throttle, raised);
  input.held.add('KeyS');
  input.tick(440, undefined, true);
  assert.ok(input.axes.throttle < raised && input.axes.throttle > 0);
  input.held.clear();
  input.pads[0] = {id: 1, x: 0, y: 0, throttle: input.axes.throttle};
  input.point(0, 1, 30, 0, 100);
  const height = input.axes.throttle;
  input.release(0, true);
  assert.deepEqual([input.axes.yaw, input.axes.throttle], [0, height]);
  assert.equal(input.tick(500, {yaw: 0, roll: 0, pitch: 0, throttle: .8}, true).throttle, .8, 'a real stick leads');
  assert.equal(input.tick(520).throttle, 0);
});
