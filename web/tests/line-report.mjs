// Usage: node tests/line-report.mjs DURATION_MS FILE.stream ...
// Input from line-source.c. Row IDs and steps are read from the decoded pixels,
// never from the payload header alone. Timing covers parsing, rendering and checks.
import {existsSync,readFileSync} from 'node:fs';
import {basename} from 'node:path';
import {Stream} from '../stream.mjs';
import {SignalPicture} from '../signal-picture.mjs';

const [, , length, ...files] = process.argv, ms=Number(length);
if (!(ms>0) || !files.length) throw Error('Expected duration in ms and files from line-source.c');
for (const file of files) {
  const bytes=readFileSync(file);
  const clock=existsSync(file+'.us')?readFileSync(file+'.us','utf8').trim().split('\n').map(Number):null;
  const actual=new Set(),last=new Map(),gaps=[];
  let ids=0,wrong=0,sum=0,peak=0,good=0,pair=0,prev=null;
  let pal=false,mode='';
  const picture=new SignalPicture((row,at)=>{
    const pixels=picture.fresh;
    const expected=((row>>1)+(pal?24:19))&255;
    let id=0;
    for(let i=0;i<16;i++) {
      let gray=0;
      for(let x=i*40+9;x<i*40+31;x++){
        const p=x*4;
        gray+=.299*pixels[p]+.587*pixels[p+1]+.114*pixels[p+2];
      }
      gray/=22;
      const bit=(expected>>(7-i))&1;
      if(i<8) id=(id<<1)|(gray>127.5);
      const target=i<8?(bit?229.5:25.5):(i-8)*255/7;
      const error=Math.abs(gray-target);
      sum+=error;
      peak=Math.max(peak,error);
    }
    if(id!==expected) wrong++;
    ids++;
    if (last.has(row)) gaps.push(at-last.get(row));
    last.set(row,at);
    actual.add(row);
  });
  const stream=new Stream(()=>{throw Error('Unexpected 0x56');},null,null,packet=>{
    if(clock) now=(clock[stream.signalLines-1]-5000)/1000;
    pal=packet.pal;
    mode=packet.coded?(packet.fine?'fine':'coded'):'samples';
    if(prev && prev.field===packet.field && prev.lower===packet.lower && prev.y+1===packet.y && packet.y%2) pair+=2;
    prev=packet;
    if(picture.put(packet,now)) good++;
  });
  let now=0;
  const start=performance.now();
  for(let i=0;i<bytes.length;i+=512) {
    now=(i+512)*ms/bytes.length;
    stream.push(bytes.subarray(i,i+512));
  }
  picture.flush();
  const cost=performance.now()-start;
  gaps.sort((a,b)=>a-b);
  const gap=p=>gaps.length?Math.round(gaps[Math.floor((gaps.length-1)*p)]):null;
  const report={
    source:basename(file),clock:clock?'simulated send':'estimated from bytes',mode,standard:pal?'PAL':'NTSC',ms,bytes:bytes.length,kBps:Math.round(bytes.length/ms),
    parsed:stream.signalLines,bad:stream.bad,decoded:good,painted:ids,wrong,
    rows:actual.size,height:picture.height,pairsPercent:Math.round(pair*100/Math.max(1,ids)),
    grayMAE:+(sum/(16*ids)).toFixed(2),grayPeak:+peak.toFixed(1),
    lineHz:Math.round(ids*1000/ms),equivHz:+(ids*1000/ms/picture.height).toFixed(2),
    gapMs:[gap(.5),gap(.95),gap(1)],cpuMs:Math.round(cost)
  };
  console.log(JSON.stringify(report));
  if((clock && (clock.length!==ids || !clock.every(Number.isFinite))) || stream.bad || !ids || good!==ids || stream.signalLines!==ids || picture.damaged || wrong>ids*.005) process.exitCode=1;
}
