import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PictureLook} from '../look.mjs';
import {Picture} from '../stream.mjs';

const shape = {width: 160, height: 120, four: true, pal: false};

function screen(steady) {
  const picture = new Picture(), look = Object.assign(new PictureLook(), {steady}), output = new Uint8ClampedArray(160 * 120 * 4);
  let started = false;
  return {
    output,
    row(y, time, seq, level, color = null) {
      picture.put({...shape, seq, y, pixels: new Uint8Array(80).fill(level * 17)}, time);
      look.row(picture, y);
      if (color !== null) assert(picture.putColor({...shape, seq, y, pixels: new Uint8Array(40).fill(color)}, time));
    },
    paint(time) {
      look.paint(picture, output, started, time);
      started = true;
    },
    // Rows in which the last drawing differs from one that calculates every row.
    wrongRows(time) {
      const whole = new Uint8ClampedArray(output.length), bytes = 4 * shape.width;
      look.paint(picture, whole, false, time);
      const same = y => whole.subarray(y * bytes, (y + 1) * bytes).every((value, i) => value === output[y * bytes + i]);
      return Array.from({length: shape.height}, (_, y) => y).filter(y => !same(y));
    },
  };
}

test('color that expires in some rows leaves all the rows that borrowed it', () => {
  for (const expired of [[5], [5, 9], [5, 9, 13], [5, 7, 9, 12]]) {
    const {row, paint, wrongRows} = screen(false);
    for (let y = 0; y < 40; y++) row(y, 0, 1, 8, expired.includes(y) ? 0x2e : null);
    row(expired.at(-1) + 4, 200, 1, 8, 0xe2);
    paint(200);
    row(100, 360, 2, 8);
    paint(360);
    assert.deepEqual(wrongRows(360), [], 'after rows ' + expired);
  }
});

test('a disturbed line is hidden until the next picture number, wherever the next rows arrive', () => {
  const {row, paint, output} = screen(true), level = y => output[4 * 160 * y + 4 * 80];
  let time = 0;
  for (let seq = 1; seq <= 4; seq++) for (let y = 40; y < 61; y++) row(y, time += 1.5, seq, 8);
  paint(time);
  const still = level(50);
  for (let y = 40; y < 61; y++) row(y, time += 1.5, 5, y === 50 ? 0 : 8);
  paint(time);
  assert(Math.abs(level(50) - still) < 40, 'the neighbors replace it');
  row(45, time += 1.5, 6, 8);
  row(55, time += 1.5, 6, 8);
  paint(time);
  assert(level(50) < 20, 'the received line');
});
