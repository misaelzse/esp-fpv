// Wire layout shared by the USB parser and the display worker. See rawline.h.
export const SIGNAL = {header: 16, crc: 2, values: 464, stride: 5, pair: 2, bytesMax: 468, sampleBytes: 2720, from: 196, lead: 64};
export const LINE_WIDTH = 640;

const u16 = (b, at) => b[at] | b[at + 1] << 8;
const i16 = (b, at) => u16(b, at) << 16 >> 16;

// Bytes of the packet at `at` without its check sum, or 0 when its head makes no sense.
export function signalLength(b, at) {
  const flags = b[at + 2], bytes = u16(b, at + 6), coded = flags & 1;
  if (flags & ~15 || u16(b, at + 4) >= (flags & 2 ? 288 : 240)) return 0;
  if (coded) {
    if (bytes < (flags & 4 ? 117 : 59) || bytes > SIGNAL.bytesMax) return 0;
  } else if (flags & 4 || bytes!==SIGNAL.sampleBytes) return 0;
  if (i16(b,at+8)!==(coded ? SIGNAL.from : -SIGNAL.lead) || Math.abs(i16(b,at+10))>512 ||
      i16(b,at+12)>=i16(b,at+14)) return 0;
  return SIGNAL.header+bytes;
}

// Levels arrive as turns / 65536 in 50 ns; a value takes 125 ns.
export function readSignal(b, at) {
  const level = i => i16(b, at + i) / 65536 * 2.5;
  return {
    coded: !!(b[at + 2] & 1), fine: !!(b[at + 2] & 4), pal: !!(b[at + 2] & 2), lower: !!(b[at + 2] & 8), field: b[at + 3], y: u16(b, at + 4),
    first: i16(b, at + 8), edge: i16(b, at + 10) / 256, sync: level(12), blank: level(14),
    payload: b.subarray(at + SIGNAL.header, at + SIGNAL.header + u16(b, at + 6)),
  };
}
