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
    const ui=id=>page.locator('#flight'+id);
    const button=kind=>page.locator('[data-board="'+kind+'"]');
    const set=diff=>page.evaluate(d=>Object.assign(window.fixture,d) && true,diff);
    const log=()=>page.evaluate(()=>fixture.writes);
    const state=()=>ui('State').textContent();
    const wait=async fn=>{try{await page.waitForFunction(fn);}catch(err){throw Error(err.message+' State '+await state()+' '+JSON.stringify((await log()).slice(-3)));}};
    const shot=async name=>{
      if (engine==='chromium' && !portable) await page.screenshot({path:path.join(output,'flight-'+name+'.png')});
    };
    async function fit(width,height,name) {
      await page.setViewportSize({width,height});
      const stats=await page.evaluate(()=>{
        const d=document.querySelector('#flightDeck');
        const p=d.hidden?document.querySelector('#flightPanel'):d;
        const list=[...p.querySelectorAll('button:not([disabled]),input')].filter(b=>b.getClientRects().length);
        return {overflow:p.scrollWidth-p.clientWidth, scroll:p.scrollHeight-p.clientHeight,
          unreachable:list.filter(el=>{
            const {left,top,width,height}=el.getBoundingClientRect();
            if (p.scrollHeight>p.clientHeight+1) return false;
            return !el.contains(document.elementFromPoint(left+width/2,top+height/2));
          }).map(el=>el.id)};
      });
      assert.ok(stats.overflow<2,JSON.stringify({width,height,name,...stats}));
      assert.deepEqual(stats.unreachable,[],name+' controls are covered');
      assert.ok(stats.scroll<2,JSON.stringify({width,height,name,...stats}));
      if (name) await shot(name);
    }
    await page.goto(base+'index.html?radio=c6&lang=es');
    await ui('Panel').waitFor();
    assert.deepEqual(await log(),[]);
    assert.equal(await page.evaluate(()=>fixture.calls.length),0);
    await fit(390,844,'before');
    const marks=page.locator('#flightPhoto [visibility="visible"]');
    assert.equal(await marks.count(),0);
    await ui('Connect').click();
    await wait(()=>document.querySelector('#flightMode').textContent==='ANGL*');
    assert.match(await state(),/en línea/);
    assert.deepEqual(await log(),['\nT\n','\nID?\n','ELRSUID?\n','WATCH 600\n']);
    assert.equal(await ui('Power').textContent(),'3,89 V');
    assert.match(await ui('Switches').textContent(),/1503/);
    assert.equal(await marks.count(),6);
    // The C6 fixture reports Mode 2, with throttle low and roll to the right.
    const positions=await marks.evaluateAll(els=>els.map(el=>{
      const {e,f}=el.transform.baseVal.getItem(0).matrix;
      return [el.id||el.dataset.toggle,e,f];
    }));
    assert.deepEqual(positions,[
      ['rcLeft',-3.90625,40],['rcRight',12.5,10.9375],
      ['SA',0,11],['SB',0,0],['SC',0,-11],['SD',0,11],
    ]);
    await fit(390,844,'monitor');
    await fit(360,640,'compact');
    await fit(320,568,'tiny');
    await fit(568,320,'short');
    await fit(844,390,'wide');
    await fit(1280,800,'desk');
    await ui('Close').click();
    await ui('Panel').waitFor({state:'hidden'});
    assert.match(await ui('Open').textContent(),/93%/);
    await ui('Open').click();
    await wait(()=>fixture.received>15);
    assert.equal(await ui('Mode').textContent(),'ANGL*');
    await set({answer:false});
    await wait(()=>document.querySelector('#flightMode').textContent==='—');
    assert.match(await state(),/Buscando/);
    await ui('Stop').click();
    await ui('Connect').waitFor();
    assert.equal(await marks.count(),0);
    assert.equal((await log()).at(-1),'\n');
    for (const board of ['c6','c3']) {
      await set({kind:board,paired:false,answer:true});
      await button(board).click();
      const before=(await log()).length;
      await ui('Connect').click();
      await ui('Secret').waitFor();
      assert.equal(await ui('Save').textContent(), 'Enlazar');
      assert.equal(await ui('Help').textContent().then(s=>s.includes('FLASH')),false);
      assert.equal(await ui('Start').isVisible(),false);
      await fit(390,844,'link-'+board);
      await ui('Secret').fill('x'.repeat(97));
      await ui('Save').click();
      assert.match(await state(),/96/);
      assert.ok(!(await log()).slice(before).includes('setup'));
      await ui('Secret').fill('test-on-usb-only');
      await ui('Secret').press('Enter');
      if (board==='c6') await wait(()=>document.querySelector('#flightMode').textContent==='ANGL*');
      else await ui('Safe').waitFor();
      assert.equal(await ui('Secret').inputValue(),'');
      const expected=board==='c6'?['\nT\n','\nID?\n']:['\nT\n','CONTROLS?\n'];
      expected.push('ELRSUID?\n','ELRSUID?\n','setup','ELRSUID?\n');
      if (board==='c6') expected.push('WATCH 600\n');
      assert.deepEqual((await log()).slice(before),expected);
      assert.ok(!JSON.stringify(await page.evaluate(()=>[localStorage,sessionStorage])).includes('test-on-usb-only'));
      await ui('Stop').click();
      await ui('Connect').waitFor();
    }
    await button('c6').click();
    await set({kind:'c6',answer:true});
    await button('c3').click();
    await ui('Connect').click();
    await wait(()=>document.querySelector('#flightState').textContent.includes('coincide'));
    assert.equal((await log()).at(-1),'CONTROLS?\n');
    assert.ok(!(await log()).includes('\nBENCH65\n'));
    await set({kind:'c3',linked:false});
    await ui('Connect').click();
    await ui('Safe').waitFor();
    assert.ok(await ui('Start').isDisabled());
    assert.ok(!(await log()).includes('\nBENCH65\n'));
    assert.ok(await button('esp8266').isDisabled());
    await ui('Safe').check();
    await ui('Start').click();
    await wait(()=>fixture.seq>=3);
    assert.ok(await ui('Right').isDisabled());
    assert.ok((await log()).filter(s=>s.startsWith('B2')).every(s=>s.endsWith(' 1500 1500 1500 1000 0 0\n')));
    await set({linked:true});
    await wait(()=>!document.querySelector('#flightRight').disabled);
    assert.equal(await ui('Horizon').textContent(),'Ángulo');
    assert.match(await ui('Horizon').getAttribute('aria-label'),/Angle/);
    await fit(844,390,'sticks-wide');
    await fit(390,844,'sticks');
    await fit(568,320,'sticks-short');
    await fit(320,568,'sticks-small');
    const stick=await ui('Right').boundingBox();
    await page.mouse.move(stick.x+stick.width*.5,stick.y+stick.height*.5);
    await page.mouse.down();
    await page.mouse.move(stick.x+stick.width*.75,stick.y+stick.height*.25);
    // A quarter-width offset is 0.25 / 0.38 of full travel. Angle
    // softens this to about 1602 us. Allow a pixel of pointer rounding.
    await wait(()=>fixture.writes.some(s=>{
      const [command,,roll,pitch]=s.split(' ');
      return command==='B2' && Math.abs(+roll-1602)<8 && Math.abs(+pitch-1602)<8;
    }));
    await page.mouse.up();
    await wait(()=>fixture.writes.at(-1).endsWith(' 1500 1500 1500 1000 0 0\n'));
    await ui('Horizon').click();
    assert.equal(await ui('Horizon').textContent(),'Horizonte');
    assert.match(await ui('Horizon').getAttribute('aria-label'),/Horizon/);
    await wait(()=>fixture.writes.at(-1).endsWith(' 1 0\n'));
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await ui('Connect').waitFor();
    assert.equal((await log()).at(-1),'STOP\n');
    await set({kind:'esp8266',paired:false});
    await button('esp8266').click();
    await ui('Connect').click();
    await ui('Secret').fill('rejected example');
    await ui('Save').click();
    await wait(()=>document.querySelector('#flightState').textContent.includes('No se guardó'));
    await ui('Secret').fill('test-on-usb-only');
    await ui('Save').click();
    await ui('Safe').waitFor();
    assert.equal(await ui('Secret').inputValue(),'');
    assert.equal(await page.evaluate(()=>[localStorage,sessionStorage].some(s=>JSON.stringify(s).includes('test-on-usb-only'))),false);
    assert.ok(!await ui('Safe').isChecked());
    await fit(390,844,'tx-ready');
    await ui('Safe').check();
    await ui('Start').click();
    await wait(()=>fixture.seq>2);
    assert.equal(await ui('Power').textContent(),'3,81 V');
    await set({answer:false});
    await ui('Connect').waitFor();
    assert.equal((await log()).at(-1),'STOP\n');
    await set({answer:true});
    await ui('Connect').click();
    await ui('Safe').check();
    await ui('Start').click();
    await wait(()=>fixture.seq>2);
    await ui('Stop').click();
    await wait(()=>fixture.writes.at(-1)==='STOP\n');
    await wait(()=>fixture.closed===fixture.opened);
    assert.ok((await log()).filter(s=>s.startsWith('B2')).every(s=>s.endsWith(' 0\n')));
    await page.goto(base+'capturadora.html?radio=esp8266&lang=en');
    await ui('Panel').waitFor();
    assert.match(await ui('Connect').textContent(),/Connect ESP8266/);
    await set({kind:'esp8266'});
    await ui('Connect').click();
    await ui('Safe').waitFor();
    await ui('Safe').check();
    await ui('Start').click();
    await wait(()=>fixture.seq>2);
    await page.evaluate(()=>fixture.unplug());
    await ui('Connect').waitFor();
    assert.equal(await state(),'USB disconnected');
    assert.equal(await page.evaluate(()=>fixture.closed),1);
    assert.deepEqual(errors,[]);
    console.log(engine,portable?'portable':'local','OK C6 + stationary display, C3, ESP8266, setup, gate, USB errors, stop and reopen');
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
