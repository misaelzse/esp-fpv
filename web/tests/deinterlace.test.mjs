import test from 'node:test';
import assert from 'node:assert/strict';
import {FieldDeinterlacer} from '../deinterlace.mjs';
import {PictureLook} from '../look.mjs';

function makeInterlaced(width, height, spread) {
  const pic = {
    seq: 0,
    width,
    height,
    four: true,
    pal: height === 288 || height === 144,
    rgba: new Uint8ClampedArray(width * height * 4),
    seen: new Uint8Array(height),
    arrival: new Float64Array(height).fill(-Infinity),
  };
  for (let i = 3; i < pic.rgba.length; i += 4) pic.rgba[i] = 255;
  const look = new PictureLook(true);
  look.steady = true;
  const out = new Uint8ClampedArray(pic.rgba.length);
  let clock = 0;

  function sendField(fieldIdx, sample, newSeq = false) {
    if (newSeq) {
      pic.seen.fill(0);
      pic.seq = (pic.seq + 1) & 255;
    }
    for (let y = fieldIdx; y < height; y += spread) {
      const start = y * width;
      for (let x = 0; x < width; x++) {
        const v = sample(x, y);
        const i = (start + x) * 4;
        pic.rgba[i] = pic.rgba[i + 1] = pic.rgba[i + 2] = v;
      }
      pic.seen[y] = 1;
      pic.arrival[y] = clock;
      look.row(pic, y);
    }
    clock += 16.67;
  }

  function paint(incremental = false) {
    look.paint(pic, out, incremental);
  }

  const pixel = (x, y) => out[(y * width + x) * 4];
  return {pic, look, out, sendField, paint, pixel};
}

test('FieldDeinterlacer detects spread 2 and spread 3 from row order and stays 1 on progressive streams', () => {
  for (const [spread, height] of [[1, 120], [2, 240], [3, 240]]) {
    const d = new FieldDeinterlacer(160, height);
    const rgba = new Uint8ClampedArray(160 * height * 4);
    for (let y = 0; y < 30; y += spread) d.row(y, rgba, 0);
    assert.equal(d.stride, spread);
  }
});

test('static 240-line 1-px text and horizontal stripes stay bit-exact under spread 2 and spread 3', () => {
  for (const [width, spread] of [[160, 2], [240, 3], [320, 3]]) {
    const m = makeInterlaced(width, 240, spread);
    // Alternating 1-px white/black stripes in y=40..60 plus a 1-px white crosshair at y=120.
    const staticScene = (x, y) => {
      if (y >= 40 && y <= 60 && x >= 20 && x <= 100) return y % 2 === 0 ? 255 : 0;
      if (y === 120 && x >= 30 && x <= 120) return 255;
      return 85;
    };
    for (let cycle = 0; cycle < 3; cycle++) {
      for (let f = 0; f < spread; f++) m.sendField(f, staticScene, f === 0);
    }
    m.paint(false);
    // Compare painted output against unmodified raw luma (contrast is neutral on full-range scene).
    for (let y = 40; y <= 60; y++) {
      assert.equal(m.pixel(50, y), y % 2 === 0 ? 255 : 0, `spread ${spread} row ${y}`);
    }
    assert.equal(m.pixel(70, 120), 255);
    assert.equal(m.pixel(70, 119), 85);
    assert.equal(m.pixel(70, 121), 85);
  }
});

test('moving vertical bar eliminates horizontal comb teeth in spread 2 (160x240) and spread 3 (240x240, 320x240)', () => {
  for (const [width, spread] of [[160, 2], [240, 3], [320, 3]]) {
    const m = makeInterlaced(width, 240, spread);
    const barAt = bx => (x, y) => (y >= 30 && y <= 190 && x >= bx && x < bx + 24) ? 255 : 68;
    // Settle static bar at x=40 across 2 full cycles.
    for (let c = 0; c < 2; c++) {
      for (let f = 0; f < spread; f++) m.sendField(f, barAt(40), f === 0);
    }
    // Now pan the bar right by 6 px per field across one full spread cycle.
    let bx = 40;
    for (let f = 0; f < spread; f++) {
      bx += 6;
      m.sendField(f, barAt(bx), f === 0);
    }
    m.paint(false);
    // Measure comb energy on the leading edge (x = bx + 20, freshly covered by newest field)
    // and trailing edge (x = bx - 3, freshly uncovered by newest field).
    let rawComb = 0, outComb = 0, count = 0;
    for (let y = 50; y < 170; y++) {
      for (const x of [bx + 20, bx - 3]) {
        const ri = (y * width + x) * 4;
        const rUp = m.pic.rgba[((y - 1) * width + x) * 4];
        const rDn = m.pic.rgba[((y + 1) * width + x) * 4];
        rawComb += Math.abs(m.pic.rgba[ri] - 0.5 * (rUp + rDn));
        outComb += Math.abs(m.pixel(x, y) - 0.5 * (m.pixel(x, y - 1) + m.pixel(x, y + 1)));
        count++;
      }
    }
    assert(rawComb / count > 50, `expected strong raw comb (got ${rawComb / count})`);
    assert(outComb / count < rawComb / count * 0.25,
      `spread ${spread}: expected >=75% comb reduction (raw=${(rawComb / count).toFixed(1)}, out=${(outComb / count).toFixed(1)})`);
  }
});

test('static 1-px OSD text stays readable while the background moves behind it', () => {
  const m = makeInterlaced(160, 240, 2);
  // Thin 1-px bright horizontal OSD bar at y=180 over a moving mid-tone block.
  const frameAt = bx => (x, y) => {
    if (y === 180 && x >= 40 && x <= 90) return 255;
    return (x >= bx && x < bx + 50) ? 136 : 51;
  };
  for (let c = 0; c < 3; c++) {
    m.sendField(0, frameAt(30), true);
    m.sendField(1, frameAt(30), false);
  }
  // Background sweeps right across x=40..90 while OSD at y=180 remains fixed.
  m.sendField(0, frameAt(44), true);
  m.sendField(1, frameAt(56), false);
  m.paint(false);
  // OSD stroke on older field y=180 must remain bright white (unblurred into moving background).
  for (let x = 45; x <= 85; x += 5) {
    assert(m.pixel(x, 180) >= 238, `OSD pixel at x=${x} dimmed to ${m.pixel(x, 180)}`);
  }
});

test('same-field despike and isolated-row guard do not mix fields during motion', () => {
  const m = makeInterlaced(160, 240, 2);
  const bg = (x, y) => 85;
  for (let c = 0; c < 3; c++) {
    m.sendField(0, bg, true);
    m.sendField(1, bg, false);
  }
  // Field 0 moves to a new uniform brightness 170 (all even rows jump together),
  // while field 1 stays at 85. Because isolatedRow checks y+-2 (same field),
  // even rows agree with each other and must NOT be mended back to field 1!
  m.sendField(0, () => 170, true);
  m.paint(false);
  assert.equal(m.look.mended[60], 0);
  assert(m.pixel(80, 60) >= 165, `fresh even row wrongly suppressed to ${m.pixel(80, 60)}`);

  // Now inject a true single-row corruption on row 60 (even) while rows 58 and 62 (same field) stay 170.
  m.sendField(0, (x, y) => y === 60 ? 0 : 170, true);
  m.paint(false);
  assert.equal(m.look.mended[60], 1, 'corrupt single row should be caught against same-field y+-2');
  assert(m.pixel(80, 60) > 100, `corrupt row 60 not attenuated: ${m.pixel(80, 60)}`);
});

test('incremental paint matches full repaint pixel-for-pixel on spread 2 and spread 3', () => {
  for (const [width, spread] of [[160, 2], [240, 3], [320, 3]]) {
    const m = makeInterlaced(width, 240, spread);
    const barAt = bx => (x, y) => (y >= 20 && y <= 210 && x >= bx && x < bx + 20) ? 238 : 68;
    for (let f = 0; f < spread; f++) {
      m.sendField(f, barAt(40), f === 0);
      m.paint(f > 0);
    }
    for (let step = 0; step < spread + 1; step++) {
      m.sendField(step % spread, barAt(46 + step * 5), step % spread === 0);
      m.paint(true);
      const full = new Uint8ClampedArray(m.out.length);
      m.look.paint(m.pic, full, false);
      assert.deepEqual(m.out, full, `spread ${spread} step ${step} incremental diverged from full`);
    }
  }
});

test('processing stays well below 4 ms per 160x240 and 320x240 picture', () => {
  for (const [width, spread] of [[160, 2], [320, 3]]) {
    const m = makeInterlaced(width, 240, spread);
    const scene = shift => (x, y) => ((x + shift) % 32 < 16 ? 221 : 51);
    for (let i = 0; i < 12; i++) {
      m.sendField(i % spread, scene(i * 4), i % spread === 0);
      m.paint(true);
    }
    const runs = 30;
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) {
      for (let f = 0; f < spread; f++) {
        m.sendField(f, scene(i * 5 + f * 2), f === 0);
        m.paint(true);
      }
    }
    const msPerPicture = (performance.now() - t0) / runs;
    assert(msPerPicture < 4, `${width}x240: expected < 4 ms/picture, measured ${msPerPicture.toFixed(2)} ms`);
  }
});
