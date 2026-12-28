import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bench,controlLine,neutral} from '../radio/bench.mjs';
import {axis} from '../radio/sticks.mjs';
import {Transmitter} from '../radio/transmitter.mjs';

const idle='B2 00001 1500 1500 1500 1000 0 0\n';
function connected() {
  const b=new Bench(0);
  assert.equal(b.step(0),idle);
  b.line('BL 1 52 0 91 4 1',2);
  b.line('BA2 1 0 0 0 link 0',5);
  assert.ok(!b.moving);
  b.step(40);
  b.line('BL 2 52 0 90 4 1',45);
  b.line('BA2 2 1 0 0 center 0',46);
  assert.equal(b.moving,true);
  return b;
}
test('Angle and Horizon use Android response values',() => {
  assert.equal(axis(.5,false),1570);
  assert.equal(axis(.5,true),1592);
  assert.equal(axis(1,false),1700);
  assert.equal(axis(-1,true),1300);
  assert.equal(axis(NaN,true),1500);
});
test('no control line can request arming or start with displaced inputs',() => {
  assert.equal(controlLine(1,neutral),idle);
  for (const diff of [{arm:true},{throttle:1001},{yaw:1501},{pitch:1499},{roll:1400},{horizon:true}])
    assert.throws(() => controlLine(1,{...neutral,...diff}));
  for (const diff of [{arm:1},{horizon:1},{roll:1701},{pitch:1299},{yaw:NaN},{yaw:1500.1},{throttle:1194}])
    assert.throws(() => controlLine(2,{...neutral,...diff}));
  for (const n of [0,-1,100000,1.3]) assert.throws(() => controlLine(n,neutral));
});
test('a USB acknowledgement alone cannot enable the sticks',() => {
  const b=new Bench(0);
  b.demand.roll=1700;
  assert.equal(b.step(0),idle);
  b.line('BA2 1 1 0 0 ready 0',3);
  assert.equal(b.step(40),idle.replace('00001','00002'));
  assert.equal(b.moving,false);
  b.line('BL 1 42 0 94 0 1',50);
  b.line('BA2 2 1 0 0 center 0',51);
  assert.equal(b.moving,false);
  b.step(80);
  b.line('BL 2 42 0 94 0 1',83);
  b.line('BA2 3 1 0 0 ready 0',84);
  assert.equal(b.step(120),'B2 00004 1700 1500 1500 1000 0 0\n');
});
test('only one outstanding command and bounded search and USB latencies',() => {
  const b=new Bench(0);
  assert.equal(b.step(0),idle);
  for (let n=10;n<=180;n+=10) assert.equal(b.step(n),undefined);
  assert.equal(b.reason,'timeout');
  const c=connected();
  assert.equal(c.step(222),undefined);
  assert.equal(c.reason,'paused');
  const d=new Bench(0);
  for(let i=0;i<500;i++) {
    assert.ok(d.step(i*40));
    d.line('BA2 '+(i+1)+' 0 0 0 link 0',i*40+1);
  }
  assert.equal(d.step(20000),undefined);
  assert.equal(d.reason,'notFound');
});
test('malformed and stale acknowledgements, arm, failsafe and wrong model stop immediately',() => {
  for (const line of ['BA2 2 1 0 0 ready 0','BA2 3 1 1 0 ready 50','BA2 3 1 0 1 ready 0',
      'BA2 3 1 0 0 ready 2','BA2 3 0 0 0 link 0','BA2 3 1 0 0 unknown 0','BL 3 48 0 90 2 0',
      'BL 3 48 0 0 2 1','BL 2 52 0 90 4 1','BR 1','BF ANGL','BF !FS!','BF HOR','BEND 10 2 0 0 1','BB -1 0 0 0','BI 36500 0 0']) {
    const b=connected();
    Object.assign(b.demand,{throttle:1100,horizon:true});
    b.step(80);
    b.line(line,85);
    assert.ok(b.reason,line);
    assert.deepEqual(b.demand,neutral);
    assert.equal(b.step(120),undefined);
  }
});
test('link and sensor clocks are independent',() => {
  const b=connected();
  b.line('BF ANGL*',47);
  b.line('BB 38 0 2 0',48);
  assert.equal(b.view(50).volts,3.8);
  b.line('BV 1 376 0 2',55);
  assert.equal(b.view(100).volts,3.76);
  assert.equal(b.view(100).mode,'ANGL*');
  assert.equal(b.view(1700).mode,'');
  assert.equal(b.view(2500).volts,null);
  for (let i=2;i<10;i++) {
    assert.ok(b.step(i*40));
    b.line('BA2 '+(i+1)+' 1 0 0 ready 0',i*40+5);
  }
  assert.equal(b.step(395),undefined);
  assert.equal(b.reason,'lost');
});
test('unknown USB devices and unrelated firmware cannot enter a session',async () => {
  const log=[];
  const device=new Transmitter(s=>log.push(s));
  const serial={requestPort:async () => ({
    getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),
    open:()=>{throw Error('no device should open');},
  })};
  await device.open(serial,'esp8266');
  assert.equal(log.at(-1),'wrong');
  assert.equal(device.session,null);
  device.start(true);
  assert.ok(!device.active);
});
