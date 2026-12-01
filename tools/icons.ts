// SPDX-License-Identifier: GPL-3.0-or-later
// Renders the SyntaxShield icon (own design: shield with a bracket-like inner mark) to PNG
// without image libraries. Deterministic output.

import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function encodePng(size: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Shield outline in unit coordinates u∈[-1,1], v∈[0,1]. */
function inShield(u: number, v: number, inset = 0): boolean {
  const top = 0.06 + inset;
  const shoulder = 0.55;
  const half = 0.84 - inset;
  if (v < top || v > 0.97 - inset * 1.4) return false;
  if (v <= shoulder) return Math.abs(u) <= half;
  const k = (v - shoulder) / (0.97 - inset * 1.4 - shoulder);
  return Math.abs(u) <= half * (1 - Math.pow(k, 1.7));
}

/** Inner mark: two chevrons "< >" (syntax brackets). */
function inMark(u: number, v: number): boolean {
  const cy = 0.47;
  const dy = Math.abs(v - cy);
  if (dy > 0.2) return false;
  const stroke = 0.085;
  // '<' has its tip on the left at the centre line, '>' on the right.
  const left = -0.34 + dy * 1.1;
  const right = 0.34 - dy * 1.1;
  return Math.abs(u - left) < stroke || Math.abs(u - right) < stroke;
}

export function renderIcon(size: number): Buffer {
  const px = new Uint8Array(size * size * 4);
  const ss = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let shield = 0;
      let mark = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = ((x + (sx + 0.5) / ss) / size) * 2 - 1;
          const v = (y + (sy + 0.5) / ss) / size;
          if (inShield(u, v)) {
            shield++;
            if (inMark(u, v)) mark++;
          }
        }
      }
      const a = shield / (ss * ss);
      const m = shield ? mark / shield : 0;
      // shield #0b5cc4, mark white
      const r = Math.round(0x0b * (1 - m) + 255 * m);
      const g = Math.round(0x5c * (1 - m) + 255 * m);
      const b = Math.round(0xc4 * (1 - m) + 255 * m);
      const i = (y * size + x) * 4;
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = b;
      px[i + 3] = Math.round(a * 255);
    }
  }
  return encodePng(size, px);
}
