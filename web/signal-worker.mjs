// Loaded only on the first complete signal packet. Parsing on the page
// already checked lengths and CRCs. The line decoder has no USB access.
import {readSignal, SIGNAL} from './signal-packet.mjs';
import {SignalPicture} from './signal-picture.mjs';

const touched=new Uint8Array(576);
let count=0,latest=-Infinity;
const image=new SignalPicture((row,at)=>{ touched[row]=1; count++; latest=at; });

self.onmessage=({data:{batch,used,flush,output}})=>{
  const v=new DataView(batch), bytes=new Uint8Array(batch);
  const damaged=image.damaged;
  count=0;
  latest=-Infinity;
  touched.fill(0);
  for(let p=0;p<used;) {
    const at=v.getFloat64(p,true);
    const packet=readSignal(bytes,p+8);
    image.put(packet,at);
    p+=8+SIGNAL.header+packet.payload.length;
  }
  if (flush) image.flush();
  const result={count,latest,damaged:image.damaged-damaged,batch};
  const transfer=[batch];
  if(count) {
    if (!output || output.byteLength!==image.rgba.byteLength) output=new ArrayBuffer(image.rgba.byteLength);
    new Uint8ClampedArray(output).set(image.rgba);
    Object.assign(result,{touched,arrival:image.at,width:image.width,height:image.height});
  }
  if(output) { result.output=output; transfer.push(output); }
  self.postMessage(result,transfer);
};
