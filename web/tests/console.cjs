// Browser-level acceptance with simulated USB devices only. No USB or RF access.
const assert = require('node:assert/strict');
const {once}=require('node:events');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,webkit}=require('playwright');
const output=path.resolve(__dirname,'../../build/web-tests');
const portable=process.env.PORTABLE==='1';

const {fakeSerial} = require('./radio-device.cjs');

async function exercise(engine,base) {
  const browser=await {chromium,webkit}[engine].launch();
  const errors=[];
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,100));});
    page.on('request',r=>{
      if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) errors.push(r.url().slice(0,100));
    });
    await page.addInitScript(fakeSerial);

    const $=s=>page.locator('#'+s);
    const ui=id=>$('flight'+id);
    const ch=axis=>$('bench-'+axis);
    async function shot(name) {
      if (engine==='chromium' && !portable) await page.screenshot({path:path.join(output,'bench-'+name+'.png')});
    }
    const wait=async fn=>{
      try { await page.waitForFunction(fn); }
      catch(e){throw Error([e.message,errors,await ui('State').textContent(),await ui('Help').textContent(),
        await page.evaluate(()=>fixture.writes.slice(-2))].join('\n'));}
    };
    const seam = () => page.evaluate(() => {
      const d = document.getElementById('flightDeck');
      return [d.scrollWidth - d.clientWidth, document.documentElement.scrollWidth-innerWidth];
    });
    const set=diff=>page.evaluate(diff=>{Object.assign(fixture,diff)},diff);
    async function preview(w,h) {
      await page.setViewportSize({width:w,height:h});
      await page.evaluate(()=>document.getElementById('flightDeck').scrollTop=0);
      await page.waitForTimeout(90);
      await shot('preview-'+w);
      const shape=await seam();
      assert.ok(shape.every(x=>x<2),JSON.stringify({w,h,shape}));
      for(const name of ['Left','Right','Neutral','Horizon','Video']) {
        const b=await ui(name).boundingBox();
        assert.ok(b && b.x>=-.5 && b.y>=-.5 && b.x+b.width<=w+.5 && Math.min(b.width,b.height)>=(w<=720 || name==='Left' || name==='Right' ? 43.5:27.5),JSON.stringify({w,h,name,b}));
        if (b.y+b.height<=h) {
          assert.ok(await ui(name).evaluate(el=>{
            const r=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          }),name+' covered at '+w);
        }
      }
    }
    await page.goto(base+'index.html?lang=es&mode=controls');
    await wait(()=>document.querySelector('#bench-roll')?.textContent==='1500');
    assert.deepEqual(errors,[]);
    assert.ok(await $('benchBlank').isVisible());
    assert.match(await $('benchSource').textContent(),/Simulación/);
    assert.equal(await $('benchModel').count(),0);
    for(const [w,h] of [[1456,900],[1024,768],[812,375],[568,320],[390,844],[320,568]]) await preview(w,h);
    await page.setViewportSize({width:1300,height:820});
    await page.keyboard.down('w');
    await page.keyboard.down('ArrowRight');
    await wait(()=>+document.getElementById('bench-throttle').textContent>1050 && +document.getElementById('bench-roll').textContent>1600);
    await shot('movement');
    await page.keyboard.press('Space');
    await page.keyboard.up('w');
    await page.keyboard.up('ArrowRight');
    await wait(()=>+document.getElementById('bench-throttle').textContent===1000 && +document.getElementById('bench-roll').textContent===1500);
    await page.keyboard.press('m');
    await wait(()=>document.getElementById('benchAux').textContent.includes('AUX2  1500'));
    assert.equal(await ui('Horizon').getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Escape');
    await ui('Tab').waitFor();
    await ui('Tab').click();
    assert.equal(await ui('Horizon').getAttribute('aria-pressed'),'false');
    assert.deepEqual(await page.evaluate(()=>[fixture.calls,fixture.writes]),[[],[]]);
    await set({kind:'c3',linked:false});
    await page.keyboard.down('ArrowLeft');
    await wait(()=>+document.getElementById('bench-roll').textContent<1400);
    await ui('Connect').click();
    await page.keyboard.up('ArrowLeft');
    await ui('Safe').waitFor();
    assert.equal(await ch('roll').textContent(),'1500');
    assert.ok(await ui('Start').isDisabled());
    assert.ok(await ui('Right').isDisabled());
    assert.ok(await page.evaluate(()=>!fixture.writes.includes('\nBENCH65\n')));
    await ui('Safe').check();
    await ui('Start').click();
    await wait(()=>document.querySelector('#flightState').textContent.includes('programa nuevo'));
    assert.equal(await page.evaluate(()=>fixture.writes.at(-1)),'\nDRIVE65 1200\n');
    assert.ok(await ui('Start').isDisabled());
    await ui('Safe').check();
    await ui('Start').click();
    await wait(()=>fixture.seq>2);
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.up('ArrowLeft');
    assert.ok(await ui('Left').isDisabled());
    assert.match(await ui('Help').textContent(),/Buscando/);
    assert.ok(await page.evaluate(()=>fixture.writes.filter(s=>s.startsWith('B2')).every(x=>x.endsWith(' 1500 1500 1500 1000 0 0\n'))));
    await set({linked:true});
    await wait(()=>document.querySelector('#flightConfirm').dataset.value==='confirmed');
    await page.evaluate(()=>fixture.send('BI 3500 -2400 9000'));
    await wait(()=>document.querySelector('#benchAttitude').textContent.includes('°'));
    assert.match(await $('benchStatus').textContent(),/Desarmado/);
    assert.match(await $('benchRssi').textContent(),/-48 dBm/);
    assert.match(await $('benchPower').textContent(),/0,23 W/);
    await shot('linked');
    await page.keyboard.press('m');
    await wait(()=>fixture.writes.at(-1).endsWith(' 1 0\n'));
    await wait(()=>document.querySelector('#flightConfirm').dataset.value==='requested');
    await wait(()=>document.querySelector('#benchAttitude').textContent==='—');
    await wait(()=>document.querySelector('#flightConfirm').dataset.value==='unconfirmed');
    await set({mode:'HOR*'});
    await wait(()=>document.querySelector('#flightConfirm').dataset.value==='confirmed');
    await page.keyboard.down('ArrowLeft');
    await wait(()=>fixture.writes.some(x=>x.startsWith('B2 ') && +x.split(' ')[2]<1420));
    await page.keyboard.up('ArrowLeft');
    await ui('Video').click();
    await ui('Deck').waitFor({state:'hidden'});
    await ui('Tab').waitFor();
    assert.equal(await page.evaluate(()=>fixture.writes.at(-1)),'STOP\n');
    assert.ok(await page.evaluate(()=>fixture.writes.filter(x=>x.startsWith('B2 ')).every(x=>x.endsWith(' 0\n'))));
    assert.ok(!new URL(page.url()).searchParams.has('mode'));
    await ui('Tab').click();
    await page.locator('[data-board="c6"]').click();
    assert.ok(await ui('Left').isHidden() && await ui('Right').isHidden());
    assert.ok(await ui('Receiver').isVisible());
    await set({kind:'c6'});
    await ui('Connect').click();
    await wait(()=>document.querySelector('#flightMode').textContent==='ANGL*');
    await shot('c6');
    await ui('Video').click();
    await ui('Deck').waitFor({state:'hidden'});
    await ui('Tab').waitFor();
    assert.equal(await page.evaluate(()=>fixture.closed),2);
    // Same USB name, different firmware. Try each granted port once.
    await page.goto(base+'index.html?mode=controls&lang=en');
    await wait(()=>document.getElementById('benchSource')?.textContent==='Local simulation');
    await set({grants:['c5','c6','c3'],kind:'c3'});
    await ui('Connect').click();
    await ui('Safe').waitFor();
    assert.deepEqual(await page.evaluate(()=>[fixture.calls.length,fixture.opened,fixture.closed,fixture.scans]),[0,3,2,1]);
    assert.ok(await ui('Start').isDisabled());
    await ui('Stop').click();
    await ui('Connect').waitFor();
    await set({grants:['c5','c6']});
    await ui('Connect').click();
    await wait(()=>document.getElementById('flightHelp').textContent.includes('different port'));
    assert.equal(await page.evaluate(()=>fixture.calls.length),0);
    await ui('Choose').click();
    await ui('Safe').waitFor();
    assert.equal(await page.evaluate(()=>fixture.calls.length),1);
    await ui('Safe').check();
    await ui('Start').click();
    await wait(()=>document.getElementById('flightState').textContent.includes('new program'));
    assert.ok(await ui('Start').isDisabled());
    await ui('Safe').check();
    await ui('Start').click();
    await wait(()=>fixture.seq>2);
    await page.evaluate(()=>fixture.unplug());
    await ui('Connect').waitFor();
    assert.equal(await ui('State').textContent(),'USB disconnected');
    assert.equal(await $('benchSource').textContent(),'Local simulation');
    assert.ok(await $('benchSensors').isVisible());
    for (const name of ['Quality','Rssi','Voltage','Mode','Amps','Throttle'])
      assert.equal(await $('bench'+name).textContent(),'—',name+' after disconnect');
    await set({grants:['c3']});
    await ui('Connect').click();
    await ui('Safe').waitFor();
    assert.equal(await page.evaluate(()=>fixture.seq),0);
    assert.ok(await ui('Start').isDisabled());
    await ui('Stop').click();
    await ui('Connect').waitFor();
    assert.equal(await page.evaluate(()=>fixture.opened===fixture.closed),true);
    assert.ok(await page.evaluate(()=>fixture.writes.filter(x=>x.startsWith('B2 ')).every(x=>x.endsWith(' 0\n'))));
    assert.deepEqual(errors,[]);
    console.log(engine,portable?'portable':'local','OK controls tab, keyboard, neutral transition, telemetry expiry and stop');
  } finally {await browser.close();}
}
(async()=>{
  await fs.mkdir(output,{recursive:true});
  let app;
  try {
    let base;
    if (portable) base=pathToFileURL(path.resolve(output,'../visor-usb')+path.sep).href;
    else {
      app=(await import('../server.mjs')).server();
      app.listen(0,'127.0.0.1');
      await once(app,'listening');
      base='http://127.0.0.1:'+app.address().port+'/';
    }
    for(const engine of process.argv.length>2?process.argv.slice(2):['chromium','webkit']) await exercise(engine,base);
  } finally {app?.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
