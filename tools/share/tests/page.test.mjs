// The page's own reading of the rows, with the example sessions of docs/shared-pictures.md. Needs no browser.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {NO_ROW, PackedPicture, SAME_ROW} from '../page/packed-picture.mjs';
import {crc16} from '../page/row-crc.mjs';
import {readRows} from '../page/row-reader.mjs';

const steps = name => JSON.parse(readFileSync(new URL(`../../../ios/Fixtures/${name}.json`, import.meta.url))).steps;

function greys({luma, width, height, four, rowBytes}) {
  const level = (x, y) => four ? (luma[y * rowBytes + (x >> 1)] >> (x & 1 ? 0 : 4) & 15) * 17 : luma[y * rowBytes + x];
  return Uint8Array.from({length: width * height}, (_, at) => level(at % width, Math.floor(at / width)));
}

function packet(flags, number, row, width = 160, height = 120) {
  const bytes = new Uint8Array(12 + (flags & 4 ? 40 : width / 2));
  bytes.set([0xc5, 0x56, flags, number, row & 255, row >> 8, width & 255, width >> 8, height & 255, height >> 8]);
  const end = bytes.length - 2, sum = crc16(bytes, 2, end);
  bytes.set([sum & 255, sum >> 8], end);
  return bytes;
}

const receive = (picture, ...packets) => readRows(Uint8Array.from(packets.flatMap(bytes => [...bytes])), picture);

test('the checksum of the standard text', () => {
  assert.equal(crc16(new TextEncoder().encode('123456789'), 0, 9), 0x29b1);
});

for (const name of ['fast-color', 'sizes', 'faults']) {
  test(`the session ${name} gives its pictures`, () => {
    const picture = new PackedPicture();
    let checks = 0;
    for (const {binary, expect} of steps(name)) {
      if (binary) readRows(Buffer.from(binary, 'base64'), picture);
      if (!expect?.greySha256) continue;
      assert.deepEqual([picture.width, picture.height], [expect.width, expect.height]);
      assert.equal(createHash('sha256').update(greys(picture)).digest('hex'), expect.greySha256);
      checks++;
    }
    assert(checks > 1);
  });
}

test('rows borrow the color of rows that are near', () => {
  const picture = new PackedPicture();
  assert.equal(receive(picture, packet(1, 1, 8), packet(5, 1, 8), packet(1, 1, 12), packet(5, 1, 12)), 2);
  picture.arrangeColor();
  const near = row => {
    const [upper, lower, weight] = picture.rows.subarray(4 * row + 1, 4 * row + 4);
    return upper === NO_ROW ? [upper, lower, weight] : [row + upper - SAME_ROW, row + lower - SAME_ROW, weight];
  };
  assert.deepEqual(near(3), [NO_ROW, NO_ROW, 0]);
  assert.deepEqual(near(4), [8, 8, 0]);
  assert.deepEqual(near(8), [8, 8, 0]);
  assert.deepEqual(near(9), [8, 12, 64]);
  assert.deepEqual(near(16), [12, 12, 0]);
  assert.deepEqual(near(17), [NO_ROW, NO_ROW, 0]);
});

test('color comes at every size, also for the last rows of a high picture', () => {
  for (const [width, height, pal] of [[160, 240, 0], [240, 240, 0], [320, 240, 0], [320, 288, 2]]) {
    const picture = new PackedPicture(), row = height - 4;
    assert.equal(receive(picture, packet(1 | pal, 1, row, width, height), packet(5 | pal, 1, row, width, height)), 1);
    picture.arrangeColor();
    assert.equal(picture.colored[row], 1);
    assert.deepEqual([...picture.rows.subarray(4 * (height - 1) + 1, 4 * height)], [SAME_ROW - 3, SAME_ROW - 3, 0]);
  }
});

test('both halves of an interlaced picture belong to the same picture', () => {
  const picture = new PackedPicture();
  receive(picture, packet(1, 1, 8), packet(5, 1, 8));
  const {revision} = picture;
  assert.equal(receive(picture, packet(9, 1, 9), packet(9, 2, 12), packet(13, 2, 12), packet(17, 2, 13)), 2);
  assert.equal(picture.revision, revision);
  assert.equal(picture.colored[12], 1);
});

test('color ends after 12 pictures, also where the numbers go round', () => {
  const picture = new PackedPicture();
  receive(picture, packet(1, 250, 8), packet(5, 250, 8));
  const colored = number => {
    receive(picture, packet(1, number, 50));
    picture.arrangeColor();
    return picture.rows[33] === SAME_ROW;
  };
  assert(colored(255) && colored(6), '12 pictures later');
  assert(colored(4), 'a row of an earlier picture arrives late');
  assert(!colored(7));
});
