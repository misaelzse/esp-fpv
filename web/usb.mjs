import {isLineKey,lineStatus} from './signal-mode.mjs';
import {PortReader} from './port-reader.mjs';

// Native ESP USB Serial/JTAG. Device selection stays inside the user's click.
// Do not set DTR or RTS. The firmware protocol is checked separately.
const READ_BYTES = 16 * 1024; // Web Serial BYOB slab. A partial read is OK.
// Native USB can wait for a short packet or the full requested transfer.
// A 1 KiB transfer fills in ~3 ms at 330 kB/s. Keep 12 KiB total in flight.
const USB_BYTES = 1024, USB_DEPTH = 12;
const VID = 0x303a, PID = 0x1001;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// The connector is independent of Web Serial. Phone transports implement
// list(), choose() and open(handle) with the same byte streams and close().
export function serialTransport(serial, kind) {
  const bridge=kind==='esp8266';
  const filter=bridge ? {usbVendorId:0x1a86,usbProductId:0x7523} :
    {usbVendorId:VID,usbProductId:PID};
  const matches = h => {
    try {
      const id=h.getInfo();
      return id.usbVendorId===filter.usbVendorId && id.usbProductId===filter.usbProductId;
    } catch { return false; }
  };
  return {
    async list() {
      // A CH340 may be wired to anything. Only use one explicitly picked now.
      if (bridge || !serial.getPorts) return [];
      return (await serial.getPorts()).filter(h=>matches(h) && !h.readable && !h.writable && h.connected!==false);
    },
    choose() { return serial.requestPort({filters:[{...filter}]}); },
    async open(handle) {
      if (!matches(handle)) throw Error('wrong');
      if (handle.readable || handle.writable) throw Error('busy');
      await handle.open({baudRate:115200,bufferSize:kind==='c5'?8*READ_BYTES:8192,flowControl:'none'});
      return handle;
    },
  };
}

const cancelError=()=>new DOMException('Cancelled','AbortError');
function timed(p, ms, signal) {
  return new Promise((resolve,reject)=>{
    const finish=(fn,value)=>{
      clearTimeout(id);
      signal?.removeEventListener('abort',abort);
      fn(value);
    };
    const abort=()=>finish(reject,cancelError());
    const id=setTimeout(()=>finish(reject,Error('timeout')),ms);
    signal?.addEventListener('abort',abort,{once:true});
    if (signal?.aborted) abort();
    Promise.resolve(p).then(value=>finish(resolve,value),error=>finish(reject,error));
  });
}
const release=async port=>{
  try { await timed(port.close(),500); } catch {}
};

async function probe(port,kind,expected,signal,manual) {
  let reader,writer,valid=false;
  const prefix=[];
  try {
    reader=new PortReader(port);
    writer=port.writable.getWriter();
    const encode=new TextEncoder();
    const write=text=>timed(writer.write(encode.encode(text)),500,signal);
    const bridge=kind==='esp8266';
    const video=kind==='c5';
    let checkingId=bridge;
    const first = bridge ? '\nID?\n' : '\nT\n';
    await write(first);
    let retried=false;
    let limit=performance.now()+(manual?3200:1100);
    const decoder=new TextDecoder();
    let line='',bad=false,received=0;
    for (;;) {
      // Keep one read pending across the retry, never two competing reads.
      const read=reader.read();
      let reply;
      try {
        reply=await timed(read,Math.max(1,Math.min(
          manual && !retried && (!checkingId || bridge) ? 900 : Infinity,limit-performance.now()
        )),signal);
      } catch(error) {
        if (!manual || retried || error.message!=='timeout' || checkingId && !bridge) throw error;
        retried=true;
        await write(first);
        reply=await timed(read,Math.max(1,limit-performance.now()),signal);
      }
      if (signal?.aborted) throw cancelError();
      const {done,value}=reply;
      if (done || performance.now()>limit || (received+=value.byteLength)>131072) throw Error('wrong');
      if (video) prefix.push(value);
      for (const ch of decoder.decode(value,{stream:true})) {
        if (ch==='\r') continue;
        if (ch!=='\n') {
          if (line.length<768 && ch>=' ' && ch<='~') line+=ch;
          else bad=true;
          continue;
        }
        const row=bad?'':line;
        line='';bad=false;
        if (!row) continue;
        if(/^LCD_(?:C5 (?:v=1|version=)|RX ready=|STATE v=1 |MAP seen=)/.test(row))
          throw Error(video?'display':'wrong');
        // The board may still hold the closing line of the last session: off frames=...
        const picture=lineStatus.test(row) || /^(C5VRX5 version=\S+|USBVIDEO (?:off (?:depth=[48]bit|frames=\d+)|on (?:std=\S+ depth=[48]bit|\d+x\d+\/\d+ [48]bit)))(?: |$)/.test(row);
        if (video ? picture : checkingId && row===expected) {
          valid=true;
          return prefix;
        }
        if (picture || /^(?:C5VRX5 |USBVIDEO |C6MON |ESPFPV |CONTROLS )/.test(row)) throw Error('wrong');
        if (row!=='ERR command') continue;
        if (video || checkingId) throw Error('wrong');
        // Only an exact rejection of T can unlock a radio identity request.
        // Ignore any extra lines in this read. They predate the request.
        checkingId=true;
        await write(kind==='c3'?'CONTROLS?\n':'\nID?\n');
        limit=performance.now()+(manual?2200:700);
        break;
      }
    }
  } finally {
    if (!valid) {
      try { await timed(reader?.cancel(),250); } catch {}
    }
    try { reader?.releaseLock(); } catch {}
    try { writer?.releaseLock(); } catch {}
  }
}

// Discovery starts on an explicit click. If previously granted ports exist
// but none match, a fresh Choose click is needed for the browser picker.
export async function discover(transport,kind,{manual=false,expected,signal,onProbe=()=>{}}={}) {
  if (!['c3','c6','c5','esp8266'].includes(kind) || (kind!=='c5' && !expected)) throw Error('wrong');
  let candidates=[];
  const check=()=>{if (signal?.aborted) throw cancelError();};
  check();
  if (!manual && kind!=='esp8266') {
    try { candidates=[...new Set(await timed(transport.list(),1000,signal))]; } catch { check(); }
  }
  check();
  const picked=!candidates.length;
  if (picked) candidates=[await transport.choose()];
  let failed='busy';
  for (const [i,handle] of candidates.entries()) {
    check();
    onProbe(i+1,candidates.length);
    check();
    let port;
    try {
      const pending=Promise.resolve(transport.open(handle));
      try { port=await timed(pending,picked?3200:1400,signal); }
      catch(error) {
        // An OS open may finish after cancellation. Still release its handle.
        pending.then(release,()=>{});
        throw error;
      }
      check();
      const prefix=await probe(port,kind,expected,signal,picked);
      check();
      return {port,prefix};
    } catch(error) {
      if (port) await release(port);
      check();
      if (error.message==='display') failed='display';
      else if (failed!=='display' && (port || error.message==='wrong')) failed='wrong';
      if (picked) throw Error(failed);
    }
  }
  throw Error(failed);
}

async function openPickedSerial(api) {
  const port = await api.requestPort({filters: [{usbVendorId: VID, usbProductId: PID}]});
  const info = port.getInfo();
  if (info.usbVendorId !== VID || info.usbProductId !== PID) throw Error('identity');
  await port.open({baudRate: 115200, bufferSize: 8 * READ_BYTES, flowControl: 'none'});
  return {port,prefix:[]};
}

async function openSerial(api,options) {
  const {port,prefix} = typeof api.getPorts==='function' ?
    await discover(serialTransport(api,'c5'),'c5',options) : await openPickedSerial(api);
  let reader, writer;
  const close = async () => {
    if (reader) {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
      reader = null;
    }
    if (writer) {
      writer.releaseLock();
      writer = null;
    }
    await port.close();
  };
  try {
    reader = new PortReader(port, READ_BYTES);
    writer = port.writable.getWriter();
  } catch (e) {
    await close().catch(() => {});
    throw e;
  }
  return {
    async read() {
      // Replay the exact bytes seen during identification, including any
      // first video row sharing a packet with the version string.
      if (prefix.length) return prefix.shift();
      const result = await reader.read();
      if (result.done) throw Error('lost');
      return result.value;
    },
    write: bytes => writer.write(bytes),
    close,
  };
}

async function openUSB(api) {
  const device = await api.requestDevice({filters: [{vendorId: VID, productId: PID}]});
  if (device.vendorId !== VID || device.productId !== PID) throw Error('identity');
  await device.open();
  try {
    if (!device.configuration) await device.selectConfiguration(1);
    // The other interfaces include JTAG. Claim only the CDC data interface.
    const iface = device.configuration.interfaces.find(i => i.alternate.interfaceClass === 0x0a);
    const endpoint = dir => iface?.alternate.endpoints.find(e => e.type === 'bulk' && e.direction === dir);
    const input = endpoint('in'), output = endpoint('out');
    if (!input || !output) throw Error('noCDC');
    await device.claimInterface(iface.interfaceNumber);
    let closed = false;
    const pending = [];
    // Handle rejected transfers immediately, including those cancelled by
    // close(). Consume the results in issue order even if promises settle
    // in a different order. No read is issued until the first request.
    async function receive() {
      try {
        const reply = await device.transferIn(input.endpointNumber, USB_BYTES);
        return reply.status === 'ok' ? reply.data : null;
      } catch { return null; }
    }
    return {
      async read() {
        if (closed) throw Error('lost');
        if (!pending.length) {
          for (let i = 0; i < USB_DEPTH; i++) pending.push(receive());
        }
        const data = await pending.shift();
        if (closed || !data) throw Error('lost');
        pending.push(receive());
        const {buffer, byteOffset, byteLength} = data;
        return new Uint8Array(buffer, byteOffset, byteLength);
      },
      async write(bytes) {
        const reply = await device.transferOut(output.endpointNumber, bytes);
        if (reply.status !== 'ok' || reply.bytesWritten !== bytes.length) throw Error('write');
      },
      // close() releases the claim and aborts any transfer waiting on an idle device.
      close() {
        closed = true;
        pending.length = 0;
        return device.close();
      },
    };
  } catch (e) {
    await device.close().catch(() => {});
    throw e;
  }
}

export async function open(type, browser = navigator, options = {}) {
  const port = type === 'usb' ? await openUSB(browser.usb) : await openSerial(browser.serial,options);
  let queue = Promise.resolve();
  let closing = false;
  return {
    read: () => port.read(),
    send(command, named = false, profile = false, lines = false) {
      const channel = named === true && typeof command === 'string' && /^@[RABEFL][1-8]$/.test(command);
      const size = profile === true && (command === 'P' || command === 'p');
      const whole = lines===true && isLineKey(command);
      if (closing || (!channel && !size && !whole && !['T', 'V', 'b', 'c', 's'].includes(command))) return Promise.reject(Error('command'));
      const data = Uint8Array.from(command, c => c.charCodeAt(0));
      queue = queue.then(() => port.write(data));
      return queue;
    },
    async close() {
      if (closing) return;
      closing = true;
      // A removed board should not keep the disconnect control busy forever.
      await Promise.race([queue.catch(() => {}), delay(450)]);
      await port.close();
    },
  };
}
