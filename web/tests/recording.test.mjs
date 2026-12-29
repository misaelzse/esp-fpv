import test from 'node:test';
import assert from 'node:assert/strict';
import {crc16} from '../stream.mjs';
import {measure} from './recording.mjs';

function row(seq,y,{width=160,height=120,color=false,bad=false}={}) {
  const packet=Buffer.alloc(12+(color?40:width/2));
  packet.set([0xc5,0x56,color?5:1,seq]);
  packet.writeUInt16LE(y,4);
  packet.writeUInt16LE(width,6);
  packet.writeUInt16LE(height,8);
  packet.writeUInt16LE(crc16(packet,2,packet.length-2)^Number(bad),packet.length-2);
  return packet;
}

test('the counter separates USB throughput, missing rows and complete pictures',async()=>{
  const set=(seq,n)=>Array.from({length:n},(_,y)=>row(seq,y));
  const data=Buffer.concat([...set(255,120),row(255,0),row(255,1,{color:true}),...set(0,108),
    ...set(1,3),row(1,3,{bad:true}),...set(2,9),row(3,0).subarray(0,8)]);
  const parts=[data.subarray(0,12),data.subarray(12,88),data.subarray(88)];
  const result=await measure(parts,['0 12','1.2 76','2 '+(data.length-88)]);
  assert.deepEqual(result,{width:160,height:120,bytes:data.length,brightnessRows:241,
    colorRows:1,crcErrors:1,invalidHeaders:0,pictures:4,complete:1,atLeast90Percent:2,
    medianRows:58.5,seconds:2,bytesPerSecond:data.length/2,rowEquivalentHz:241/120/2});
});

test('rates require a complete monotonic clock for the same capture',async()=>{
  const data=[row(1,0)];
  assert.equal((await measure(data)).rowEquivalentHz,undefined);
  for (const lines of [['1 90'],['0 92'],['2 46','1 46'],['NaN 92'],['2 -5'],['1 92 ignored']]) {
    await assert.rejects(measure(data,lines));
  }
  await assert.rejects(measure([Buffer.alloc(0)]),/No valid/);
  await assert.rejects(measure([...data,row(2,0,{height:144})]),/size changes/);
});
