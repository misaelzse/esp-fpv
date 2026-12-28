import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Receiver,Stream} from '../stream.mjs';
import {bands,channels,byName,Tuner,exampleTuner} from '../tuner.mjs';

const announce = ch => '[CHANNEL] '+ch.id+' '+ch.mhz+' MHz';
function device(start = 'R1') {
  const log = [];
  const tuner = new Tuner(k => log.push(k));
  tuner.enable(true);
  if (start) tuner.line(announce(byName(start)),0);
  return {log,tuner};
}

test('all 2,304 routes wait for each reply, wrap within band and finish in at most 12 steps', () => {
  assert.equal(bands,'RABEFL');
  assert.equal(new Set(channels.map(ch=>ch.id)).size,48);
  assert.equal(byName('F8').mhz,byName('R7').mhz);
  for (const from of channels) for (const to of channels) {
    const {log,tuner} = device(from.id);
    const band = bands.indexOf(from.band);
    const number = Number(from.id[1])-1;
    let where=band, index=number;
    assert(tuner.select(to.id,1));
    let i=0;
    while(tuner.busy) {
      assert(i<12,from.id+' to '+to.id);
      assert.equal(log.length,i+1);
      const key=log[i++];
      if (where!==bands.indexOf(to.band)) {
        assert.equal(key,'b'); where=(where+1)%6;
      } else {
        assert.equal(key,'c'); index=(index+1)%8;
      }
      tuner.tick(i*100);
      assert.equal(log.length,i);
      tuner.line(announce(channels[where*8+index]),i*100+10);
      tuner.tick(i*100+15);
    }
    assert.equal(tuner.current,to);
    assert.equal(tuner.error,'');
    assert.equal(i,(bands.indexOf(to.band)-band+6)%6+(+to.id[1]-1-number+8)%8);
  }
});

test('a channel can only be changed on a confirmed receiver, including without a picture', () => {
  const log=[], rx = new Receiver(k=>log.push(k));
  const data = new Stream(()=>{},line=>rx.line(line,30));
  const send = text => { for (const b of new TextEncoder().encode(text+'\r\n')) data.push(Uint8Array.of(b)); };
  for (const line of ['ESP-ROM:esp32c3','[CHANNEL] R5 5806 MHz','STATUS channel=R5 freq=5806','C5VRX5 version=5']){
    send(line);
    assert(!rx.tuner.select('R1',0));
    assert(!rx.tuner.search(0));
  }
  send('CONTROL channel=R1 freq=5658 afc_locked=1 signal=41');
  send('USBVIDEO off depth=4bit');
  assert(!rx.tuner.search(30));
  send('USBVIDEO on 320x288/240 4bit');
  assert.equal(rx.phase,'noSignal');
  assert(rx.tuner.select('A2',31));
  assert(!rx.tuner.search(32));
  assert(!rx.tuner.select('F3',32));
  rx.row(33);
  assert.equal(rx.phase,'noSignal');
  send('[CHANNEL] A1 5865 MHz');
  send('[CHANNEL] A2 5845 MHz');
  assert.equal(rx.channel,'A2 · 5845 MHz');
  assert(!rx.tuner.busy);
  rx.row(34);
  assert.equal(rx.phase,'video');
  assert(rx.tuner.search(35));
  rx.close();
  rx.tick(40000);
  assert(!rx.tuner.select('B2',40001));
  assert.deepEqual(log,['T','V','b','c','s','V']);
});

test('lost and stale confirmations never increment blindly', () => {
  const {tuner,log}=device('R1');
  assert(!tuner.select('XXX',0));
  assert(tuner.select('R3',10));
  tuner.line('[CHANNEL] R2 5658 MHz',13);
  tuner.line('STATUS channel=R1 freq=5658 signal=99',15);
  tuner.tick(2010); tuner.tick(3010);
  assert.deepEqual(log,['c','T']);
  tuner.line('CONTROL channel=R2 freq=5695 afc_locked=0',3020);
  tuner.tick(3021);
  assert.deepEqual(log,['c','T','c']);
  tuner.tick(8100);
  assert(!tuner.busy);
  assert.equal(tuner.current,null);
  assert.equal(tuner.error,'tuning');
  tuner.select('R4',8200);
  assert.deepEqual(log,['c','T','c','T']);
  tuner.line('[VIDEO] locked R4 5769 MHz NTSC',8300);
  assert(!tuner.busy);
  assert.equal(tuner.error,'');
  tuner.select('L4',14000);
  assert.equal(log.at(-1),'T');
  tuner.tick(20000);
  assert(!tuner.busy);
});

test('an unexpected reply cancels a route, preserving the observed channel', () => {
  const {tuner,log}=device('R5');
  tuner.select('B1',10);
  tuner.line('[CHANNEL] E5 5885 MHz',45);
  tuner.tick(100);
  assert.equal(tuner.current.id,'E5');
  assert(!tuner.busy);
  assert.equal(tuner.error,'tuning');
  assert.deepEqual(log,['b']);
});

test('a scan shows centred channels sorted by quality, with no duplicate adjacent peaks', () => {
  const {tuner,log}=device();
  tuner.line('SCAN result=found channel=L8',10);
  assert.equal(tuner.current.id,'R1');
  assert(tuner.search(12));
  assert(!tuner.search(13));
  assert(!tuner.select('R5',14));
  tuner.line('STATUS channel=L1 freq=5362 signal=92',16);
  assert.equal(tuner.current.id,'R1');
  for(const line of [
    'SCAN candidate R4 5769 MHz video=88 offset_khz=350 quality=81 NTSC',
    'SCAN candidate B3 5771 MHz video=86 offset_khz=-1650 quality=80 NTSC',
    'SCAN candidate F8 5880 MHz video=72 offset_khz=200 quality=42 PAL',
    'SCAN candidate R7 5880 MHz video=78 offset_khz=-600 quality=46 PAL',
    'SCAN candidate R2 5695 MHz video=75 offset_khz=-3001 quality=99 PAL',
    'SCAN candidate A1 5834 MHz video=79 offset_khz=-400 quality=90 PAL',
    'SCAN candidate A1 5865 MHz video=79 offset_khz=-400 quality=101 PAL',
    'SCAN candidate X2 5741 MHz video=82 offset_khz=0 quality=99 PAL',
  ]) tuner.line(line,23);
  tuner.line('SCAN result=found channel=R4',36);
  assert.equal(tuner.current.id,'R4');
  assert.deepEqual(tuner.results.items.map(r=>[r.ch.id,r.quality]),[['R4',81],['R7',46]]);
  assert(tuner.search(70));
  tuner.line('SCAN candidate R7 5880 MHz video=70 offset_khz=0 quality=46 PAL',71);
  tuner.line('SCAN result=none_kept channel=R4',80);
  assert.equal(tuner.results.found,false);
  assert.deepEqual(tuner.results.items,[]);
  assert(tuner.search(85));
  tuner.tick(30085);
  assert.equal(tuner.results,null);
  assert.equal(tuner.error,'scan');
  assert(!tuner.busy);
  assert.deepEqual(log,['s','s','s','T']);
});

test('signal uses a fresh receiver value, then a labelled gain estimate, never the previous channel', () => {
  const {tuner}=device();
  assert.equal(tuner.reading(0),null);
  tuner.line('STATUS channel=R1 freq=5658 signal=97 busy=0',100);
  tuner.line('HB t_s=2 stage=live gain=79 menu=0 startup=0 busy=0',120);
  assert.deepEqual(tuner.reading(300),{value:97,expires:4600,estimated:false});
  assert.equal(tuner.reading(4600),null);
  tuner.line('FIELD_DIAG t=2 gain=50 max=83 freq=5806',4700);
  assert.equal(tuner.reading(4700),null);
  tuner.line('FIELD_DIAG t=3 gain=50 max=83 freq=5658',4800);
  assert.equal(tuner.reading(4900).value,50);
  assert(tuner.reading(4900).estimated);
  tuner.line('CONTROL channel=R1 freq=5658 signal=0 menu=0',5000);
  assert.equal(tuner.reading(5000).value,0);
  tuner.select('R2',5100);
  assert.equal(tuner.reading(5101),null);
  tuner.line('[CHANNEL] R2 5695 MHz',5150);
  assert.equal(tuner.reading(5150),null);
});

test('sample keeps the console path local, including the two scan results', () => {
  const {tuner,tick}=exampleTuner(10);
  tuner.select('L8',100);
  for (let t=100;t<4000;t+=100) tick(t);
  assert.equal(tuner.current.id,'L8');
  assert(tuner.search(4000));
  tick(4100);
  assert(tuner.busy);
  tick(6200);
  assert.equal(tuner.current.id,'R4');
  assert.equal(tuner.results.items.length,2);
});
