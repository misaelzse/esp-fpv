// Check the live picture assembler against the independent row coverage
// counter. A .stream file has no host clock. Do not print serial text or images.
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {basename} from 'node:path';
import {Stream,Picture} from '../stream.mjs';
import {measureBySize} from './recording.mjs';

if(!process.argv[2]) throw new Error('Supply one or more .stream files');
for(const file of process.argv.slice(2)){
  const picture=new Picture();
  const stream=new Stream(row=>picture.put(row));
  async function* replay(){
    for await(const bytes of createReadStream(file,{highWaterMark:4093})){
      stream.push(bytes);
      yield bytes;
    }
  }
  const data=await measureBySize(replay());
  const sum=field=>data.formats.reduce((n,f)=>n+f[field],0);
  const interior=field=>data.formats.reduce((n,f)=>n+f.interior[field],0);
  assert.equal(sum('complete'),picture.frames,'picture count differs from row coverage');
  assert.equal(data.brightnessRows,stream.good);
  console.log(JSON.stringify({file:basename(file),
    formats:data.formats.map(x=>[x.width,x.height,x.standard,x.bits].join('/')),
    valid:data.brightnessRows,color:data.colorRows,crc:data.crcErrors,invalid:data.invalidHeaders,
    sequences:sum('pictures'),complete:picture.frames,interior:interior('pictures'),
    incompleteInterior:interior('pictures')-interior('complete'),trailingBytes:stream.length}));
}
