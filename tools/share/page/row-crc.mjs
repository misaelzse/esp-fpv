// CRC-16/CCITT-FALSE (polynomial 0x1021, seed 0xffff), four bytes a step.
// tables[k * 256 + n] is the remainder of byte n followed by k zero bytes.
const tables = new Uint16Array(1024);
for (let n = 0; n < 256; n++) {
  let rest = n << 8;
  for (let bit = 0; bit < 8; bit++) rest = rest << 1 ^ (rest & 0x8000 ? 0x1021 : 0);
  tables[n] = rest;
}
for (let n = 256; n < 1024; n++) {
  const shorter = tables[n - 256];
  tables[n] = shorter << 8 ^ tables[shorter >> 8];
}

export function crc16(bytes, from, to) {
  let rest = 0xffff, at = from;
  for (const whole = to - 3; at < whole; at += 4) {
    rest = tables[768 + (rest >> 8 ^ bytes[at])] ^ tables[512 + (rest & 255 ^ bytes[at + 1])]
      ^ tables[256 + bytes[at + 2]] ^ tables[bytes[at + 3]];
  }
  for (; at < to; at++) rest = (rest << 8 & 0xff00) ^ tables[rest >> 8 ^ bytes[at]];
  return rest;
}
