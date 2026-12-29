// Substitute both video transports before navigation.
function fakeDevices({tail,fixture}) {
  let input, reader, writer, timer, port, sample;
  const encode = text => new TextEncoder().encode(text + '\r\n');
  const send = text => input.enqueue(encode(text));
  const state = window.testPort = {
    mode: 'normal', choices: [], commands: [], closed: 0, opened: 0, claims: [],
    report(line) { send(line); },
    feed(bytes) { input.enqueue(bytes); },
    freeze() { clearInterval(timer); },
    unplug() { state.freeze(); input.error(Error('removed')); },
    resume() {
      state.freeze();
      const chunk = () => {
        for (let i = 0; i < sample.length; i += 2539) input.enqueue(sample.subarray(i, i+2539));
      };
      chunk();
      timer = setInterval(chunk, 360);
    },
  };
  async function selected(opts, kind) {
    state.choices.push({kind, filters: opts.filters, gesture: navigator.userActivation?.isActive});
    if (state.mode === 'cancel') throw new DOMException('Cancelled', 'NotFoundError');
    sample = fixture ? Uint8Array.from(atob(fixture), c=>c.charCodeAt(0)) : new Uint8Array(await (await fetch('/sample.stream')).arrayBuffer());
    // The simulation stream ends mid-packet. Supply two full frames on each tick.
    sample = sample.slice(0, sample.length - tail);
    const readable = new ReadableStream({
      start(controller) { input = controller; },
      cancel() { state.freeze(); },
    });
    let tuned = 'R5';
    const freq = {R5:5806, A5:5785, A6:5765, R4:5769, R7:5880};
    const announce = () => {
      // Match the periodic gain=70 heartbeat already in sample.stream.
      if (state.mode === 'gain' && tuned === 'A6') return send('FIELD_DIAG t=2 freq=5765 gain=70');
      send('STATUS channel='+tuned+' freq='+freq[tuned]+' afc_locked=1 video=1 signal=73');
    };
    const writable = new WritableStream({
      write(bytes) {
        const c = String.fromCharCode(...bytes);
        state.commands.push(c);
        if (state.mode === 'write-failed') throw Error('failed');
        if (c === 'T') {
          announce();
          if (state.mode === 'already') {
            send('USBVIDEO on 320x288/240 4bit');
            state.resume();
          } else send('USBVIDEO off depth=4bit');
        } else if (c === 'V' && state.commands.at(-2) === 'T') {
          if (state.mode === 'refused') return send('USBVIDEO refused memory need=1234 free=128');
          send('USBVIDEO on 320x288/240 4bit');
          state.resume();
        } else if (c === 'b' || c === 'c') {
          if (state.mode === 'hold') return;
          tuned = c === 'b' ? 'A5' : 'A6';
          send('[CHANNEL] '+tuned+' '+freq[tuned]+' MHz');
          announce();
        } else if (c === 's') {
          send('SCAN candidate R4 5769 MHz video=88 offset_khz=350 quality=81 PAL');
          send('SCAN candidate R7 5880 MHz video=70 offset_khz=-600 quality=46 PAL');
          send('SCAN candidate F8 5880 MHz video=68 offset_khz=-600 quality=42 PAL');
          tuned='R4';
          send('SCAN result=found channel=R4');
          announce();
        }
      },
    });
    const start = () => {
      state.opened++;
      send('ESP-ROM:esp32c3');
      if (state.mode !== 'unknown') send('HB t_s=4 stage=live gain=70 menu=0 startup=0 busy=0');
    };
    if (kind === 'serial') {
      return {
        getInfo() { return {usbVendorId: 0x303a, usbProductId: 0x1001}; },
        async open(settings) { state.settings = settings; start(); },
        readable, writable,
        async close() {
          state.freeze();
          if (readable.locked || writable.locked) throw Error('locked');
          state.closed++;
        },
      };
    }
    reader = readable.getReader();
    writer = writable.getWriter();
    port = {
      vendorId: 0x303a, productId: 0x1001,
      async open() { start(); },
      async selectConfiguration(n) {
        if (n !== 1) throw Error('config');
        const alternate = (interfaceNumber, interfaceClass) => ({interfaceNumber, alternate: {interfaceClass, endpoints: [
          {type:'bulk', direction:'out', endpointNumber:3}, {type:'bulk', direction:'in', endpointNumber:2}
        ]}});
        this.configuration = {interfaces: [alternate(0, 2), alternate(2, 255)]};
        if (state.mode !== 'nocdc') this.configuration.interfaces.push(alternate(1, 10));
      },
      async claimInterface(id) { state.claims.push(id); },
      async transferIn(ep) {
        if (ep !== 2) throw Error('wrong endpoint');
        const {value} = await reader.read();
        if (!value) throw Error('disconnected');
        const data = new Uint8Array(value.length + 9);
        data.set(value, 7);
        return {status: 'ok', data: new DataView(data.buffer, 7, value.length)};
      },
      async transferOut(ep, bytes) {
        if (ep !== 3) throw Error('wrong endpoint');
        await writer.write(bytes);
        return {status:'ok', bytesWritten: bytes.byteLength};
      },
      async close() {
        state.freeze();
        await reader.cancel().catch(() => {});
        state.closed++;
      },
    };
    return port;
  }
  Object.defineProperty(navigator, 'serial', {value: {requestPort: opts => selected(opts, 'serial')}, configurable:true});
  Object.defineProperty(navigator, 'usb', {value: {requestDevice: opts => selected(opts, 'usb')}, configurable:true});
}

module.exports={fakeDevices};
