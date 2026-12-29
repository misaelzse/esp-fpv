import test from 'node:test';
import assert from 'node:assert/strict';
import {crc16, Picture, PictureRates, Stream} from '../stream.mjs';
import {measure, measureBySize} from './recording.mjs';

function row(seq,y,{width=160,height=120,color=false,bad=false,pal=false,bits=4}={}) {
  const packet=Buffer.alloc(12+(color?40:width*bits/8));
  packet.set([0xc5,0x56,(color?4:0)|(bits===4?1:0)|(pal?2:0),seq]);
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

test('switching height mid-packet stream keeps every run separate, even if the sequence repeats',async()=>{
  const n={width:240,height:180},p={width:240,height:216,pal:true};
  const full=(seq,fmt)=>Array.from({length:fmt.height},(_,y)=>row(seq,y,fmt));
  const payload=Buffer.concat([row(253,3,p),row(254,4,p),row(254,5,n),
    ...full(255,n),row(255,45,n),...full(0,n),row(1,50,n),
    row(1,55,p),row(1,55,n),row(1,56,n),row(1,56,n)]);
  const parts=[];
  for(let p=0;p<payload.length;p+=347) parts.push(payload.subarray(p,p+347));
  const result=await measureBySize(parts,['2 '+payload.length]);
  assert.equal(result.formats.length,2);
  const [pal,ntsc]=result.formats;
  assert.equal(pal.runs,2);
  assert.equal(pal.standard,'PAL');
  assert.equal(pal.pictures,3);
  assert.equal(pal.interior.medianRows,null);
  assert.equal(ntsc.runs,2);
  assert.equal(ntsc.repeatedRows,2);
  assert.equal(ntsc.pictures,5);
  assert.equal(ntsc.complete,2);
  assert.deepEqual(ntsc.interior,{pictures:2,complete:2,atLeast90Percent:2,medianRows:180});
  assert.equal(result.completePerSecond,1);
  assert.equal(result.rowEquivalentHz,(3/216+366/180)/2);
});

test('a change of depth at constant size starts a new run, with no invented clock',async()=>{
  const data=[row(9,0),row(9,1,{bits:8}),row(9,2),row(9,2,{color:true}),row(9,2,{bad:true})];
  const split=await measureBySize(data);
  assert.equal(split.formats.length,2);
  assert.equal(split.formats[0].pictures,2);
  assert.equal(split.formats[0].runs,2);
  assert.equal(split.formats[1].bits,8);
  assert.equal(split.colorRows,1);
  assert.equal(split.crcErrors,1);
  assert.ok(!('seconds' in split) && !('completePerSecond' in split));
  await assert.rejects(measureBySize(data,['1 5']),/does not match/);
  await assert.rejects(measureBySize([row(1,2,{color:true})]),/No valid/);
});

test('a single-format counter retains the original compact JSON schema',async()=>{
  const data=[row(0,1),row(1,13),row(2,9),row(3,12),row(4,2)];
  const basic=await measure(data),split=await measureBySize(data);
  assert.deepEqual(split.formats[0].interior,{pictures:3,complete:0,atLeast90Percent:0,medianRows:1});
  assert.equal(basic.pictures,5);
  assert.equal(basic.brightnessRows,split.brightnessRows);
  assert.equal(basic.complete,split.formats[0].complete);
  assert.equal(basic.medianRows,split.formats[0].medianRows);
  assert.ok(!('formats' in basic));
});
