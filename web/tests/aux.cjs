// Real UI, fake USB, no hardware and no real radio messages.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {pathToFileURL}=require("node:url");
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,webkit}=require('playwright');
const {fakeSerial}=require('./radio-device.cjs');
const {fakeDrive}=require('./drive-device.cjs');
const output=path.resolve(__dirname,'../../build/web-tests');
const sizes=[[1440,790],[1920,1080],[1100,640],[1100,720],[1280,960],[986,740],[820,390],[568,320],[390,844],[320,568]];
async function run(browser,base,language) {
  const page=await browser.newPage({viewport:{width:1440,height:790}});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack);});
  const click=id=>page.locator('#'+id).click();
  const shot=key=>page.screenshot({path:path.join(output,'aux-'+language+'-'+key+'.png')});
  const phase=value=>page.waitForFunction(value=>document.getElementById('flightDeck').dataset.phase===value,value);
  const button=(i,n)=>page.locator('.auxGrid [role=group]').nth(i).locator('[data-level="'+n+'"]');
  const expectAux=line=>page.waitForFunction(s=>fixture.drive.switches?.at(-1)===s,line);
  const connect=async(reply='AUXES 6')=>{
    await page.evaluate(reply=>{
      fixture.kind='c3';
      fixture.modesAnswer='MODES 3';
      fixture.auxAnswer=reply;
      fixture.silentAux=reply==='silent';
    },reply);
    await click('flightConnect');
    await phase(reply==='AUXES 7'?'wrong':'ready');
  };
  async function sizesCheck(state) {
    for(const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(110);
      const compact=await page.locator('#auxToggle').isVisible();
      if(compact && !await page.locator('#auxBank').isVisible()) await click('auxToggle');
      await page.locator('#auxBank').waitFor();
      const issues=await page.evaluate(()=>{
        const $=s=>document.querySelector(s);
        const bank=$('#auxBank'),b=bank.getBoundingClientRect(),fail=[];
        const valid=el=>{
          const box=el.getBoundingClientRect();
          if(!box.width || !box.height || box.x<-.5 || box.y<-.5 || box.right>innerWidth+1 || box.bottom>innerHeight+1)
            fail.push((el.id||el.title)+' bounds');
        };
        valid(bank);
        if(bank.scrollWidth>bank.clientWidth+1 || bank.scrollHeight>bank.clientHeight+1) fail.push('scroll '+[bank.scrollWidth,bank.clientWidth,bank.scrollHeight,bank.clientHeight]);
        valid($('#auxSetup'));
        for(const sel of ['#flightLeft','#flightRight','#flightCenter','#benchFooter','#benchDials','#flightStop']){
          const el=$(sel),c=el.getBoundingClientRect();
          if(!c.width || !c.height) continue;
          valid(el);
          if(Math.min(c.right,b.right)-Math.max(c.x,b.x)>1 && Math.min(c.bottom,b.bottom)-Math.max(c.y,b.y)>1) fail.push(sel+' overlap');
        }
        for(const el of bank.querySelectorAll('button')){
          const c=el.getBoundingClientRect();
          if(c.x<b.x-1 || c.right>b.right+1 || c.height<20 || c.width<20 || el.scrollWidth>el.clientWidth+1)
            fail.push((el.id||el.title)+' clipped '+c.width+'x'+c.height);
        }
        if($('#auxToggle').offsetWidth && $('#benchSensors').offsetWidth) fail.push('summary collision');
        return fail;
      });
      if(issues.length) console.log(width,issues);
      errors.push(...issues.map(e=>state+' '+width+': '+e));
      if(language==='es'||issues.length) await shot(state+'-'+width);
      if(compact) {
        await click('benchDetails');
        assert.equal(await page.isVisible('#auxBank'),false);
        assert.ok(await page.isVisible('#benchSensors'));
        await click('auxToggle');
        assert.equal(await page.getAttribute('#benchDetails','aria-expanded'),'false');
        await click('auxToggle');
      }
      await phase(state);
    }
    await page.setViewportSize({width:1440,height:790});
    await page.locator('#auxBank').waitFor();
  }
  try {
    await page.addInitScript(fakeSerial);
    await page.addInitScript(fakeDrive);
    await page.goto(base+'?mode=controls&lang='+language);
    assert.equal(await page.isVisible('#auxBank'),false);
    await connect();
    assert.equal(await page.locator('.auxGrid [role=group]').count(),6);
    assert.equal(await page.locator('.auxGrid button:disabled').count(),18);
    assert.equal(await page.evaluate(()=>fixture.drive.commands.length),0);
    await click('auxSetup');
    await page.fill('#auxName0','<i>Mi luz</i>');
    await page.selectOption('#auxNames select >> nth=0','2');
    await page.fill('#auxName1','Luz de prueba');
    await page.fill('#auxName5','abcdefghijklmnop');
    await page.click('#auxNames [type=submit]');
    assert.equal(await page.locator('.auxGrid i').count(),0);
    assert.equal(await page.locator('.auxGrid span').first().textContent(),'3 · <i>Mi luz</i>');
    assert.equal(await button(0,1).count(),0);
    assert.equal(await button(0,2).getAttribute('aria-pressed'),'false');
    await click('auxSetup');
    await page.fill('#auxName0',language==='es'?'Zumbador':'Beeper');
    await page.fill('#auxName1',language==='es'?'Luces':'Lights');
    await page.fill('#auxName5','');
    await shot('names');
    await page.click('#auxNames [type=submit]');
    await sizesCheck('ready');
    assert.equal(await page.evaluate(()=>fixture.writes.some(x=>x.includes('BX '))),false);
    await page.check('#flightSafe');
    await click('flightStart');
    await phase('live');
    await button(0,2).click();
    await button(1,1).click();
    await button(5,2).click();
    await expectAux('BX 2 1 0 0 0 2');
    const mark=await page.evaluate(()=>fixture.drive.switches.length);
    await page.waitForFunction(m=>fixture.drive.switches.length>m,mark);
    await expectAux('BX 2 1 0 0 0 2');
    await sizesCheck('live');
    await click('auxSetup');
    await expectAux('BX 0 0 0 0 0 0');
    assert.equal(await page.locator('.auxGrid [data-level="0"][aria-pressed=true]').count(),6);
    await button(0,2).click();
    await expectAux('BX 2 0 0 0 0 0');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>fixture.writes.at(-1).endsWith('STOP\n'));
    assert.match(await page.evaluate(()=>fixture.writes.at(-1)),/^BX 0 0 0 0 0 0\nB2 \d{5} 1500 1500 1500 1000 0 0\nSTOP\n$/);
    assert.equal(await page.evaluate(()=>fixture.drive.commands.some(c=>c.arm)),false);
    await page.locator('#flightConnect').waitFor();
    assert.equal(await page.isVisible('#auxBank'),false);
    await page.reload();
    await connect();
    assert.equal(await page.locator('.auxGrid span').first().textContent(),language==='es'?'3 · Zumbador':'3 · Beeper');
    assert.equal(await button(0,1).count(),0);
    assert.equal(await page.locator('.auxGrid [data-level="0"][aria-pressed=true]').count(),6);
    await click('auxSetup');
    await page.evaluate(()=>fixture.unplug());
    await page.locator('#auxNames').waitFor({state:'hidden'});
    for(const reply of ['ERR command','AUXES 0','silent','AUXES 7']){
      await page.reload();
      await connect(reply);
      assert.equal(await page.isVisible('#auxBank'),false);
      assert.equal(await page.isVisible('#auxToggle'),false);
      assert.equal(await page.evaluate(()=>fixture.writes.some(x=>x.includes('BX '))),false);
    }
    assert.deepEqual(errors,[]);
    console.log('OK',language,'auxiliary switches, saved labels, disconnect, previous firmware,',sizes.length,'sizes × ready/live');
  } finally {await page.close();}
}
(async()=>{
  await fs.mkdir(output,{recursive:true});
  const browser=await (process.argv[2]==='webkit'?webkit:chromium).launch();
  let app;
  try {
    let base;
    if(process.env.PORTABLE==='1') base=pathToFileURL(path.resolve(output,'../visor-usb/index.html')).href;
    else {
      app=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
      await once(app,'listening');
      base='http://127.0.0.1:'+app.address().port+'/';
    }
    for(const lang of ['es','en']) await run(browser,base,lang);
  } finally {app?.close();await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
