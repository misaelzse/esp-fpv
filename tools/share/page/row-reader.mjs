// Finds the packets of the board in a message and puts them into the picture. docs/shared-pictures.md describes them.
import {COLOR_BYTES} from './packed-picture.mjs';
import {crc16} from './row-crc.mjs';

const HEADER = 10, CHECKSUM = 2;
const FOUR_BITS = 1, PAL = 2, COLOR = 4, LOWER_HALF = 8;
const WIDEST = 1024, HIGHEST = 625;

// How many bytes the content of a packet has, or 0 if this is no packet.
function contentBytes(flags, row, width, height) {
  if (flags > (FOUR_BITS | PAL | COLOR | LOWER_HALF) || !width || width > WIDEST || !height || height > HIGHEST || row >= height) return 0;
  if (flags & COLOR) return flags & FOUR_BITS && width % COLOR_BYTES === 0 ? COLOR_BYTES : 0;
  if (flags & FOUR_BITS) return width & 1 ? 0 : width >> 1;
  return width;
}

// Returns the number of brightness rows that count.
export function readRows(bytes, picture) {
  const word = at => bytes[at] | bytes[at + 1] << 8;
  let rows = 0;
  for (let at = 0; at + HEADER + CHECKSUM < bytes.length;) {
    const flags = bytes[at + 2], row = word(at + 4), width = word(at + 6), height = word(at + 8);
    const content = bytes[at] === 0xc5 && bytes[at + 1] === 0x56 ? contentBytes(flags, row, width, height) : 0;
    const end = at + HEADER + content;
    if (!content || end + CHECKSUM > bytes.length || crc16(bytes, at + 2, end) !== word(end)) {
      at++;                     // a whole packet may begin inside a damaged one
      continue;
    }
    const number = bytes[at + 3], from = at + HEADER;
    if (flags & COLOR) {
      picture.putColor(bytes, from, number, row, width, height, (flags & PAL) !== 0);
    } else {
      picture.put(bytes, from, number, row, width, height, (flags & FOUR_BITS) !== 0, (flags & PAL) !== 0);
      rows++;
    }
    at = end + CHECKSUM;
  }
  return rows;
}
