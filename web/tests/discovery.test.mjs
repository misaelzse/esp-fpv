// Pure Web Streams, no serial API, firmware or hardware needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open, discover, serialTransport } from '../usb.mjs';
import { Transmitter } from '../radio/transmitter.mjs';
import { ID } from '../radio/protocol.mjs';
import { Monitor } from '../radio/link.mjs';

const T='\nT\n', tx='CONTROLS?\n', rx='\nID?\n';
const c3='CONTROLS 1', bridge='ESPFPV 1 ESP8266 TX-BENCH 2';
const camera='C5VRX5 version=1.1.1-usbvideo21 demod=c5\nUSBVIDEO off depth=4bit size=fast test=0\n';
const encode=s=>new TextEncoder().encode(s);
const tick=()=>new Promise(r=>setTimeout(r,0));
function port(kind,custom) {
  const p={
    opened:0,closed:0,writes:[],locks:[],readable:null,writable:null,
    getInfo(){return kind==='other'?{usbVendorId:123,usbProductId:456}:kind==='bridge'?
      {usbVendorId:0x1a86,usbProductId:0x7523}:{usbVendorId:0x303a,usbProductId:0x1001};},
    async open(options) {
      assert.equal(options.baudRate,115200);
      ++p.opened;
      if (kind==='busy') throw Error('busy');
      let input;
      p.readable=new ReadableStream({type:'bytes',start(c){input=c;}});
      p.writable=new WritableStream({write(bytes){
        const s=new TextDecoder().decode(bytes);
        p.writes.push(s);
        if (custom) return custom(s,input);
        const send=line=>{for (const ch of line+'\r\n') input.enqueue(encode(ch));};
        if (s===T) {
          if (kind==='c5') return input.enqueue(encode(camera));
          if (kind==='silent') return;
          if (kind==='radar') {send('RADAR 19');input.close();return;}
          return send('ERR command');
        }
        if (s===tx && kind==='c3') return send(c3);
        if (s===rx && kind==='c6') return send(ID);
        if (s===rx && kind==='bridge') return send(bridge);
        if (s==='ELRSUID?\n') return send('ELRSUID SET');
        if (s==='WATCH 600\n') return send('WATCHING');
        return send('ERR command');
      }});
    },
    async close() {
      p.locks.push([p.readable.locked,p.writable.locked]);
      p.readable=p.writable=null;
      p.closed++;
    },
  };
  return p;
}
function registry(ports,picked) {
  return {
    listed:0,chosen:0,
    async getPorts(){this.listed++;return ports;},
    async requestPort(){this.chosen++;if (!picked) throw Error('unexpected picker');return picked;},
  };
}
function closed(p) {
  assert.equal(p.closed,1);
  assert.deepEqual(p.locks,[[false,false]]);
}

test('display receiver is never used as a USB picture source and yields to an available XIAO', async()=>{
  for(const identification of ['LCD_C5 v=1','LCD_C5 version=1','LCD_STATE v=1 chan=B1','LCD_RX ready=1']){
    const lcd=port('lcd',(_,input)=>input.enqueue(encode(identification+'\r\n')));
    await assert.rejects(discover(serialTransport(registry([],lcd),'c5'),'c5'),/display/);
    closed(lcd);
    assert.deepEqual(lcd.writes,[T]);
  }
  const lcd=port('lcd',(_,input)=>input.enqueue(encode('LCD_MAP seen=000000000000 hits=000000000000\n')));
  const target=port('c5');
  const {port:found}=await discover(serialTransport(registry([lcd,target]),'c5'),'c5');
  assert.equal(found,target);
  closed(lcd); await found.close();
});

test('five native ports, only the confirmed C3 receives the profile query, never a control frame',async()=>{
  const [radar,video,radio,busy,target]=['radar','c5','c6','busy','c3'].map(k=>port(k));
  const api=registry([radar,video,radio,busy,target]);
  const events=[];
  let resolve;
  const ready=new Promise(r=>{resolve=r;});
  const ctrl=new Transmitter(phase=>{events.push(phase);if(phase==='ready')resolve();});
  const running=ctrl.open(api,'c3').finally(resolve);
  await ready;
  assert.equal(events.at(-1),'ready');
  assert.equal(api.chosen,0);
  assert.deepEqual(radar.writes,[T]);
  assert.deepEqual(video.writes,[T]);
  assert.deepEqual(radio.writes,[T,tx]);
  assert.deepEqual(target.writes,[T,tx,'ELRSUID?\n']);
  assert.deepEqual(busy.writes,[]);
  assert.equal(ctrl.active,false);
  await ctrl.close();
  await running;
  for(const p of [radar,video,radio,target]) closed(p);
});

test('the closing line of the last session identifies the video board after a reload',async()=>{
  const stale='USBVIDEO off frames=568 packets=136441 kB=25187\nHB t_s=681 stage=ready gain=83 menu=0 startup=0 busy=0\nTEMP c=51\n';
  const video=port('c5',(s,input)=>{ if (s===T) input.enqueue(encode(stale+camera)); });
  const radio=port('c3');
  const {port:found,prefix}=await discover(serialTransport(registry([video,radio]),'c5'),'c5');
  assert.equal(found,video);
  assert.equal(video.closed,0);
  assert.deepEqual(radio.writes,[]);
  assert.equal(new TextDecoder().decode(prefix[0]).startsWith('USBVIDEO off frames=568'),true);
  const other=port('c5',(s,input)=>{ if (s===T) input.enqueue(encode(stale)); });
  await assert.rejects(discover(serialTransport(registry([other]),'c3'),'c3',{expected:c3}),/wrong/);
  assert.deepEqual(other.writes,[T]);
  closed(other);
});

test('C6 monitor insists on its own exact identity and an ERR from T before sending ID?',async()=>{
  const [video,txBoard,target]=['c5','c3','c6'].map(k=>port(k));
  const events=[];
  let resolve;
  const watching=new Promise(r=>{resolve=r;});
  const mon=new Monitor(phase=>{events.push(phase);if (phase==='watch')resolve();},()=>{});
  const running=mon.open(registry([video,txBoard,target])).finally(resolve);
  await watching;
  assert.equal(events.at(-1),'watch');
  await mon.close();
  await running;
  assert.deepEqual(video.writes,[T]);
  assert.deepEqual(txBoard.writes,[T,rx]);
  assert.deepEqual(target.writes,[T,rx,'ELRSUID?\n','WATCH 600\n','\n']);
  for(const p of [video,txBoard,target]) closed(p);
});

test('a failed search never triggers a picker later; an explicit choose is called immediately',async()=>{
  const wrong=port('c5'),right=port('c3');
  const api=registry([wrong,wrong],right);
  const transport=serialTransport(api,'c3');
  await assert.rejects(discover(transport,'c3',{expected:c3}),/wrong/);
  assert.equal(api.chosen,0);
  closed(wrong);
  const attempt=discover(transport,'c3',{expected:c3,manual:true});
  assert.equal(api.chosen,1);
  assert.equal(api.listed,1);
  const {port:p}=await attempt;
  assert.equal(p,right);
  await p.close();
  closed(right);
});

test('exclude foreign, bridge, disconnected and already open ports from native discovery',async()=>{
  const ports=['other','bridge','c3','c3','c3'].map(k=>port(k));
  ports[2].connected=false;ports[3].readable={};ports[4].writable={};
  const target=port('c3');
  const api=registry(ports,target);
  const {port:p}=await discover(serialTransport(api,'c3'),'c3',{expected:c3});
  await p.close();closed(target);
  assert.equal(api.chosen,1);
  assert.ok(ports.every(p=>!p.opened&&!p.writes.length));
  const manual=registry([ports[1]],ports[1]);
  const result=await discover(serialTransport(manual,'esp8266'),'esp8266',{expected:bridge});
  assert.equal(manual.listed,0);
  assert.equal(manual.chosen,1);
  assert.deepEqual(ports[1].writes,[rx]);
  await result.port.close();closed(ports[1]);
});

test('C5 discovery replays the original binary bytes and preserves BYOB on the next read',async()=>{
  const raw=new Uint8Array([...encode(camera),0,255,194,10,67,0]);
  const next=Uint8Array.of(18,5,9,28);
  let input;
  const wrong=port('c3');
  const video=port('c5',(cmd,c)=>{
    input=c;
    if (cmd===T) c.enqueue(raw.slice());
  });
  const serial=registry([wrong,video]);
  const stream=await open('serial',{serial});
  assert.deepEqual(wrong.writes,[T]);closed(wrong);
  assert.deepEqual(video.writes,[T]);
  assert.deepEqual(await stream.read(),raw);
  const second=stream.read();
  input.enqueue(next.slice());
  assert.deepEqual(await second,next);
  await stream.close();closed(video);
});

test('noise, long lines and forged identity in the same chunk cannot unlock profile commands',async()=>{
  const cases=['junk ERR command\n','ERR command \n','x'.repeat(1000)+'ERR command\n','CONTROLS 1\n','\u0000ERR command\n'];
  for (const line of cases) {
    const bad=port('board',(cmd,c)=>{c.enqueue(encode(line));c.close();});
    await assert.rejects(discover(serialTransport(registry([bad]),'c3'),'c3',{expected:c3}),/wrong/);
    assert.deepEqual(bad.writes,[T]);
    closed(bad);
  }
  const mixed=port('board',(cmd,c)=>{if(cmd===T)c.enqueue(encode('ERR command\nCONTROLS 1\n'));else c.close();});
  await assert.rejects(discover(serialTransport(registry([mixed]),'c3'),'c3',{expected:c3}),/wrong/);
  assert.deepEqual(mixed.writes,[T,tx]);
  closed(mixed);
});

test('cancelling identification releases a blocked reader and never probes the next port',async()=>{
  const a=port('silent'),b=port('c3');
  const tx=new Transmitter(()=>{});
  const operation=tx.open(registry([a,b]),'c3');
  await tick();
  await tx.close();await operation;
  assert.deepEqual(a.writes,[T]);
  closed(a);
  assert.equal(b.opened,0);
  assert.equal(tx.session,null);
});

test('a late native open after an abort is closed without writing',async()=>{
  const p=port('c3'),controller=new AbortController();
  let resolve;
  const wait=new Promise(r=>{resolve=r;});
  const transport={list:()=>[p],async open(p){await wait;await p.open({baudRate:115200});return p;}};
  const attempt=discover(transport,'c3',{expected:c3,signal:controller.signal});
  await tick();controller.abort();
  await assert.rejects(attempt,{name:'AbortError'});
  resolve();await tick();
  assert.deepEqual(p.writes,[]);
  closed(p);
});
