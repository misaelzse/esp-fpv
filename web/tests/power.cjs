// What the live page spends on a phone, with a made-up C5 behind WebUSB: a hidden page does not read unless an answer of the
// board is due, the screen stays on while the board is connected, and a screen with 120 refreshes a second gets one drawing
// for two of them, or for four of them if the picture is larger.
// Run: node web/tests/power.cjs. Static modules are fulfilled in memory, without a server.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');
const web = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1:37241';

async function fakePhone() {
  const {crc16} = await import('/stream.mjs');
  const log = window.phone = {reads: 0, held: 0, paints: 0, commands: ''};
  const waiting = [], arrived = [], sizes = ['160x144/120 4bit mode=fast', '240x216/180 4bit mode=normal']; // steps from automatic
  let row = 0;
  log.width = 160;
  const give = bytes => waiting.length ? waiting.shift()(bytes) : arrived.length < 8 && arrived.push(bytes);
  const say = text => give(new TextEncoder().encode(text + '\r\n'));
  function rows() {
    for (let i = 0; i < 20; i++, row++) {
      const width = log.width, height = width * 3 / 4, end = 10 + width / 2;
      const bytes = new Uint8Array(end + 2).fill(0x55 + row % 8, 10);
      bytes.set([0xc5, 0x56, 1, row / height & 255, row % height, 0, width, 0, height, 0]);
      new DataView(bytes.buffer).setUint16(end, crc16(bytes, 2, end), true);
      give(bytes);
    }
  }
  const ends = ['in', 'out'].map(direction => ({type: 'bulk', direction, endpointNumber: 1}));
  const device = {
    vendorId: 0x303a, productId: 0x1001,
    configuration: {interfaces: [{interfaceNumber: 1, alternate: {interfaceClass: 0x0a, endpoints: ends}}]},
    async open() {
      say('C5VRX5 version=5.0.0-usbvideo14');
      say('USBVIDEO on 160x144/120 4bit mode=fast auto=1 test=0');
      this.timer = setInterval(rows, 5);
    },
    async claimInterface() {},
    async close() { clearInterval(this.timer); for (const answer of waiting.splice(0)) answer(null); },
    async transferIn() {
      log.reads++;
      const bytes = arrived.shift() ?? await new Promise(resolve => waiting.push(resolve));
      return bytes ? {status: 'ok', data: new DataView(bytes.buffer)} : {status: 'stall'};
    },
    async transferOut(end, bytes) {
      log.commands += String.fromCharCode(...bytes);
      if (bytes[0] === 0x50) setTimeout(() => {
        const size = sizes.shift();
        log.width = parseInt(size);
        say('USBVIDEO on ' + size + ' auto=0 test=0');
      }, 300);
      return {status: 'ok', bytesWritten: bytes.length};
    },
  };
  log.unplug = () => {
    clearInterval(device.timer);
    device.transferIn = async () => { throw Error('unplugged'); };
    for (const answer of waiting.splice(0)) answer(null);
  };
  Object.defineProperty(navigator, 'usb', {value: {requestDevice: async () => device}});
  Object.defineProperty(navigator, 'wakeLock', {value: {async request() {
    log.held++;
    return {async release() { log.held--; }};
  }}});
  const put = CanvasRenderingContext2D.prototype.putImageData;
  CanvasRenderingContext2D.prototype.putImageData = function (...values) {
    if (this.canvas.id === 'picture') log.paints++;
    return put.apply(this, values);
  };
  // 120 refreshes a second, whatever the computer of the test has.
  window.requestAnimationFrame = callback => setTimeout(() => callback(Math.ceil(performance.now() * .12) / .12), 1000 / 120);
  window.cancelAnimationFrame = clearTimeout;
}

async function run() {
  const browser = await chromium.launch({headless: true}), errors = [];
  try {
    const context = await browser.newContext({offline: true, serviceWorkers: 'block', viewport: {width: 390, height: 844},
      userAgent: 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/150.0.0.0 Mobile Safari/537.36'});
    await context.route('**/*', async route => {
      const url = new URL(route.request().url()), key = url.pathname.slice(1) || 'index.html';
      if (key.endsWith('.jpg')) return route.fulfill({contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>'});
      if (url.origin !== origin || !/^(radio\/)?[a-z-]+\.(css|mjs|html)$/.test(key)) { errors.push('Blocked ' + key); return route.abort(); }
      const type = {css: 'text/css', html: 'text/html; charset=utf-8', mjs: 'text/javascript; charset=utf-8'}[key.split('.').pop()];
      return route.fulfill({body: await fs.readFile(path.join(web, key)), contentType: type});
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(origin + '/?lang=en');
    await page.evaluate(fakePhone);
    const phone = () => page.evaluate(() => { const {reads, held, paints} = window.phone; return {reads, held, paints}; });
    const state = name => page.waitForFunction(name => document.body.dataset.state === name, name);
    const hide = hidden => page.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', {value: hidden, configurable: true});
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);

    assert.equal(await page.locator('#transport').inputValue(), 'usb');
    await page.evaluate(() => document.getElementById('connect').click());
    await state('video');
    assert.equal((await phone()).held, 1, 'the screen stays on');

    const paintRate = async () => {
      const first = await phone(), start = Date.now();
      await page.waitForTimeout(1000);
      return ((await phone()).paints - first.paints) * 1000 / (Date.now() - start);
    };
    const paints = await paintRate();
    assert(paints > 10 && paints <= 66, 'drawings a second: ' + paints);
    await page.evaluate(() => { window.phone.width = 240; });
    await page.waitForFunction(() => document.getElementById('picture').width === 240);
    const large = await paintRate();
    assert(large > 5 && large <= 36, 'drawings a second of a larger size: ' + large);
    await page.evaluate(() => { window.phone.width = 160; });

    await hide(true);
    await page.waitForTimeout(200);
    const asleep = await phone();
    await page.waitForTimeout(500);
    assert.deepEqual([(await phone()).reads, asleep.held], [asleep.reads, 0], 'a hidden page rests');

    await hide(false);
    await state('video');
    await page.waitForFunction(reads => window.phone.reads > reads + 100, asleep.reads);
    assert.equal(await page.locator('#damaged').textContent(), '0', 'the pause damages no row');
    assert.equal((await phone()).held, 1);

    await page.evaluate(() => document.getElementById('detailVideo').click());
    await hide(true);
    await page.waitForFunction(() => window.phone.width === 240);
    await page.waitForTimeout(300);
    const answered = await phone();
    await page.waitForTimeout(4200);
    assert.equal((await phone()).reads, answered.reads, 'rests once the board has answered');
    await hide(false);
    await page.waitForFunction(() => document.getElementById('picture').width === 240);
    assert(await page.locator('#notice').isHidden(), 'the answer about the size was not lost');

    await hide(true);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.phone.unplug());
    await hide(false);
    await state('idle');
    assert.match(await page.locator('#notice').textContent(), /USB disconnected/);
    assert.equal((await phone()).held, 0, 'the screen may go off again');
    assert.deepEqual(errors, []);
    console.log('OK · ' + Math.round(paints) + ' drawings a second on 120 refreshes, ' + Math.round(large) + ' of a larger size, no reads while hidden, screen kept on');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
