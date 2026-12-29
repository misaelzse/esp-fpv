// SPDX-License-Identifier: GPL-3.0-only
// A packet is one independently checksummed serial line. The board also
// prints status lines; a truncated sector must never become a saved video.
export const CONTROL=0, VIDEO=1, FILES=2, CHUNK=32768;
const MAX_SIZE=30000000, MAX_FRAME=10752, BLOCK=512;
const table=Uint32Array.from({length:256},(_,i)=>{
  for(let n=0;n<8;n++)i=(i>>>1)^(i&1?0xedb88320:0);
  return i;
});
function crc(header,bytes){
  let c=0xffffffff;
  for(let i=0;i<header.length;i++)c=table[(c^header.charCodeAt(i))&255]^(c>>>8);
  for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&255]^(c>>>8);
  return ~c>>>0;
}
export function mediaEvent(line){
  let p=/^LCD_FILE id=(\d{5}) size=(\d{4,8}) frames=(\d{1,4}) ms=(\d{1,8})$/.exec(line);
  if(p){
    const id=+p[1],size=+p[2],frames=+p[3],ms=+p[4];
    if(!id||!frames||frames>2688||!ms||size>MAX_SIZE||
       size<520+528*frames||size>520+(MAX_FRAME+16)*frames||(size-520-16*frames)%BLOCK)return;
    return {kind:'file',id,size,frames,ms};
  }
  p=/^LCD_LIST count=([0-8]) next=(\d{1,5}) ignored=(\d{1,5})$/.exec(line);
  if(p){
    if(+p[2]>65535||+p[3]>65535)return;
    return {kind:'list',count:+p[1],next:+p[2],ignored:+p[3]};
  }
  p=/^LCD_DATA (([VF]) ([0-9a-f]{8}) ([0-9a-f]{8}) ([0-9a-f]{8})) ([0-9a-f]{8}) ([a-zA-Z0-9+/]{2,684}={0,2})$/.exec(line);
  if(!p)return;
  const kind=p[2]==='V'?'picture':'sector';
  const id=parseInt(p[3],16),at=parseInt(p[4],16),size=parseInt(p[5],16);
  if(at>=size||at%BLOCK||size>MAX_SIZE||
      (kind==='picture'?(size%BLOCK||size>MAX_FRAME):(!id||id>99999)))return;
  const n=Math.min(BLOCK,size-at);
  if(p[7].length!==Math.ceil(n/3)*4)return;
  let raw;
  try{raw=atob(p[7]);}catch{return;}
  if(raw.length!==n)return;
  const bytes=new Uint8Array(n);
  for(let i=0;i<n;i++)bytes[i]=raw.charCodeAt(i);
  if(crc(p[1],bytes)!==parseInt(p[6],16))return;
  return {kind,id,at,size,bytes};
}

const u32=(b,p)=> (b[p]|b[p+1]<<8|b[p+2]<<16|b[p+3]<<24)>>>0;
const magic=(b,p,t)=>{for(let i=0;i<t.length;i++)if(b[p+i]!==t.charCodeAt(i))return false;return true;};
function mjpeg(b,p,size){
  return size>=BLOCK&&size<=MAX_FRAME&&!(size%BLOCK)&&p+size<=b.length&&
    magic(b,p,'00dc')&&u32(b,p+4)===size-8&&b[p+8]===255&&b[p+9]===216&&
    b[p+size-2]===255&&b[p+size-1]===217;
}

export class Pictures{
  reset(){this.buf=null;this.at=0;}
  push(packet){
    const {id,at,size,bytes}=packet;
    if(!at){this.id=id;this.buf=new Uint8Array(size);this.at=0;}
    if(!this.buf||this.id!==id||this.at!==at||this.buf.length!==size){
      this.reset();return;
    }
    this.buf.set(bytes,at);this.at+=bytes.length;
    if(this.at!==size)return;
    const data=this.buf;
    this.reset();
    if(mjpeg(data,0,size))return data.subarray(8);
  }
}

// Verify the full index and each boundary, not just the first RIFF signature.
// Each entry is relative to the movi identifier and carries a padded JPEG.
export function validRecording(b,file){
  const {size,frames}=file;
  if(b.length!==size||size>MAX_SIZE||size<1048||!frames||frames>2688||
      !magic(b,0,'RIFF')||u32(b,4)!==size-8||!magic(b,8,'AVI LIST')||
      !magic(b,108,'vidsMJPG')||!magic(b,188,'MJPG')||!magic(b,508,'movi')||
      u32(b,64)!==224||u32(b,68)!==168||u32(b,48)!==frames||u32(b,140)!==frames||
      u32(b,44)!==16||Math.round(u32(b,32)*frames/1000)!==file.ms)return false;
  const index=508+u32(b,504);
  if(index+8+frames*16!==size||!magic(b,index,'idx1')||u32(b,index+4)!==16*frames)return false;
  let pos=512;
  for(let i=0;i<frames;i++){
    const entry=index+8+i*16,length=u32(b,entry+12)+8;
    if(!magic(b,entry,'00dc')||u32(b,entry+8)+508!==pos||
        !mjpeg(b,pos,length)||pos+length>index)return false;
    pos+=length;
  }
  return pos===index;
}

export function fileName(id){return 'FPV'+String(id).padStart(5,'0')+'.AVI';}

export async function fetchRecording(link,file,signal,progress){
  if(!file||!Number.isInteger(file.id)||file.id<1||file.id>99999||
      !Number.isInteger(file.size)||file.size<1048||file.size>MAX_SIZE)throw Error('FILE');
  const output=new Uint8Array(file.size);
  const verify=()=>{
    if(signal.aborted)throw Error('CANCELED');
    if(link.closed||link.state?.mode!==FILES)throw Error('lost');
  };
  try{
    for(let at=0;at<file.size;at+=CHUNK){
      const body='READ '+String(file.id).padStart(5,'0')+' '+at;
      let part;
      // Retry a missing read-only range. Never retry writes, format or record.
      for(let attempt=0;attempt<3;attempt++){
        verify();
        try{part=await link.send(body);break;}
        catch(e){if(e.message!=='INCOMPLETE'||attempt===2)throw e;}
      }
      verify();
      if(part.size!==file.size||part.data.length!==Math.min(CHUNK,file.size-at))throw Error('INCOMPLETE');
      output.set(part.data,at);
      progress?.(at+part.data.length);
      verify();
    }
    if(!validRecording(output,file))throw Error('INCOMPLETE');
    return output;
  }finally{
    if(!link.closed&&link.state?.mode===FILES)await link.send('CLOSE').catch(()=>{});
  }
}
