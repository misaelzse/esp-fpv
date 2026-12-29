// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {channels} from '../tuner.mjs';
import {DisplayLink,displayEvent,settingsCommand,canPrepare} from '../display-link.mjs';

const idle='LCD_STATE v=1 chan=B1 mhz=5733 wide=1 gray=0 auto=0 scan=0 sync=0 test=0 fps=0.0 sd=29822 fs=3 canfmt=1 busy=0 rec=0 sec=0 file=0 meter=1 signal=-1 frames=0 mute=0 page=0';
test('LCD: only recognize a complete signed-off set of v1 fields',()=>{
  for(const bad of ['LCD_RX on=1','C5VRX5 status=1',idle.slice(0,-7),idle.replace('v=1','v=2'),
    idle+' sd=1024',idle.replace('5733','5752'),idle.replace('B1','Q1'),idle.replace('auto=0','auto=x'),
    idle.replace('fps=0.0','fps=Infinity'),idle.replace('signal=-1','signal=101'),
    idle.replace('file=0','file=-1'),idle.replace('page=0','page=65536'),idle+'\0'])assert.equal(displayEvent(bad),undefined);
  for(const ch of channels){
    const e=displayEvent(idle.replace('B1',ch.id).replace('5733',ch.mhz));
    assert.equal(e.s.ch,ch);assert.equal(settingsCommand(e.s),'SET '+ch.id+' 1 0 0 1');
    assert.equal(settingsCommand(e.s,true),'SAVE '+ch.id+' 1 0 0 1');
    assert.equal(displayEvent('LCD_STEP chan='+ch.id+' mhz='+ch.mhz).ch,ch);
  }
  assert.throws(()=>settingsCommand({...displayEvent(idle).s,meter:2}));
});

test('LCD: no signal without live sync, independent of apparent power',()=>{
  const hot=idle.replace('signal=-1','signal=94');
  assert.equal(displayEvent(hot).s.signal,-1);
  const live=hot.replace('sync=0','sync=1');
  assert.equal(displayEvent(live).s.signal,94);
  assert.equal(displayEvent(live.replace('test=0','test=1')).s.signal,-1);
  assert.equal(displayEvent(live.replace('scan=0','scan=1')).s.signal,-1);
});

test('LCD: scan map, no candidates on unsampled channels',()=>{
  const e=displayEvent('LCD_MAP seen=ffff07000000 hits=008000000000');
  assert.deepEqual(e.seen,[255,255,7,0,0,0]);
  assert.deepEqual(e.hits,[0,128,0,0,0,0]);
  assert.equal(displayEvent('LCD_MAP seen=000000000000 hits=ffff00000000'),undefined);
  assert.equal(displayEvent('SCAN result=held channel=B2').ch.id,'B2');
  assert.equal(displayEvent('LCD_ACK cmd=SCAN result=OK').kind,'ack');
});

test('LCD: format guard checks size, activity and card readiness',()=>{
  const s=displayEvent(idle).s;
  assert.ok(canPrepare(s));
  for(const bad of [{page:1},{sync:true},{scan:true},{test:true},{busy:true},{rec:true},{sd:33000},{sd:0},{canfmt:false}])
    assert.ok(!canPrepare({...s,...bad}));
  assert.equal(displayEvent('LCD_CONFIRM token=00000000 mib=29822'),undefined);
});

test('LCD: fragmented input, acknowledgement matching, loss and bounded command surface',async()=>{
  let raw, events=[], sent=[], closed=false;
  const link=new DisplayLink(e=>events.push(e),()=>{});
  const port={
    getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),
    async open(){
      this.readable=new ReadableStream({start(c){raw=t=>c.enqueue(new TextEncoder().encode(t));}});
      this.writable=new WritableStream({write(bytes){sent.push(new TextDecoder().decode(bytes));}});
    },
    async close(){closed=true;},
  };
  await link.choose({requestPort:async()=>port});
  await assert.rejects(link.send('START'),/lost/);
  raw('x'.repeat(980)+'\r\n'+idle.slice(0,23));
  raw(idle.slice(23)+'\r\n');
  await new Promise(r=>setImmediate(r));
  assert.equal(events.length,1);
  for(const x of ['START','SCAN\n:START','SCAN\r','CANCEL A0','ERASE 00000123\n','SAVE B1 0 2 0 0','T','V','TEST','BENCH'])
    await assert.rejects(link.send(x));
  assert.deepEqual(sent,[]);
  const command=link.send('SCAN');
  await assert.rejects(link.send('SCAN'),/BUSY/);
  raw('LCD_ACK cmd=GET result=OK\r\n');
  raw('LCD_ACK cmd=SCAN result=OK\r\n');
  await command;
  assert.deepEqual(sent,[':SCAN\n']);
  const confirm=async()=>{
    const result=link.send('PREPARE');
    raw('LCD_CONFIRM token=01030A71 mib=29822\nLCD_ACK cmd=PREPARE result=OK\n');
    return result;
  };
  await assert.rejects(link.send('ERASE 01030A71'),/DENIED/);
  const old=await confirm();
  old.token='01030A72';
  await assert.rejects(link.send('ERASE '+old.token),/DENIED/);
  await assert.rejects(link.send('ERASE 01030A71'),/DENIED/);
  await confirm();
  raw(idle.replace('sync=0','sync=1')+'\n'+idle+'\n');
  await new Promise(r=>setImmediate(r));
  await assert.rejects(link.send('ERASE 01030A71'),/DENIED/);
  await confirm();
  link.approval.expires=0;
  await assert.rejects(link.send('ERASE 01030A71'),/DENIED/);
  const valid=await confirm();
  const result=link.send('ERASE '+valid.token);
  raw('LCD_ACK cmd=ERASE result=OK\n');
  await result;
  await assert.rejects(link.send('ERASE '+valid.token),/DENIED/);
  assert.deepEqual(sent.filter(x=>x.startsWith(':ERASE')),[':ERASE 01030A71\n']);
  const late=assert.rejects(link.send('STOP'),/lost/);
  await link.close();
  await late;
  assert.equal(port.readable.locked,false);
  assert.equal(port.writable.locked,false);
  assert.ok(closed);
});
