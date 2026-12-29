import test from 'node:test';
import assert from 'node:assert/strict';
import {FieldDeinterlacer} from '../deinterlace.mjs';
import {PictureLook} from '../look.mjs';
import {Picture} from '../stream.mjs';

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

function packFourBit(width, sampleRow) {
  const buf = new Uint8Array(width / 2);
  for (let x = 0; x < width; x += 2) {
    const a = Math.max(0, Math.min(15, Math.round(sampleRow(x) / 17)));
    const b = Math.max(0, Math.min(15, Math.round(sampleRow(x + 1) / 17)));
    buf[x >> 1] = (a << 4) | b;
  }
  return buf;
}

function makeWoven(width, wireHeight, spread, steady = true) {
  const pal = wireHeight === 288;
  const pic = new Picture();
  const look = new PictureLook(true);
  look.steady = steady;
  let seq = 0;
  let clock = 0;
  let fieldCount = 0;

  function sendField(sample480, colorAt = null) {
    const f = fieldCount % spread;
    const lower = (fieldCount & 1) === 1;
    if (f === 0) seq = (seq + 1) & 255;
    for (let y = f; y < wireHeight; y += spread) {
      const wovenY = (y << 1) | (lower ? 1 : 0);
      const pixels = packFourBit(width, x => sample480(x, wovenY));
      pic.put({seq, width, height: wireHeight, y, four: true, lower, pal, pixels}, clock);
      look.row(pic, y);
      if (colorAt) {
        const c = colorAt(y, lower);
        if (c) assert(pic.putColor({seq, width, height: wireHeight, y, lower, pal, pixels: c}, clock));
      }
    }
    clock += 16.67;
    fieldCount++;
  }

  return {
    pic,
    look,
    get clock() { return clock; },
    sendField,
  };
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
    const staticScene = (x, y) => {
      if (y >= 40 && y <= 60 && x >= 20 && x <= 100) return y % 2 === 0 ? 255 : 0;
      if (y === 120 && x >= 30 && x <= 120) return 255;
      return 85;
    };
    for (let cycle = 0; cycle < 3; cycle++) {
      for (let f = 0; f < spread; f++) m.sendField(f, staticScene, f === 0);
    }
    m.paint(false);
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
    for (let c = 0; c < 2; c++) {
      for (let f = 0; f < spread; f++) m.sendField(f, barAt(40), f === 0);
    }
    let bx = 40;
    for (let f = 0; f < spread; f++) {
      bx += 6;
      m.sendField(f, barAt(bx), f === 0);
    }
    m.paint(false);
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
  const frameAt = bx => (x, y) => {
    if (y === 180 && x >= 40 && x <= 90) return 255;
    return (x >= bx && x < bx + 50) ? 136 : 51;
  };
  for (let c = 0; c < 3; c++) {
    m.sendField(0, frameAt(30), true);
    m.sendField(1, frameAt(30), false);
  }
  m.sendField(0, frameAt(44), true);
  m.sendField(1, frameAt(56), false);
  m.paint(false);
  for (let x = 45; x <= 85; x += 5) {
    assert(m.pixel(x, 180) >= 238, `OSD pixel at x=${x} dimmed to ${m.pixel(x, 180)}`);
  }
});

test('same-field despike and isolated-row guard do not mix fields during motion', () => {
  const m = makeInterlaced(160, 240, 2);
  const bg = () => 85;
  for (let c = 0; c < 3; c++) {
    m.sendField(0, bg, true);
    m.sendField(1, bg, false);
  }
  m.sendField(0, () => 170, true);
  m.paint(false);
  assert.equal(m.look.mended[60], 0);
  assert(m.pixel(80, 60) >= 165, `fresh even row wrongly suppressed to ${m.pixel(80, 60)}`);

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

test('lower-half rows weave into 480 NTSC and 576 PAL lines while keeping wire height and old streams unchanged', () => {
  // Legacy stream with lower=false stays at 240 rows.
  const legacy = new Picture(), legacyLook = new PictureLook(true);
  legacyLook.steady = true;
  legacy.put({seq: 1, width: 320, height: 240, y: 0, four: true, lower: false, pal: false, pixels: new Uint8Array(160).fill(0x88)}, 0);
  legacyLook.row(legacy, 0);
  assert.equal(legacy.interlaced, false);
  assert.equal(legacyLook.outputHeight(legacy), 240);

  // Interlaced 320x240 (NTSC -> 480) and 320x288 (PAL -> 576) preserve wire height & picture counts.
  for (const [wireH, spread] of [[240, 3], [288, 3], [240, 1]]) {
    const m = makeWoven(320, wireH, spread, true);
    const staticScene = (x, Y) => (Y >= 80 && Y <= 120 && x >= 40 && x <= 140) ? ((Y & 1) ? 0 : 255) : 102;
    // Field 0 has lower=false: not interlaced yet.
    m.sendField(staticScene);
    assert.equal(m.pic.interlaced, false);
    assert.equal(m.look.outputHeight(m.pic), wireH);
    // Field 1 has lower=true: upgrades cleanly to 2*wireH while keeping Field 0 upper-half rows.
    m.sendField(staticScene);
    assert.equal(m.pic.interlaced, true);
    assert.equal(m.look.outputHeight(m.pic), wireH * 2);
    const out = new Uint8ClampedArray(320 * wireH * 2 * 4);
    m.look.paint(m.pic, out, false);
    const px = (x, Y) => out[(Y * 320 + x) * 4];
    // Upper-half row 84 (y=42, present in Field 0 for both spread 1 and 3) survived upgrade intact.
    assert.equal(px(80, 84), 255, `height ${wireH * 2} spread ${spread} Field 0 row 84 lost on upgrade`);
    for (let k = 2; k < spread * 4; k++) m.sendField(staticScene);
    assert.equal(m.pic.height, wireH);
    assert.equal(m.pic.frames, 4);
    m.look.paint(m.pic, out, false);
    // Every single 480/576-line alternating row in the still region must survive bit-exact.
    for (let Y = 82; Y <= 118; Y++) {
      assert.equal(px(80, Y), (Y & 1) ? 0 : 255, `height ${wireH * 2} spread ${spread} woven row ${Y}`);
    }
  }
});

test('woven 320x480 removes motion comb teeth while keeping still 480-line detail and static OSD sharp', () => {
  for (const [spread, steady] of [[1, true], [3, true], [3, false]]) {
    const m = makeWoven(320, 240, spread, steady);
    const sceneAt = shift => (x, Y) => {
      // Static 480-line alternating stripes in middle (Y=220..250)
      if (Y >= 220 && Y <= 250 && x >= 20 && x < 100) return (Y & 1) ? 0 : 255;
      // Static 2-woven-row OSD crossbars at two distinct mod-6 phases (Y=290..291 and Y=360..361)
      // with black outlines over moving bright-sky-to-dark-wall bars.
      if ((Y === 290 || Y === 291 || Y === 360 || Y === 361) && x >= 60 && x <= 160) return 255;
      if (((Y >= 288 && Y <= 293) || (Y >= 358 && Y <= 363)) && x >= 58 && x <= 162) return 0;
      if ((Y >= 270 && Y <= 315) || (Y >= 340 && Y <= 390)) return ((x - shift + 1000) % 48) < 24 ? 221 : 51;
      // Moving vertical bar in upper half (Y=40..180)
      if (Y >= 40 && Y <= 180 && x >= 80 + shift && x < 112 + shift) return 255;
      return 68;
    };
    const out = new Uint8ClampedArray(320 * 480 * 4);
    // Settle static scene over 2 full 480-line cycles (2 * spread * 2 fields).
    for (let f = 0; f < spread * 4; f++) {
      m.sendField(sceneAt(0));
      if (m.pic.interlaced) m.look.paint(m.pic, out, f > 1);
    }
    // Pan right by 6 px per field across one full 480-line cycle.
    let shift = 0;
    for (let f = 0; f < spread * 2; f++) {
      shift += 6;
      m.sendField(sceneAt(shift));
      m.look.paint(m.pic, out, true);
    }
    const px = (x, Y) => out[(Y * 320 + x) * 4];
    // Compare woven raw buffer comb vs painted output comb on the moving bar's leading/trailing zones.
    let rawComb = 0, outComb = 0, count = 0;
    const rawWoven = m.look.rawWoven;
    for (let Y = 60; Y < 160; Y++) {
      for (const x of [80 + shift - 4, 112 + shift - 4]) {
        const rv = rawWoven[Y * 320 + x];
        const ru = rawWoven[(Y - 1) * 320 + x], rd = rawWoven[(Y + 1) * 320 + x];
        rawComb += Math.abs(rv - 0.5 * (ru + rd));
        outComb += Math.abs(px(x, Y) - 0.5 * (px(x, Y - 1) + px(x, Y + 1)));
        count++;
      }
    }
    assert(rawComb / count > 40, `spread ${spread} steady=${steady}: expected raw comb, got ${rawComb / count}`);
    assert(outComb / count < rawComb / count * 0.25,
      `spread ${spread} steady=${steady}: expected >=75% comb reduction (raw=${(rawComb / count).toFixed(1)}, out=${(outComb / count).toFixed(1)})`);
    // Still 480-line stripes stay razor sharp.
    for (let Y = 224; Y <= 246; Y++) {
      assert.equal(px(60, Y), (Y & 1) ? 0 : 255, `still stripe damaged at Y=${Y}`);
    }
    // Static OSD over moving bars remains bright white on both halves across field phases.
    for (let x = 70; x <= 150; x += 10) {
      assert(px(x, 290) >= 238 && px(x, 291) >= 238, `OSD dimmed at Y=290..291 x=${x}: ${px(x, 290)},${px(x, 291)}`);
      assert(px(x, 360) >= 238 && px(x, 361) >= 238, `OSD dimmed at Y=360..361 x=${x}: ${px(x, 360)},${px(x, 361)}`);
    }
  }
});

test('woven 320x480 applies color smoothly, protects 480-line white text, and incremental matches full repaint', () => {
  const m = makeWoven(320, 240, 3, true);
  const red = new Uint8Array(40).fill(0x5d);
  const scene = shift => (x, Y) => {
    if (Y === 100 && x >= 100 && x < 140) return 255; // static white OSD line
    if (Y >= 40 && Y < 200 && x >= 60 + shift && x < 90 + shift) return 255; // moving full-white bar
    return 102;
  };
  const colorAt = y => y % 4 === 0 ? red : null;
  const out = new Uint8ClampedArray(320 * 480 * 4);
  for (let f = 0; f < 18; f++) {
    m.sendField(scene(f < 12 ? 0 : (f - 11) * 6), colorAt);
    if (m.pic.interlaced) m.look.paint(m.pic, out, f > 1, m.clock, 1);
  }
  // Full repaint must match incremental paint byte-for-byte including chroma.
  const full = new Uint8ClampedArray(out.length);
  m.look.paint(m.pic, full, false, m.clock, 1);
  assert.deepEqual(out, full);
  // Saturated midtone pixel is strongly tinted red; white 480-line OSD pixel stays neutral white.
  const mid = (102 * 320 + 200) * 4;
  assert(out[mid] - out[mid + 1] > 60, `expected red tint at midtone, got RGB=${out[mid]},${out[mid + 1]},${out[mid + 2]}`);
  const osd = (100 * 320 + 120) * 4;
  assert.equal(out[osd], 255);
  assert.equal(out[osd + 1], 255);
  assert.equal(out[osd + 2], 255);
  // Deinterlaced trailing wake behind the moving white bar (shift=36 -> bar at 96..126, wake at 84)
  // must recover the red background instead of leaving a gray comb ghost; leading edge (x=120) stays neutral white.
  for (let Y = 60; Y < 72; Y++) {
    const wake = (Y * 320 + 84) * 4;
    assert(out[wake] - out[wake + 1] > 50, `gray comb ghost in wake at Y=${Y}: RGB=${out[wake]},${out[wake + 1]},${out[wake + 2]}`);
    const lead = (Y * 320 + 120) * 4;
    assert(out[lead] >= 250 && out[lead + 1] >= 250 && out[lead + 2] >= 250,
      `leading edge tinted at Y=${Y}: RGB=${out[lead]},${out[lead + 1]},${out[lead + 2]}`);
  }

  // Color packet with mismatched lower bit is rejected; matching lower bit is accepted.
  const p = new Picture();
  p.put({seq: 7, width: 320, height: 240, y: 12, four: true, lower: true, pal: false, pixels: new Uint8Array(160).fill(0x66)}, 10);
  assert.equal(p.putColor({seq: 7, width: 320, height: 240, y: 12, lower: false, pal: false, pixels: red}, 10), false);
  assert.equal(p.putColor({seq: 7, width: 320, height: 240, y: 12, lower: true, pal: false, pixels: red}, 10), true);
});

test('Fast abandons startup halves once the same field keeps returning, even without timestamps', () => {
  for (const h of [240, 288]) for (const steady of [false, true]) for (const timed of [false, true]) {
    const w = 160, pic = new Picture(), look = new PictureLook(true);
    look.steady = steady;
    const out = new Uint8ClampedArray(4 * w * h * 2);
    // RX learns the lower-half bit after the first two passes.
    for (let f = 0; f < 10; f++) {
      for (let y = f & 1; y < h; y += 2) {
        const lower = f >= 2 && (f & 1) === 1;
        pic.put({width:w, height:h, y, four:true, pal:h === 288, lower, seq:f >> 1,
          pixels:new Uint8Array(w / 2).fill(f < 2 ? 0xff : 0x33)}, timed ? f * 17 : undefined);
        look.row(pic,y);
      }
      if (pic.interlaced) look.paint(pic, out, true);
    }
    assert.equal(look.valid.reduce((s,v) => s + v), h);
    for (let y = 0; y < h * 2; y++) {
      assert.equal(out[(y * w + 80) * 4], new Uint8Array(look.colors.buffer)[51 * 4], `stale bright line ${y} in ${h} mode`);
    }
    const full = new Uint8ClampedArray(out.length);
    look.paint(pic, full, false);
    assert.deepEqual(full,out);
  }
});

test('one dropped field or duplicated row preserves a real half, and a missing half can return', () => {
  const pic = new Picture(), look = new PictureLook(true);
  function pass(n, lower) {
    for (let y = 0; y < 240; y++) {
      pic.put({width:240, height:240, y, four:true, pal:false, lower, seq:n,
        pixels:new Uint8Array(120).fill(lower ? 0x22 : 0xcc)});
      look.row(pic,y);
      if (lower && y === 124) for (let i = 0; i < 4; i++) look.row(pic, y);
    }
  }
  pass(254, false);
  pass(255, true);
  pass(0, true);
  assert.equal(look.valid[248], 1);
  pass(1, true);
  assert.equal(look.valid[248], 0);
  assert.equal(look.deinterlace.visits[248], 0);
  assert.equal(look.deinterlace.rowPass[248], -1);
  pass(2, false);
  assert.equal(look.valid[248], 1);
  assert.equal(look.deinterlace.visits[248], 1);
  assert.equal(look.valid[249], 1);
});
