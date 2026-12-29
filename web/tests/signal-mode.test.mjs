import test from 'node:test';
import assert from 'node:assert/strict';
import {Receiver,VideoSize} from '../stream.mjs';
import {open} from '../usb.mjs';

const format='USBVIDEO on 320x288/240 4bit mode=sharp auto=0 test=0';
function rig(version='5.0.0-usbvideo30', formatLine=format) {
  const sent=[];
  const rx=new Receiver(c=>sent.push(c));
  rx.line('C5VRX5 version='+version,0);
  if(formatLine) rx.line(formatLine,20);
  if(formatLine===format) rx.row(25);
  return {rx,sent,l:rx.lines};
}
test('rows are default, explicit version and output are both required',()=>{
  for (const version of ['5.0.0-usbvideo29','usbvideo30','5.0.0-usbvideo30dev','beta','unknown']) {
    const {rx,l,sent}=rig(version);
    assert.equal(l.choose('coded',50),false);
    rx.tick(5000);
    assert.deepEqual(sent,['T']);
  }
  const {rx,l,sent}=rig('5.0.0-usbvideo31',null);
  assert.equal(l.choose('coded',5),false);
  rx.line(format,10);
  assert.equal(l.choose('fine',11),false);
  rx.row(11);
  for (const goal of ['Q','r','raw','',null,'toString','constructor'])
    assert.equal(l.choose(goal,100),false);
  assert.deepEqual(sent,['T']);
});
test('switch only after receiver confirmation, serialize with size and return by the current key',()=>{
  const {rx,sent,l}=rig();
  assert.ok(l.choose('coded',40));
  rx.line(format,50);
  assert.equal(l.mode,'rows');
  assert.equal(l.choose('fine',60),false);
  assert.equal(rx.chooseProfile('fast',60),false);
  rx.line('USBVIDEO on lines=coded',80);
  l.painted();
  assert.equal(l.mode,'coded');
  const size=new VideoSize(rx,null);
  size.sync(90,false);
  assert.ok(l.choose('fine',100));
  rx.line('USBVIDEO on std=NTSC lines=fine packets=42 lines=482 rows=99',120);
  assert.equal(l.mode,'fine');
  assert.ok(l.choose('samples',130));
  rx.line('USBVIDEO_RATE lines=samples rows=251 pictures=0.4 kBps=687',150);
  assert.equal(l.mode,'samples');
  assert.ok(l.choose('rows',170));
  rx.line(format,200);
  assert.deepEqual(sent,['T','r','q','w','w']);
  assert.equal(l.busy,false);
  assert.ok(rx.chooseProfile('fast',210));
  assert.equal(l.choose('coded',220),false);
});
test('late and missing ACK never cause a blind retry or a second start',()=>{
  const {rx,l,sent}=rig();
  l.choose('coded',40);
  rx.tick(950);
  rx.tick(3000);
  rx.tick(3600);
  assert.ok(l.unsure);
  assert.equal(l.choose('fine',3610),false);
  rx.line(format,3750);
  assert.equal(l.busy,false);
  assert.equal(l.failed,'answer');
  rx.close();
  assert.deepEqual(sent,['T','r','T','T']);
});
test('silent decoder and a fresh connection left in signal mode both restore rows',()=>{
  const {rx,l,sent}=rig();
  l.choose('fine',50);
  rx.line('USBVIDEO on lines=fine',51);
  rx.tick(3250);
  assert.equal(sent.at(-1),'q');
  rx.tick(3252);
  assert.equal(l.pending.goal,'rows');
  rx.line(format,3300);
  assert.deepEqual(sent,['T','q','q']);
  assert.equal(l.failed,'decoder');
  const boot=rig('5.0.0-usbvideo30','USBVIDEO on std=? lines=samples packets=0');
  assert.deepEqual(boot.sent,['T','w']);
  boot.rx.line(format,500);
  assert.equal(boot.l.busy,false);
});
test('a missing first report can be confirmed by a packet, and clean close restores rows once',()=>{
  const {rx,l,sent}=rig();
  l.choose('coded',70);
  l.report('coded',71);
  l.painted();
  rx.tick(5000);
  rx.close();rx.close();
  assert.deepEqual(sent,['T','r','r']);
  assert.equal(l.choose('fine',5500),false);
});
test('video port separates line keys from channel and size capabilities',async()=>{
  const sent=[];
  const raw={getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),async open(){},async close(){},
    readable:new ReadableStream(),writable:new WritableStream({write:x=>sent.push([...x])})};
  const port=await open('serial',{serial:{requestPort:async()=>raw}});
  for(const key of ['r','q','w']){
    await assert.rejects(port.send(key,true,true),/command/);
    await assert.rejects(port.send(key,true,true,1),/command/);
    await port.send(key,false,false,true);
  }
  for(const bad of ['rq','r\n','W','qT','@R2','p','P'])
    await assert.rejects(port.send(bad,false,false,true),/command/);
  await port.close();
  assert.deepEqual(sent,[[114],[113],[119]]);
});

test('unanswered return to rows stays locked until a new row or explicit rows confirmation',()=>{
  const active='USBVIDEO on std=NTSC lines=coded packets=49';
  const {rx,l,sent}=rig('5.0.0-usbvideo30',active);
  for(let at=1000;at<36000;at+=1000) {
    rx.tick(at);
    rx.line(active,at+1);
    rx.line('USBVIDEO_RATE lines=coded rows=291 pictures=0.6',at+2);
    l.report('coded',at+3);
  }
  assert.deepEqual(sent,['T','r','T','T']);
  assert.equal(l.unsure,true);
  assert.equal(l.choose('fine',37000),false);
  rx.line(format,38000);
  assert.equal(l.busy,false);
  rx.row(38020);
  assert.equal(l.choose('fine',38030),true);
  assert.deepEqual(sent,['T','r','T','T','q']);
});
test('a delayed switch can be restored once without chasing historical rate reports',()=>{
  const {rx,l,sent}=rig();
  l.choose('fine',40);
  rx.tick(950);
  rx.tick(3650);
  assert.ok(l.unsure);
  rx.line('USBVIDEO on lines=fine',3700);
  assert.deepEqual(sent,['T','q','T','T','q']);
  rx.line(format,3750);
  rx.line('USBVIDEO_RATE lines=fine rows=251 pictures=0.4 kBps=687',3800);
  assert.equal(l.busy,false);
  assert.equal(l.mode,'rows');
  rx.close();
  assert.deepEqual(sent,['T','q','T','T','q']);
});
test('a rate packet from previously active rows cannot replace an already confirmed signal',()=>{
  const {rx,l,sent}=rig();
  l.choose('coded',50);
  rx.line('USBVIDEO on lines=coded',70);
  l.painted();
  rx.line('USBVIDEO_RATE mode=normal auto=0 test=0 rows=290',80);
  assert.equal(l.mode,'coded');
  rx.close();
  assert.deepEqual(sent,['T','r','r']);
});
