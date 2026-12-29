import test from 'node:test';
import assert from 'node:assert/strict';
import {Transmitter} from '../radio/transmitter.mjs';
import {Drive} from '../radio/drive.mjs';

function fixture(t) {
  let now = 0, delay;
  t.mock.method(performance,'now',()=>now);
  t.mock.method(globalThis,'setTimeout',(_cb,interval)=>{delay=interval;return 1;});
  const sent=[],events=[];
  const tx=new Transmitter(state=>events.push(state));
  const bench=new Drive(0);
  const s=tx.session={bench,asked:true,send:async value=>{sent.push(value);}};
  const poll=ms=>{now=ms;tx.poll(s);return delay;};
  const paint=(ms,cost=0)=>{now=ms;return tx.beforePicture(cost);};
  return {s,tx,bench,sent,poll,paint,events};
}
test('a slightly early timer wakes at the next command, never sends early or twice',t=>{
  const {bench,sent,poll,paint}=fixture(t);
  assert.equal(poll(0),10);
  assert.equal(sent.length,1);
  bench.line('BA2 1 0 0 0 link 0',2);
  assert.equal(poll(39.5),1);
  assert.equal(paint(39.9,2),false);
  assert.equal(sent.length,1);
  assert.equal(paint(40),false);
  assert.equal(sent.length,2);
  assert.equal(poll(41),10);
  assert.equal(sent.length,2);
  assert.equal(paint(90,10),false);
  assert.equal(sent.length,2,'no command until previous ACK');
});
test('only a heavy paint close to a command needs to wait',t=>{
  const {bench,paint,poll,sent}=fixture(t);
  poll(0);bench.line('BA2 1 0 0 0 link 0',1);
  assert.equal(paint(23,50),false);
  assert.equal(paint(37,3),false);
  assert.equal(paint(38,6),true);
  assert.equal(sent.length,1);
  assert.equal(paint(40,7),false);
  assert.equal(sent.length,2);
});
test('an overdue paint cannot carry control through a stalled foreground',t=>{
  const {s,bench,sent,poll,paint}=fixture(t);
  poll(0);bench.line('BA2 1 0 0 0 link 0',1);
  assert.equal(paint(400,20),false);
  assert.equal(bench.reason,'paused');
  assert.equal(s.closing,true);
  assert.match(sent.at(-1),/ 1500 1500 1500 1000 0 0\nSTOP\n$/);
  const n=sent.length;
  paint(401,20);poll(450);
  assert.equal(sent.length,n);
});
