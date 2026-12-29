import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lastStops,stopRecord} from '../radio/telemetry.mjs';

test('a stop summary is bounded and contains neither controls nor a serial identifier',()=>{
  const row=stopRecord({at:8,reason:'paused',durationMs:1350.7,maxGapMs:326.3,lastAck:99999,ackAgeMs:370.2,
    telemetryAgeMs:337.1,mode:'ANGL*',video:'picture',uid:'secret',phrase:'secret',demand:{roll:1234}});
  assert.deepEqual(row,{at:8,reason:'paused',durationMs:1351,maxGapMs:326,lastAck:99999,ackAgeMs:370,
    telemetryAgeMs:337,mode:'ANGL*',video:'picture'});
  assert.deepEqual(stopRecord({at:-1,reason:'bad',durationMs:1e9,maxGapMs:NaN,lastAck:100000,ackAgeMs:-1,
    mode:'AIR* more',telemetryAgeMs:Infinity,video:'other'}),{
    at:0,reason:'other',durationMs:86400000,maxGapMs:null,lastAck:null,ackAgeMs:null,
    mode:null,telemetryAgeMs:null,video:'idle'});
});

test('only the latest five sessions are kept and a modified store is sanitized again',()=>{
  let saved;
  const store=()=>({getItem:()=>saved,setItem:(_,s)=>{saved=s;}});
  const ends=lastStops(store);
  for(let i=0;i<8;i++) ends.record({at:10+i,reason:'blur',mode:'AIR*',line:'secret'});
  assert.ok(!saved.includes('secret'));
  assert.deepEqual(JSON.parse(saved).map(row=>row.at),[17,16,15,14,13]);
  saved=JSON.stringify([null,false,{at:'secret'},{at:1,mode:'secret',reason:'secret',extra:'secret'},...JSON.parse(saved)]);
  const next=lastStops(store);
  assert.ok(!next.text().includes('secret'));
  assert.equal(next.latest?.reason,'other');
  saved='invalid';
  assert.equal(lastStops(store).text(),'[]');
});

test('no storage, corrupt state or quota error can prevent a diagnosis',()=>{
  for(const get of [()=>{throw new Error('denied');},()=>({getItem:()=>'null',setItem:()=>{throw new Error('full');}})]){
    const ends=lastStops(get);
    ends.record({at:42,reason:'removed'});
    assert.equal(JSON.parse(ends.text())[0].reason,'removed');
  }
});
