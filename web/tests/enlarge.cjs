// The enlargement for the screen with drawn pictures: flat areas keep their value, slanted edges lose their stairs,
// strokes of text keep their contrast, and without WebGL2 the page keeps its own canvas.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');
const origin = 'http://127.0.0.1:37241';

async function measure() {
  const {Enlarger} = await import('/enlarge.mjs');
  const width = 320, height = 240, scale = 4;
  const target = document.querySelector('canvas');
  const enlarger = new Enlarger(target);
  const light = (paint, x, y) => {
    const image = new ImageData(width, height);
    for (let k = 0; k < width * height; k++) image.data.fill(paint(k % width, Math.floor(k / width)), k * 4, k * 4 + 3), image.data[k * 4 + 3] = 255;
    if (!enlarger.draw(image)) return null;
    const {gl} = enlarger, w = target.width, h = target.height, out = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return (x, y) => out[((h - 1 - y) * w + x) * 4];
  };
  const flat = light(() => 90);
  if (!flat) return {drawn: false, hidden: target.hidden};
  // A slope of one row in three pixels. Every screen column has one crossing of the middle gray.
  const edge = light((x, y) => y * 3 > x + 180 ? 200 : 40), away = [];
  for (let x = 480; x < 960; x++) {
    let y = 0;
    while (edge(x, y) < 120) y++;
    away.push(y - (x / scale + 180) / 3 * scale);
  }
  const mean = away.reduce((a, b) => a + b) / away.length;
  const text = light((x, y) => x % 6 === 2 && y > 100 && y < 110 ? 255 : 20);
  return {drawn: true, size: [target.width, target.height], flat: [flat(3, 3), flat(700, 500)],
    stairs: Math.sqrt(away.reduce((a, b) => a + (b - mean) ** 2, 0) / away.length),
    stroke: text(120 * scale + 2 * scale + 2, 105 * scale), gap: text(120 * scale + 5 * scale + 2, 105 * scale)};
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const without of [false, true]) {
      const page = await browser.newPage({viewport: {width: 1280, height: 960}});
      await page.route(origin + '/**', async route => {
        const name = path.basename(new URL(route.request().url()).pathname);
        if (name.endsWith('.mjs')) return route.fulfill({contentType: 'text/javascript', body: await fs.readFile(path.resolve(__dirname, '..', name))});
        return route.fulfill({contentType: 'text/html', body: '<body style="margin:0"><canvas hidden style="width:1280px;height:960px;display:block"></canvas>'});
      });
      if (without) await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
      await page.goto(origin + '/');
      const result = await page.evaluate(measure);
      console.log(without ? 'without WebGL2' : 'with WebGL2', JSON.stringify(result));
      if (without) {
        assert.deepEqual(result, {drawn: false, hidden: true});
        continue;
      }
      assert.deepEqual(result.size, [1280, 960]);
      for (const value of result.flat) assert.ok(Math.abs(value - 90) <= 1);
      assert.ok(result.stairs < .8, 'stairs of ' + result.stairs + ' screen pixels');
      assert.ok(result.stroke > 180 && result.gap < 40, 'text contrast');
    }
  } finally { await browser.close(); }
  console.log('ok');
})();
