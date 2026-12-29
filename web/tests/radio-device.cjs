// A serial fixture with no device access. It records the command type, never a phrase.
function fakeSerial() {
  let input,timer;
  const enc=new TextEncoder();
  const rig=window.fixture={
    pads:[],grants:[],scans:0,
    kind:'c6', paired:true, calls:[], writes:[], closed:0, opened:0,
    answer:true, linked:true, received:0, seq:0, mode:'ANGL*', end:false,
    unplug() {clearInterval(timer); input.error(new Error('unplug'));},
    // Web Serial keeps the port open after a break: the stream fails in the middle of a line and a new one takes over.
    lineBreak() {
      const old=input;
      old.enqueue(enc.encode('BA2 9'));
      this.port.readable=new ReadableStream({start(c){input=c;}});
      setTimeout(()=>old.error(new DOMException('Break received','BreakError')),0);
    },
    send(text) {
      const bytes=enc.encode(text+'\r\n');
      input.enqueue(bytes.slice(0,3));
      input.enqueue(bytes.slice(3));
    },
  };
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>rig.pads});
  Object.defineProperty(navigator,'serial',{configurable:true,value:{
    async getPorts(){rig.scans++;return rig.remember && rig.chosen ? [rig.chosen] : rig.grants.map(makePort);},
    async requestPort({filters}) {
    rig.calls.push(filters);
    if (rig.kind==='cancel') throw new DOMException('cancelled','NotFoundError');
    return rig.chosen=makePort(rig.kind);
  }}});
  function makePort(kind) {
    return {
      getInfo(){return kind==='esp8266' ? {usbVendorId:0x1a86,usbProductId:0x7523} : {usbVendorId:0x303a,usbProductId:0x1001};},
      async open({baudRate}) {
        if (baudRate!==115200) throw Error('bad baud');
        rig.opened++;
        rig.seq=0;
        rig.received=0;
        rig.port=this;
        this.readable=new ReadableStream({start(c){input=c;}});
        this.writable=new WritableStream({write(bytes){
          const s=new TextDecoder().decode(bytes);
          rig.writes.push(s.startsWith('ELRSPHRASE ') ? 'setup' : s);
          if (s==='\nT\n') return rig.send(kind==='c5'?'C5VRX5 version=1.1.1-usbvideo21':'ERR command');
          if (s==='CONTROLS?\n') return rig.send(kind==='c3'?'CONTROLS 1':'ERR command');
          if (s.trim()==='ID?') {
            if (kind==='esp8266') return rig.send('ESPFPV 1 ESP8266 TX-BENCH 2');
            if (kind==='c6') return rig.send('C6MON 1 ESP32-C6 RX-ONLY ELRS3-250');
            return rig.send('ERR command');
          }
          if (s==='AUXES?\n') return rig.silentAux ? undefined : rig.send(rig.auxAnswer || 'ERR command');
          if (s==='MODES?\n') return rig.silentModes ? undefined : rig.send(rig.modesAnswer || 'ERR command');
          if (s==='ELRSUID?\n') return rig.send(rig.paired?'ELRSUID SET':'ELRSUID NONE');
          if (s.startsWith('ELRSPHRASE ')) {
            if (!['esp8266','c6','c3'].includes(kind) || rig.paired) throw Error('unexpected setup');
            if (s!=='ELRSPHRASE test-on-usb-only\n') return rig.send('ERR setup');
            rig.paired=true;
            return rig.send('OK');
          }
          if (s==='WATCH 600\n') {
            rig.send('WATCHING');
            rig.send('LOCK');
            let i=0;
            timer=setInterval(() => {
              i++;
              const stamp=i*35;
              rig.send('C '+stamp+' 1660 1360 988 1450 1000 1503 2000 1000 1000');
              if (!rig.answer) return;
              if (i===1 || i%10===0) rig.send('LINK '+(stamp+1)+' 93 51 0 4 1');
              if (i===1) {
                rig.send('MODE '+(stamp+2)+' ANGL*');
                rig.send('BAT '+(stamp+3)+' 389 10 65');
              }
              if (i===1 || i%7===0) {
                const n=++rig.received;
                rig.send('STAT '+(stamp+5)+' '+(i+24)+' 0 1 1 '+i+' 1 64 '+n+' '+n+' '+n+' 1 1024 0 0 5 4');
              }
            },35);
            return;
          }
          if (s==='\n') return clearInterval(timer);
          if (s==='\nBENCH65\n') return rig.send('BENCH65 READY 2');
          // Without a drive session in the rig, this is a board with an older program.
          if (s.startsWith('\nDRIVE65 ') && !rig.drive) return rig.send('ERR command');
          if (rig.drive?.write(s)) return;
          if (s==='STOP\n') return rig.send('BEND 8 1 0 1 1');
          if (s.startsWith('B2 ')) {
            const words=s.trim().split(' ');
            if (words.length!==8 || words[7]!=='0' || +words[1]!==++rig.seq) throw Error('unsafe frame');
            if (!rig.answer) return;
            if (rig.linked) {
              const n=++rig.received;
              rig.send('BL '+n+' 48 0 92 2 1');
              rig.send('BF '+rig.mode);
              rig.send('BV 1 381 6 12');
            }
            return rig.send('BA2 '+rig.seq+' '+(rig.received>1?'1':'0')+' 0 0 link 0');
          }
          throw Error('unknown USB command');
        }});
      },
      async close() {
        if (this.readable.locked || this.writable.locked) throw Error('leaked reader/writer');
        clearInterval(timer);
        this.readable=this.writable=null;
        rig.closed++;
      },
    };
  }
}

module.exports = {fakeSerial};
