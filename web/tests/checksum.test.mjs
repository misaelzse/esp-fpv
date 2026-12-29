import assert from 'node:assert/strict';
import {test} from 'node:test';
import {crc16} from '../stream.mjs';

// The definition: polynomial 0x1021, seed 0xffff, one bit at a time.
function bitwise(bytes, start, end) {
  let rest = 0xffff;
  for (let i = start; i < end; i++) {
    rest ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit++) rest = (rest << 1 ^ (rest & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return rest;
}

test('the checksum follows its definition for every length and start', () => {
  assert.equal(crc16(new TextEncoder().encode('123456789')), 0x29b1);
  const bytes = Uint8Array.from({length: 700}, (_, i) => i * 31 ^ i >> 3);
  for (let start = 0; start < 5; start++) {
    for (let end = start; end <= bytes.length; end++) assert.equal(crc16(bytes, start, end), bitwise(bytes, start, end));
  }
});
