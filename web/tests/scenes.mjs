// Deterministic OSD and movement fixture for ESP-FPV.
export const W = 160;
export const H = 120;
export const N = W * H;
const FONT = {
  "1": [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  "6": [0b01110, 0b10000, 0b11110, 0b10001, 0b10001, 0b10001, 0b01110],
  ".": [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b01100, 0b01100],
  "8": [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  "V": [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  "R": [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  "3": [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  "A": [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  "N": [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  "G": [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01110],
  "L": [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  " ": [0, 0, 0, 0, 0, 0, 0],
};

function drawOSD(frame, mask, str, x0, y0) {
  for (let c = 0; c < str.length; c++) {
    const g = FONT[str[c]] || FONT[" "];
    const ox = x0 + c * 6;
    for (let ry = 0; ry < 7; ry++) {
      for (let rx = 0; rx < 5; rx++) {
        if (!((g[ry] >> (4 - rx)) & 1)) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const x = ox + rx + dx;
            const y = y0 + ry + dy;
            if (x >= 0 && x < W && y >= 0 && y < H && mask[y * W + x] !== 2) {
              frame[y * W + x] = 8;
              mask[y * W + x] = 1; // 1-px black outline
            }
          }
        }
      }
    }
    for (let ry = 0; ry < 7; ry++) {
      for (let rx = 0; rx < 5; rx++) {
        if (!((g[ry] >> (4 - rx)) & 1)) continue;
        const x = ox + rx;
        const y = y0 + ry;
        if (x >= 0 && x < W && y >= 0 && y < H) {
          frame[y * W + x] = 250;
          mask[y * W + x] = 2; // 1-px white glyph core
        }
      }
    }
  }
}

// Mask values: 0 = smooth scene/horizon, 1 = OSD outline, 2 = OSD core, 3 = moving gate edge.
export function makeScene(t, lowContrast = false) {
  const gt = new Uint8Array(N);
  const mask = new Uint8Array(N);
  const gateX = 45 + (Math.round(t * 1.1) % 70);
  const horizon = 55 + Math.round(Math.sin(t * 0.12) * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = y < horizon
        ? 115 + Math.round((horizon - y) * 1.1) + Math.round(Math.sin(x * 0.05) * 6)
        : 55 + Math.round((y - horizon) * 0.7) + ((x + y) % 13 === 0 ? 10 : 0);
      if (lowContrast) v = Math.round(35 + v * 0.42);
      const inOuter = x >= gateX && x <= gateX + 26 && y >= 42 && y <= 76;
      const inInner = x >= gateX + 4 && x <= gateX + 22 && y >= 46 && y <= 72;
      if (inOuter && !inInner) {
        v = lowContrast ? 128 : 210;
        mask[y * W + x] = 3;
      }
      gt[y * W + x] = Math.max(0, Math.min(255, v));
    }
  }
  drawOSD(gt, mask, "16.8V  R3  ANGL", 8, 8);
  drawOSD(gt, mask, "16.8V  R3  ANGL", 8, 102);
  return { gt, mask };
}

export function createRng(initialSeed = 0x51a7c5) {
  let seed = initialSeed | 0;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const randn = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
  return { rand, randn };
}

// Applies pre-quantization Gaussian RF noise, impulse snow, 4-bit quantization (16 levels),
// and synthetic single-row faults (frame 25: misplaced row y=60; frame 40: all-white row y=70).
export function corrupt4bit(gt, frameIdx, rng, sigma = 14, impulseRate = 0.004) {
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let v = gt[i] + rng.randn() * sigma;
    if (rng.rand() < impulseRate) v = rng.rand() < 0.5 ? 0 : 255;
    v = Math.max(0, Math.min(255, v));
    out[i] = Math.round(v / 17) * 17;
  }
  if (frameIdx === 25) out.set(out.subarray(10 * W, 11 * W), 60 * W);
  if (frameIdx === 40) out.fill(255, 70 * W, 71 * W);
  return out;
}
