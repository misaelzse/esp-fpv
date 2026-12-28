// Native ESP USB Serial/JTAG. Device selection stays inside the user's click.
// Do not set DTR or RTS. The firmware protocol is checked separately.
const VID = 0x303a, PID = 0x1001;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function openSerial(api) {
  const port = await api.requestPort({filters: [{usbVendorId: VID, usbProductId: PID}]});
  const info = port.getInfo();
  if (info.usbVendorId !== VID || info.usbProductId !== PID) throw Error('identity');
  await port.open({baudRate: 115200, bufferSize: 65536, flowControl: 'none'});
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
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
  } catch (e) {
    await close().catch(() => {});
    throw e;
  }
  return {
    async read() {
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
    return {
      async read() {
        const reply = await device.transferIn(input.endpointNumber, 4096);
        if (reply.status !== 'ok' || !reply.data) throw Error('lost');
        const {buffer, byteOffset, byteLength} = reply.data;
        return new Uint8Array(buffer, byteOffset, byteLength);
      },
      async write(bytes) {
        const reply = await device.transferOut(output.endpointNumber, bytes);
        if (reply.status !== 'ok' || reply.bytesWritten !== bytes.length) throw Error('write');
      },
      // close() releases the claim and aborts any transfer waiting on an idle device.
      close: () => device.close(),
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
    send(command) {
      if (closing || !['T', 'V', 'b', 'c', 's'].includes(command)) return Promise.reject(Error('command'));
      queue = queue.then(() => port.write(Uint8Array.of(command.charCodeAt(0))));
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
