// Native ESP USB Serial/JTAG. Device selection stays inside the user's click.
// Do not set DTR or RTS. The firmware protocol is checked separately.
const READ_BYTES = 16 * 1024; // Web Serial BYOB slab. A partial read is OK.
// Native USB can wait for a short packet or the full requested transfer.
// A 1 KiB transfer fills in ~3 ms at 330 kB/s. Keep 12 KiB total in flight.
const USB_BYTES = 1024, USB_DEPTH = 12;
const VID = 0x303a, PID = 0x1001;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function openSerial(api) {
  const port = await api.requestPort({filters: [{usbVendorId: VID, usbProductId: PID}]});
  const info = port.getInfo();
  if (info.usbVendorId !== VID || info.usbProductId !== PID) throw Error('identity');
  await port.open({baudRate: 115200, bufferSize: 8 * READ_BYTES, flowControl: 'none'});
  let reader, writer, slab;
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
    // Native byte streams can transfer the same backing store on each read.
    // Older implementations expose only a default reader.
    try {
      reader = port.readable.getReader({mode: 'byob'});
      slab = new ArrayBuffer(READ_BYTES);
    } catch (err) {
      if (err.name !== 'TypeError') throw err;
      reader = port.readable.getReader();
    }
    writer = port.writable.getWriter();
  } catch (e) {
    await close().catch(() => {});
    throw e;
  }
  return {
    async read() {
      const result = slab ? await reader.read(new Uint8Array(slab)) : await reader.read();
      if (result.done) throw Error('lost');
      if (slab) slab = result.value.buffer;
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

export async function open(type, browser = navigator) {
  const port = type === 'usb' ? await openUSB(browser.usb) : await openSerial(browser.serial);
  let queue = Promise.resolve();
  let closing = false;
  return {
    read: () => port.read(),
    send(command, named = false, profile = false) {
      const channel = named === true && typeof command === 'string' && /^@[RABEFL][1-8]$/.test(command);
      const size = profile === true && (command === 'P' || command === 'p');
      if (closing || (!channel && !size && !['T', 'V', 'b', 'c', 's'].includes(command))) return Promise.reject(Error('command'));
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
