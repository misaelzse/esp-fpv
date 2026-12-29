// Inspect raw C5 test-card captures without opening the port. Never print
// status text, identifiers or picture data. A file contains no host clock.
import {createReadStream} from 'node:fs';
import {basename} from 'node:path';
import {Stream,Picture} from '../stream.mjs';

if(!process.argv[2]) throw new Error('Supply one or more .stream files');
for(const file of process.argv.slice(2)){
  const picture=new Picture();
  let sequences=0,last,cut=0;
  const formats=new Set();
  const stream=new Stream(row=>{
    const key=[row.width,row.height,row.pal?'PAL':'NTSC',row.four?4:8].join('/');
    formats.add(key);
    if(last!==key || row.seq!==picture.seq){
      if(sequences>1 && picture.rows!==picture.height) cut++;
      last=key;
      sequences++;
    }
    picture.put(row);
  },()=>{},()=>{});
  for await(const bytes of createReadStream(file,{highWaterMark:4093})) stream.push(bytes);
  console.log(JSON.stringify({file:basename(file),formats:[...formats],valid:stream.good,
    color:stream.colorRows,crc:stream.bad,invalid:stream.invalid,sequences,complete:picture.frames,
    incompleteInterior:cut,trailingBytes:stream.length}));
}
