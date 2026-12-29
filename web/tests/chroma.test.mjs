import assert from 'node:assert/strict';
import {PictureLook} from '../look.mjs';
import {test} from 'node:test';
import {ChromaPlane} from '../color.mjs';
import {crc16,Picture,Stream} from '../stream.mjs';

for (const steady of [false,true]) test('old chroma stays with a stationary edge, not the departing object, smooth='+steady,()=>{
  const pic=new Picture(),look=new PictureLook();
  look.steady=steady;
  const out=new Uint8ClampedArray(160*120*4);
  const row=(y,t,a,b=a,color=false)=>{
    const pixels=new Uint8Array(80).fill(a*17);
    pixels.fill(b*17,40);
    const info={seq:Math.floor(t/35)&255,width:160,height:120,four:true,pal:false,y};
    pic.put({...info,pixels},t);
    look.row(pic,y);
    if (color) assert(pic.putColor({...info,pixels:new Uint8Array(40).fill(0x4e)},t));
  };
  const pixel=(x,y)=>Array.from(out.slice((160*y+x)*4,(160*y+x)*4+3));
  for (let t=0;t<=140;t+=35) {
    for (let y=40;y<=44;y++) {
      // Row 42 is darker even when still. Its own prior Y is the reference.
      const v=y===42?4:8;
      row(y,t,v,v,y%4===0);
    }
    look.paint(pic,out,true,t,1);
  }
  assert(pixel(48,42)[0]-pixel(48,42)[1]>100);
  for (const t of [175,210,315,455]) {
    for (let y=40;y<=44;y++) row(y,t,4,y===42?4:8);
    const original=pic.rgba.slice();
    look.paint(pic,out,true,t,1);
    // Neither measured line still supports the old color on the left.
    // The dark, stationary horizontal stripe on the right stays colored.
    for (const y of [40,41,42,43,44]) {
      const [r,g,b]=pixel(48,y);
      assert.equal(r,g);assert.equal(g,b);
      assert(pixel(112,y)[0]-pixel(112,y)[1]>100);
    }
    assert.deepEqual(pic.rgba,original);
  }
  row(40,460,4,8,true);
  look.paint(pic,out,true,460,1);
  assert(pixel(48,40)[0]-pixel(48,40)[1]>100);
  look.paint(pic,out,true,810,1);
  const [r,g,b]=pixel(48,40);
  assert.equal(r,g);assert.equal(g,b);
});

for (const steady of [false,true]) test('stale cell cannot leave a border on untouched neighbors, smooth='+steady,()=>{
  const pic=new Picture(),look=new PictureLook();
  look.steady=steady;
  const out=new Uint8ClampedArray(160*120*4);
  const tint=(x,y)=>Math.abs(out[4*(160*y+x)]-out[4*(160*y+x)+2]);
  const info={seq:0,width:160,height:120,four:true,pal:false};
  const gray=new Uint8Array(80).fill(0x44);
  for(let y=36;y<=44;y++) {
    const pixels=y===40?gray.slice().fill(0x88,10,28):gray;
    pic.put({...info,y,pixels},0);
    look.row(pic,y);
    if (y%4===0) {
      const c=new Uint8Array(40).fill(0x88);
      if(y===40) c.fill(0x4e,5,14);
      c[22]=0xb6;
      assert(pic.putColor({...info,y,pixels:c},0));
    }
  }
  look.paint(pic,out,false,0,1);
  const border=[[18,40],[19,40],[56,40],[57,40],[44,37],[44,43]];
  for(const [x,y] of border) assert(tint(x,y)>0);
  // Only the measured Y line changes. Rows 37 and 43 need repainting too.
  for (const time of [35,70,105]) {
    const occupied=time===70;
    pic.put({...info,y:40,pixels:occupied?gray.slice().fill(0x88,10,28):gray},time);
    look.row(pic,40);
    look.paint(pic,out,true,time,1);
    for(const [x,y] of border) assert.equal(tint(x,y)>0,occupied,`${x},${y} at ${time}`);
    assert(tint(90,40)>40);
  }
});

function packet(f,y=4,seq=0,w=160,h=(f&2)?144:120) {
  const p=new Uint8Array([197,86,f,seq,y,y>>8,w,w>>8,h,h>>8,
    ...new Uint8Array(f&4?40:w/2).fill(f&4?0x6f:0x55),0,0]);
  new DataView(p.buffer).setUint16(p.length-2,crc16(p,2,p.length-2),true);
  return p;
}
function streamPicture() {
  const pic=new Picture(),accepted=[],texts=[];
  const stream=new Stream(y=>pic.put(y),s=>texts.push(s), c=>accepted.push(pic.putColor(c,100)));
  return {stream,pic,accepted,texts};
}
for(const pal of [0,2])test((pal?'PAL':'NTSC')+' handles separate fragmented Y and chroma, without increasing row count',()=>{
  const {stream,pic,accepted,texts}=streamPicture();
  const raw=new Uint8Array([...packet(1+pal),...packet(5+pal),...new TextEncoder().encode('USBVIDEO on\n')]);
  for(const n of raw)stream.push(new Uint8Array([n]));
  const copy=pic.rgba.slice();
  assert.deepEqual(accepted,[true]);
  assert.deepEqual([stream.good,stream.colorRows,pic.totalRows,pic.rows],[1,1,1,1]);
  assert.deepEqual(texts,['USBVIDEO on']);
  const dest=pic.rgba.slice(),valid=pic.seen;
  pic.chroma.apply(dest,valid,100,1);
  const px=(4*160+10)*4;
  assert(dest[px]>200 && dest[px+1]<45 && dest[px+2]<40);
  assert.deepEqual(pic.rgba,copy);
  assert.deepEqual([...dest.slice(0,4)],[0,0,0,255]);
  assert.equal(pic.chroma.values[4*40],0x6f);
});
test('an isolated chroma packet never claims video; no stale or duplicate colours after a Y change',()=>{
  const {stream:s,pic,accepted:a}=streamPicture();
  s.push(packet(5));
  assert(!pic.chroma && !s.good && !pic.width);
  s.push(packet(1,4,255));s.push(packet(7,4,255));s.push(packet(5,4,0));
  s.push(packet(1,4,0));s.push(packet(1,5,0));s.push(packet(5,4,0));
  s.push(packet(5,5,0));s.push(packet(5,5,0));
  assert.deepEqual(a,[false,false,false,false,true,false]);
  assert(pic.chroma.fresh(100));
  assert(!pic.chroma.fresh(450));
  s.push(packet(3));
  assert.equal(pic.chroma,null);
  s.push(packet(5));assert.equal(a.at(-1),false);
  s.push(packet(1,4,0,320,240));assert.equal(pic.chroma,null);
});
test('steady chroma cancels one-code flicker on flat color and follows moving edges on that packet',()=>{
  const c=new ChromaPlane(160,120),data=new Uint8Array(40);
  const y=new Uint8ClampedArray(160*120*4).fill(110);
  const valid=new Uint8Array(120);valid[0]=1;
  const pixel=steady=>{
    const dest=y.slice();
    c.apply(dest,valid,c.last,1,steady);
    return Array.from(dest.slice(0,3));
  };
  const jitter=[0,0];
  for(let n=0;n<40;n++){
    c.put(0,data.fill(n%2?0x89:0x87),n*32,y);
    if(n>8)for(const enabled of [false,true]){
      const [r,g,b]=pixel(enabled);
      jitter[Number(enabled)]+=Math.abs(r-b);
    }
  }
  assert(jitter[1]<jitter[0]*.25);
  assert.equal(c.values[0],0x89);
  c.put(0,data.fill(0xd5),1280,y); // a chromatic edge at equal brightness
  assert.deepEqual(pixel(true),pixel(false));
  y.fill(166);
  c.put(0,data.fill(0xd7),1312,y); // a moving luma edge with a small color shift
  assert.deepEqual(pixel(true),pixel(false));
  c.put(0,data.fill(0xd8),1344,y);
  assert.notDeepEqual(pixel(true),pixel(false));
  c.put(0,data.fill(0xd9),1456,y); // never blend across an outage
  assert.deepEqual(pixel(true),pixel(false));
});
test('a small sustained shade reaches half strength on the second packet at both edges and the center',()=>{
  const c=new ChromaPlane(160,120);
  const data=new Uint8Array(40).fill(0x88);
  c.put(0,data,0);
  data.fill(0x79);
  c.put(0,data,32);
  assert(c.red.every(v=>v<8.25 || v===0));
  c.put(0,data,64);
  for(const i of [0,1,19,38,39]) {
    assert(c.red[i]>8.5 && c.blue[i]<7.5);
    assert.equal(c.values[i],0x79);
  }
});
test('unsettled neighbors suppress an isolated shade without slowing a confirmed moving edge',()=>{
  const c=new ChromaPlane(160,120);
  const data=new Uint8Array(40).fill(0x88);
  c.put(0,data,0);
  data[20]=0x89;
  c.put(0,data,30);
  data[19]=0x97;data[21]=0x78;
  c.put(0,data,60);
  assert(c.red[20]<8.5);
  data.fill(0x4e,19,22);
  c.put(0,data,90);
  assert.equal(c.red[20],14);
  assert.equal(c.blue[20],4);
});
test('over a saturated scene all full-scale black and white text stays neutral, midtones stay saturated',()=>{
  const c=new ChromaPlane(160,120), valid=new Uint8Array(120); valid[0]=1;
  const raw=new Uint8ClampedArray(160*120*4);
  for (let i=0;i<160;i++) {
    const y=i%3===0?0:i%3===1?255:128;
    raw.set([y,y,y,255],i*4);
  }
  for (const code of [0x4e,0x44,0xd6]) {
    c.put(0,new Uint8Array(40).fill(code),c.last>0?c.last+500:1,raw);
    for(const smooth of [false,true]){
      const dest=raw.slice();
      c.apply(dest,valid,c.last,1,smooth);
      for(let i=0;i<160;i++){
        const rgb=dest.slice(i*4,i*4+3);
        if(i%3===2) assert(Math.max(...rgb)-Math.min(...rgb)>95);
        else assert.deepEqual(rgb,raw.slice(i*4,i*4+3));
      }
    }
  }
});
test('one-cell chroma spike is suppressed while wide edges and persistent changes track promptly',()=>{
  const c=new ChromaPlane(160,120), data=new Uint8Array(40).fill(0x88);
  c.put(0,data,0);
  data[0]=data[20]=data[39]=0xe8;
  data[9]=data[10]=0x2a;
  c.put(0,data,33);
  for (const i of [0,20,39])assert(c.blue[i]<9.3);
  assert.equal(c.blue[9],2);
  assert.equal(c.blue[10],2);
  data[20]=0x88;
  c.put(0,data,66);
  assert.equal(c.blue[0],14);
  assert.equal(c.blue[39],14);
  assert(Math.abs(c.blue[20]-8)<1);
  assert.equal(c.values[20],0x88);
});
test('steady weak signal stays smooth across slow rows but discards stale history',()=>{
  const c=new ChromaPlane(160,120),data=new Uint8Array(40);
  let err=0;
  for(let n=0;n<40;n++){
    c.put(4,data.fill(n%2?0x89:0x87),n*118);
    if(n>=10)err+=Math.abs(c.red[160]-8);
  }
  assert(err/30<.22);
  c.put(4,data.fill(0x89),39*118+350);
  assert.equal(c.red[160],9);
});
for (const steady of [false,true]) test('partial RGB repaint matches a full repaint, including late color and packet expiry, smooth='+steady,()=>{
  const width=160,height=120,look=new PictureLook(),reference=new PictureLook();
  look.steady=reference.steady=steady;
  const pic={width,height,rgba:new Uint8ClampedArray(width*height*4),four:true,pal:false,
    chroma:new ChromaPlane(160,height),seq:7,seen:new Uint8Array(height).fill(1)};
  const output=new Uint8ClampedArray(pic.rgba.length),raw=output.slice();
  const update=(y,v)=>{
    const end=(y+1)*width*4;
    for(let i=y*width*4;i<end;i+=4){
      pic.rgba[i]=pic.rgba[i+1]=pic.rgba[i+2]=v;
      pic.rgba[i+3]=255;
    }
    for (const f of [look,reference]) f.row(pic,y);
  };
  const color=(y,value,t)=>pic.chroma.put(y,new Uint8Array(40).fill(value),t,pic.rgba);
  const check=(t,band)=>{
    const input=pic.rgba.slice();
    const actual=look.paint(pic,output,true,t,.8);
    if(band!==undefined)assert.deepEqual(actual,band);
    reference.paint(pic,raw);
    pic.chroma.apply(raw,reference.valid,t,.8,steady,0,height,pic.rgba);
    assert.deepEqual(output,raw,'different at '+t);
    assert.deepEqual(pic.rgba,input);
  };
  for(let y=0;y<height;y++)update(y,102);
  color(4,0xd6,1);
  check(2,{top:0,height});
  check(3,null);
  color(50,0x4e,30);
  check(31,{top:46,height:9});
  update(51,170);
  check(33,{top:50,height:3});
  color(54,0x44,80);
  check(81,{top:50,height:9});
  color(119,0x89,301);
  check(301,{top:115,height:5});
  check(350,null);
  check(351,{top:0,height:9});
  check(380,{top:46,height:9});
  check(430,{top:50,height:9});
  color(119,0x8b,530);
  check(530,{top:115,height:5});
  check(651,null); // the previous sample at this position was superseded
  check(880,{top:115,height:5});
});
test('a dark saturated color survives a contrast curve that clips the displayed gray',()=>{
  const c=new ChromaPlane(160,120),valid=new Uint8Array(120);
  const src=new Uint8ClampedArray(160*120*4).fill(17);
  src[0]=0; valid[0]=1;
  const out=new Uint8ClampedArray(src.length).fill(5);
  c.put(0,new Uint8Array(40).fill(0xe7),1,src);
  c.apply(out,valid,2,1,true,0,1,src);
  assert.deepEqual([...out.slice(0,3)],[5,5,5]);
  assert(out[6]>170);
});
test('CRC errors and impossible chroma layouts resync onto the next valid Y and console line',()=>{
  const {stream:s,pic,accepted:a,texts}=streamPicture();
  const bad=packet(5);bad[18]^=12;
  s.push(new Uint8Array([...bad,...packet(5,2,0,320,120),...packet(7,2,0,160,120),
    ...packet(4),...packet(5,120),...packet(1),...new TextEncoder().encode('STATUS ok\n')]));
  assert.deepEqual([s.good,s.bad,s.invalid,pic.rows,a.length],[1,1,4,1,0]);
  assert.deepEqual(texts,['STATUS ok']);
});
test('chroma interpolation is centred and cannot fill absent Y or bridge a long outage',()=>{
  const c=new ChromaPlane(160,120), arr=new Uint8Array(40).fill(0x88);
  arr[1]=0x8b;c.put(0,arr,8);
  c.put(4,arr.fill(0x89),8);
  const valid=new Uint8Array(120).fill(1);
  valid[1]=0;
  const pixels=new Uint8ClampedArray(160*120*4).fill(128);
  const at=(y,x)=>(y*160+x)*4;
  c.apply(pixels,valid,8,1);
  assert.equal(pixels[at(0,0)],128);
  assert(pixels[at(0,2)]<pixels[at(0,4)]&&pixels[at(0,4)]<pixels[at(0,5)]);
  assert.equal(pixels[at(1,5)],128);
  assert(pixels[at(0,5)]>pixels[at(2,5)]&&pixels[at(2,5)]>pixels[at(4,5)]);
  assert.equal(pixels[at(10,5)],128);
  c.put(40,arr,500);pixels.fill(128);c.apply(pixels,valid,500,1);
  assert.equal(pixels[at(4,5)],128);
  assert(pixels[at(40,5)]>128);
  pixels.fill(128);c.apply(pixels,valid,502,0);
  assert(pixels.every(v=>v===128));
});
