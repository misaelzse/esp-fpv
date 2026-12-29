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
const sizes=[[1920,1080],[1440,790],[1366,768],[1100,640],[1280,700],[1100,720],[820,390],[568,320],[390,844],[320,568]];
async function run(browser,base) {
  const errors=[], positions=new Map();
  const stream=new (await import('../stream.mjs')).Stream(()=>{});
  stream.push(await fs.readFile(path.join(__dirname,'../sample.stream')));
  const page=await browser.newPage({viewport:{width:1440,height:790}});
  page.setDefaultTimeout(5000);
  const click=id=>page.locator('#'+id).click();
  const check=async(stage,sizesToTest=sizes)=>{
    for(const [width,height] of sizesToTest) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(85);
      await page.waitForFunction(()=>!document.getElementById('benchVideoLink').disabled);
      const status=await page.evaluate(()=>{
        const box=id=>document.getElementById(id).getBoundingClientRect();
        const header=box('benchHeader'),footer=box('benchDock'),picture=box('picture');
        const issues=[];
        const summary=box('benchSummary'),controls=box('benchReadout'),left=box('flightLeft'),right=box('flightRight');
        if (document.getElementById('flightDeck').dataset.phase==='ready' &&
            !document.getElementById('flightSafety').hidden) {
          const group=box('flightCenter');
          let top=group.top;
          for(const id of ['flightHeat','flightSafety','flightStart']) {
            const b=box(id);
            if(!b.width || !b.height || b.top<top-1 || b.bottom>group.bottom+1 ||
               b.left<group.left-1 || b.right>group.right+1) issues.push(id+' hidden or clipped');
            top=b.bottom;
          }
        }
        const sidebar=summary.top<footer.top-1;
        if (sidebar) {
          const meters=Array.from(document.querySelectorAll('.instrument')).map(el=>el.getBoundingClientRect()).filter(r=>r.width);
          if(meters.length!==2) issues.push('instrument count');
          if(meters.some(b=>b.top<footer.top-.5 || b.bottom>innerHeight+.5 || b.right>innerWidth+.5 || b.width<70)) issues.push('instrument bounds');
          if (summary.width<299 || summary.top<header.bottom-.5 || summary.bottom>footer.top+.5 ||
              picture.width && picture.right>summary.left+.5) issues.push('sidebar bounds');
          if (summary.height<innerHeight-header.height-footer.height-1) issues.push('sidebar too short');
        } else if (summary.top<footer.top-.5 || summary.bottom>innerHeight+.5) issues.push('telemetry outside panel');
        if (innerWidth>=1280 && innerHeight===790 && !document.body.hasAttribute('data-history') && !sidebar)
          issues.push('no sidebar');
        if (right.left<=left.right || Math.abs(left.y-right.y)>1 || right.right>controls.right+.5) issues.push('stick positions');
        const sensors=document.querySelectorAll('#benchSensors article');
        if (sensors.length!==2) issues.push('missing Flight or Data');
        const stats=box('benchSensors');
        for(const element of sensors) {
          const b=element.getBoundingClientRect();
          if (!b.width || !b.height || b.top<stats.top-.5 || b.right>innerWidth+.5 || b.bottom>summary.bottom+1) issues.push(element.id+' outside');
          if(element.scrollWidth>element.clientWidth+1) issues.push(element.id+' overflows horizontally');
          for(const node of element.querySelectorAll('.statRow b,.statRow strong')) {
            const n=node.getBoundingClientRect();
            if(!n.height || n.bottom>b.bottom+1 || n.x<b.x-1 || n.right>b.right+1 || n.top<b.top-1)
              issues.push(node.id+' clipped');
          }
        }
        if(document.querySelectorAll('#benchSensors .bars i').length!==10) issues.push('signal bars');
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
        const footerText=box('benchInstructions');
        if(footerText.height && (footerText.bottom>innerHeight+.5 || footerText.left<0)) issues.push('warning clipped');
        if(picture.height && (picture.top<header.bottom-.5 || picture.bottom>footer.top+.5)) issues.push('overlap');
        if(picture.height && innerWidth>=1280 && innerHeight>=700 && picture.height<innerHeight*.62) issues.push('image too small');
        const deck=document.getElementById('flightDeck');
        if(deck.scrollWidth>innerWidth+1 || deck.scrollHeight>innerHeight+1) issues.push('overflow');
        const boxes={};
        for(const el of document.querySelectorAll('#benchHeader button,#benchHeader time,#benchLinks>*,#benchEnd,#flightLeft,#flightRight,#benchSensors article,#benchSensors h3,#benchEvent,#benchGuard,#benchLog,#benchWindow,#benchDials figure')) {
          const {x,y,width,height}=el.getBoundingClientRect();
          if(width && height && el.id) boxes[el.id]=[x,y,width,height].map(Math.round);
        }
        return {boxes,issues,film:Math.round(picture.height),dock:footer.height};
      });
      const {boxes}=status;
      delete status.boxes;
      if(stage!=='charts' && width>=1280) for(const [id,b] of Object.entries(boxes)) {
        const key=width+'-'+id,prev=positions.get(key);
        if(prev && b.slice(0,id==='benchGuard'?2:4).some((p,i)=>Math.abs(p-prev[i])>1))
          status.issues.push(id+' moved '+prev+' -> '+b);
        if(!prev) positions.set(key,b);
      }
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
    assert.deepEqual(await page.locator('#benchSensors b').allTextContents(),Array(5).fill('—'));
    await page.setViewportSize({width:1440,height:790});
    await click('benchConnect');
    await page.waitForFunction(()=>document.body.hasAttribute('data-picture'));
    await page.evaluate(()=>{
      window.statusTimer=setInterval(()=>{
        testPort.report('STATUS channel=R5 freq=5806 afc_locked=1 video=1 signal=73');
        testPort.report('TEMP c=56');
        testPort.report('USBVIDEO_RATE mode=fast auto=1 test=0 rows=1584 pictures=5.5 kBps=398 full=0 stale=0');
      },750);
    });
    await page.waitForFunction(()=>document.getElementById('benchConnect').hasAttribute('data-on'));
    await check('video',[[1440,790],[390,844]]);
    await page.setViewportSize({width:1440,height:790});
    await page.evaluate(fakeSerial);
    await page.evaluate(fakeDrive);
    await page.evaluate(()=>{fixture.kind='c3';});
    await click('flightConnect');
    await page.locator('#flightSafe').waitFor();
    await check('ready');
    assert.match(await page.locator('#flightHeat').innerText(),/ventilador.*antena/);
    assert.match(await page.locator('#flightSafety').innerText(),/control remoto apagado/);
    assert.equal(await page.locator('#flightSafe').getAttribute('aria-describedby'),'flightHeat');
    await page.setViewportSize({width:1440,height:790});
    await page.locator('#flightSafe').check();
    await click('flightStart');
    await page.waitForFunction(()=>document.getElementById('flightDeck').dataset.phase==='live');
    assert.equal(await page.locator('#benchHeat').isVisible(),false);
    await page.evaluate(()=>fixture.send('BT 49 18'));
    await page.waitForFunction(()=>document.getElementById('benchBoardTemp').textContent==='49 °C · CPU 18 %');
    await check('live');
    await page.setViewportSize({width:390,height:844});
    await click('benchDetails');
    assert.equal(await page.locator('#benchHeat').isVisible(),true);
    await page.locator('#benchC5Temp').scrollIntoViewIfNeeded();
    assert.equal(await page.textContent('#benchC5Temp'),'C5  56 °C');
    await click('benchDetails');
    await page.waitForFunction(()=>!document.getElementById('benchHeat').getBoundingClientRect().height);
    await page.setViewportSize({width:1440,height:790});
    await page.waitForFunction(()=>document.getElementById('armNote').textContent.includes('Listo'));
    await click('armLever');
    await page.waitForFunction(()=>document.getElementById('armSlot').dataset.arm==='armed');
    await page.waitForFunction(()=>document.getElementById('benchArm').dataset.state==='armed');
    await page.waitForFunction(()=>document.querySelector('#benchVideoLevel').textContent==='73 / 100');
    await check('switch');
    assert.equal(await page.locator('#dialBearing output').textContent(),'052°');
    assert.equal(await page.locator('#benchQuality').textContent(),'92 %');
    assert.equal(await page.locator('#benchWatts').textContent().then(t=>t.split(' · ')[0]),'9,14 W');
    assert.equal(await page.locator('#controlStrength [data-lit]').count(),5);
    assert.equal(await page.locator('#pictureStrength [data-lit]').count(),4);
    assert.ok(await page.locator('#benchElapsed').isVisible());
    assert.ok(await page.locator('#benchAck').textContent().then(t=>t.includes('ms')));
    assert.equal(await page.locator('#benchMode').textContent(),'ANGL');
    assert.equal(await page.locator('#benchVoltage').textContent(),'3,81 V');
    assert.equal(await page.locator('#benchAmps').textContent(),'2,40 A');
    assert.equal(await page.locator('#benchThrottle').textContent(),'0 %');
    await click('armLever');
    await page.waitForFunction(()=>document.getElementById('armSlot').dataset.arm==='disarmed');
    await page.setViewportSize({width:1440,height:790});
    await click('benchLog');
    await check('charts',[[1440,790],[390,844]]);
    await click('benchLog');
    await page.keyboard.press('Escape');
    await page.locator('#flightConnect').waitFor();
    assert.equal(await page.evaluate(()=>testPort.closed),0);
    assert.equal(await page.locator('#benchVideoLevel').textContent(),'73 / 100');
    assert.equal(await page.locator('#dialBearing output').textContent(),'—');
    await page.waitForFunction(()=>document.getElementById('benchArm').dataset.state==='idle');
    assert.deepEqual(await page.locator('#benchSensors b').allTextContents(),Array(5).fill('—'));
    // Reconnect and release only the picture during a disarmed control
    // session. The other USB owner must continue to receive replies.
    await page.setViewportSize({width:1440,height:790});
    await click('flightConnect');
    await page.locator('#flightSafe').check();
    await click('flightStart');
    await page.waitForFunction(()=>document.getElementById('flightDeck').dataset.phase==='live');
    await page.evaluate(()=>clearInterval(statusTimer));
    await click('benchVideoLink');
    await click('benchPortEnd');
    await page.waitForFunction(()=>testPort.closed===1);
    await page.waitForFunction(()=>document.querySelector('#benchVideoLevel').textContent==='—');
    assert.equal(await page.locator('#flightDeck').getAttribute('data-phase'),'live');
    await page.waitForFunction(()=>document.getElementById('benchAdvice').textContent.includes('sigue conectado'));
    await click('benchPilot');
    await click('benchPortEnd');
    await click('flightConnect');
    await page.locator('#flightSafe').waitFor();
    await check('radio',[[1440,790],[390,844]]);
    const opened=await page.evaluate(()=>fixture.opened);
    await click('benchPilot');
    await click('benchPortChoose');
    await page.waitForFunction(n=>fixture.opened>n,opened);
    await page.locator('#flightSafe').waitFor();
    assert.equal(await page.locator('#flightSafe').isChecked(),false);
    await click('benchPilot');
    await click('benchPortEnd');
    await page.locator('#flightConnect').waitFor();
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
