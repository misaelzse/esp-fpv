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

    const loc=q=>page.locator(q);
    const click=q=>loc(q).click();
    const bench = (key) => '#flight'+key;
    const shot = async name=>{
      if(engine==='chromium' && !portable)
        await page.screenshot({path:path.join(output,'log-'+name+'.png')});
    };
    const file=content=>loc('#telemetryLog input').setInputFiles({
      name:'session.csv', mimeType:'text/csv',buffer:Buffer.from(content),
    });
    const ready=async key=>page.waitForFunction(key);
    const dialog='#telemetryReplay';
    const loadText=async body=>{
      await file(body);
      await loc(dialog).waitFor();
      assert.ok(await loc(dialog).isVisible());
    };
    const close=async ()=>{
      await click('#telemetryReplay [data-close]');
      await loc(dialog).waitFor({state:'hidden'});
      assert.ok(await loc('#flightDeck').isVisible());
    };
    const fit=async (width,height,name)=>{
      await page.setViewportSize({width,height});
      await page.waitForTimeout(110);
      const stats=await page.evaluate(()=>{
        const d=document.querySelector('#telemetryReplay');
        const p=d.open?d:document.querySelector('#flightDeck');
        return {overflow:p.scrollWidth-p.clientWidth,wide:document.documentElement.scrollWidth-innerWidth};
      });
      assert.ok(stats.overflow<2 && stats.wide<2,JSON.stringify({width,height,...stats}));
      await shot(name);
    };
    await page.goto(base+'index.html?mode=controls&lang=es');
    await click('#benchLog');
    await loc('#telemetryLog [data-load]').waitFor();
    await file('time_ms,event,value\n0,xx,123\n');
    await ready(()=>document.querySelector('#telemetryLog p').textContent.includes('No se pudo'));
    const externalLog=process.env.DRONE_LOG || process.env.AIR65_LOG;
    const csv=externalLog ? await fs.readFile(externalLog,'utf8') :
      'time_ms,phase,rx_loss,mode,roll_us,pitch_us,yaw_us,throttle_us,arm_us,aux2_us,rssi\n'+
      '-10,before,1,lost,1500,1500,1500,885,1000,1000,0\n'+
      '90,during,0,ANGL,1400,1500,1400,988,1000,1000,640\n'+
      '190,during,0,HOR,1400,1510,1600,1193,1000,1503,600\n'+
      '510,after,1,lost,1500,1500,1500,885,1000,1000,605\n';
    await loadText(csv);
    const seek=loc(dialog+' input');
    assert.equal(await seek.getAttribute('max'),externalLog?'14965':'520');
    await click(dialog+' [data-play]');
    await ready(()=>Number(document.querySelector('#telemetryReplay input').value)>10);
    await seek.evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input'));},externalLog?'4000':'200');
    assert.match(await loc(dialog+' .telSummary').textContent(),/HOR/);
    assert.equal(await loc(dialog+' [data-metric=RAW]').isVisible(),true);
    assert.equal(await loc(dialog+' [data-metric=RSSI]').isVisible(),false);
    assert.equal(await loc(dialog+' [data-metric=V]').isVisible(),false);
    await page.keyboard.press('w');
    await fit(1100,730,'archive');
    await fit(320,568,'archive-phone');
    await page.keyboard.press('Escape');
    await loc(dialog).waitFor({state:'hidden'});
    assert.equal(await loc('#flightDeck').isVisible(),true);
    assert.deepEqual(await page.evaluate(()=>[fixture.calls.length,fixture.writes.length]),[0,0]);
    await page.setViewportSize({width:1100,height:720});
    await page.evaluate(()=>{fixture.kind='c3';fixture.grants=['c3'];});
    await page.evaluate(()=>document.getElementById('flightDeck').scrollTop=0);
    const connect=await loc(bench('Connect')).boundingBox();
    await shot('idle-1100');
    console.log('Connect bottom px',Math.round(connect.y+connect.height));
    await click(bench('Connect'));
    await loc(bench('Safe')).waitFor();
    await page.evaluate(()=>document.getElementById('flightDeck').scrollTop=0);
    await shot('ready-1100');
    const start=await loc(bench('Start')).boundingBox();
    console.log('Start bottom px',Math.round(start.y+start.height));
    assert.ok(start.y+start.height<=720 && connect.y+connect.height<=720);
    assert.equal(await loc('#telemetryLog [data-load]').isDisabled(),true);
    await loc(bench('Safe')).check();
    await click(bench('Start'));
    await ready(()=>document.getElementById('flightState').textContent.includes('programa nuevo'));
    assert.ok(await loc(bench('Start')).isDisabled());
    await loc(bench('Safe')).check();
    await click(bench('Start'));
    await ready(()=>fixture.seq>5);
    assert.equal(await loc('#telemetryLog [data-save]').isDisabled(),true);
    await page.evaluate(()=>{
      fixture.send('BD 50 0 45 44 38 -120 8 16 19');fixture.send('BM 12 10 1');
      fixture.send('BI 2000 -1050 2980');
    });
    await ready(()=>!document.querySelector('#telemetryLog details').hidden);
    await click('#telemetryLog summary');
    await ready(()=>document.querySelector('#telemetryLog details dl').textContent.includes('-120'));
    await loc('#telemetryLog').scrollIntoViewIfNeeded();
    await ready(()=>document.querySelector('#telemetryLog [data-metric="RSSI"] output').textContent.includes('48'));
    await shot('live');
    await click(bench('Stop'));
    await loc(bench('Connect')).waitFor();
    const size=await page.evaluate(()=>fixture.writes.length);
    const download=page.waitForEvent('download');
    await click('#telemetryLog [data-save]');
    const saved=await download;
    const contents=await fs.readFile(await saved.path(),'utf8');
    assert.ok(contents.startsWith('time_ms,event,'));
    assert.match(contents,/,BL,/);assert.match(contents,/,BI,/);assert.match(contents,/,BM,/);
    assert.match(contents,/,RC,/);
    assert.doesNotMatch(contents,/ELRS|BENCH|STOP|BA2|B2 /);
    await click('#telemetryLog [data-review]');
    await loc(dialog).waitFor();
    await close();
    await loadText(contents);
    await seek.press('End');
    await fit(1100,780,'session');
    await fit(390,844,'session-phone');
    await close();
    assert.equal(await page.evaluate(()=>fixture.writes.length),size);
    assert.deepEqual(errors,[]);
    console.log(engine,portable?'portable':'local','OK private CSV, errors, replay, no side effects, plots, diagnostics, recorded rows',contents.trim().split('\n').length-1);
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
