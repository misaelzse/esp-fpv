// The pages in hidden browsers, with the whole program and a recording. Nothing leaves this computer.
// Run: node tests/browser.mjs     PLAYWRIGHT=folder whose node_modules has playwright     PICTURES=folder for screenshots
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, '../../../ios/Fixtures');
const NO_PLAYWRIGHT = 3;
const PHONE = {viewport: {width: 390, height: 664}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-AR'};
const BARS = [[30, 8], [70, 8], [110, 8]];       // places in the middle of three colored bars of the session

const session = name => JSON.parse(readFileSync(path.join(FIXTURES, `${name}.json`))).steps;

function findPlaywright() {
  try {
    return createRequire(process.env.PLAYWRIGHT ? path.join(process.env.PLAYWRIGHT, '/') : import.meta.url)('playwright');
  } catch {
    console.log('The browser test needs Playwright. Set PLAYWRIGHT to a folder that has it.');
    process.exit(NO_PLAYWRIGHT);
  }
}

async function startProgram(file) {
  const program = spawn(process.env.PYTHON || 'python3',
    ['-B', path.join(HERE, '../share.py'), '--no-browser', '--address', '127.0.0.1', '--file', file], {stdio: ['ignore', 'pipe', 'inherit']});
  const [line] = await once(createInterface({input: program.stdout}), 'line');
  const panel = line.match(/http:\S+/)[0];
  const state = async () => (await fetch(panel + 'state', {headers: {'Accept-Language': 'en'}})).json();
  return {program, panel, state, address: (await state()).address};
}

// Runs in the page: draws each session with the shader and reads the pixels back.
async function wrongPoints(sessions) {
  const [{PackedPicture}, {readRows}, {PictureShader}] = await Promise.all(
    ['packed-picture', 'row-reader', 'picture-shader'].map(name => import(`./${name}.mjs`)));
  const wrong = [];
  let points = 0;
  for (const steps of sessions) {
    const picture = new PackedPicture(), shader = PictureShader.open(document.createElement('canvas')), {gl} = shader;
    for (const {binary, expect} of steps) {
      if (binary) readRows(Uint8Array.from(atob(binary), letter => letter.charCodeAt(0)), picture);
      if (!expect?.points) continue;
      shader.draw(picture);
      const seen = new Uint8Array(4);
      for (const [x, y, ...color] of expect.points) {
        gl.readPixels(x, picture.height - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, seen);
        points++;
        if (color.some((value, at) => Math.abs(value - seen[at]) > 1)) wrong.push([x, y, color, [...seen]]);
      }
    }
    if (gl.getError()) wrong.push('WebGL error');
  }
  return {points, wrong};
}

// The colors that a person sees at places of the picture, from a photo of the screen.
async function seenColors(page, places) {
  const photo = (await page.screenshot()).toString('base64');
  const box = await page.locator('#picture').boundingBox();
  const blank = await page.context().newPage();
  const colors = await blank.evaluate(async ({photo, box, places, scale}) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + photo;
    await image.decode();
    const canvas = document.createElement('canvas'), ink = canvas.getContext('2d');
    canvas.width = image.width;
    canvas.height = image.height;
    ink.drawImage(image, 0, 0);
    return places.map(([x, y]) => [...ink.getImageData(scale * (box.x + (x + .5) * box.width / 160),
      scale * (box.y + (y + .5) * box.height / 120), 1, 1).data.slice(0, 3)]);
  }, {photo, box, places, scale: PHONE.deviceScaleFactor});
  await blank.close();
  return colors;
}

const alike = (colors, expected) => colors.flat().every((value, at) => Math.abs(value - expected.flat()[at]) <= 12);

const keep = async (page, name) => {
  if (process.env.PICTURES) await page.screenshot({path: path.join(process.env.PICTURES, `${name}.png`)});
};

async function checkPhone(browser, name, file, expected, withWorker) {
  const {program, panel, state, address} = await startProgram(file);
  const context = await browser.newContext(PHONE), page = await context.newPage(), problems = [];
  page.on('pageerror', error => problems.push(error.message));
  const logged = message => { if (message.type() === 'error') problems.push(message.text()); };
  page.on('console', logged);
  if (!withWorker) await page.addInitScript(() => { delete HTMLCanvasElement.prototype.transferControlToOffscreen; });
  const text = shown => page.waitForFunction(shown => document.querySelector('#state').textContent === shown, shown);
  const live = () => page.waitForFunction(() => document.querySelector('#state').hidden);
  try {
    await page.goto(address);
    await live();
    assert.equal(page.workers().length, Number(withWorker), 'the worker');
    await page.waitForFunction(() => document.querySelector('#channel').textContent === 'R1');
    assert.equal(await page.locator('#signal .on').count(), 3, 'three of four bars for 72 %');
    // To take a photo Playwright adds a style, which the pages do not allow. WebKit logs that.
    page.off('console', logged);
    let colors;
    for (let tries = 0; tries < 20 && !(colors && alike(colors, expected)); tries++) colors = await seenColors(page, BARS);
    await keep(page, `${name}-upright`);
    assert(alike(colors, expected), `${name}: ${JSON.stringify(colors)} instead of ${JSON.stringify(expected)}`);
    assert.equal((await state()).watching, '1 device is watching.');
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth
      && [...document.querySelectorAll('.chip:not([hidden])')].every(chip => {
        const {left, right, top, bottom} = chip.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
      }));
    assert(await fits());
    await page.setViewportSize({width: 750, height: 340});
    assert(await fits());
    await keep(page, `${name}-across`);
    await page.click('#fit');
    assert.deepEqual(await page.evaluate(() => {
      const box = document.querySelector('#picture').getBoundingClientRect();
      return [box.width >= innerWidth, box.height >= innerHeight];
    }), [true, true]);
    if (withWorker) {
      const {points, wrong} = await page.evaluate(wrongPoints, ['fast-color', 'sizes', 'faults'].map(session));
      assert.deepEqual(wrong, []);
      console.log(`${name}: ${points} points of the sessions have the right color`);
    }

    const hide = hidden => page.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', {value: hidden, configurable: true});
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await hide(true);
    await text('Esperando la imagen…');
    await page.waitForTimeout(300);
    assert.equal((await state()).watching, 'Nobody is watching.');
    await hide(false);
    await live();

    await fetch(panel + 'stop', {method: 'POST', headers: {Origin: panel.slice(0, -1)}});
    await text('Ya no se comparte. Escaneá el código nuevo.');
    await keep(page, `${name}-ended`);
    await once(program, 'exit');
    assert.deepEqual(problems, []);
  } finally {
    program.kill();
    await context.close();
  }
}

async function checkLostConnection(browser, name, file) {
  const {program, address} = await startProgram(file);
  const page = await browser.newPage({locale: 'en-US'});
  await page.goto(address);
  await page.waitForFunction(() => document.querySelector('#state').hidden);
  program.kill('SIGKILL');
  await page.waitForFunction(() => document.querySelector('#state').textContent === 'Connection lost. Trying again…');
  await page.close();
  console.log(`${name}: a lost connection is told`);
}

async function checkPanel(browser, file) {
  const {program, panel, address} = await startProgram(file);
  const page = await browser.newPage({viewport: {width: 900, height: 760}, locale: 'es-AR'}), problems = [];
  page.on('pageerror', error => problems.push(error.message));
  try {
    await page.goto(panel);
    await page.waitForFunction(() => document.querySelector('#state').textContent === 'Se reproduce una grabación. No es tu dron.');
    assert.equal(await page.textContent('#address'), address);
    assert(await page.evaluate(() => document.querySelector('#code').naturalWidth > 0), 'the code is there');
    await keep(page, 'panel');
    await page.click('#stop');
    await page.waitForSelector('#ended:not([hidden])');
    assert.deepEqual(problems, []);
  } finally {
    program.kill();
    await page.close();
  }
}

const {chromium, webkit} = findPlaywright();
const folder = mkdtempSync(path.join(tmpdir(), 'share-'));
try {
  const steps = session('fast-color'), file = path.join(folder, 'color.stream');
  const status = Buffer.from('STATUS channel=R1 freq=5658 signal=72\r\n');
  writeFileSync(file, Buffer.concat([status, ...steps.filter(step => step.binary).slice(0, 2).map(step => Buffer.from(step.binary, 'base64'))]));
  const points = steps.find(step => step.expect?.points).expect.points;
  const expected = BARS.map(([x, y]) => points.find(point => point[0] === x && point[1] === y).slice(2));
  for (const [name, engine] of [['webkit', webkit], ['chromium', chromium]]) {
    const browser = await engine.launch();
    try {
      await checkPhone(browser, name, file, expected, true);
      await checkPhone(browser, `${name}-without-worker`, file, expected, false);
      await checkLostConnection(browser, name, file);
      if (engine === chromium) await checkPanel(browser, file);
    } finally {
      await browser.close();
    }
    console.log(`${name} passes`);
  }
} finally {
  rmSync(folder, {recursive: true});
}
