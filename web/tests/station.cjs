// Exercise the actual decoder and both protocol state machines on synthetic devices.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,webkit}=require('playwright');
const {fakeDevices}=require('./video-device.cjs');
const {fakeSerial}=require('./radio-device.cjs');
const {fakeDrive}=require('./drive-device.cjs');
const output=path.resolve(__dirname,'../../build/web-tests');
const sizes=[[1440,790],[1280,700],[1100,720],[820,390],[568,320],[390,844],[320,568]];
async function run(browser,base) {
  const errors=[];
  const stream=new (await import('../stream.mjs')).Stream(()=>{});
  stream.push(await fs.readFile(path.join(__dirname,'../sample.stream')));
  const page=await browser.newPage({viewport:{width:1440,height:790}});
  page.setDefaultTimeout(5000);
  const click=id=>page.locator('#'+id).click();
  const check=async(stage,sizesToTest=sizes)=>{
    for(const [width,height] of sizesToTest) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(85);
      const status=await page.evaluate(()=>{
        const box=id=>document.getElementById(id).getBoundingClientRect();
        const header=box('benchHeader'),footer=box('benchDock'),picture=box('picture');
        const issues=[];
        const summary=box('benchSummary'),controls=box('benchReadout'),left=box('flightLeft'),right=box('flightRight');
        const sidebar=summary.top<footer.top-1;
        if (sidebar) {
          if (summary.width<299 || summary.top<header.bottom-.5 || summary.bottom>footer.top+.5 ||
              picture.width && picture.right>summary.left+.5) issues.push('sidebar bounds');
          if (summary.height<innerHeight-header.height-footer.height-1) issues.push('sidebar too short');
        } else if (summary.top<footer.top-.5 || summary.bottom>innerHeight+.5) issues.push('telemetry outside panel');
        if (innerWidth>=1280 && innerHeight===790 && !document.body.hasAttribute('data-history') && !sidebar)
          issues.push('no sidebar');
        if (right.left<=left.right || Math.abs(left.y-right.y)>1 || right.right>controls.right+.5) issues.push('stick positions');
        const sensors=document.querySelectorAll('#benchSensors section');
        if (sensors.length!==6) issues.push('missing sensors');
        for (const element of sensors) {
          const b=element.getBoundingClientRect(), value=element.querySelector('b').getBoundingClientRect();
          if (value.bottom>b.bottom+.5 || value.top<b.top-.5 || b.right>innerWidth+.5 ||
              !value.height || b.bottom>summary.bottom+.5) issues.push(element.querySelector('b').id+' clips');
          if (sidebar && element.querySelector('canvas').getBoundingClientRect().height<6) issues.push('charts too short');
        }
        for(const el of document.querySelectorAll('#flightDeck button,#benchDock input,#benchDock [role=status]')) {
          const b=el.getBoundingClientRect();
          if (!b.width || !b.height || el.closest('#benchHistory')) continue;
          if (b.x<-.5 || b.y<-.5 || b.right>innerWidth+.5 || b.bottom>innerHeight+.5 ||
              (el.closest('#benchDock') && b.y<(el.closest('#benchSummary')?summary:footer).y-.5)) issues.push(el.id+' bounds');
          if(el.closest('#flightCenter')) {
            const c=box('flightCenter');
            if(b.bottom>c.bottom+.5 || b.right>c.right+.5) issues.push((el.id||el.textContent)+' clipped');
          }
          if(el.matches('button,input') && !el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))
            issues.push((el.id||el.textContent)+' covered');
        }
        if(picture.height && (picture.top<header.bottom-.5 || picture.bottom>footer.top+.5)) issues.push('overlap');
        if(picture.height && innerWidth>=1280 && innerHeight>=700 && picture.height<innerHeight*.62) issues.push('image too small');
        const deck=document.getElementById('flightDeck');
        if(deck.scrollWidth>innerWidth+1 || deck.scrollHeight>innerHeight+1) issues.push('overflow');
        return {issues,film:Math.round(picture.height),dock:footer.height};
      });
      if (status.issues.length || width>=1280) console.log(stage,width,JSON.stringify(status));
      errors.push(...status.issues.map(msg=>stage+' '+width+' '+msg));
      await page.screenshot({path:path.join(output,'desk-'+stage+'-'+width+'.png')});
    }
  };
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  try {
    await page.addInitScript(fakeDevices,{tail:stream.length});
    await page.goto(base+'?mode=controls&lang=es');
    await page.locator('#benchConnect').waitFor();
    await check('idle');
    assert.deepEqual(await page.locator('#benchSensors b').allTextContents(),Array(6).fill('—'));
    await page.setViewportSize({width:1440,height:790});
    await click('benchConnect');
    await page.waitForFunction(()=>document.body.hasAttribute('data-picture'));
    await page.evaluate(fakeSerial);
    await page.evaluate(fakeDrive);
    await page.evaluate(()=>{fixture.kind='c3';});
    await click('flightConnect');
    await page.locator('#flightSafe').waitFor();
    await check('ready');
    await page.setViewportSize({width:1440,height:790});
    await page.locator('#flightSafe').check();
    await click('flightStart');
    await page.waitForFunction(()=>document.getElementById('flightDeck').dataset.phase==='live');
    await check('live');
    await page.setViewportSize({width:1440,height:790});
    await page.waitForFunction(()=>document.getElementById('armNote').textContent.includes('Listo'));
    await click('armLever');
    await page.waitForFunction(()=>document.getElementById('armSlot').dataset.arm==='armed');
    await page.waitForFunction(()=>document.getElementById('benchArm').dataset.state==='armed');
    await check('switch');
    assert.equal(await page.locator('#benchMode').textContent(),'ANGL');
    assert.equal(await page.locator('#benchVoltage').textContent(),'3,81 V');
    assert.equal(await page.locator('#benchAmps').textContent(),'2,40 A');
    assert.equal(await page.locator('#benchThrottle').textContent(),'1000 µs');
    await click('armLever');
    await page.waitForFunction(()=>document.getElementById('armSlot').dataset.arm==='disarmed');
    await page.setViewportSize({width:1440,height:790});
    await click('benchLog');
    await check('charts',[[1440,790],[390,844]]);
    await click('benchLog');
    await page.keyboard.press('Escape');
    await page.locator('#flightConnect').waitFor();
    assert.equal(await page.evaluate(()=>testPort.closed),0);
    await page.waitForFunction(()=>document.getElementById('benchArm').dataset.state==='idle');
    assert.deepEqual(await page.locator('#benchSensors b').allTextContents(),Array(6).fill('—'));
    await click('benchVideoLink');
    await page.waitForFunction(()=>testPort.closed===1);
    assert.deepEqual(errors,[]);
  } finally {await page.close();}
}
(async()=>{
  await fs.mkdir(output,{recursive:true});
  const app=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
  await once(app,'listening');
  try{
    for(const which of process.argv.length>2?process.argv.slice(2):['chromium']) {
      const browser=await {chromium,webkit}[which].launch();
      try {await run(browser,'http://127.0.0.1:'+app.address().port+'/');}
      finally {await browser.close();}
    }
  } finally {app.close();}
  console.log('OK controls and video');
})().catch(e=>{console.error(e);process.exitCode=1;});
