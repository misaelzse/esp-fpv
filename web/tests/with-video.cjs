// Keep a simulated video source active while the second port runs independently.
const assert = require('node:assert/strict');
const {fakeSerial} = require('./radio-device.cjs');
module.exports = async function withVideo(page,shot,kind) {
  const ui = id => page.locator('#flight'+id);
  const click = name => ui(name).click();
  const previous = page.viewportSize();
  await page.evaluate(()=>{
    window.previousSerial = Object.getOwnPropertyDescriptor(navigator, 'serial');
    // Count actual redraws on the video canvas, separate from the radio chart.
    const ctx=document.querySelector('#picture').getContext('2d');
    window.redraws=0;
    for (const key of ['drawImage','putImageData']) {
      const draw=ctx[key];
      ctx[key]=function(...args){ ++window.redraws; return draw.apply(ctx,args); };
    }
  });
  await page.evaluate(fakeSerial);
  await click('Badge');
  await page.locator('[data-board=c6]').click();
  await click('Connect');
  await page.waitForFunction(()=>document.querySelector('#flightMode').textContent==='ANGL*');
  await click('Close');
  await ui('Panel').waitFor({state:'hidden'});
  assert.match(await ui('Badge').textContent(),/93%.*ANGL/);
  await page.evaluate(()=>{window.redraws=0;});
  await page.waitForFunction(()=>window.redraws>1 && fixture.received>=2);
  await shot('monitor-on-video');
  await click('Badge');
  await click('Stop');
  await ui('Connect').waitFor();
  assert.deepEqual(await page.evaluate(()=>fixture.writes),['\nT\n','\nID?\n','ELRSUID?\n','WATCH 600\n','\n']);
  await page.evaluate(k=>{fixture.kind=k;},kind);
  await page.locator('[data-board="'+kind+'"]').click();
  await click('Connect');
  await ui('Safe').check();
  await click('Start');
  await page.waitForFunction(()=>!document.querySelector('#flightRight').disabled);
  await page.evaluate(()=>{window.redraws=0;});
  await page.waitForFunction(()=>window.redraws>1 && fixture.seq>4);
  for (const [width,height,name] of [[1280,800,'desk'],[844,390,'wide'],[390,844,'narrow'],[568,320,'small'],[480,320,'mini'],[320,568,'portrait']]) {
    await page.setViewportSize({width,height});
    const clear=await ui('Deck').evaluate(panel=>{
      if (document.querySelector('#flightPanel').open || panel.hidden) return false;
      if(getComputedStyle(panel).backgroundColor !== 'rgba(0, 0, 0, 0)') return false;
      return ['Left','Right','Horizon','Actions','Data','Feedback'].every(name=>{
        const r=document.getElementById('flight'+name).getBoundingClientRect();
        return r.right<=innerWidth*.47 || r.left>=innerWidth*.53 ||
          r.bottom<=innerHeight*.45 || r.top>=innerHeight*.55;
      });
    });
    assert.ok(clear, 'Control blocking the centre of '+width+'x'+height);
    for (const id of ['Left','Right','Stop','Horizon']) {
      const hit=await ui(id).evaluate(el=>{
        const {left,top,width,height}=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(left+width/2,top+height/2));
      });
      assert.ok(hit, 'Unreachable '+id+' at '+width+'x'+height);
    }
    await shot('controls-on-video-'+name);
  }
  await click('Stop');
  await ui('Connect').waitFor();
  await click('Close');
  await ui('Panel').waitFor({state:'hidden'});
  assert.ok(await page.locator('#picture').isVisible());
  const writes=await page.evaluate(()=>fixture.writes);
  assert.equal(writes.at(-1),'STOP\n');
  assert.ok(writes.filter(s=>s.startsWith('B2 ')).every(s=>s.endsWith(' 0\n')));
  assert.equal(await page.evaluate(()=>fixture.closed),2);
  await page.setViewportSize(previous);
  await page.evaluate(()=>{
    if (window.previousSerial) Object.defineProperty(navigator,'serial',window.previousSerial);
    else delete navigator.serial;
    delete window.previousSerial;
    const ctx=document.querySelector('#picture').getContext('2d');
    for (const key of ['drawImage','putImageData']) delete ctx[key];
  });
};
