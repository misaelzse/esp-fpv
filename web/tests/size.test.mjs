import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Receiver} from '../stream.mjs';
import {open} from '../usb.mjs';
const auto='USBVIDEO on 160x144/120 4bit mode=fast auto=1 test=0';
const fast=auto.replace('auto=1','auto=0');
const detail='USBVIDEO on 240x216/180 4bit mode=normal auto=0 test=0';
const sharp='USBVIDEO on 320x288/240 4bit mode=sharp auto=0 test=0';
function session(rev='5.0.0-usbvideo14',format=auto){
  const commands=[],rx=new Receiver(c=>commands.push(c));
  rx.line('C5VRX5 version='+rev,0);
  rx.line('STATUS channel=R3 freq=5732 fw='+rev,1);
  rx.line(format,2);
  return {commands,rx,p:rx.profiles};
}
test('only a recognized C5VRX USB video revision and a matching format report enable size selection',()=>{
  for(const [rev,fmt] of [['5.0.0',auto],['5.0.0-usbvideo9',auto],['x5.0.0-usbvideo18',fast],['5.0.0-usbvideo14','USBVIDEO on'],
    ['5.0.0-usbvideo14',auto.replace('160x','240x')],['5.0.0-usbvideo14',auto.replace('test=0','test=1')]]){
    const {rx,commands}=session(rev,fmt);
    assert(!rx.chooseProfile('normal',4));assert.deepEqual(commands,['T']);
  }
  const {rx,p}=session('5.0.0-usbvideo14+e8f1469c5365','USBVIDEO on std=NTSC depth=4bit');
  assert(!p.supported);
  rx.line('USBVIDEO_RATE mode=fast auto=1 test=0 rows=1628 pictures=13.6 kBps=162',5);
  assert(p.supported&&p.auto);
  assert(!rx.chooseProfile('V',6)&&!rx.chooseProfile('320',6));
  rx.line('STATUS channel=R3 freq=5732 fw=5.0.0-usbvideo2',7);
  assert(!p.supported);
});
test('late firmware identification reuses the current video report without writing any size keys',()=>{
  // The USB captures from builds 10, 11 and 14 all start like this. A STATUS
  // follows the format and the first valid rows. There may be no RATE reply.
  for (const version of [10,11,14]) {
    const commands=[],rx=new Receiver(c=>commands.push(c));
    rx.line('USBVIDEO off depth=4bit test=0',1057);
    rx.line(auto,1060);
    rx.row(1061);
    assert(!rx.profiles.supported && !rx.chooseProfile('normal',1080));
    rx.line('STATUS channel=R3 freq=5732 fw=5.0.0-usbvideo'+version,2200);
    assert(rx.profiles.supported && rx.profiles.auto && rx.tuner.named);
    assert.equal(rx.profiles.mode,'fast');
    assert.equal(rx.phase,'video');
    assert.deepEqual(commands,['T']);
    assert(rx.chooseProfile('normal',2300));
    rx.line(fast,2310);
    rx.line(detail,2350);
    assert.deepEqual(commands,['T','P','P']);
    assert.equal(rx.profiles.mode,'normal');
  }
});
test('unverified formats never survive an off, a refusal or an incompatible firmware report',()=>{
  for (const barrier of ['USBVIDEO off frames=21','USBVIDEO refused','C5VRX5 version=5.0.0-usbvideo9',
      'STATUS channel=R3 freq=5732 fw=unknown', 'USBVIDEO on 240x144/120 4bit mode=fast auto=1 test=0']) {
    const commands=[],rx=new Receiver(c=>commands.push(c));
    rx.line(auto,1);
    rx.line(barrier,2);
    rx.line('STATUS channel=R3 freq=5732 fw=5.0.0-usbvideo14',3);
    assert(!rx.profiles.supported,barrier);
    assert(!rx.chooseProfile('fast',4));
    assert.deepEqual(commands,['T']);
  }
});
test('a later explicit rate or test report replaces earlier data during identification',()=>{
  const commands=[],rx=new Receiver(c=>commands.push(c));
  rx.line(auto,1);
  rx.line('USBVIDEO_RATE mode=normal auto=0 test=1 rows=1221',2);
  rx.line('STATUS channel=R3 freq=5732 fw=5.0.0-usbvideo14',3);
  assert(rx.profiles.test&&!rx.profiles.auto);
  assert.equal(rx.profiles.mode,'normal');
  assert(!rx.chooseProfile('fast',4));
  assert.deepEqual(commands,['T']);
});
test('auto to detail and back waits for each nonpersistent firmware state',()=>{
  const {rx,p,commands}=session();
  assert(rx.chooseProfile('normal',3));
  assert(!rx.chooseProfile('fast',4));
  assert.deepEqual(commands,['T','P']);
  rx.line(auto,5); // stale announcement
  rx.line('[CHANNEL] R3 5732 MHz',6);
  assert.deepEqual(commands,['T','P']);
  rx.line(fast,9);
  assert.deepEqual(commands,['T','P','P']);
  rx.line(fast,10);rx.line(detail,15);
  assert(!p.pending&&!p.auto&&p.mode==='normal');
  assert(!rx.chooseProfile('normal',17));
  assert(rx.chooseProfile('fast',20));
  assert.deepEqual(commands,['T','P','P','p']);
  rx.line(auto,21);rx.line(fast,22);
  assert(!p.pending&&!p.auto&&p.mode==='fast');
  assert(rx.chooseProfile('auto',25));rx.line(auto,28);
  assert(p.auto&&!p.pending);
  assert.deepEqual(commands,['T','P','P','p','P','p']);
});
test('every manual size change waits for its exact acknowledgement, including 320',()=>{
  const formats={auto,fast,normal:detail,sharp};
  const routes={
    auto:  {auto:'',fast:'P',normal:'PP',sharp:'PPP'},
    fast:  {auto:'p',fast:'',normal:'P',sharp:'PP'},
    normal:{auto:'p',fast:'pP',normal:'',sharp:'P'},
    sharp: {auto:'p',fast:'pP',normal:'pPP',sharp:''}
  };
  for (const [from,targets] of Object.entries(routes)) for (const [goal,want] of Object.entries(targets)) {
    const {rx,p,commands}=session(undefined,formats[from]);
    assert.equal(rx.chooseProfile(goal,10),!!want);
    let position=from;
    for(let i=0;i<want.length;i++){
      assert.deepEqual(commands,['T',...want.slice(0,i+1)]);
      assert(p.pending);
      rx.line(formats[position],11+i*5); // Late status for the previous size.
      assert.equal(commands.length,i+2);
      position=want[i]==='p'?'auto':{auto:'fast',fast:'normal',normal:'sharp'}[position];
      rx.line(formats[position],13+i*5);
    }
    assert.deepEqual(commands,['T',...want]);
    assert(!p.pending&&!p.failed);
    assert.equal(p.auto?'auto':p.mode,goal);
  }
});
test('no more size steps after an interrupted transition to 320',()=>{
  for(const msg of ['USBVIDEO off frames=5','USBVIDEO refused memory',detail.replace('test=0','test=1')]){
    const {rx,p,commands}=session();
    assert(rx.chooseProfile('sharp',10));
    rx.line(fast,20);rx.line(msg,30);rx.line(detail,40);
    assert(!p.pending);
    assert.deepEqual(commands,['T','P','P']);
  }
});
test('a lost size response causes one query, never another relative step',()=>{
  const {rx,p,commands}=session();
  rx.chooseProfile('normal',20);
  for(const t of [1519,1520,3020,4020,5500])rx.tick(t);
  assert.deepEqual(commands,['T','P','T']);
  assert(!p.pending&&p.failed&&!rx.chooseProfile('fast',6000));
  rx.line(fast,6020);
  assert(!p.failed&&!p.pending&&p.mode==='fast');
  assert.deepEqual(commands,['T','P','T']);
  rx.chooseProfile('normal',6030);
  rx.line(auto,6040); // unexpected external mode switch
  assert(p.failed&&!p.pending);
  rx.close();rx.line(fast,6050);
  assert(!p.supported&&!rx.chooseProfile('fast',7000));
  assert.deepEqual(commands,['T','P','T','P']);
});
test('a scan or a carrier trial precludes switching profiles',()=>{
  const {rx,commands}=session();
  rx.tuner.search(4);
  assert(!rx.chooseProfile('normal',10));
  rx.line('SCAN result=found channel=R3',18);
  assert(!rx.chooseProfile('normal',19));
  rx.row(20);
  assert(rx.chooseProfile('normal',21));
  rx.line('USBVIDEO refused memory',30);
  rx.line(fast,50);
  assert.deepEqual(commands,['T','s','P']);
  assert(!rx.chooseProfile('fast',80));
});
test('USB size commands require their own capability gate and never permit test mode or an arbitrary command',async()=>{
  const commands=[];
  const port={getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),async open(){},
    readable:new ReadableStream(),writable:new WritableStream({write:b=>commands.push(String.fromCharCode(...b))}),async close(){}};
  const api=await open('serial',{serial:{requestPort:async()=>port}});
  for(const k of ['p','P']) {
    await assert.rejects(api.send(k,true),/command/);
    await api.send(k,false,true);
  }
  for(const k of ['B','t','Pp','cP','@R3','p\n'])await assert.rejects(api.send(k,false,true),/command/);
  assert.deepEqual(commands,['p','P']);await api.close();
});
