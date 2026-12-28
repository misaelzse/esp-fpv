import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PictureLook} from '../look.mjs';
import {Picture} from '../stream.mjs';

test('stale rows cannot set exposure and a narrow active strip keeps the last gain',()=>{
  const p=new Picture(),look=new PictureLook();
  look.auto=true;
  const refresh=(seq,count,level,time)=>{
    for(let y=0;y<count;y++) {
      p.put({width:32,height:120,four:true,pal:false,seq,y,pixels:new Uint8Array(16).fill(level*17)},time);
      look.row(p,y);
    }
    look.paint(p,new Uint8ClampedArray(p.rgba.length));
  };
  refresh(1,120,4,0);
  assert.equal(look.low,68);
  refresh(2,24,8,500);
  assert.equal(look.low,68);
  refresh(3,84,8,900);
  assert(Math.abs(look.low-74.8)<.01);
  assert.equal(look.high,look.low);
});

function picture(...gray) {
  return {width:gray.length,seq:1,rgba:Uint8ClampedArray.from(gray.flatMap(v=>[v,v,v,255]))};
}
function paint(look,pic) {
  const result = new Uint8ClampedArray(pic.rgba.length);
  look.paint(pic,result);
  return [...result];
}

test('display palettes leave the input unchanged and map the darkest and brightest pixels',()=>{
  const look=new PictureLook(), pic=picture(0,255), source=[...pic.rgba];
  assert(!look.active);
  assert.deepEqual(paint(look,pic),source);
  look.palette='color';
  assert.deepEqual(paint(look,pic),[5,5,26,255,252,253,191,255]);
  look.palette='night';
  assert.deepEqual(paint(look,pic),[0,0,0,255,217,255,217,255]);
  assert.deepEqual([...pic.rgba],source);
});

test('auto contrast respects flat fields, smooths the next frame and forgets the previous source',()=>{
  const look=new PictureLook();
  look.auto=true;
  assert.deepEqual(paint(look,picture(50,50)),[50,50,50,255,50,50,50,255]);
  const pic=picture(80,180);
  assert.deepEqual(paint(look,pic),[0,0,0,255,255,255,255,255]);
  pic.rgba.set([90,90,90,255]); pic.seq++;
  const next=paint(look,pic)[0];
  assert(next>0 && next<90);
  assert.equal(paint(look,picture(90,190))[0],0);
});

test('steady blends noise only in the new row, leaves motion sharp, and clears on channel change',()=>{
  const look=new PictureLook(), pic=picture(90,90,90,90);
  pic.width=2;
  look.steady=true;
  look.row(pic,0);
  pic.rgba.set(picture(100,200,100,100).rgba);
  look.row(pic,0);
  const first=paint(look,pic);
  assert(first[0]>90 && first[0]<100);
  assert.equal(first[4],200);
  assert.equal(first[8],90);
  assert.deepEqual(paint(look,pic),first);
  assert.equal(paint(look,picture(100,100))[0],100);
  assert.equal(pic.rgba[0],100);
});

function field(width,height) {
  const rgba=new Uint8ClampedArray(width*height*4);
  for(let i=3;i<rgba.length;i+=4)rgba[i]=255;
  return {width,height,rgba,seq:0,seen:new Uint8Array(height)};
}
function line(look,pic,y,sample) {
  const offset=y*pic.width;
  for(let x=0;x<pic.width;x++) {
    const v=sample(x);
    const i=(offset+x)*4;
    pic.rgba[i]=pic.rgba[i+1]=pic.rgba[i+2]=v;
  }
  pic.seen[y]=1;
  look.row(pic,y);
}
function pixel(data,width,x,y) {return data[(y*width+x)*4]}

test('each new row appears at full intensity while absent rows stay black',()=>{
  const look=new PictureLook(), pic=field(160,120), dest=new Uint8ClampedArray(pic.rgba.length);
  look.steady=true;
  line(look,pic,79,x=>x%16*17);
  look.paint(pic,dest,true);
  assert.deepEqual(dest,pic.rgba);
  line(look,pic,6,()=>17);
  assert.deepEqual(look.paint(pic,dest,true),{top:5,height:3});
  assert.deepEqual(dest,pic.rgba);
  assert.equal(look.paint(pic,dest,true),null);
  pic.seq++;
  line(look,pic,7,()=>34);
  look.paint(pic,dest,true);
  assert.equal(pixel(dest,160,5,7),34);
  assert.equal(pixel(dest,160,5,6),17);
  assert.equal(pixel(dest,160,5,79),85);
  assert.equal(pixel(dest,160,5,8),0);
});

test('surrounded spikes disappear but a 1px cross and diagonal remain intact',()=>{
  const look=new PictureLook(), pic=field(32,24), dest=new Uint8ClampedArray(pic.rgba.length);
  look.steady=true;
  for (let y=0;y<pic.height;y++) line(look,pic,y,x=>{
    if(x===3||y===4||x===y+8)return 255;
    if(y===12&&x===7)return 255;
    if(y===17&&x===12)return 0;
    return 119;
  });
  const original=pic.rgba.slice();
  look.paint(pic,dest);
  for (let y=0;y<pic.height;y++)for(let x=0;x<pic.width;x++) {
    if(x===3||y===4||x===y+8)assert.equal(pixel(dest,32,x,y),255);
  }
  assert.equal(pixel(dest,32,7,12),pixel(dest,32,6,12));
  assert.equal(pixel(dest,32,12,17),pixel(dest,32,13,17));
  assert.deepEqual(pic.rgba,original);
});

test('a source or resolution change discards history, including unrefreshed rows',()=>{
  const look=new PictureLook();
  look.steady=true;
  for(const [width,value] of [[320,255],[160,238],[160,221],[320,204]]){
    const pic=field(width,width*3/4);
    line(look,pic,0,()=>value);
    const dest=new Uint8ClampedArray(pic.rgba.length);
    look.paint(pic,dest,true);
    assert.deepEqual(dest,pic.rgba);
    line(look,pic,1,()=>value);
  }
});

test('gentle contrast rejects isolated extremes and never stretches a flat field',()=>{
  const look=new PictureLook(), pic=field(160,120), dest=new Uint8ClampedArray(pic.rgba.length);
  look.steady=true;
  for(let y=0;y<120;y++)line(look,pic,y,x=>y===0&&x<8 ? (x?0:255) : x<80 ? 85 : 170);
  look.paint(pic,dest,true);
  const span=pixel(dest,160,100,60)-pixel(dest,160,40,60);
  assert(span>85&&span<106);
  const flat=field(160,120);
  for(let y=0;y<120;y++)line(look,flat,y,()=>102);
  look.paint(flat,dest,true);
  assert.deepEqual(dest,flat.rgba);
});

test('stationary 4-bit flicker is damped, moving bright edges appear on the incoming row',()=>{
  const look=new PictureLook(), pic=field(160,120), dest=new Uint8ClampedArray(pic.rgba.length);
  look.steady=true;
  let previous;
  for(let n=0;n<12;n++){
    pic.seq=n;
    for(let y=0;y<120;y++)line(look,pic,y,x=>x>=20+n&&x<40+n ? 255 : 102+17*(n%2?1:-1));
    look.paint(pic,dest,true);
    assert.equal(pixel(dest,160,39+n,41),255);
    // Contrast remaps the display. Inspect the temporal estimate before that step.
    if(n>0)assert.equal(look.levels[160*41+19+n],(n%2?119:85)*16);
    const brightness=pixel(dest,160,80,41);
    if(n>7)assert(Math.abs(brightness-previous)<8);
    previous=brightness;
  }
});
