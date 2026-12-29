// Read a C5 recording without opening a device or writing any pictures.
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {Stream} from '../stream.mjs';

// Count distinct luma rows per consecutive picture number. The number wraps at 255.
// A histogram keeps memory proportional to the number of rows, even on long runs.
export async function measure(chunks, times) {
  let width, height, previous, seen, counts, rows=0, bytes=0, pictures=0;
  const finish=()=>{
    if (!rows) return;
    counts[rows]++;
    pictures++;
    seen.fill(0);
    rows=0;
  };
  const decoder=new Stream(row=>{
    if (!height) {
      width=row.width;
      height=row.height;
      counts=new Float64Array(height+1);
      seen=new Uint8Array(height);
    }
    if (row.width!==width || row.height!==height) throw Error('Split the capture at size changes');
    if (row.seq!==previous) finish();
    previous=row.seq;
    if (!seen[row.y]) {
      seen[row.y]=1;
      rows++;
    }
  });
  for await (const chunk of chunks) {
    bytes+=chunk.byteLength;
    decoder.push(chunk);
  }
  finish();
  if (!pictures) throw Error('No valid brightness rows');
  const rank=k=>{
    for (let n=1;n<=height;n++) if ((k-=counts[n])<0) return n;
  };
  const stats={width,height,bytes,brightnessRows:decoder.good,colorRows:decoder.colorRows,
    crcErrors:decoder.bad,invalidHeaders:decoder.invalid,pictures,complete:counts[height],
    atLeast90Percent:counts.slice(Math.ceil(height*.9)).reduce((a,b)=>a+b,0),
    medianRows:(rank(Math.floor((pictures-1)/2))+rank(Math.floor(pictures/2)))/2};
  if (times) {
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
    Object.assign(stats,{seconds,bytesPerSecond:bytes/seconds,
      rowEquivalentHz:decoder.good/height/seconds});
  }
  return stats;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [data,clock,other]=process.argv.slice(2);
  if (!data || other) throw Error('Use node web/tests/recording.mjs video.bin [video.times]');
  // Open the optional clock lazily, after checking the video.
  async function* lines() {
    const input=createReadStream(clock,{encoding:'utf8'});
    try { yield* createInterface({input,crlfDelay:Infinity}); }
    finally { input.destroy(); }
  }
  const result=await measure(createReadStream(data),clock ? lines() : null);
  console.log(JSON.stringify(result,null,2));
}
