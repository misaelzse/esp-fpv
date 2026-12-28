// Exercise browser controls against both real C firmware parsers. No USB.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {controlLine,neutral,Bench} from '../../web/radio/bench.mjs';
import {axis} from '../../web/radio/sticks.mjs';
const commands=[];
for (let i=1;i<=300;i++) {
  const horizon=i>150;
  const sticks=i<4?neutral:{
    roll:axis(Math.cos(i),horizon), pitch:axis(Math.sin(i),horizon),
    yaw:1500+Math.round(200*Math.cos(2*i)), throttle:1000+i%194,horizon,
  };
  const line=controlLine(i,sticks);
  commands.push({now:i*60,sticks,line});
}
let input=commands.map(({now,line})=>now*1000+' '+line).join('')+'18060000 STOP\n';
const run=spawnSync(process.argv[2],[],{input,encoding:'utf8'});
assert.equal(run.status,0,run.stderr);
const events=run.stdout.trim().split('\n');
const host=new Bench(60);
for (const {now,sticks,line} of commands) {
  Object.assign(host.demand,sticks);
  assert.equal(host.step(now),line);
  if (events[0].startsWith('BL ')) host.line(events.shift(),now+1);
  host.line(events.shift(),now+2);
  assert.equal(host.reason,null);
}
assert.equal(host.moving,true);
assert.equal(events[0],'BL 300 52 0 92 4 1');
host.line(events.shift(),18060);
assert.deepEqual(events,['BEND 300 0 0 0 0']);
host.line(events[0],18061);
assert.equal(host.reason,'stopped');
console.log('OK Web, C3 and ESP8266, 300 identical controls and acknowledgements, both modes, STOP');
