// Switch languages without touching USB or the camera, in the server and file builds.
const {strict: assert} = require('node:assert');
const {once} = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium, webkit} = require('playwright');
const out = path.resolve(__dirname, '../../build/web-tests');
const portable = process.env.PORTABLE === '1';

async function check(engine, url) {
  const browser = await {chromium, webkit}[engine].launch();
  const errors = [], unexpected = [];
  try {
    const page = await browser.newPage({viewport:{width:390, height:844}});
    page.setDefaultTimeout(7000);
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', req => {
      if (![new URL('.',url).href,'data:'].some(prefix => req.url().startsWith(prefix))) unexpected.push(req.url());
    });
    await page.exposeFunction('unexpectedRequest', name => unexpected.push(name));
    await page.addInitScript(() => {
      for (const [name,methods] of [['usb',['requestDevice']],['serial',['requestPort']],
                                    ['mediaDevices',['enumerateDevices','getUserMedia']]]) {
        const mock = Object.fromEntries(methods.map(method => [method, () => window.unexpectedRequest(method)]));
        Object.defineProperty(navigator,name,{value:mock, configurable:true});
      }
    });
    const click = id => page.locator('#'+id).click();
    const field = id => page.locator('#'+id).textContent();
    const attr = (id,key) => page.locator('#'+id).getAttribute(key);
    const saved = () => page.evaluate(() => localStorage.getItem('esp-droid.lang'));
    const shot = async name => {
      if (engine === 'chromium' && !portable) {
        await page.evaluate(() => Promise.all(document.getAnimations().filter(animation => animation instanceof CSSTransition).map(animation => animation.finished.catch(() => {}))));
        await page.screenshot({path:path.join(out,'locale-'+name+'.png')});
      }
    };
    const change = async lang => {
      await click('settings');
      await page.click('#language [lang='+lang+']');
      assert.equal(await attr('languageLabel','data-en'),'Language');
      assert(await page.locator('#drawer').isVisible());
      await click('closeDrawer');
    };
    const verify = async (lang, camera = false) => {
      const tr = (es,en) => lang === 'en' ? en : es;
      await page.waitForSelector('body[data-state]',{state:'attached'});
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await field('quickLanguage'),tr('EN','ES'));
      assert.equal(await field('flightHorizon'),tr('Ángulo','Angle'));
      assert.equal(await field('telemetryReplayTitle'),tr('Reproducción local','Local replay'));
      assert.equal(await page.locator('#telemetryReplay input').getAttribute('aria-label'),
        tr('Tiempo del registro','Recording time'));
      assert.match(await attr('flightHorizon','aria-label'),/Angle/);
      assert.equal(await page.title(),'esp-fpv · '+ (camera ? tr('Capturadora USB','USB capture card') : tr('Video USB','USB video')));
      assert.equal(await field('optionsTitle'),tr('Ajustes del visor','Viewer settings'));
      assert.equal(await field('imageTitle'),tr('Ajustes de imagen','Image settings'));
      assert.equal(await attr('settings','aria-label'),await field('optionsTitle'));
      assert.equal(await attr('closeDrawer','title'),tr('Cerrar ajustes','Close settings'));
      assert.equal(await attr('photo','aria-label'),tr('Guardar foto PNG','Save PNG photo'));
      assert.equal(await attr('switcher','aria-label'),tr('Fuente de video','Video source'));
      assert.equal(await page.locator('#language [aria-pressed=true]').getAttribute('lang'),lang);
      const href = new URL(await attr(camera?'back':'cameraLink','href'),url);
      assert.equal(href.searchParams.get('lang'),lang);
      assert(href.pathname.endsWith(camera ? '/index.html':'/capturadora.html'));
      if (lang === 'en') {
        assert.deepEqual(await page.locator('[data-en]').evaluateAll(els =>
          els.filter(el => !el.dataset.en || el.textContent !== el.dataset.en).map(el => el.outerHTML)), []);
      }
    };

    await page.goto(url);
    await verify('es');
    await page.locator('header #quickLanguage').press('Enter');
    await verify('en');
    await click('quickLanguage');
    await verify('es');
    const labels = () => page.locator('[data-en]').allTextContents();
    const spanish = await labels();
    assert.equal(await field('screenTitle'),'Conectá tu receptor');
    await click('settings');
    await shot('settings-es');
    await page.click('#language [lang=en]');
    await verify('en');
    await shot('settings-en');
    assert.equal(await field('screenTitle'),'Connect your receiver');
    await click('closeDrawer');
    if (!portable) assert.equal(await saved(),'en');
    await page.reload();
    await verify('en');
    await click('cameraLink');
    await verify('en',true);
    assert.equal(await field('screenTitle'),'Connect your capture card');
    await change('es');
    await verify('es',true);
    assert.match(await field('privacy'),/micrófono/);
    await click('back');
    await verify('es');
    assert.deepEqual(await labels(), spanish);
    if (!portable) assert.equal(await saved(),'es');

    // A direct link has priority for this visit. Unrelated parameters and a
    // fragment must survive changing the language during playback.
    await page.goto(url+'?lang=en&demo=channels#viewer');
    await page.waitForSelector('#channelsView:visible');
    await verify('en');
    if (!portable) assert.equal(await saved(),'es');
    assert.equal(await field('radioTitle'),'Channels');
    assert.equal(await attr('bands','aria-label'),'Video bands');
    assert.equal(await attr('closeRadio','aria-label'),'Close panel');
    assert.equal(await page.locator('#bands button').first().getAttribute('aria-label'),'Band R');
    await shot('channels-en');
    await click('closeRadio');
    await click('findButton');
    assert.equal(await field('radioTitle'),'Find my drone');
    assert.equal(await field('levelLabel'),'Simulated signal');
    assert.match(await page.locator('#finderView .level').innerText(),/^\d+\/100$/);
    await click('closeRadio');
    await click('scanButton');
    await page.waitForSelector('#resultsView:visible');
    assert.equal(await field('radioTitle'),'Results');
    assert.match(await field('scanSummary'),/video quality/);
    await click('closeRadio');
    const channel = await field('tuned');
    await page.waitForFunction(()=>/^\d+\.\d fps$/.test(document.getElementById('rate').textContent));
    assert.match(await field('standard'),/-bit$/);
    await page.locator('.hud #quickLanguage').press('Space');
    await verify('es');
    assert.equal(await field('tuned'),channel);
    assert.equal(await field('source'),'Simulación');
    assert.match(await attr('signalButton','aria-label'),/Señal simulada \d+ de 100/);
    await click('quickLanguage');
    await verify('en');
    await change('es');
    await verify('es');
    assert.equal(await field('tuned'),channel);
    assert.match(await field('standard'),/ bits$/);
    assert.match(await field('rate'),/^\d+,\d fps$/);
    assert.equal(await field('source'),'Simulación');
    const link = new URL(page.url());
    assert.equal(link.hash,'#viewer');
    assert.equal(link.searchParams.get('demo'),'channels');
    assert.equal(link.searchParams.get('lang'),'es');
    await click('channelButton');
    await click('lastScan');
    assert.equal(await field('radioTitle'),'Resultados');
    assert.match(await field('scanSummary'),/calidad de video/);
    await click('closeRadio');
    await click('sample');
    assert.match(await attr('sample','title'),/Explorá Canales/);
    await page.reload();
    await page.waitForSelector('#channelsView:visible');
    await verify('es');
    assert.equal(await field('radioTitle'),'Canales');
    await click('closeRadio');
    await click('sample');
    await change('en');
    if (!portable) {
      await page.goto(url+'?lang=other');
      await verify('en');
      await page.goto(new URL('capturadora.html',url).href);
      await verify('en',true);
      await page.evaluate(()=>localStorage.setItem('esp-droid.lang','invalid'));
      await page.goto(url);
      await verify('es');
    }
    // Simulate a privacy mode where access to Storage itself throws.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {get(){throw new DOMException('Blocked','SecurityError');}});
    });
    await page.goto(url);
    await verify('es');
    await change('en');
    await verify('en');
    await click('cameraLink');
    await verify('en',true);
    await click('back');
    await verify('en');
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    console.log(engine,portable?'portable':'localhost','OK · ES/EN, labels, navigation, saved choice, channel simulation, disabled storage, no hardware requests');
  } finally {
    if (errors.length) console.error(errors.slice(0,5));
    await browser.close();
  }
}

(async () => {
  await fs.mkdir(out,{recursive:true});
  const engines = process.argv.length>2 ? process.argv.slice(2) : ['chromium','webkit'];
  if (portable) {
    const url = pathToFileURL(path.resolve(out,'../visor-usb/index.html')).href;
    for (const engine of engines) await check(engine,url);
  } else {
    const {server} = await import('../server.mjs');
    const app = server().listen(0,'127.0.0.1');
    await once(app,'listening');
    try {
      for (const engine of engines) await check(engine,'http://127.0.0.1:'+app.address().port+'/');
    } finally { app.close(); }
  }
})().catch(error=>{ console.error(error); process.exitCode = 1; });
