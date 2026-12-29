// Local synthetic streams only. A rate of 60 means 60 complete USB fields/s
// offered to the page, not a statement about the analog camera or C5 throughput.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {chromium}=require('playwright');
const {fakeDevices}=require('./video-device.cjs');
const {fakeSerial}=require('./radio-device.cjs');
const {fakeDrive}=require('./drive-device.cjs');
const root=process.env.VIEWER_ROOT || path.resolve(__dirname,'..');

async function feed() {
  const {crc16}=await import('/stream.mjs');
  const fields=[];
  for(let seq=0;seq<8;seq++){
    const pixels=new Uint8Array(92*120);
    for(let y=0;y<120;y++) {
      const row=pixels.subarray(y*92,(y+1)*92);
      row.set([197,86,1,seq,y,0,160,0,120,0]);
      for(let x=0;x<80;x++) row[10+x]=17*((Math.floor((seq+x)/6)+y)%16);
      const c=crc16(row,2,90);
      row[90]=c;row[91]=c>>8;
    }
    fields.push(pixels);
  }
  const port=testPort;
  port.freeze();
  let fed=0;
  const start=performance.now();
  const pump=()=>{
    const count=Math.floor((performance.now()-start)*.06)+1;
    while(fed<count) port.feed(fields[(fed++)%8].slice());
    port.frames=fed;
    port.job=setTimeout(pump,Math.max(1,start+fed*1000/60-performance.now()));
  };
  port.silence=()=>{clearTimeout(port.job);port.freeze();};
  pump();
}

async function open(browser,base,rate=1) {
  const p=await browser.newPage({viewport:{width:1440,height:790}});
  const cdp=await p.context().newCDPSession(p);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(5000);
  await p.addInitScript(fakeDevices,{tail:0});
  await p.goto(base+'/?lang=es&mode=controls');
  await p.click('#benchConnect');
  await p.waitForFunction(()=>document.body.hasAttribute('data-picture'));
  await p.evaluate(feed);
  await p.evaluate(fakeSerial);
  await p.evaluate(fakeDrive);
  await p.evaluate(()=>{
    fixture.kind='c3';
    fixture.times=[];
    const write=fixture.drive.write;
    fixture.drive.write=text=>{
      if(text.startsWith('B2 ') && !text.includes('STOP')) fixture.times.push(performance.now());
      return write(text);
    };
    window.focusEvents=0;
    window.addEventListener('blur',()=>focusEvents++);
  });
  await p.click('#flightConnect');
  await p.check('#flightSafe');
  await p.click('#flightStart');
  await p.waitForFunction(()=>document.getElementById('flightDeck').dataset.phase==='live');
  if(rate>1) await cdp.send('Emulation.setCPUThrottlingRate',{rate});
  return {p,errors,cdp};
}
async function probe(browser,base,what) {
  const stress=typeof what==='number';
  const {p,errors,cdp}=await open(browser,base,stress?4:1);
  try {
    const ms=Number(process.env.PROBE_MS||1300);
    await p.waitForTimeout(stress?350:150);
    const after=await p.evaluate(()=>[performance.now(),testPort.frames,fixture.times.length]);
    if(stress) await p.evaluate(gap=>{
      const end=performance.now()+gap;
      while(performance.now()<end) {}
    },what);
    if(what==='record') {
      await p.click('#benchRecord');
      await p.waitForFunction(()=>document.getElementById('record').getAttribute('aria-pressed')==='true');
      await p.click('#benchRecord');
    }
    if(what==='blur') await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
    if(what==='video') await p.evaluate(()=>{testPort.silence();testPort.unplug();});
    if(what==='control') await p.evaluate(()=>fixture.unplug());
    await p.waitForTimeout(stress?ms:850);
    const r=await p.evaluate(([start,frames,n])=>{
      const deck=document.getElementById('flightDeck');
      const times=fixture.times.slice(n-1);
      return {phase:deck.dataset.phase,blur:focusEvents,video:document.body.dataset.input,
        card:!!document.getElementById('benchSources').getClientRects().length,
        requestedHz:testPort.frames===frames?0:Math.round((testPort.frames-frames)*1000/(performance.now()-start)),
        duration:Math.round(fixture.times.at(-1)-fixture.times[0]),
        gap:Math.round(Math.max(0,...times.slice(1).map((t,i)=>t-times[i]))),
        stop:fixture.writes.at(-1).includes('STOP'),controlClosed:fixture.closed,
        rows:Number(document.getElementById('rows').textContent)};
    },after);
    console.log('probe',what,JSON.stringify(r));
    assert.deepEqual(errors,[]);
    if(what==='blur' || what>=250) assert.ok(r.stop && r.phase==='paused');
    if(what==='record') assert.ok(!r.blur && r.phase==='live');
    if(what==='video') assert.ok(r.stop && r.phase==='lost');
    if(what==='control') assert.equal(r.phase,'removed');
    if(stress && what<250) assert.equal(r.phase,'live');
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
    await p.evaluate(()=>testPort.silence());
    await p.close();
  }
}
module.exports={open,feed};
if(require.main===module) (async()=>{
  const app=(await import(pathToFileURL(path.join(root,'server.mjs')))).server().listen(0,'127.0.0.1');
  await once(app,'listening');
  const browser=await chromium.launch();
  const cases=process.argv.slice(2);
  try {
    for (const kind of cases.length?cases:['record','blur','video','control',0,100,200,400])
      await probe(browser,'http://127.0.0.1:'+app.address().port,Number.isNaN(+kind)?kind:+kind);
  } finally {await browser.close();app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
