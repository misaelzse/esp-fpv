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

async function feed({width=160,height=120,wire}={}) {
  const {crc16,Stream}=await import('/stream.mjs');
  const {PictureLook}=await import('/look.mjs');
  const measure=window.timings={push:[],paint:[],uploads:[]};
  // Include the parser's row callback, but keep the visual filter separate.
  for (const [type,key] of [[Stream,'push'],[PictureLook,'paint']]){
    const fn=type.prototype[key];
    type.prototype[key]=function(...args){
      const t=performance.now(),result=fn.apply(this,args);
      measure[key].push(performance.now()-t);
      return result;
    };
  }
  const put=CanvasRenderingContext2D.prototype.putImageData;
  CanvasRenderingContext2D.prototype.putImageData=function(...args){
    if(this.canvas.id==='picture') measure.uploads.push(performance.now());
    return put.apply(this,args);
  };
  const size=width/2+12;
  const fields=wire ? wire.map(s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))) : [];
  if (!wire) for(let seq=0;seq<8;seq++){
    const pixels=new Uint8Array(size*height);
    for(let y=0;y<height;y++) {
      const row=pixels.subarray(y*size,(y+1)*size);
      row.set([197,86,1,seq,y,y>>8,width,width>>8,height,height>>8]);
      for(let x=0;x<width/2;x++) row[10+x]=17*((Math.floor((seq+x)/6)+y)%16);
      const c=crc16(row,2,size-2);
      row[size-2]=c;row[size-1]=c>>8;
    }
    fields.push(pixels);
  }
  const port=testPort;
  port.freeze();
  let fed=0;
  const start=performance.now();
  const pump=()=>{
    const count=Math.floor((performance.now()-start)*.06)+1;
    while(fed<count) port.feed(fields[(fed++)%fields.length].slice());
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
  const dimensions=process.env.PROBE_SIZE || '160x120';
  assert.match(dimensions,/^(160x120|160x240|240x180|240x240|320x240)$/);
  const [width,height]=dimensions.split('x').map(Number);
  const color=process.env.PROBE_COLOR==='1';
  let wire;
  if (color || dimensions!=='160x120'){
    const {field,schedules}=await import('./fields.mjs');
    const schedule=schedules.find(row=>row[0]===width && row[1]===height);
    wire=Array.from({length:12},(_,i)=>Buffer.from(field(schedule,i,{color})).toString('base64'));
  }
  await p.evaluate(feed,{width,height,wire});
  await p.evaluate(fakeSerial);
  await p.evaluate(fakeDrive);
  await p.evaluate(()=>{
    fixture.kind='c3';
    fixture.times=[];
    const write=fixture.drive.write;
    fixture.drive.write=text=>{
      if(text.startsWith('B2 ') && !text.includes('STOP')) fixture.times.push(performance.now());
      if(text.includes('STOP')) fixture.stopAt=performance.now();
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
  const {p,errors,cdp}=await open(browser,base,stress?Number(process.env.PROBE_SLOW||4):1);
  try {
    const ms=Number(process.env.PROBE_MS||1300);
    await p.waitForTimeout(stress?350:150);
    const after=await p.evaluate(()=>{
      timings.push.length=timings.paint.length=timings.uploads.length=0;
      return [performance.now(),testPort.frames,fixture.times.length];
    });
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
      const summary=data=>{
        if(!data.length) return null;
        data.sort((a,b)=>a-b);
        return [.5,.95,1].map(p=>+data[Math.ceil(p*data.length)-1].toFixed(2));
      };
      const intervals=values=>summary(values.slice(1).map((t,i)=>t-values[i]));
      const elapsed=performance.now()-start;
      return {phase:deck.dataset.phase,blur:focusEvents,video:document.body.dataset.input,
        card:!!document.getElementById('benchSources').getClientRects().length,
        requestedHz:testPort.frames===frames?0:Math.round((testPort.frames-frames)*1000/(performance.now()-start)),
        duration:Math.round(fixture.times.at(-1)-fixture.times[0]),
        gap:Math.round(Math.max(0,...times.slice(1).map((t,i)=>t-times[i]))),
        stop:fixture.writes.at(-1).includes('STOP'),controlClosed:fixture.closed,
        rows:Number(document.getElementById('rows').textContent),
        color:document.getElementById('trueColor').checked,
        size:[document.getElementById('picture').width,document.getElementById('picture').height],
        commands:times.length-1,step:intervals(times),picture:intervals(timings.uploads),
        lastToStop:fixture.stopAt ? Math.round(fixture.stopAt-fixture.times.at(-1)) : null,
        parsing:summary(timings.push),filter:summary(timings.paint),
        uploadsPerSecond:+(timings.uploads.length*1000/elapsed).toFixed(2)};
    },after);
    console.log('probe',what,JSON.stringify(r));
    assert.deepEqual(errors,[]);
    if(stress && what<250 && process.env.PROBE_COLOR==='1') {
      assert.ok(r.color,'missing signal color');
      assert.equal(r.size.join('x'),process.env.PROBE_SIZE||'160x120');
    }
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
