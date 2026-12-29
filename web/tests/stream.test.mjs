import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {crc16, Picture, Stream, Receiver} from '../stream.mjs';
import {open} from '../usb.mjs';

const text = new TextEncoder();
const bytes = s => text.encode(s);
const sample = await readFile(new URL('../sample.stream', import.meta.url));

test('only the last update to each row counts at upload, even across a sequence rollover',()=>{
  const p=new Picture();
  const put=(y,seq,height=4)=>p.put({seq,y,width:4,height,four:true,pal:false,pixels:[0x55,0x89]},50);
  put(1,255);put(1,0);put(3,0);
  assert.equal(p.equivalents,.75);
  assert.equal(p.drawnEquivalents,0);
  p.uploaded();
  p.uploaded();
  assert.equal(p.drawnEquivalents,.5);
  put(1,0);p.uploaded();
  assert.equal(p.drawnEquivalents,.75);
  put(2,1,8);
  assert.equal(p.drawnEquivalents,0);
  assert.equal(p.equivalents,.125);
});

test('paused, partial and healthy states use fresh distinct rows with hysteresis',()=>{
  const p=new Picture();
  const write=(n,time)=>{for(let y=0;y<n;y++)p.put({y,seq:0,width:2,height:120,four:true,pal:false,pixels:[0x11]},time)};
  assert.equal(p.refreshState(0),'');
  write(120,0);
  assert.equal(p.refreshState(399),'');
  assert.equal(p.refreshState(400),'paused');
  write(24,500);
  assert.equal(p.refreshState(500),'partial');
  write(62,620);
  assert.equal(p.refreshState(620),'partial');
  write(81,670);
  assert.equal(p.refreshState(670),'');
  write(60,1021);
  assert.equal(p.refreshState(1021),'');
  assert.equal(p.refreshState(1421),'paused');
  write(120,1450);
  assert.equal(p.refreshState(1450),'');
});
function packet({seq = 5, y = 1, w = 4, h = 2, flags = 0, pixels = [11, 4, 12, 99]} = {}) {
  const b = Buffer.from([0xc5, 0x56, flags, seq, y, y>>8, w, w>>8, h, h>>8, ...pixels, 0, 0]);
  b.writeUInt16LE(crc16(b, 2, b.length-2), b.length-2);
  return b;
}

test('the simulated PAL capture decodes under arbitrary serial fragmentation', () => {
  for (const length of [1, 2, 63, 64, 127, 512, 8191, 8192, 65536, sample.length]) {
    const p = new Picture(), lines = [];
    const stream = new Stream(row=>p.put(row), line=>lines.push(line));
    for (let i=0; i<sample.length; i+=length) stream.push(sample.subarray(i,i+length));
    assert.deepEqual([stream.good,stream.bad,p.width,p.height,p.pal,p.four,p.frames],[845,0,320,288,true,true,2]);
    assert.equal(lines.length,3);
    assert(stream.length < 1036);
    stream.boundary();
    stream.push(sample);
    assert.equal(stream.bad,0);
    assert.equal(stream.good,1690);
  }
});

test('all packed nibbles and 8-bit levels write opaque gray and never alter adjacent rows',()=>{
  const pic=new Picture();
  const pixels=Uint8Array.from({length:256},(_,x)=>x);
  for (const four of [true,false,true]) {
    const width=four ? 512 : 256;
    pic.put({width,height:3,y:1,seq:9,pal:false,four,pixels},17);
    const expected=new Uint8ClampedArray(width*3*4);
    for(let i=3;i<expected.length;i+=4)expected[i]=255;
    for(let x=0;x<width;x++) {
      const gray=four ? 17*((x&1)?((x>>1)&15):(x>>5)) : x;
      expected.fill(gray,(width+x)*4,(width+x)*4+3);
    }
    assert.deepEqual(pic.rgba,expected);
  }
});

test('CRC check, mixed text and rows across damaged data', () => {
  assert.equal(crc16(bytes('123456789')),0x29b1);
  const lines = [], rows = [];
  const stream = new Stream(row=>rows.push([...row.pixels]),line=>lines.push(line));
  const corrupt = packet(); corrupt[11] ^= 1;
  stream.push(Buffer.concat([bytes('hello\r\n'),corrupt,packet(),bytes('\nworld\n')]));
  assert.deepEqual(rows,[[11,4,12,99]]);
  assert.deepEqual(lines,['hello','world']);
  assert.equal(stream.bad,1);
  assert.equal(stream.good,1);
});

test('a valid row after damage restores channel acknowledgements without an extra newline', () => {
  const lines = [];
  const decoder = new Stream(()=>{}, line=>lines.push(line));
  const broken = packet();
  broken[11] ^= 1;
  decoder.push(Buffer.concat([broken,packet(),bytes('[CHANNEL] R4 5769 MHz\r\n')]));
  assert.deepEqual(lines,['[CHANNEL] R4 5769 MHz']);
  assert.equal(decoder.bad,1);
  assert.equal(decoder.good,1);
});

test('a row of the lower half of an interlaced picture is a row like the others and says so', () => {
  const rows = [];
  const stream = new Stream(row=>rows.push([row.y,row.lower,row.pal,row.four]));
  for (const flags of [0,8,10,11]) stream.push(packet(flags&1 ? {flags,pixels:[1,2]} : {flags}));
  assert.deepEqual(rows,[[1,false,false,false],[1,true,false,false],[1,true,true,false],[1,true,true,true]]);
  assert.equal(stream.invalid,0);
});

test('bad lengths, flags, infeasible coordinates and long chatter cannot allocate unbounded memory', () => {
  const lines = [];
  const stream = new Stream(()=>{},line=>lines.push(line));
  for (const opts of [{flags:4},{w:0},{w:1025},{h:626},{h:0},{y:2},{flags:1,w:3}]) stream.push(packet(opts));
  stream.push(bytes('A'.repeat(2**20)+'\nvalid\n'));
  stream.push(packet());
  assert.equal(stream.invalid,7);
  assert.equal(stream.good,1);
  assert.equal(stream.storage.length,8192+1036);
  assert.deepEqual(lines,['valid']);
});

test('a damaged packet surrounding a good row does not swallow that row', () => {
  const stream = new Stream(()=>{});
  const nested = packet({w:16,pixels:packet()});
  nested[nested.length-1]^=1;
  stream.push(nested);
  assert.equal(stream.bad,1);
  assert.equal(stream.good,1);
});

test('row order, duplicate rows, sequence wrap, black padding, and bit depth change', () => {
  const p = new Picture(), d = new Stream(row=>p.put(row));
  d.push(packet({seq:255})); d.push(packet({seq:255}));
  assert.equal(p.rows,1); assert.equal(p.frames,0);
  assert.deepEqual([...p.rgba.slice(0,4)],[0,0,0,255]);
  d.push(packet({seq:255,y:0}));
  assert.equal(p.frames,1);
  d.push(packet({seq:0,y:0}));
  assert.equal(p.rows,1);
  d.push(packet({flags:3,seq:0,y:1,pixels:[0x0f,0xa3]}));
  assert.equal(p.rows,1);
  assert.equal(p.pal,true);
  assert.deepEqual([...p.rgba.filter((_,i)=>i%4===0)],[0,0,0,0,0,255,170,51]);
});

test('a shared USB product ID or an unrelated log is insufficient to send commands', () => {
  const sent = [], rx = new Receiver(c=>sent.push(c),150);
  for (const line of ['ESP-ROM:esp32c3','RCUI 2','HB t_s=1 stage=test gain=0 menu=1','Serial C5VRX5']) rx.line(line,300);
  rx.tick(12150);
  assert.equal(rx.phase,'unknown');
  assert.deepEqual(sent,[]);
  rx.close();
  rx.line('USBVIDEO off depth=4bit',20000);
  assert.deepEqual(sent,[]);
});

test('query precedes video start, retry cannot toggle twice, owned video is stopped once', () => {
  const sent = [], rx = new Receiver(c=>sent.push(c));
  rx.line('HB t_s=44 stage=live gain=60 menu=0 startup=0 busy=0',10);
  rx.line('STATUS channel=R2 freq=5695',12);
  rx.line('USBVIDEO off frames=23 bytes=3901',12);
  assert.deepEqual(sent,['T']);
  rx.line('USBVIDEO off depth=8bit',30);
  rx.tick(3300);
  rx.line('USBVIDEO off depth=8bit',3301);
  rx.line('USBVIDEO on 320x288/240 8bit',3302);
  assert.equal(rx.phase,'noSignal');
  rx.row(3320);
  assert.equal(rx.phase,'video');
  rx.tick(4820);
  assert.equal(rx.phase,'noSignal');
  rx.row(4900);
  assert.equal(rx.phase,'video');
  assert.equal(rx.channel,'R2 · 5695 MHz');
  rx.close(); rx.close();
  assert.deepEqual(sent,['T','V','T','V']);
});

test('preserve a stream started by someone else and avoid blind starts on a stock C5VRX', () => {
  const live = [], rx = new Receiver(c=>live.push(c));
  rx.row(1);
  rx.tick(100);
  rx.line('USBVIDEO on std=PAL depth=4bit',110);
  rx.close();
  assert.deepEqual(live,['T']);
  const stock = [], board = new Receiver(c=>stock.push(c));
  board.line('C5VRX5 version=5',0);
  for (const t of [100,3000,6000,9000,12000]) board.tick(t);
  assert.equal(board.phase,'noVideo');
  board.close();
  assert.deepEqual(stock,['T','T','T']);
});

test('a refusal after a start attempt never toggles again on disconnect', () => {
  const sent = [], rx = new Receiver(c=>sent.push(c));
  rx.line('C5VRX5 version=5',0);
  rx.line('USBVIDEO off depth=8bit',10);
  rx.line('USBVIDEO refused memory need=123 free=1',20);
  rx.tick(5000);
  assert.equal(rx.phase,'refused');
  rx.close();
  assert.deepEqual(sent,['T','V']);
});

test('reject a mismatched USB identity even if a chooser ignores the filter', async () => {
  const serial = {requestPort:async()=>({getInfo:()=>({usbVendorId:1,usbProductId:2})})};
  const usb = {requestDevice:async()=>({vendorId:1,productId:2})};
  await assert.rejects(open('serial',{serial}),/identity/);
  await assert.rejects(open('usb',{usb}),/identity/);
});

test('USB only accepts the five receiver keys. Disconnect releases a blocked read.', async () => {
  const commands = [];
  let closed = 0;
  const port = {
    getInfo:()=>({usbVendorId:0x303a, usbProductId:0x1001}),
    async open(){}, readable:new ReadableStream(), writable:new WritableStream({write: data=>commands.push([...data])}),
    async close(){assert(!this.readable.locked && !this.writable.locked); closed++;},
  };
  const device = await open('serial',{serial:{requestPort:async()=>port}});
  const ending = assert.rejects(device.read(),/lost/);
  await assert.rejects(device.send('TT'),/command/);
  for (const key of ['B','C','S','R','bb','s\n','v','1','',null]) {
    await assert.rejects(device.send(key),/command/);
  }
  await Promise.all([device.send('T'),device.send('V'),device.send('b'),device.send('c'),device.send('s'),device.close()]);
  await ending;
  await device.close();
  await assert.rejects(device.send('T'),/command/);
  assert.equal(closed,1);
  assert.deepEqual(commands,[[84],[86],[98],[99],[115]]);
});
