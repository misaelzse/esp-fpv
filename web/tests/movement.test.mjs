import test from 'node:test';
import assert from 'node:assert/strict';
import {PictureLook as Look} from '../look.mjs';
import {W,H,makeScene,corrupt4bit,createRng} from './scenes.mjs';

function make(C=Look,w=W,h=H,four=true) {
 const pic={seq:0,width:w,height:h,four,rgba:new Uint8ClampedArray(w*h*4),seen:new Uint8Array(h)};
 const filtered=new Uint8ClampedArray(pic.rgba.length);
 const look=new C();look.steady=true;
 const v=(x,y)=>filtered[4*(y*w+x)];
 const next=()=>{pic.seen.fill(0);pic.seq++};
 const row=(y,sample)=>{
   for(let x=0;x<w;x++){
     const i=4*(y*w+x);
     pic.rgba[i]=pic.rgba[i+1]=pic.rgba[i+2]=sample(x,y);
     pic.rgba[i+3]=255;
   }
   pic.seen[y]=1;look.row(pic,y);
 };
 const draw=()=>look.paint(pic,filtered,true);
 const frame=sample=>{next();for(let y=0;y<h;y++)row(y,sample);draw()};
 return {pic,look,filtered,next,row,v,draw,frame};
}

test('A first real row is visible immediately. Unseen and wide gaps stay black',()=>{
 const m=make();m.next();m.row(50,()=>17);m.draw();
 assert.equal(m.v(0,50),17);
 assert.equal(m.v(159,50),17);
 m.row(79,()=>238);m.draw();
 for(let y=51;y<79;y++)assert.equal(m.v(72,y),0);
 assert.equal(m.v(72,50),17);
 assert.equal(m.v(72,79),238);
});

test('a settled two-step edge moves on the first sample in either direction',()=>{
 for (const [a,b] of [[102,136],[136,102]]) for (const velocity of [-3,-1,1,3]) {
   const m=make();
   for (let n=0;n<4;n++) m.frame(x=>x<55?a:b);
   for (let n=1;n<=5;n++) {
     const edge=55+velocity*n;
     m.frame(x=>x<edge?a:b);
     assert.equal(m.v(edge-1,35),a);
     assert.equal(m.v(edge,35),b);
   }
 }
});

test('recent vertical support crosses a sequence change and expires before an old row can confirm noise',()=>{
 const run=(aboveTime,now)=>{
   const m=make();
   m.pic.arrival=new Float64Array(H).fill(-Infinity);
   const put=(y,t,moving)=>{
     m.pic.arrival[y]=t;
     m.row(y,x=>moving&&x===46?136:102);
   };
   for(const t of [0,35,70]) {
     put(41,t,false);put(42,t,false);
   }
   put(41,aboveTime,true);
   m.next();
   put(42,now,true);
   m.draw();
   return m.v(46,42);
 };
 assert.equal(run(135,150),136);
 assert(run(71,160)<120,'a single unsupported step still gets filtered');
 assert.equal(run(71,200),136,'a missed group of updates discards the old level');
 assert.equal(run(71,420),136,'long pause');
});

test('Dark scene with bright strokes and black outlines cannot pin automatic gain at both extremes',()=>{
 const raw=corrupt4bit(makeScene(15,true).gt,15,createRng());
 const m=make();m.look.auto=true;m.frame((x,y)=>raw[y*W+x]);
 assert(m.look.low>0&&m.look.high<255);
 assert(m.look.high-m.look.low>80&&m.look.high-m.look.low<160);
 const before=m.pic.rgba.slice();
 m.look.steady=false;m.look.paint(m.pic,m.filtered);
 // Turning denoise off or playing a saved stream must not let the lettering
 // and its outline become the two automatic exposure endpoints again.
 assert(m.look.low>0&&m.look.high<255);
 assert(m.look.high-m.look.low>80&&m.look.high-m.look.low<160);
 for (const steady of [true,false]){
   const file=new Look(false);
   file.auto=true;file.steady=steady;
   file.paint(m.pic,m.filtered);
   assert(file.low>0&&file.high<255);
   assert(file.high-file.low>80&&file.high-file.low<160);
 }
 assert.deepEqual(m.pic.rgba,before);
});

test('A new isolated dot on a contrasting OSD and a one-pixel vertical edge move on the arriving frame',()=>{
 for(const fg of [0,255]){
   const m=make(),bg=255-fg;
   for(let n=0;n<4;n++)m.frame(()=>bg);
   for(let x=14;x<24;x++){
     m.frame((col,row)=>(col===x&&row===3)||(col===x+9&&row>=25&&row<=55)?fg:bg);
     assert.equal(m.v(x,3),fg);assert.equal(m.v(x-1,3),bg);
     for(let y=25;y<=55;y++){assert.equal(m.v(x+9,y),fg);assert.equal(m.v(x+8,y),bg)}
   }
 }
});

test('A static dot on a neutral patch persists after the second observation',()=>{
 const m=make();
 for(let n=0;n<4;n++)m.frame(()=>102);
 for(let n=0;n<2;n++)m.frame((x,y)=>x===7&&y===9?255:102);
 assert.equal(m.v(7,9),255);
});

test('A full-width moving stripe and a moving horizon keep their leading edge',()=>{
 for(const step of [1,-1,2,-2,3,-3]){
   const m=make();
   for(let n=0;n<9;n++){
     const y=52+n*step;
     m.frame((x,row)=>row===y?255:68);
     assert.equal(m.v(12,y),255,'step '+step+' frame '+n);
     assert.equal(m.v(12,y-step),68);
   }
 }
 const h=make();
 for(let n=0;n<10;n++){
   h.frame((x,row)=>row<50+n?255:0);
   assert.equal(h.v(92,49+n),255);assert.equal(h.v(92,50+n),0);
 }
});

test('A single suspect line needs two current neighbors and is never held or discarded',()=>{
 const m=make();
 for(let n=0;n<3;n++)m.frame(()=>68);
 m.next();m.row(48,()=>255);m.draw();
 assert.equal(m.v(10,48),255);
 m.row(47,()=>68);m.draw();assert.equal(m.v(10,48),255);
 m.row(49,()=>68);m.draw();
 assert(m.v(10,48)>68&&m.v(10,48)<150);
 assert.equal(m.pic.rgba[4*(48*W+10)],255);
 m.frame((x,y)=>y===48?255:68);
 assert.equal(m.v(10,48),255);
 m.frame(()=>68);
 assert.equal(m.v(10,48),68);
});

test('Channel and size changes forget both temporal and spatial state',()=>{
 const model=make();
 for(let n=0;n<5;n++)model.frame(()=>255);
 for(const w of [160,320,160]){
   const clean=make(Look,w,w*3/4);
   clean.next();clean.row(20,()=>17);
   model.look.row(clean.pic,20);model.look.paint(clean.pic,clean.filtered,true);
   assert.equal(clean.v(9,20),17);assert.equal(clean.v(9,19),0);
 }
});

test('Only live four-bit receivers use additional temporal history',()=>{
  for (const [live,four,smooth] of [[false,true,true],[true,false,true],[true,true,false],[true,true,true]]) {
    const m=make(Look,W,H,four);
    m.look.liveInput=live;m.look.steady=smooth;
    m.frame(()=>68);
    assert.equal(!!m.look.live,live && four && smooth);
    assert.equal(m.v(52,20),68);
  }
});
