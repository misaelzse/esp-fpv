import test from 'node:test';
import assert from 'node:assert/strict';
import {LineDecoder,samplePhases} from '../signal-line.mjs';
import {readSignal,SIGNAL,signalLength} from '../signal-packet.mjs';
import {Stream,crc16} from '../stream.mjs';

function packet() {
  const b=new Uint8Array(SIGNAL.header+SIGNAL.sampleBytes+2);
  const v=new DataView(b.buffer);
  b.set([0xc5,0x57,8,12]);
  for (const [p,w] of [[4,217],[6,SIGNAL.sampleBytes],[8,-64],[10,123],[12,-9503],[14,-3277]])
    v.setInt16(p,w,true);
  for(let i=0;i<SIGNAL.sampleBytes;i++) b[SIGNAL.header+i]=i;
  v.setUint16(b.length-2,crc16(b,2,b.length-2),true);
  return b;
}
test('I/Q uses signed high I, low Q, centered quantization and shortest circular mean',()=>{
  const iq=new Uint8Array(SIGNAL.sampleBytes);
  const a=SIGNAL.lead+SIGNAL.from;
  const out=new Float32Array(SIGNAL.values);
  for(let k=0;k<SIGNAL.values;k++) {
    const p=a+SIGNAL.stride*k;
    const v=[0x77,0x87,0x88,0x78,0x7f][k%5];
    iq[p]=v;
    iq[p+2]=v===0x7f?0x70:v;
  }
  assert.ok(samplePhases(iq,out));
  for(let k=0;k<SIGNAL.values;k++) assert.equal(out[k],[.125,.375,.625,.875,0][k%5]);
  assert.equal(samplePhases(iq.subarray(1),out),false);
  const p=readSignal(packet(),0), r=LineDecoder.line();
  assert.ok(new LineDecoder().read(p,r));
  assert.equal(r.origin,196-p.edge+1+2.5);
});
test('bad offsets, equal sync and blank levels and unencoded five-bit samples are invalid',()=>{
  const b=packet();
  assert.equal(signalLength(b,0),b.length-2);
  for (const [p,w] of [[2,4],[4,240],[6,15],[8,196],[10,900],[12,-3277],[14,-9910]]) {
    const temp=b.slice();
    new DataView(temp.buffer).setInt16(p,w,true);
    assert.equal(signalLength(temp,0),0,String(p));
  }
});
test('I/Q and its checksum can cross every USB boundary, even after a bad CRC',()=>{
  const b=packet(),bad=b.slice(); bad[33]^=8;
  for(const chunk of [1,7,64,512,2048,8192]) {
    const seen=[];
    const stream=new Stream(()=>assert.fail(),()=>{},null,(line,wire)=>{
      assert.equal(line.coded,false);assert.equal(line.y,217);
      assert.equal(line.lower,true);assert.equal(line.first,-64);
      seen.push(wire.slice());
    });
    const bytes=new Uint8Array(b.length*4);
    for(let i=0;i<4;i++) bytes.set(i===1?bad:b,i*b.length);
    for(let i=0;i<bytes.length;i+=chunk) stream.push(bytes.subarray(i,i+chunk));
    assert.equal(stream.signalLines,3);
    assert.equal(stream.bad,1);
    for(const wire of seen) assert.deepEqual(wire,b.subarray(0,-2));
  }
});
