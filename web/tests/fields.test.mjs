import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Picture,Stream,Receiver} from '../stream.mjs';
import {fieldsOf} from '../color.mjs';
import {PictureLook} from '../look.mjs';
import {schedules,field} from './fields.mjs';

for(const schedule of schedules) for(const pal of [false,true]) {
  const [width,ntsc,lines,spread,profile]=schedule;
  const height=pal ? lines : ntsc;
  const color=!pal && (height===240 || width===160);
  test(width+' × '+height+' '+profile+' has complete pictures across fields and sequence wrap',()=>{
    assert.equal(fieldsOf(width,height,pal),spread);
    assert.equal(fieldsOf(width,height,!pal),0);
    const pic=new Picture(), look=new PictureLook(), output=new Uint8ClampedArray(width*height*4);
    const gray=new Uint8ClampedArray(output.length);
    look.steady=true;
    let now=0,cells=0;
    const stream=new Stream(row=>{
      pic.put(row,now);look.row(pic,row.y);
    },()=>{},packet=>{
      assert.ok(pic.putColor(packet,now));cells++;
    });
    const steps=[3,21,1,512,8,11,640,2048,13];
    let n=0;
    for(let i=0;i<3*spread;i++){
      now=i*(pal?20:1000/60);
      const bytes=field(schedule,i,{pal,color});
      for(let off=0;off<bytes.length;){
        const end=off+steps[n++%steps.length];
        stream.push(bytes.subarray(off,end));
        off=end;
      }
      assert.equal(pic.frames,Math.floor((i+1)/spread));
      look.paint(pic,output,true,color?now:null,1);
      pic.uploaded();
    }
    assert.equal(pic.seq,0);
    assert.equal(pic.totalRows,3*height);
    assert.equal(pic.drawnRows,3*height);
    assert.equal(stream.bad,0);
    assert.equal(stream.invalid,0);
    assert.equal(cells,color?3*height/4:0);
    look.paint(pic,gray,false,null);
    const difference=image=>{
      let max=0;
      for(let x=0;x<image.length;x+=4) max=Math.max(max,Math.abs(image[x]-image[x+2]));
      return max;
    };
    assert.equal(difference(pic.rgba),0,'color must not modify the raw picture');
    assert.equal(difference(gray),0);
    if(color) {
      assert.ok(pic.chroma.fresh(now));
      assert.ok(difference(output)>12,'the color signal must reach the display');
      assert.ok(!pic.chroma.fresh(now+401));
    }
    const rx=new Receiver(()=>{});
    rx.line('C5VRX5 version=5.0.0-usbvideo'+(ntsc===240?23:21),0);
    rx.line('USBVIDEO on '+width+'x'+lines+'/'+ntsc+' 4bit mode='+profile+' auto=0 test=0',1);
    assert.equal(rx.profiles.mode,profile);
    assert.ok(rx.profiles.supported);
  });
}

test('no chroma carries over when a board changes size or standard',()=>{
  let pic=new Picture(),at=0;
  const stream=new Stream(row=>pic.put(row,at),()=>{},color=>pic.putColor(color,at));
  stream.push(field(schedules[3],0,{color:true}));
  assert.ok(pic.chroma.fresh(at));
  for(const [format,pal] of [[4,false],[4,true],[0,false]]){
    at+=20;
    stream.push(field(schedules[format],0,{pal,color:false}));
    assert.ok(!pic.chroma?.fresh(at));
  }
});
