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
        for(const el of document.querySelectorAll('#flightDeck button,#benchDock input,#benchDock [role=status]')) {
          const b=el.getBoundingClientRect();
          if (!b.width || !b.height || el.closest('#benchHistory')) continue;
          if (b.x<-.5 || b.y<-.5 || b.right>innerWidth+.5 || b.bottom>innerHeight+.5 ||
              (el.closest('#benchDock') && b.y<footer.y-.5)) issues.push(el.id+' bounds');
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
    await check('switch');
    await click('armLever');
    await page.waitForFunction(()=>document.getElementById('armSlot').dataset.arm==='disarmed');
    await page.setViewportSize({width:1440,height:790});
    await click('benchLog');
    await check('charts',[[1440,790],[390,844]]);
    await click('benchLog');
    await page.keyboard.press('Escape');
    await page.locator('#flightConnect').waitFor();
    assert.equal(await page.evaluate(()=>testPort.closed),0);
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
