// Field schedules from vidmode.c of the C5. The samples are synthetic.
import {crc16} from '../stream.mjs';

export const schedules=[
  // width, NTSC lines, PAL lines, fields/picture, profile
  [160,120,144,1,'fast'],[240,180,216,2,'normal'],
  [160,240,288,2,'fast'],[240,240,288,3,'normal'],[320,240,288,3,'sharp'],
];
const hasCell=(y,spread)=>spread===2 ? (y+(y&1)*3)%8===0 : y%4===0;
const bars=[0x88,0x6a,0xbb,0x96,0xa5,0x46,0x79,0x88];

export function field([width,ntsc,lines,spread],index,{color=false,pal=false,moving=true,lower=false}={}) {
  const height=pal?lines:ntsc,turn=index%spread;
  const seq=(Math.floor(index/spread)+254)&255;
  const result=new Uint8Array((width/2+12+52)*Math.ceil(height/spread));
  let head=0;
  const row=(y,chroma)=>{
    const size=(chroma?40:width/2)+12;
    const b=result.subarray(head,head+size);
    b.set([0xc5,0x56,1+(pal?2:0)+(chroma?4:0)+(lower?8:0),seq,y,y>>8,width,width>>8,height,height>>8]);
    const x0=width*.22+(moving?index%12:0)*width/24;
    const x1=x0+width*.12;
    const middle=y>.33*height && y<.67*height;
    if(chroma){
      for(let x=0;x<40;x++){
        const pos=width*(x+.5)/40;
        b[x+10]=middle && pos>=x0 && pos<x1 ? 0x4d : bars[Math.floor(x/5)];
      }
    } else {
      const level=x=>{
        if (y<height/9 || y>=height*8/9) return x<width/2?0:15;
        if (middle && x>=x0 && x<x1) return 12;
        return 11-Math.floor(x*8/width);
      };
      for(let x=0;x<width;x+=2) b[x/2+10]=16*level(x)+level(x+1);
    }
    const crc=crc16(b,2,size-2);
    b[size-2]=crc;b[size-1]=crc>>8;
    head+=size;
  };
  for(let y=turn;y<height;y+=spread){
    row(y,false);
    if(color && hasCell(y,spread)) row(y,true);
  }
  return result.slice(0,head);
}
