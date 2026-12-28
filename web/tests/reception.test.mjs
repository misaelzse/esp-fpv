import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Receiver, Stream, Picture, crc16} from '../stream.mjs';
import {open} from '../usb.mjs';

const near = [
  'R3 5732 MHz video=41 offset_khz=-73 quality=0 PAL',
  'A8 5725 MHz video=62 offset_khz=478 quality=0 PAL',
  'B1 5733 MHz video=30 offset_khz=-976 quality=0 NTSC',
  'F1 5740 MHz video=53 offset_khz=-795 quality=0 NTSC',
];
const chosen = 'SCAN result=found channel=A8';
function sweep(candidates=near,result=chosen) {
  const log=[], rx=new Receiver(key=>log.push(key));
  rx.line('C5VRX5 version=5',0);
  rx.line('USBVIDEO on 320x288/240 4bit',1);
  rx.line('STATUS channel=B1 freq=5733 video=1 signal=53',2);
  rx.row(3);
  assert(rx.tuner.search(10));
  for(const text of candidates)rx.line('SCAN candidate '+text,500);
  rx.row(800);
  rx.line(result,1000);
  assert.equal(rx.phase,'noSignal');
  assert.deepEqual(log,['T','s']);
  return {rx,log,t:rx.tuner};
}
function confirm(rx,now) {
  let count=0;
  while(rx.tuner.target) {
    assert(++count<=12);
    const ch=rx.tuner.pending.expected;
    assert(ch);
    rx.line('[CHANNEL] '+ch.id+' '+ch.mhz+' MHz',now+=20);
  }
  return now;
}
test('a weak-looking neighbour survives peak grouping and gets a full two seconds after its last ACK',()=>{
  const {rx,t,log}=sweep();
  assert.deepEqual(t.trial.order.map(c=>c.id),['A8','R3','F1','B1']);
  rx.line('[CHANNEL] A8 5725 MHz',1010);
  rx.tick(2999);assert.equal(log.length,2);
  rx.tick(3000);assert.equal(t.target.id,'R3');
  rx.row(3001); // The receiver can still drain an intermediate channel.
  assert.equal(rx.phase,'noSignal');
  const end=confirm(rx,3200);
  assert.equal(log.join(''),'Tsbbbbbccc');
  assert.equal(t.current.id,'R3');
  rx.tick(end+1999);assert(!t.busy);
  rx.tick(end+2000);assert.equal(t.target.id,'F1');
  const next=confirm(rx,end+2100);
  rx.tick(next+2000);assert.equal(t.target.id,'B1');
  const tail=confirm(rx,next+2001);
  rx.tick(tail+2000);
  assert(!t.trial&&t.exhausted&&!t.busy);
  const count=log.length;
  rx.tick(tail+60000);assert.equal(log.length,count);
});
test('a picture offers the next distinct candidate without opening a list or rescanning',()=>{
  const {rx,t,log}=sweep();
  t.named=true;
  assert(!t.hasNext&&!t.tryNext(1001));
  rx.row(1002);
  assert(t.hasNext&&t.tryNext(1010));
  assert.equal(log.join(''),'Ts@R3'); // adjacent to the first choice, outside the grouped list
  assert(!t.tryNext(1011));
  rx.line('[CHANNEL] R3 5732 MHz',1020);
  rx.row(1050);
  rx.tick(6000);
  assert(t.hasNext&&!t.trial&&!t.busy);
  assert.equal(t.current.id,'R3');
  assert.equal(t.results.channel.id,'R3');
  assert.equal(log.join(''),'Ts@R3');
  rx.line('[CHANNEL] R7 5880 MHz',6002);
  assert(!t.hasNext&&!t.tryNext(6010)&&!t.confirmedRoute);
});
test('a single peak must deliver a picture and the next button is bounded',()=>{
  const {rx,t,log}=sweep([near[1]]);
  assert(t.trial);
  rx.tick(3000);
  assert(t.exhausted&&!t.hasNext&&!t.trial);
  assert(!t.tryNext(3200));
  assert.equal(log.join(''),'Ts');
  const p=sweep(near.slice(0,2));
  p.rx.row(1010);
  assert(p.t.tryNext(1100));
  const end=confirm(p.rx,1200);
  p.rx.row(end+1);
  assert(!p.t.hasNext&&!p.t.tryNext(end+2));
  p.rx.close();
  assert(!p.t.confirmedRoute);
});
test('a bad CRC cannot stop the search, one valid 4-bit row can',()=>{
  const {rx,t,log}=sweep();
  const decoder=new Stream(()=>rx.row(3600));
  const row=new Uint8Array([0xc5,0x56,1,8,57,0,4,0,120,0,0xf1,0x23,0,0]);
  const crc=crc16(row,2,12);
  row[12]=crc&255;row[13]=crc>>8;
  const bad=row.slice();bad[11]^=255;
  decoder.push(bad);assert.equal(decoder.bad,1);
  rx.tick(3000);confirm(rx,3000);
  decoder.push(row.subarray(0,8));assert(t.trial);
  decoder.push(row.subarray(8));assert.equal(decoder.good,1);
  assert.equal(rx.phase,'video');assert.equal(t.trial,null);
  assert.equal(t.results.channel.id,'R3');assert(t.results.items.some(i=>i.ch.id==='R3'));
  rx.tick(40000);assert.equal(log.join(''),'Tsbbbbbccc');
});
test('repeated PAL or NTSC reports outweigh a conflicting standard; exact aliases are tried once',()=>{
  const {t}=sweep([
    ...near.slice(0,2),
    'R7 5880 MHz video=72 offset_khz=-712 quality=46 NTSC',
    'R7 5880 MHz video=75 offset_khz=-705 quality=45 NTSC',
    'F8 5880 MHz video=79 offset_khz=0 quality=95 PAL',
    'B1 5733 MHz video=99 offset_khz=-10 quality=100 PAL',
    'B1 5733 MHz video=99 offset_khz=0 quality=100 NTSC',
    'R2 5695 MHz video=12 offset_khz=0 quality=99 PAL',
    'E3 5665 MHz video=75 offset_khz=3001 quality=99 NTSC',
    'L4 5474 MHz video=75 offset_khz=0 quality=99 NTSC',
  ]);
  assert.deepEqual(t.trial.order.map(c=>c.id),['A8','R7','R3','B1']);
});
test('no retry on rejected sweep, same frequency, manual selection, cancellation or connection loss',()=>{
  for(const result of ['SCAN result=none_kept channel=A8',chosen]){
    const {t,rx,log}=sweep(result===chosen?[near[1]]:near,result);
    rx.tick(10000);assert(!t.trial);assert.equal(log.join(''),'Ts');
  }
  for (const cancel of [x=>x.stopTrying(),x=>x.select('A8',1050),x=>x.enable(false)]){
    const {rx,t,log}=sweep();cancel(t);rx.tick(4000);assert.equal(log.join(''),'Ts');
  }
  const {rx,t,log}=sweep();rx.tick(3000);t.stopTrying();
  rx.line('[CHANNEL] B8 5866 MHz',3102);rx.tick(40000);
  assert.equal(log.join(''),'Tsb');assert.equal(t.current.id,'B8');assert(!t.target);
  const next=sweep();next.rx.close();next.rx.tick(7000);assert.equal(next.log.join(''),'Ts');
});
test('a stalled or external channel change terminates the route without blindly repeating a key',()=>{
  const {rx,t,log}=sweep();
  rx.tick(3000);rx.tick(5000);rx.tick(8000);rx.tick(16000);
  assert.equal(log.join(''),'TsbT');assert(!t.trial);assert.equal(t.error,'tuning');
  for (const at of [1200,3100]){
    const test=sweep();test.rx.tick(at);
    test.rx.line('[CHANNEL] R5 5806 MHz',at+5);test.rx.tick(10000);
    assert.equal(test.log.join(''),at===1200?'Ts':'Tsb');
    assert(!test.t.trial);assert.equal(test.t.current.id,'R5');
  }
});
test('carrier is separate from decoded pixels and expires on loss or channel change',()=>{
  const rx=new Receiver(()=>{});
  rx.line('USBVIDEO on 320x288/240 4bit',0);
  rx.line('STATUS channel=F1 freq=5740 video=1 signal=0',1);
  assert.equal(rx.phase,'noSignal');assert(rx.tuner.carrierUntil>1);
  rx.line('[CHANNEL] B1 5733 MHz',2);assert(rx.tuner.carrierUntil<2);
  rx.line('[VIDEO] locked B1 5733 MHz NTSC',4);
  assert(rx.tuner.carrierUntil>4);rx.tick(6100);assert(rx.tuner.carrierUntil<6100);
});
test('Web Serial BYOB accepts short reads and returns the same allocation for a new read',async()=>{
  let opts,closed=false;
  const lengths=[];
  const fake={
    getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),
    async open(o){opts=o;},async close(){closed=true;},
    readable:new ReadableStream({type:'bytes',pull(controller){
      const req=controller.byobRequest;
      lengths.push(req.view.byteLength);
      req.view.set([lengths.length,42]);
      req.respond(2);
    }}),
    writable:new WritableStream(),
  };
  const link=await open('serial',{serial:{requestPort:async()=>fake}});
  assert.equal(opts.bufferSize,131072);
  const first=await link.read();assert.deepEqual([...first],[1,42]);
  assert.deepEqual([...await link.read()],[2,42]);
  assert.equal(first.byteLength,0);
  assert.deepEqual(lengths,[16384,16384]);
  await link.close();assert(closed);
});
test('WebUSB caps transfers at 1 KiB and respects a short DataView and its byte offset',async()=>{
  let requested;
  const fake={vendorId:0x303a,productId:0x1001,async open(){},async close(){},
    configuration:{interfaces:[{interfaceNumber:1,alternate:{interfaceClass:10,endpoints:[
      {type:'bulk',direction:'in',endpointNumber:2},{type:'bulk',direction:'out',endpointNumber:3}]}}]},
    async claimInterface(){},
    async transferIn(_,n){requested=n;
      return {status:'ok',data:new DataView(Uint8Array.of(0,1,2,3,4).buffer,2,2)};}
  };
  const link=await open('usb',{usb:{requestDevice:async()=>fake}});
  assert.deepEqual([...await link.read()],[2,3]);assert.equal(requested,1024);
  await link.close();
});
test('WebUSB keeps a bounded FIFO, receives short transfers in order, and aborts prefetch on close',async()=>{
  const q=[];
  let peak=0, outstanding=0, closed=0;
  const fake={vendorId:0x303a,productId:0x1001,async open(){},async claimInterface(){},
    configuration:{interfaces:[{interfaceNumber:1,alternate:{interfaceClass:10,endpoints:[
      {type:'bulk',direction:'in',endpointNumber:2},{type:'bulk',direction:'out',endpointNumber:3}]}}]},
    transferIn(ep,n){
      assert.equal(n,1024);assert.equal(ep,2);
      peak=Math.max(peak,++outstanding);
      return new Promise((resolve,reject)=>q.push({
        ok(v){resolve({status:'ok',data:new DataView(Uint8Array.of(v).buffer)});},
        abort(){reject(Error('disconnect'));}
      })).finally(()=>outstanding--);
    },
    async close(){closed++;for (const it of q) it.abort();}
  };
  const link=await open('usb',{usb:{requestDevice:async()=>fake}});
  assert.equal(outstanding,0);
  const first=link.read();
  assert.equal(outstanding,12);
  q[1].ok(2);q[0].ok(1);
  assert.deepEqual([...await first],[1]);
  assert.deepEqual([...await link.read()],[2]);
  assert.equal(peak,12);
  const lost=assert.rejects(link.read(),/lost/);
  await link.close();await lost;
  assert.equal(closed,1);assert.equal(outstanding,0);
  await assert.rejects(link.read(),/lost/);
});
test('named tuning is opt-in by receiver version and preserves the confirmation gate',()=>{
  for(const [line,direct] of [
    ['C5VRX5 version=5.0.0-usbvideo3 demod=D32',true],
    ['C5VRX5 version=5.0.0-usbvideo2',false],
    ['C5VRX5 version=5.0.0-usbvideo3broken',false],
    ['STATUS channel=A8 freq=5725 signal=0 fw=5.0.0-usbvideo10+abcdef123456',true],
    ['STATUS channel=A8 freq=5725 signal=0 fw=5.0.0-usbvideo2+usbvideo3',false],
    ['garbage C5VRX5 version=5.0.0-usbvideo3',false],
  ]){
    const {rx,t,log}=sweep();
    rx.line(line,1010);
    rx.tick(3000);
    assert.equal(log.at(-1),direct?'@R3':'b');
    assert(t.busy);
    rx.row(3001);
    assert.notEqual(rx.phase,'video');
    confirm(rx,3100);
    assert.equal(log.join(''),direct?'Ts@R3':'Tsbbbbbccc');
    rx.row(3450);
    assert.equal(rx.phase,'video');
    assert.equal(t.current.id,'R3');
  }
});
test('new receiver steadiness data overrides a peak and rejection does not advance a route',()=>{
  const sent=[],rx=new Receiver(c=>sent.push(c));
  rx.line('C5VRX5 version=5.0.0-usbvideo3',0);
  rx.line('USBVIDEO on 160x144/120 4bit',1);
  rx.tuner.search(10);
  for(const hit of near)rx.line('SCAN candidate '+hit,500);
  rx.line('SCAN steady B1 5733 MHz video=79',601);
  rx.line('SCAN steady R3 5732 MHz video=33',602);
  rx.line('SCAN steady F1 5740 MHz video=5',603);
  rx.line('SCAN steady R3 5725 MHz video=99',604); // wrong frequency
  rx.line(chosen,1500);
  assert.deepEqual(rx.tuner.trial.order.map(c=>c.id),['A8','B1','R3']);
  rx.tick(3500);assert.equal(sent.at(-1),'@B1');
  rx.line('CHANNEL refused name=B1',3510);
  rx.tick(15000);
  assert.equal(rx.tuner.error,'tuning');assert(!rx.tuner.trial);assert.equal(sent.join(''),'Ts@B1');
});
test('serial writes a valid channel as one packet only with explicit named support',async()=>{
  const sent=[];
  const raw={getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),async open(){},async close(){},
    readable:new ReadableStream(),writable:new WritableStream({write:x=>sent.push([...x])})};
  const port=await open('serial',{serial:{requestPort:async()=>raw}});
  await assert.rejects(port.send('@R3'),/command/);
  for(const invalid of ['@','@B9','@R0','@X2','@R3\n','@A3T','@r3','P','@R8@R3']) await assert.rejects(port.send(invalid,true),/command/);
  await port.send('@R3',true);await port.close();
  assert.deepEqual(sent,[[64,82,51]]);
});
test('recent coverage counts unique Y coordinates across refreshes and resets after a format change',()=>{
  const p=new Picture();
  const row={seq:1,width:160,height:120,four:true,pal:false,y:0,pixels:new Uint8Array(80)};
  assert.equal(p.recentRows(0),0);
  p.put(row,0);p.put({...row,y:119},1);p.put({...row,seq:2},21);
  assert.equal(p.recentRows(40),2);
  assert.equal(p.recentRows(101),1);
  assert.equal(p.recentRows(121),0);
  p.put(row,160);
  p.put({...row,y:4,width:240,height:180,pixels:new Uint8Array(120)},164);
  assert.equal(p.recentRows(165),1);
  p.put({...row,y:50}); // offline file data has no USB arrival clock
  assert.equal(p.recentRows(170),0);
});
test('continuous rows contribute equivalent pictures even when no sequence is ever complete',()=>{
  const pic=new Picture(), pixels=Uint8Array.of(255,16);
  assert.equal(pic.equivalents,0);
  for(let i=0;i<3600;i++)pic.put({seq:(i>>3)&255,width:4,height:120,y:i%120,four:true,pal:false,pixels});
  assert.equal(pic.frames,0);assert.equal(pic.equivalents,30);
  pic.put({seq:0,width:4,height:240,y:0,four:true,pal:false,pixels});
  assert.equal(pic.equivalents,1/240);
});
