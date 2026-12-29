// The page's own reading of the rows, with the example sessions of docs/shared-pictures.md. Needs no browser.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {NO_ROW, PackedPicture} from '../page/packed-picture.mjs';
import {crc16} from '../page/row-crc.mjs';
import {readRows} from '../page/row-reader.mjs';

const steps = name => JSON.parse(readFileSync(new URL(`../../../ios/Fixtures/${name}.json`, import.meta.url))).steps;

function greys({luma, width, height, four, rowBytes}) {
  const level = (x, y) => four ? (luma[y * rowBytes + (x >> 1)] >> (x & 1 ? 0 : 4) & 15) * 17 : luma[y * rowBytes + x];
  return Uint8Array.from({length: width * height}, (_, at) => level(at % width, Math.floor(at / width)));
}

function packet(flags, number, row) {
  const bytes = new Uint8Array(flags & 4 ? 52 : 92);
  bytes.set([0xc5, 0x56, flags, number, row, 0, 160, 0, 120, 0]);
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
  const near = row => [...picture.rows.subarray(4 * row + 1, 4 * row + 4)];
  assert.deepEqual(near(3), [NO_ROW, NO_ROW, 0]);
  assert.deepEqual(near(4), [8, 8, 0]);
  assert.deepEqual(near(8), [8, 8, 0]);
  assert.deepEqual(near(9), [8, 12, 64]);
  assert.deepEqual(near(16), [12, 12, 0]);
  assert.deepEqual(near(17), [NO_ROW, NO_ROW, 0]);
});

test('color ends after 12 pictures, also where the numbers go round', () => {
  const picture = new PackedPicture();
  receive(picture, packet(1, 250, 8), packet(5, 250, 8));
  const colored = number => {
    receive(picture, packet(1, number, 50));
    picture.arrangeColor();
    return picture.rows[33] === 8;
  };
  assert(colored(255) && colored(6), '12 pictures later');
  assert(colored(4), 'a row of an earlier picture arrives late');
  assert(!colored(7));
});
