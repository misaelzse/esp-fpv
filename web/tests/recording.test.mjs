import test from 'node:test';
import assert from 'node:assert/strict';
import {crc16, Picture, PictureRates, Stream} from '../stream.mjs';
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

test('whole picture, USB row and displayed row rates have independent numerators',()=>{
  const rates=new PictureRates(50), picture=new Picture();
  const decoder=new Stream(y=>picture.put(y,50),()=>{});
  const burst=(seq,n)=>Array.from({length:n},(_,y)=>row(seq,y));
  decoder.push(Buffer.concat([...burst(255,120),...burst(255,120),row(255,119,{color:true}),
    ...burst(0,119),row(0,119,{bad:true}),...burst(1,120)]));
  picture.uploaded();
  rates.sample(picture,1049);
  assert.equal(rates.complete,null);
  rates.sample(picture,1050);
  assert.deepEqual([rates.complete,rates.input,rates.display],[2,479/120,1]);
  // An incomplete new ID straddles a measurement boundary.
  decoder.push(Buffer.concat(burst(2,60)));
  rates.sample(picture,2050);
  assert.deepEqual([rates.complete,rates.input,rates.display],[0,.5,0]);
  decoder.push(Buffer.concat(burst(2,120).slice(60)));
  picture.uploaded();
  rates.sample(picture,4050);
  assert.deepEqual([rates.complete,rates.input,rates.display],[.5,.25,.5]);
});

test('format changes keep the file frame count but start a fresh USB rate',()=>{
  const rates=new PictureRates(), picture=new Picture();
  const put=(seq,y,height)=>picture.put({width:2,height,y,seq,four:true,pal:false,pixels:[0x89]},0);
  for(let y=0;y<4;y++)put(1,y,4);
  picture.uploaded();
  rates.reset(600,picture.frames);
  for(let y=0;y<8;y++)put(1,y,8);
  picture.uploaded();
  rates.sample(picture,1600);
  assert.deepEqual([picture.frames,rates.complete,rates.input,rates.display],[2,1,1,1]);
  rates.reset(2000,picture.frames,picture.totalRows,picture.drawnRows);
  rates.sample(picture,3000);
  assert.deepEqual([rates.complete,rates.input,rates.display],[0,0,0]);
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
