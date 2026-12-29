// Extended and legacy firmware in a browser. No Web Serial or radio hardware.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {once}=require('node:events');
const {chromium,webkit}=require('playwright');
const {fakeSerial}=require('./radio-device.cjs');
const {fakeDrive}=require('./drive-device.cjs');
const output=path.resolve(__dirname,'../../build/web-tests');

async function run(browser,base,reply,language) {
  const page=await browser.newPage({viewport:{width:1440,height:790}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  const extended=reply==='MODES 3';
  const click=id=>page.locator('#'+id).click();
  const armState=s=>page.waitForFunction(s=>document.getElementById('armSlot').dataset.arm===s,s);
  const mode=s=>page.waitForFunction(s=>document.getElementById('flightMode').textContent===s &&
    document.getElementById('flightConfirm').dataset.value==='confirmed',s);
  const demand=()=>page.evaluate(()=>fixture.drive.commands.at(-1));
  try {
    await page.addInitScript(fakeSerial);
    await page.addInitScript(fakeDrive);
    await page.goto(base+'?mode=controls&lang='+language);
    await page.evaluate(s=>{fixture.kind='c3';fixture.modesAnswer=s;fixture.silentModes=s==='silent';},reply);
    await click('flightConnect');
    if(reply==='MODES 4') {
      await page.waitForFunction(()=>document.getElementById('flightDeck').dataset.phase==='wrong');
      assert.ok(!await page.isVisible('#flightStart'));
      assert.equal(await page.evaluate(()=>fixture.drive.commands.length),0);
      return;
    }
    await page.check('#flightSafe');
    assert.deepEqual(await page.evaluate(n=>fixture.writes.slice(-n),extended?3:2),['ELRSUID?\n','MODES?\n',...(extended?['AUXES?\n']:[])]);
    await click('flightStart');
    await mode('ANGL*');
    assert.equal(await page.isVisible('#flightAir'),extended);
    assert.equal(await page.isVisible('#flightShoulders'),extended);
    await page.keyboard.down('w');
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction(()=>+document.getElementById('bench-throttle').textContent>1050);
    await click('flightHorizon');
    await mode('HOR*');
    await page.keyboard.up('w');
    await page.keyboard.up('ArrowRight');
    assert.deepEqual(await demand(),{sticks:'1500 1500 1500 1000 1',arm:false});
    if(!extended) {
      await page.keyboard.press('r');
      await armState('refused');
      assert.match(await page.textContent('#armNote'),/Angle|Ángulo/);
      await page.keyboard.press('m');
      await mode('ANGL*');
      assert.ok(!await page.evaluate(()=>fixture.drive.commands.some(c=>c.arm)));
    } else {
      const chosen=await demand();
      await page.locator('#flightShoulders').click({force:true});
      await page.waitForTimeout(120);
      assert.deepEqual(await demand(),chosen);
      assert.equal(await page.getAttribute('#flightHorizon','aria-pressed'),'true');
      await page.keyboard.press('m');
      await mode('AIR*');
      assert.match(await page.textContent('#benchAux'),/AUX2  2000/);
      await page.evaluate(()=>fixture.drive.airName='ACRO');
      await mode('ACRO*');
      await page.waitForFunction(()=>document.getElementById('benchMode').textContent==='ACRO');
      assert.equal(await page.getAttribute('#flightAir','aria-pressed'),'true');
      for (const [width,height] of [[1440,790],[1100,640],[1024,740],[820,390],[568,320],[390,844],[320,568]]) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(100);
        const issues=await page.evaluate(()=>{
          const check=[];
          const center=document.getElementById('flightCenter').getBoundingClientRect();
          for(const id of ['armLever','flightNeutral','flightAngle','flightHorizon','flightAir','flightShoulders','flightConfirm']){
            const el=document.getElementById(id),r=el.getBoundingClientRect();
            if(!r.width || r.x<center.left-1 || r.right>center.right+1 || r.bottom>center.bottom+1 ||
               el.scrollWidth>el.clientWidth+1 || (id!=='flightConfirm' &&
               !el.contains(document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5)))) check.push([id,Math.round(r.width),Math.round(r.bottom-center.bottom),el.scrollWidth-el.clientWidth]);
          }
          return check;
        });
        if(language==='es') await page.screenshot({path:path.join(output,'desk-modes-'+width+'.png')});
        if(issues.length) errors.push([width,...issues]);
      }
      await page.setViewportSize({width:1440,height:790});
      await page.keyboard.press('m');
      await mode('ANGL*');
      await page.evaluate(()=>fixture.drive.modeOverride='ANGL');
      await click('flightAir');
      await page.waitForFunction(()=>document.querySelector('#flightConfirm').dataset.value==='requested');
      await page.keyboard.press('r');
      await armState('refused');
      assert.ok(!await page.evaluate(()=>fixture.drive.commands.some(c=>c.arm)));
      await page.evaluate(()=>fixture.drive.modeOverride='');
      await mode('ACRO*');
      await page.waitForTimeout(130);
      assert.equal((await demand()).arm,false);
      await page.keyboard.press('r');
      await armState('asking');
      await page.keyboard.press('m');
      await armState('armed');
      assert.equal((await demand()).sticks,'1500 1500 1500 1000 2');
      await page.keyboard.down('w');
      await page.waitForFunction(()=>+document.getElementById('bench-throttle').textContent>1060);
      await page.keyboard.up('w');
      await page.waitForTimeout(120);
      const before=(await demand()).sticks.split(' ')[3];
      await click('flightHorizon');
      await mode('HOR');
      assert.deepEqual(await demand(),{sticks:'1500 1500 1500 '+before+' 1',arm:true});
      await page.keyboard.press('r');
      await armState('disarmed');
      await mode('HOR*');
      assert.deepEqual(await demand(),{sticks:'1500 1500 1500 1000 1',arm:false});
      await page.waitForTimeout(400);
      await click('armLever');
      await armState('armed');
      assert.ok((await demand()).arm);
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>fixture.writes.at(-1).endsWith('STOP\n'));
      assert.match(await page.evaluate(()=>fixture.writes.at(-1)),/^B2 \d{5} 1500 1500 1500 1000 0 0\nSTOP\n$/);
    }
    const lines=await page.evaluate(()=>fixture.writes.filter(s=>s.startsWith('B2 ')));
    assert.ok(lines.every(x=>/^B2 \d+ \d+ \d+ \d+ \d+ [012] [01]\n/.test(x)));
    if(!extended) assert.ok(lines.every(x=>/ [01] 0\n$/.test(x)));
    assert.deepEqual(errors,[]);
  } finally {await page.close();}
}
(async()=>{
  await fs.mkdir(output,{recursive:true});
  const app=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
  await once(app,'listening');
  const browser=await (process.argv[2]==='webkit'?webkit:chromium).launch();
  const base='http://127.0.0.1:'+app.address().port+'/';
  try{
    for(const [reply,lang] of [['ERR command','es'],['silent','en'],['MODES 3','es'],['MODES 3','en'],['MODES 4','en']]){
      await run(browser,base,reply,lang);
      console.log('OK',reply,lang);
    }
  } finally {await browser.close();app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
