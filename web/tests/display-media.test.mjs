// SPDX-License-Identifier: GPL-3.0-only
// Artificial data only. Web Serial is never requested outside the local stub.
import assert from 'node:assert/strict';
import test from 'node:test';
import {DisplayLink,displayEvent,canPrepare} from '../display-link.mjs';
import {VIDEO,FILES,CONTROL,CHUNK,Pictures,mediaEvent,fetchRecording,validRecording,fileName} from '../display-media.mjs';

const base='LCD_STATE v=1 chan=B1 mhz=5733 wide=1 gray=0 auto=0 scan=0 sync=0 test=0 fps=0.0 sd=29822 fs=3 canfmt=1 busy=0 rec=0 sec=0 file=0 meter=1 signal=-1 frames=0 mute=0 page=0';
const stateLine=(mode,extra={})=>{
  let line=base+' media=1 mode='+mode+' sent=19 drops=2';
  for(const [name,value] of Object.entries(extra))line=line.replace(new RegExp(' '+name+'=[^ ]+'),' '+name+'='+value);
  return line;
};
const hex=n=>n.toString(16).padStart(8,'0');
function packet(kind,id,at,data){
  const body=data.subarray(at,at+512);
  const key=[kind,hex(id),hex(at),hex(data.length)].join(' ');
  let sum=-1;
  for(const c of Buffer.concat([Buffer.from(key),body])){
    sum^=c;
    for(let i=0;i<8;i++)sum=(sum>>>1)^((sum&1)?0xedb88320:0);
  }
  return 'LCD_DATA '+key+' '+hex(~sum>>>0)+' '+body.toString('base64');
}
function picture(blocks=2){
  const d=Buffer.alloc(512*blocks,17);
  d.write('00dc');d.writeUInt32LE(d.length-8,4);
  d.writeUInt16BE(0xffd8,8);d.writeUInt16BE(0xffd9,d.length-2);
  return d;
}
function recording(frames=2){
  const pic=picture(), length=pic.length, index=512+frames*length;
  const b=Buffer.alloc(index+8+frames*16);
  const put=(at,n)=>b.writeUInt32LE(n,at);
  b.write('RIFF');put(4,b.length-8);b.write('AVI LIST',8);put(32,33333);put(44,16);
  put(48,frames);put(64,224);put(68,168);b.write('vidsMJPG',108);put(140,frames);
  b.write('MJPG',188);put(504,4+frames*length);b.write('movi',508);
  b.write('idx1',index);put(index+4,16*frames);
  for(let i=0;i<frames;i++){
    pic.copy(b,512+length*i);
    const p=index+8+i*16;
    b.write('00dc',p);put(p+4,16);put(p+8,4+length*i);put(p+12,length-8);
  }
  const ms=Math.round(frames*33333/1000);
  const line='LCD_FILE id=00002 size='+b.length+' frames='+frames+' ms='+ms;
  return {b,index,line,file:mediaEvent(line)};
}
function connection(mode,props={}){
  const writes=[],events=[];
  const link=new DisplayLink(e=>events.push(e),()=>{});
  link.writer={async write(b){writes.push(new TextDecoder().decode(b).trim());}};
  const feed=line=>{const e=displayEvent(line);if(e)link.accept(e);};
  const ack=(name,status='OK')=>feed('LCD_ACK cmd='+name+' result='+status);
  feed(mode===null?base:stateLine(mode,props));
  return {link,feed,writes,ack,events};
}

test('boot logo extends discovery only once and cannot enable controls',async t=>{
  const line='LCD_RX ready=0 chan=A1 freq=5865 scan=0 sig=0 sync=0 on=0 wide=0 test=0 gray=0 ms=0 fps=0.0 ok=0 target=0 rows=0 lost=0 stale=0 full=0 over=0 spi=0 color=0 fill=0 defer=0 sd=29822 read=1 fs=3 mount=0 t_us=22415 heap=131760 min=131760';
  const events=[],deadlines=[],writes=[];
  const link=new DisplayLink(e=>events.push(e.kind),()=>{});
  t.after(()=>link.close());
  link.writer={async write(b){writes.push(b);}};
  link.deadline=n=>deadlines.push(n);
  for(const bad of [line.slice(0,50),line.replace('5865','5733'),line.replace('ready=0','ready=1')])
    assert.equal(displayEvent(bad),undefined);
  link.accept(displayEvent(line));link.accept(displayEvent(line));
  assert.deepEqual(events,['boot']);
  assert.deepEqual(deadlines,[10000]);
  await assert.rejects(link.send('MODE VIDEO'),/lost/);
  assert.equal(writes.length,0);
  link.accept(displayEvent(stateLine(CONTROL)));link.accept(displayEvent(line));
  assert.deepEqual(deadlines,[10000,5100]);
  assert.deepEqual(events,['boot','state']);
});

test('C5 media is negotiated, never inferred from old beacons or generic USB',async t=>{
  const {link,feed,writes,ack}=connection(null);
  t.after(()=>link.close());
  for(const input of ['MODE VIDEO','LIST 0','CLOSE','TEST','READ 00002 0'])
    await assert.rejects(link.send(input),/INVALID/);
  assert.equal(writes.length,0);
  for(const s of [base+' mode=1',stateLine(3),stateLine(1,{sent:'x'}),stateLine(1,{media:2}),stateLine(1,{drops:4294967296})])
    assert.equal(displayEvent(s),undefined);
  feed(stateLine(CONTROL));
  assert.ok(link.state.media&&canPrepare(link.state));
  for(const bad of ['MODE video','MODE CONTROL\r','MODE VIDEO\n:START','MODE FILES ','KEEP','LIST 00000','READ 00001 0'])
    await assert.rejects(link.send(bad),/INVALID/);
  const op=link.send('MODE VIDEO');
  ack('MODE');
  assert.ok(link.pending,'mode ACK must wait for the matching beacon');
  feed(stateLine(CONTROL));assert.ok(link.pending);
  feed(stateLine(VIDEO));await op;
  assert.ok(!canPrepare(link.state));
  await assert.rejects(link.send('PREPARE'),/DENIED/);
  feed(stateLine(VIDEO,{rec:1}));
  await assert.rejects(link.send('MODE FILES'),/BUSY/);
  await assert.rejects(link.send('TEST'),/BUSY/);
  feed(stateLine(VIDEO,{test:1}));
  await assert.rejects(link.send('MODE FILES'),/BUSY/);
  feed(stateLine(VIDEO,{sd:0,fs:0}));
  await assert.rejects(link.send('MODE FILES'),/NO_FS/);
  const pattern=link.send('TEST');ack('TEST');await pattern;
  await link.close();
  assert.deepEqual(writes,[':MODE VIDEO',':TEST',':MODE CONTROL']);
});

test('C5 CRC protects identity, offsets, length and content across USB fragmentation',()=>{
  const b=picture();
  const p=packet('V',4,0,b), q=packet('V',4,512,b);
  assert.equal(p.length,731);
  for(const damaged of [p.slice(0,-1),p.replace('00000004','00000005'),p.replace(' V ',' F '),
    p.replace('00000000','00000200'),p.replace('00000400','00000600'),
    p.slice(0,-3)+'AB=',p.slice(0,92)+'#'+p.slice(93),p+' ',p.repeat(3)])assert.equal(displayEvent(damaged),undefined);
  const decoder=new Pictures();
  const push=line=>decoder.push(displayEvent(line));
  assert.equal(push(q),undefined);
  assert.equal(push(p),undefined);
  assert.equal(push(packet('V',5,512,b)),undefined);
  assert.equal(push(q),undefined);
  assert.equal(push(p),undefined);
  assert.deepEqual(Buffer.from(push(q)),b.subarray(8));
  for(const at of [0,4,8,b.length-1]){
    const x=Buffer.from(b);x[at]^=1;
    push(packet('V',6,0,x));assert.equal(push(packet('V',6,512,x)),undefined);
  }
  assert.ok(push(packet('V',0,0,picture(21)))===undefined);
  assert.equal(displayEvent(packet('V',1,0,picture(22))),undefined);
});

test('C5 incomplete frames are dropped and stale video cannot survive a channel or mode switch',async t=>{
  const {link,feed,events}=connection(VIDEO);
  t.after(()=>link.close());
  const b=picture(), a=packet('V',1,0,b), z=packet('V',1,512,b);
  const preview=()=>events.filter(e=>e.kind==='preview');
  feed(a);feed(z);assert.equal(preview().length,0);
  feed(stateLine(VIDEO,{test:1}));feed(a);feed(z);
  assert.equal(preview().length,1);
  feed(a);feed(stateLine(VIDEO,{sync:1}));feed(z);
  feed(a);feed(stateLine(VIDEO,{sync:1,chan:'B2',mhz:5752}));feed(z);
  feed(a);feed('LCD_STEP chan=B1 mhz=5733');feed(z);
  feed(stateLine(FILES));feed(a);feed(z);
  assert.equal(preview().length,1);
  assert.ok(!events.some(e=>e.kind==='picture'));
});

test('C5 parser resynchronizes after incomplete text, oversized lines and a bad video sector',async t=>{
  let add;
  const events=[],link=new DisplayLink(e=>events.push(e),()=>{});
  t.after(()=>link.close());
  const port={
    getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),
    async open(){
      this.readable=new ReadableStream({start(c){add=s=>c.enqueue(new TextEncoder().encode(s));}});
      this.writable=new WritableStream({write(){}});
    },async close(){},
  };
  await link.choose({requestPort:async()=>port});
  const b=picture(), p=packet('V',7,0,b), q=packet('V',7,512,b);
  const wire=[base.slice(0,50),'X'.repeat(916),stateLine(VIDEO,{test:1}),p,q.slice(0,100),p,
    stateLine(VIDEO,{test:1,sent:21}),q,stateLine(CONTROL),''].join('\r\n');
  for(let i=0;i<wire.length;i+=21)add(wire.slice(i,i+21));
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(events.map(e=>e.kind),['state','state','preview','state']);
  assert.equal(link.state.mode,CONTROL);
  await link.close();
  assert.equal(port.readable.locked||port.writable.locked,false);
});

test('C5 directory pages reject missing or repeated entries and a nonadvancing cursor',async t=>{
  const {link,feed,ack}=connection(FILES);
  t.after(()=>link.close());
  const {line}=recording();
  assert.equal(fileName(2),'FPV00002.AVI');
  for(const bad of [line.replace('00002','00000'),line.replace('frames=2','frames=3'),
    line.replace('id=00002','id=../02'),'LCD_LIST count=9 next=7 ignored=0',
    'LCD_LIST count=0 next=65536 ignored=0'])assert.equal(displayEvent(bad),undefined);
  for(const op of ['SET B1 1 0 0 1','PREPARE','SCAN','START','LIST 65536','READ 00000 0',
    'READ 00002 1','READ 2 0','READ 00002 -5','READ ../02 0','READ 00001 30015488','READ 00001 0\n'])
    await assert.rejects(link.send(op),/INVALID/);
  for(const items of [[],[line,line],[line,'LCD_LIST count=1 next=0 ignored=1']]){
    const read=link.send('LIST 32');
    items.forEach(feed);feed('LCD_LIST count=1 next=0 ignored=0');ack('LIST');
    await assert.rejects(read,/INCOMPLETE/);
  }
  const same=link.send('LIST 32');
  feed('LCD_LIST count=0 next=32 ignored=16');ack('LIST');await assert.rejects(same,/INCOMPLETE/);
  const ok=link.send('LIST 8');
  feed(line);feed('LCD_LIST count=1 next=24 ignored=15');ack('LIST');
  const page=await ok;
  assert.equal(page.next,24);assert.equal(page.items.length,1);
});

test('C5 range assembly checks sequence and final short sector before resolving',async t=>{
  const {link,feed,ack}=connection(FILES);
  t.after(()=>link.close());
  const {b}=recording();
  const packets=[];
  for(let i=0;i<b.length;i+=512)packets.push(packet('F',2,i,b));
  for(const body of [packets.slice(0,-1),packets.slice(1),[packets[0],...packets],[packet('F',3,0,b),...packets.slice(1)]]){
    const op=link.send('READ 00002 0');
    body.forEach(feed);ack('READ');await assert.rejects(op,/INCOMPLETE/);
  }
  const read=link.send('READ 00002 0');
  packets.forEach(feed);ack('READ');
  assert.deepEqual(Buffer.from((await read).data),b);
  const op=link.send('READ 00002 0');packets.forEach(feed);feed(stateLine(CONTROL));ack('READ');
  await assert.rejects(op,/INCOMPLETE/);
});

test('C5 AVI cannot be saved with a torn header, wrong duration, JPEG boundary, index or trailer',()=>{
  const {b,file,index}=recording(36);
  assert.ok(validRecording(b,file));
  assert.ok(!validRecording(b,{...file,ms:123}));
  assert.ok(!validRecording(b.subarray(0,b.length-1),file));
  for(const k of [0,4,12,32,44,48,64,68,108,140,188,504,508,512,516,520,1535,index,index+4,index+8,index+16,index+20,b.length-4]){
    const x=Buffer.from(b);x[k]^=16;
    assert.equal(validRecording(x,file),false,'offset '+k);
  }
});

test('C5 file copy retries only incomplete ranges, closes on cancellation and never returns a partial AVI',async()=>{
  const {b,file}=recording(65);
  for(const kind of ['ok','cancel','unplug','bad','card']){
    const abort=new AbortController(),writes=[],progress=[];
    const link={closed:false,state:{mode:FILES},async send(cmd){
      writes.push(cmd);if(cmd==='CLOSE')return;
      if(kind==='card')throw Error('CARD');
      if(kind==='bad'||writes.length===1)throw Error('INCOMPLETE');
      const at=+cmd.split(' ')[2];
      if(kind==='unplug')link.closed=true;
      return {size:b.length,data:b.subarray(at,at+CHUNK)};
    }};
    const op=fetchRecording(link,file,abort.signal,n=>{progress.push(n);if(kind==='cancel')abort.abort();});
    if(kind==='ok'){
      assert.deepEqual(Buffer.from(await op),b);
      assert.deepEqual(progress,[CHUNK,CHUNK*2,b.length]);
      assert.deepEqual(writes,['READ 00002 0','READ 00002 0','READ 00002 32768','READ 00002 65536','CLOSE']);
    }else{
      await assert.rejects(op,new RegExp(({bad:'INCOMPLETE',card:'CARD',cancel:'CANCELED',unplug:'lost'})[kind]));
      if(kind!=='unplug')assert.equal(writes.at(-1),'CLOSE');
      if(kind==='card')assert.equal(writes.length,2);
      if(kind==='bad')assert.equal(writes.length,4);
    }
  }
});
