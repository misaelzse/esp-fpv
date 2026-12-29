// Count received C5 rows without opening a device or writing any pictures.
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {Stream} from '../stream.mjs';

function distribution(counts) {
  const height=counts.length-1;
  const pictures=counts.reduce((n,count)=>n+count,0);
  const rank=k=>{
    for(let n=1;n<=height;n++) if ((k-=counts[n])<0) return n;
  };
  return {pictures,complete:counts[height],
    atLeast90Percent:counts.slice(Math.ceil(height*.9)).reduce((a,b)=>a+b,0),
    medianRows:pictures ? (rank(Math.floor((pictures-1)/2))+rank(Math.floor(pictures/2)))/2 : null};
}

// Read counters scale with the number of actual formats, never the recording
// duration. Retain one row set and delay the interior tally by one picture.
// The first and last IDs of each run may have been cut by the recorder.
function coverage({width,height,pal,four}) {
  const counts=new Float64Array(height+1), interior=new Float64Array(height+1);
  const seen=new Uint8Array(height);
  let runs=0, brightnessRows=0, repeatedRows=0;
  let id=null, size=0, prior=0, inRun=0;
  function finish() {
    if (!size) return;
    counts[size]++;
    if (inRun>=2) interior[prior]++;
    prior=size;
    inRun++;
    seen.fill(0);
    size=0;
  }
  return {
    accept(row) {
      if (row.seq!==id) finish();
      if (id===null) runs++;
      id=row.seq;
      brightnessRows++;
      if (seen[row.y]) repeatedRows++;
      else { seen[row.y]=1; size++; }
    },
    close() {finish(); inRun=0; prior=0; id=null;},
    summary() {
      return {width,height,standard:pal?'PAL':'NTSC',bits:four?4:8,runs,brightnessRows,repeatedRows,
        ...distribution(counts),interior:distribution(interior)};
    },
  };
}

async function duration(times,bytes) {
  let total=0, seconds=0;
  for await (const line of times) {
    if (!line.trim()) continue;
    const [at,size,extra]=line.trim().split(/\s+/).map(Number);
    if (!Number.isFinite(at)||at<seconds||!Number.isSafeInteger(size)||size<0||extra!==undefined)
      throw Error('Expected elapsed seconds and byte count in arrival order');
    seconds=at;
    total+=size;
  }
  if (total!==bytes || !seconds) throw Error('Timing file does not match the recording');
  return seconds;
}

async function count(chunks,times,split) {
  const groups=new Map();
  let current=null, previous='', bytes=0;
  const decoder=new Stream(row=>{
    const key=split ? [row.width,row.height,row.pal,row.four].join('/') : row.width+'/'+row.height;
    if (key!==previous) {
      if (current && !split) throw Error('Split the capture at size changes or use --by-size');
      current?.close();
      current=groups.get(key);
      if (!current) {
        if (groups.size>=128) throw Error('Too many different formats');
        current=coverage(row);
        groups.set(key,current);
      }
      previous=key;
    }
    current.accept(row);
  });
  for await (const chunk of chunks) {
    bytes+=chunk.byteLength;
    decoder.push(chunk);
  }
  if (!current) throw Error('No valid brightness rows');
  current.close();
  const totals={bytes,brightnessRows:decoder.good,colorRows:decoder.colorRows,crcErrors:decoder.bad,invalidHeaders:decoder.invalid};
  const formats=Array.from(groups.values(),g=>g.summary());
  const seconds=times ? await duration(times,bytes) : 0;
  // Timing is supplied for USB transfers, not individual decoded pictures.
  // Normalize each format's rows before summing over the entire elapsed time.
  const clock=seconds ? {seconds,bytesPerSecond:bytes/seconds,
    rowEquivalentHz:formats.reduce((sum,f)=>sum+f.brightnessRows/f.height,0)/seconds} : {};
  if (split) {
    if (seconds) clock.completePerSecond=formats.reduce((sum,f)=>sum+f.complete,0)/seconds;
    return {...totals,...clock,formats};
  }
  const {width,height,pictures,complete,atLeast90Percent,medianRows}=formats[0];
  return {width,height,...totals,pictures,complete,atLeast90Percent,medianRows,...clock};
}

export const measure=(chunks,times)=>count(chunks,times,false);
export const measureBySize=(chunks,times)=>count(chunks,times,true);

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const split=process.argv[2]==='--by-size';
  const [data,clock,other]=process.argv.slice(split?3:2);
  if (!data || other) throw Error('Use node web/tests/recording.mjs [--by-size] video.bin [video.times]');
  async function* lines() {
    const input=createReadStream(clock,{encoding:'utf8'});
    try { yield* createInterface({input,crlfDelay:Infinity}); }
    finally { input.destroy(); }
  }
  const result=await count(createReadStream(data),clock ? lines() : null,split);
  console.log(JSON.stringify(result,null,2));
}
