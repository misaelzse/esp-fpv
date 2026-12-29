import test from 'node:test';
import assert from 'node:assert/strict';
import {orientation,pointerAngle,replyRate,signalSteps} from '../radio/station.mjs';
import {VideoLinkStats} from '../stream.mjs';
import {Tuner} from '../tuner.mjs';

test('attitude uses roll, pitch, yaw in order, with an independent heading card',()=>{
  assert.deepEqual(orientation([21,10,-90]),{bank:-21,offset:12,heading:270,text:'270°'});
  assert.equal(orientation([-50,-100,359.6]).text,'000°');
  assert.equal(orientation([0,-100,0]).offset,-33);
  for(const empty of [null,undefined,[],[0,1],[0,0,NaN],[0,null,1]]) assert.equal(orientation(empty),null);
});

test('a missing report has no needle and each scale has fixed end stops',()=>{
  for(const value of [undefined,null,NaN,Infinity,'0']) assert.equal(pointerAngle(value,0,100),null);
  assert.equal(pointerAngle(-120,-110,-30),-132);
  assert.equal(pointerAngle(-70,-110,-30),0);
  assert.equal(pointerAngle(-20,-110,-30),132);
  assert.equal(pointerAngle(3,3,3),null);
  assert.ok(Math.abs(pointerAngle(1200,1000,2000)+79.2)<.001);
});

test('return rate uses answer counter changes and resets at a new session or a long pause',()=>{
  const read=replyRate();
  const b={frames:100,began:1};
  assert.equal(read(b,0),null);
  b.frames+=25;
  assert.equal(read(b,1999),null);
  assert.equal(read(b,2000),'12.5 /s · 80%');
  b.frames+=50;
  assert.equal(read(b,4000),'25.0 /s');
  assert.equal(read(b,10000),null);
  b.frames=1;
  assert.equal(read(b,11000),null);
  b.began=2;
  assert.equal(read(b,15000),null);
  assert.equal(read(null,16000),null);
});

function session(){
  const tuner=new Tuner(()=>{});
  tuner.enable(true);
  return {tuner,rx:{confirmed:true,profiles:{}},rates:{last:1100,complete:17},drawn:true,
    pic:{lastAt:1100},epoch:tuner.epoch};
}

test('actual video strength, complete FPS and measured USB throughput have independent lifetimes',()=>{
  const stats=new VideoLinkStats(0), s=session();
  const line='STATUS channel=R5 freq=5806 signal=73 offset_khz=-125';
  s.tuner.line(line,50);stats.report(line,s.tuner,50);
  stats.report('USBVIDEO_RATE mode=fast auto=0 test=0 rows=3120 pictures=26.0 kBps=548 full=121 stale=2',s.tuner,100);
  stats.receive(300000,100);stats.receive(250000,1100);
  const v=stats.read(s,1120);
  assert.equal(v.signal,73);
  assert.equal(v.kBps,500);
  assert.equal(v.fps,17);
  assert.equal(v.offset,-125);
  assert.equal(v.device.equivalents,26);
  assert.equal(v.device.full+v.device.stale,123);
  assert.equal(stats.read(s,1500).fps,null);
  assert.equal(stats.read(s,2500).device,null);
  assert.equal(stats.read(s,3000).kBps,null);
  assert.equal(stats.read(s,4550).signal,null);
  assert.equal(stats.read(s,4550).offset,null);
});

test('gain-derived guesses, wrong channels and the receiver test pattern do not measure an RF signal',()=>{
  const stats=new VideoLinkStats(0),s=session();
  s.tuner.line('STATUS channel=R5 freq=5806',1);
  s.tuner.line('FIELD_DIAG t=1 freq=5806 gain=45',100);
  assert.equal(s.tuner.reading(101)?.estimated,true);
  assert.equal(stats.read(s,101).signal,null);
  stats.report('STATUS channel=R3 freq=5732 signal=50 offset_khz=200',s.tuner,101);
  assert.equal(stats.read(s,101).offset,null);
  s.tuner.line('STATUS channel=R5 freq=5806 signal=88',102);
  s.rx.profiles.test=true;
  assert.equal(stats.read(s,103).signal,null);
  s.epoch++;
  assert.equal(stats.read(s,103),null);
  s.epoch--;s.rx.confirmed=false;
  assert.equal(stats.read(s,103),null);
});

test('C5 temperature expires after twelve seconds and never supplies a video lock',()=>{
  const stats=new VideoLinkStats(0),s=session();
  assert.equal(stats.read(s,0).temperature,null);
  stats.report('TEMP c=48',s.tuner,80);
  for(const line of ['TEMP c=126','TEMP c=-41','TEMP c=34.5','TEMP c=0 extra','TEMP c=NaN','BT 44 22'])
    stats.report(line,s.tuner,3000);
  assert.equal(stats.read(s,12079).temperature,48);
  assert.equal(stats.read(s,12080).temperature,null);
  assert.equal(stats.read(s,12080).signal,null);
  assert.equal(stats.read(s,12080).device,null);
});

test('bars keep unknown signal distinct from zero and use five equal ranges',()=>{
  assert.deepEqual([null,undefined,NaN,0,1,20,21,40,60,80,81,100].map(signalSteps),
    [null,null,null,0,1,1,2,2,3,4,5,5]);
});
