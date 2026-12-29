import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Receiver,VideoSize} from '../stream.mjs';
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
test('startup waits for a supported video profile in either order and pins Fast once',()=>{
  const version='C5VRX5 version=5.0.0-usbvideo21';
  for(const greeting of [[auto,version],[version,auto]]) {
    const keys=[],rx=new Receiver(k=>keys.push(k)),sizes=new VideoSize(rx);
    rx.line(greeting[0],0);sizes.sync(0);
    assert.deepEqual(keys,['T']);
    rx.line(greeting[1],10);sizes.sync(10);
    assert.deepEqual(keys,['T','P']);
    for(const line of [auto,fast,fast,version,auto]) {rx.line(line,20);sizes.sync(20);}
    assert.deepEqual(keys,['T','P']);
  }
  const {commands,rx}=session(undefined,detail.replace('auto=0','auto=1'));
  new VideoSize(rx).sync(4);
  assert.deepEqual(commands,['T','P']);
});
test('size selection is silent on old or unknown firmware, test cards and recordings',()=>{
  for (const [rev,format,recording] of [['5.0.0-usbvideo13',auto],['unknown',auto],
    [undefined,'USBVIDEO on'],[undefined,auto.replace('test=0','test=1')],[undefined,auto,true]]) {
    const {rx,commands}=session(rev,format);
    const sizes=new VideoSize(rx);
    sizes.sync(6,recording);sizes.sync(7,false);
    assert.deepEqual(commands,['T']);
  }
  const {rx,commands}=session();
  const sizes=new VideoSize(rx);
  rx.line('USBVIDEO refused memory',9);
  sizes.sync(10);
  rx.close();sizes.sync(11);
  assert.deepEqual(commands,['T']);
});
test('only an acknowledged user selection persists, including automatic',()=>{
  const saved=new Map();
  const store={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)};
  const {rx,commands}=session();
  const sizes=new VideoSize(rx,store);
  // User action takes priority even when the startup step has not run.
  assert(sizes.choose('normal',3));
  rx.line(fast,4);sizes.sync(4);
  assert.deepEqual(commands,['T','P','P']);
  assert.equal(saved.size,0);
  rx.line(detail,5);sizes.sync(5);
  assert.deepEqual([...saved.values()],['normal']);
  assert(sizes.choose('sharp',6));
  rx.tick(5000);sizes.sync(5000);
  assert.deepEqual([...saved.values()],['normal']);
  const next=session(),restore=new VideoSize(next.rx,store);
  restore.sync(7);next.rx.line(fast,8);restore.sync(8);next.rx.line(detail,9);restore.sync(9);
  assert.deepEqual(next.commands,['T','P','P']);
  assert(restore.choose('auto',10));
  next.rx.line(auto,11);restore.sync(11);
  assert.deepEqual([...saved.values()],['auto']);
  const last=session();
  new VideoSize(last.rx,store).sync(12);
  assert.deepEqual(last.commands,['T']);
});
test('invalid or inaccessible storage cannot send arbitrary keys or disable size controls',()=>{
  for(const store of [{getItem:()=>'@R3'},{getItem:()=>{throw Error('blocked');},setItem:()=>{throw Error('full');}}]){
    const {rx,commands}=session();
    const sizes=new VideoSize(rx,store);
    sizes.sync(4);rx.line(fast,5);sizes.sync(5);
    assert(sizes.choose('normal',6));
    rx.line(detail,7);sizes.sync(7);
    assert.deepEqual(commands,['T','P','P']);
  }
});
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

const revised='5.0.0-usbvideo23';
test('full-height color picks Sharp on desktop, Automatic on mobile and respects storage',()=>{
  for (const [mobile,stored,goal] of [[false,null,'sharp'],[true,null,'auto'],[false,'fast','fast'],
    [false,'normal','normal'],[true,'sharp','sharp'],[false,'invalid','sharp']]) {
    const {rx,p,commands}=session(revised,fast);
    const sizes=new VideoSize(rx,{getItem:()=>stored},mobile);
    sizes.sync(20);
    assert.equal(p.pending?.goal??p.mode,goal);
    if (goal==='sharp'||goal==='normal') rx.line(detail,30);
    if (goal==='sharp') rx.line(sharp,40);
    if (goal==='auto') rx.line(auto,30);
    sizes.sync(50);
    assert.equal(p.auto?'auto':p.mode,goal);
    assert.deepEqual(commands,['T',...({fast:[],normal:['P'],sharp:['P','P'],auto:['p']})[goal]]);
  }
});
function pressure(format=sharp,rev=revised) {
  const s=session(rev,format),saved=[];
  const vs=new VideoSize(s.rx,{getItem:()=>format===auto?'auto':'sharp',setItem:(_,x)=>saved.push(x)});
  vs.sync(5);
  const report=(t,n,recording=false,duplicate=false)=>{
    const text='USBVIDEO_RATE mode='+s.p.mode+' auto='+Number(s.p.auto)+' test=0 rows=4766 pictures=19.8 kBps=798 full='+n+' stale=4';
    s.rx.row(t);s.rx.line(text,t);
    vs.sync(t,recording,duplicate?'':text);
  };
  return {...s,saved,report,vs};
}
test('only sustained USB drops can step down, one acknowledged width at a time',()=>{
  const {rx,p,commands,vs,report,saved}=pressure();
  for(const t of [50,1050,2050]) report(t,2);
  assert.equal(p.pending.goal,'normal');
  assert.equal(vs.reduced,true);
  assert.deepEqual(commands,['T','p']);
  rx.line(auto,2070);rx.line(fast,2080);rx.line(detail,2090);
  assert.equal(p.mode,'normal');
  for(const t of [3000,4000,5000])report(t,1);
  assert.equal(p.pending.goal,'fast');
  rx.line(auto,5070);rx.line(fast,5080);
  for(const t of [6000,7000,8000])report(t,8);
  assert.equal(p.pending,null);
  assert.deepEqual(saved,[]);
  assert(vs.choose('normal',8100));
  rx.line(detail,8200);vs.sync(8200,false);
  assert(!vs.reduced);
  assert.deepEqual(saved,['normal']);
});
test('pressure excludes interrupted samples, idle ticks, bursts, recording, automatic and older receivers',()=>{
  for(const [source,variant] of [[sharp,'clear'],[sharp,'busy'],[sharp,'tick'],[sharp,'gap'],
    [sharp,'dupe'],[sharp,'text'],[auto,'auto'],[sharp,'legacy']]){
    const {p,commands,vs,report}=pressure(source,variant==='legacy'?'5.0.0-usbvideo22':revised);
    report(10,1);
    if(variant==='dupe') {report(11,2);report(12,3);}
    else report(variant==='gap'?1900:1010, variant==='clear'?0:variant==='text'?'NaN':1,variant==='busy',variant==='tick');
    report(2010,2);
    assert.deepEqual(commands,['T'],variant);
    assert(!p.pending && !vs.reduced,variant);
  }
});
