/**
 * Zero-dependency ISO/IEC 18004 QR Code matrix generator (Byte mode, ECC Level L).
 * Supports Version 1..5 (up to 106 UTF-8 bytes) for party invite URLs.
 */

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecCodewords: number;
  alignmentCenters: number[];
}

// Version 1..6 ECC Level L (single block up to V5, 2 blocks for V6 — V1..V5 all 1 block!)
const VERSION_SPECS: QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, ecCodewords: 7, alignmentCenters: [] },
  { version: 2, size: 25, dataCodewords: 34, ecCodewords: 10, alignmentCenters: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, ecCodewords: 15, alignmentCenters: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, ecCodewords: 20, alignmentCenters: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, ecCodewords: 26, alignmentCenters: [6, 30] },
];

// GF(256) with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function pushBits(buf: number[], value: number, bitLen: number): void {
  for (let i = bitLen - 1; i >= 0; i--) {
    buf.push((value >>> i) & 1);
  }
}

function formatInfoBits(maskPattern: number): number {
  // ECC Level L = 01 (binary)
  const data = (0b01 << 3) | (maskPattern & 0b111);
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= poly << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec =
    VERSION_SPECS.find((s) => bytes.length + 2 <= s.dataCodewords) ??
    VERSION_SPECS[VERSION_SPECS.length - 1];

  const payload = bytes.slice(0, spec.dataCodewords - 2);
  const bits: number[] = [];

  // Mode indicator: Byte mode (0100)
  pushBits(bits, 0b0100, 4);
  // Character count (8 bits for versions 1..9)
  pushBits(bits, payload.length, 8);
  for (const b of payload) {
    pushBits(bits, b, 8);
  }

  const totalDataBits = spec.dataCodewords * 8;
  // Terminator (up to 4 zero bits)
  const termLen = Math.min(4, totalDataBits - bits.length);
  pushBits(bits, 0, termLen);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  // Pad codewords 0xEC, 0x11 alternating
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < totalDataBits) {
    pushBits(bits, padBytes[padIdx % 2], 8);
    padIdx++;
  }

  const dataBytes = new Uint8Array(spec.dataCodewords);
  for (let i = 0; i < spec.dataCodewords; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | bits[i * 8 + b];
    }
    dataBytes[i] = val;
  }

  const ecBytes = rsEncode(dataBytes, spec.ecCodewords);
  const allBytes = new Uint8Array(dataBytes.length + ecBytes.length);
  allBytes.set(dataBytes, 0);
  allBytes.set(ecBytes, dataBytes.length);

  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );
  const isFunc: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  const setModule = (r: number, c: number, dark: boolean, fn = true) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = dark;
    if (fn) isFunc[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setModule(rr, cc, inOuter && (isBorder || isCore), true);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }

  // Alignment patterns
  const centers = spec.alignmentCenters;
  for (const rCenter of centers) {
    for (const cCenter of centers) {
      if (isFunc[rCenter][cCenter]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setModule(rCenter + dr, cCenter + dc, dist !== 1, true);
        }
      }
    }
  }

  // Dark module
  setModule(size - 8, 8, true, true);

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunc[8][i] = true;
      isFunc[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8][size - 1 - i] = true;
    isFunc[size - 1 - i][8] = true;
  }

  // Place data + EC bits in zigzag upward/downward columns with mask 0 ((r + c) % 2 === 0)
  const maskPattern = 0;
  let bitIdx = 0;
  const totalBits = allBytes.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let offset = 0; offset < 2; offset++) {
        const c = right - offset;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const byteVal = allBytes[bitIdx >>> 3];
          dark = ((byteVal >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        // Apply mask 0: (r + c) % 2 === 0
        if ((r + c) % 2 === 0) dark = !dark;
        modules[r][c] = dark;
      }
    }
    upward = !upward;
  }

  // Write format info bits for mask 0
  const fmt = formatInfoBits(maskPattern);
  for (let i = 0; i <= 5; i++) {
    const bit = ((fmt >>> i) & 1) === 1;
    modules[i][8] = bit;
    modules[8][size - 1 - i] = bit;
  }
  modules[7][8] = ((fmt >>> 6) & 1) === 1;
  modules[8][size - 7] = ((fmt >>> 6) & 1) === 1;
  modules[8][8] = ((fmt >>> 7) & 1) === 1;
  modules[8][size - 8] = ((fmt >>> 7) & 1) === 1;
  modules[8][7] = ((fmt >>> 8) & 1) === 1;
  modules[size - 7][8] = ((fmt >>> 8) & 1) === 1;
  for (let i = 9; i <= 14; i++) {
    const bit = ((fmt >>> i) & 1) === 1;
    modules[8][14 - i] = bit;
    modules[size - 15 + i][8] = bit;
  }

  return modules;
}
