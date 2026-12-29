// A C5 sends synthetic rows. Only the exact previously selected C3 can
// prepare itself again. No control commands until the new explicit start.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const path=require('node:path');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {open}=require('./continuity.cjs');
const dir=path.resolve(__dirname,'../../build/web-tests');
(async()=>{
  const app=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
  await once(app,'listening');
  fs.mkdirSync(dir,{recursive:true});
  const b=await chromium.launch();
  const base='http://127.0.0.1:'+app.address().port;
  try {
    const {p,errors}=await open(b,base,1);
    const phase=v=>p.waitForFunction(v=>document.querySelector('#flightDeck').dataset.phase===v,v);
    await p.evaluate(()=>{fixture.remember=true;window.copied=null;
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>window.copied=value},configurable:true});
      window.dispatchEvent(new Event('blur'));
    });
    await phase('ready');
    await p.waitForTimeout(380);
    assert.equal(await p.evaluate(()=>fixture.calls.length),1);
    assert.equal(await p.evaluate(()=>fixture.opened),2);
    assert.equal(await p.evaluate(()=>fixture.writes.filter(s=>s.includes('DRIVE65')).length),1);
    assert.equal(await p.evaluate(()=>testPort.closed),0);
    assert.ok(!await p.isVisible('#benchBlank'));
    assert.ok(await p.isDisabled('#flightStart'));
    assert.match(await p.textContent('#benchWhy'),/foco/);
    assert.match(await p.textContent('#flightStart'),/otra vez/);
    for(const [width,height] of [[1440,790],[1100,640],[390,844]]) {
      await p.setViewportSize({width,height});
      await p.waitForTimeout(120);
      await p.screenshot({path:path.join(dir,'desk-retry-'+width+'.png')});
      const bad=await p.evaluate(()=>['benchCopy','flightSafe','flightStart','flightStop'].filter(id=>{
        const el=document.getElementById(id);
        const r=el.getBoundingClientRect();
        return !r.width || !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }));
      assert.deepEqual(bad,[],String(width));
    }
    await p.setViewportSize({width:1440,height:790});
    await p.click('#benchCopy');
    const records=JSON.parse(await p.evaluate(()=>copied));
    assert.equal(records.length,1);
    const first=records[0];
    assert.ok(first.maxGapMs>0 && first.lastAck>0 && first.telemetryAgeMs!=null);
    assert.equal(first.reason,'blur');assert.equal(first.mode,'ANGL*');assert.equal(first.video,'picture');
    await p.check('#flightSafe');await p.click('#flightStart');await phase('live');
    await p.waitForTimeout(400);
    assert.ok(!await p.isVisible('#benchRecovery'));
    assert.equal(await p.evaluate(()=>fixture.drive.commands.some(c=>c.arm)),false);
    await p.evaluate(()=>{testPort.silence();testPort.unplug();});
    await phase('ready');
    await p.click('#benchCopy');
    const ends=JSON.parse(await p.evaluate(()=>copied));
    assert.equal(ends[0].reason,'video');assert.equal(ends[0].video,'lost');
    assert.ok(await p.isDisabled('#flightStart'));
    await p.click('#flightStop');await phase('idle');
    await p.waitForTimeout(200);
    assert.equal(await p.evaluate(()=>fixture.opened),3);
    assert.equal(await p.evaluate(()=>fixture.closed),3);
    assert.deepEqual(errors,[]);
    await p.close();
    for(const same of [false,true]){
      const {p,errors}=await open(b,base,1);
      await p.waitForFunction(()=>/Listo/.test(document.querySelector('#armNote').textContent));
      await p.keyboard.press('r');
      await p.waitForFunction(()=>document.querySelector('#armSlot').dataset.arm==='armed');
      await p.setViewportSize({width:1100,height:640});
      await p.evaluate(same=>{
        fixture.remember=same;
        fixture.grants=['c3'];
        Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>false});
        window.dispatchEvent(new Event('blur'));
      },same);
      await p.waitForFunction(()=>document.getElementById('flightDeck').dataset.phase==='paused');
      assert.equal(await p.evaluate(()=>fixture.opened),1);
      assert.match(await p.evaluate(()=>fixture.writes.at(-1)),/1500 1500 1500 1000 0 0\nSTOP\n$/);
      await p.evaluate(()=>{delete document.hasFocus;window.dispatchEvent(new Event('focus'));});
      await p.waitForTimeout(650);
      assert.equal(await p.evaluate(()=>fixture.calls.length),1);
      assert.equal(await p.evaluate(()=>fixture.opened),same?2:1);
      assert.ok(await p.isVisible('#benchNext'));
      assert.match(await p.textContent('#benchNext'),/Desarmado sin confirmar/);
      assert.equal(await p.evaluate(()=>fixture.writes.filter(s=>s.includes('DRIVE65')).length),1);
      assert.equal(await p.evaluate(()=>testPort.closed),0);
      await p.screenshot({path:path.join(dir,'desk-warning-'+(same?'ready':'other')+'.png')});
      if(same) assert.ok(await p.isDisabled('#flightStart'));
      assert.deepEqual(errors,[]);
      await p.close();
    }
    console.log('OK exact grant, picture stays live, two diagnoses, manual start disarmed, stop closes once.');
  } finally {await b.close();app.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
