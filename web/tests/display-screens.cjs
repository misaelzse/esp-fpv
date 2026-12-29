// SPDX-License-Identifier: GPL-3.0-only
// Capture the real viewer against a local test port. Never request a device or a camera.
const assert = require('node:assert/strict');
const {once} = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');
const {serialFixture} = require('./display-modes.cjs');

const output = process.argv[2] || path.resolve(__dirname, '../../build/lcd147');
async function capture(browser, url, lang) {
  const page = await browser.newPage({
    locale: lang === 'es' ? 'es-AR' : 'en-US',
    viewport: {width: 1216, height: 1400}, deviceScaleFactor: 1,
    reducedMotion: 'reduce'
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.addInitScript(serialFixture);
  await page.goto(url + '?display=c5&lang=' + lang);
  const wait = fn => page.waitForFunction(fn);
  const state = s => page.evaluate(s => c5Fixture.next(s), s);
  const mode = m => page.locator('#displayModes [data-mode=' + m + ']');
  const panel = page.locator('#displayPanel');
  const shot = async name => {
    // Place focus away from the previous action so it isn't mistaken for a recommendation.
    await page.locator('#displayTitle').click();
    await page.mouse.move(1, 1);
    await panel.evaluate(async el => {
      await document.fonts.ready;
      el.scrollTop = 0;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        throw Error('Panel clipped');
      for (const item of el.querySelectorAll('button,summary,dd')) {
        if (item.clientWidth && item.scrollWidth > item.clientWidth + 1)
          throw Error('Text clipped in ' + item.textContent.trim());
      }
    });
    const b = await panel.boundingBox();
    const clip = {x: Math.floor(b.x)-24, y: Math.floor(b.y)-24,
                  width: Math.ceil(b.width)+48, height: Math.ceil(b.height)+48};
    assert.ok(clip.x >= 0 && clip.y >= 0);
    const file = 'lcd147-' + name + '-' + lang + '.png';
    await page.screenshot({path: path.join(output, file), clip, animations: 'disabled', caret: 'hide'});
    console.log(file, clip.width, clip.height);
  };

  assert.equal((await mode('FILES').innerText()).trim(), lang === 'es' ? 'Archivos' : 'Files');
  await page.evaluate(() => {
    // A local test chart with the same layout as demo_row. No saved frames.
    c5Fixture.paint = ctx => {
      const colors = ['#dedede','#e3e300','#00dada','#00c600','#e600e6','#da0000','#0000c9','#0f0f0f'];
      colors.forEach((color, i) => {ctx.fillStyle = color; ctx.fillRect(i*28, 0, 28, 118);});
      const ramp = ctx.createLinearGradient(0, 0, 224, 0);
      ramp.addColorStop(0, 'black');
      ramp.addColorStop(1, 'white');
      ctx.fillStyle = ramp;
      ctx.fillRect(0, 118, 224, 50);
      ctx.fillStyle = '#f1f1f1';
      ctx.fillRect(0, 0, 224, 4); ctx.fillRect(0, 164, 224, 4);
      ctx.fillRect(0, 0, 3, 168); ctx.fillRect(221, 0, 3, 168);
      ctx.fillStyle = 'white';
      ctx.fillRect(94, 0, 5, 168);
    };
    c5Fixture.files = [[1, 180], [2, 360], [3, 640]];
  });
  await shot('connect');
  await page.locator('#displayConnect').click();
  await wait(() => displayPanel.dataset.connected === 'true');
  await state({wide: 0, sync: 1, signal: 76, fps: '29.9'});
  await wait(() => !displayRecord.disabled && displayStrength.getAttribute('aria-valuenow') === '76');
  await shot('control');
  await state({rec: 1, sec: 32, file: 3, frames: 640});
  await wait(() => displayRecord.getAttribute('aria-pressed') === 'true');
  await shot('recording');
  await state({rec: 0, sec: 0, file: 0, frames: 0, sync: 0, signal: -1, fps: '0.0',
               scan: 1, chan: 'F3', mhz: 5780});
  await page.evaluate(() => c5Fixture.line('LCD_MAP seen=ffffffff0700 hits=040001400000'));
  await wait(() => !displayGrid.hidden && displayGrid.querySelectorAll('[data-status=hit]').length === 3);
  await shot('scan');
  await state({chan: 'B1', mhz: 5733, scan: 0, auto: 0});
  await wait(() => displayGrid.hidden && !displayPrepare.disabled);
  await page.locator('#displayHelp summary').click();
  await shot('boot');
  await page.locator('#displayHelp summary').click();
  await page.locator('#displayFormatBox summary').click();
  await shot('card');
  await page.locator('#displayFormatBox summary').click();
  await mode('VIDEO').click();
  await wait(() => !displayStage.hidden && !displayPattern.disabled);
  await shot('test');
  await page.locator('#displayPattern').click();
  await wait(() => /^(Prueba|Test)/.test(displaySource.textContent));
  await page.evaluate(() => {
    c5Fixture.reading();
    c5Fixture.frame();
    window.chartTimer = setInterval(() => c5Fixture.frame(), 100);
  });
  await wait(() => !displayVideo.hidden);
  await shot('video');
  await page.locator('#displayQuality summary').click();
  await page.waitForTimeout(470);
  await page.evaluate(() => c5Fixture.reading());
  await wait(() => !displayResults.hidden && displayMissed.textContent === '17');
  await shot('diagnostics');
  await page.evaluate(() => clearInterval(window.chartTimer));
  await state({test: 0});
  await wait(() => !displayModes.querySelector('[data-mode=FILES]').disabled);
  await mode('FILES').click();
  await wait(() => displayList.querySelectorAll('button').length === 3);
  await shot('files');
  const writes = await page.evaluate(() => c5Fixture.writes);
  assert.ok(writes.every(cmd => /^(KEEP|MODE (VIDEO|FILES)|TEST|LIST 0)$/.test(cmd)), writes.join(', '));
  assert.deepEqual(errors, []);
  await page.close();
}

async function main() {
  const {server} = await import('../server.mjs');
  await fs.mkdir(output, {recursive: true});
  const app = server().listen(0, '127.0.0.1');
  await once(app, 'listening');
  let browser;
  try {
    browser = await chromium.launch();
    for (const lang of ['es','en'])
      await capture(browser, 'http://127.0.0.1:' + app.address().port + '/', lang);
  } finally {
    await browser?.close();
    app.close();
  }
}
main().catch(e => {console.error(e); process.exitCode=1;});
