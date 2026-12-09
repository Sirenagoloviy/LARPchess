/* Generates assets/icon.ico — lime pawn on charcoal, no dependencies.
   Encodes a PNG by hand (zlib + CRC) and wraps it in an ICO container. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const S = 256;          // icon size
const SS = 2;           // supersampling
const W = S * SS;

/* --- shape tests in normalized 0..1 coords --- */
function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.max(x0 + r, Math.min(x1 - r, x));
  const cy = Math.max(y0 + r, Math.min(y1 - r, y));
  const dx = x - cx, dy = y - cy;
  return dx * dx + dy * dy <= r * r || (x >= x0 + r && x <= x1 - r) || (y >= y0 + r && y <= y1 - r);
}
function inCircle(x, y, cx, cy, r) { const dx = x - cx, dy = y - cy; return dx * dx + dy * dy <= r * r; }
function inTrapezoid(x, y, topW, botW, yTop, yBot, cx) {
  if (y < yTop || y > yBot) return false;
  const t = (y - yTop) / (yBot - yTop);
  const half = (topW + (botW - topW) * t) / 2;
  return Math.abs(x - cx) <= half;
}

function sample(u, v) {
  // background: charcoal rounded square w/ lime border
  const border = 0.045, rOuter = 0.16;
  if (!inRoundedRect(u, v, 0.01, 0.01, 0.99, 0.99, rOuter)) return null;
  const inside = inRoundedRect(u, v, border, border, 1 - border, 1 - border, rOuter * 0.85);
  if (!inside) return [184, 245, 49, 255];           // lime border
  // pawn silhouette in lime
  const pawn =
    inCircle(u, v, 0.5, 0.36, 0.115) ||                                   // head
    inRoundedRect(u, v, 0.42, 0.44, 0.58, 0.49, 0.02) ||                   // collar
    inTrapezoid(u, v, 0.14, 0.42, 0.49, 0.78, 0.5) ||                      // body
    inRoundedRect(u, v, 0.30, 0.79, 0.70, 0.88, 0.03);                     // base
  if (pawn) return [184, 245, 49, 255];
  // hot pink dot accent (top-right)
  if (inCircle(u, v, 0.78, 0.22, 0.05)) return [255, 79, 163, 255];
  return [28, 30, 28, 255];                                               // charcoal bg
}

/* --- render RGBA --- */
const raw = Buffer.alloc(S * (S * 4 + 1));
let o = 0;
for (let y = 0; y < S; y++) {
  raw[o++] = 0; // filter: none
  for (let x = 0; x < S; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const c = sample((x * SS + sx + .5) / W, (y * SS + sy + .5) / W);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a += c[3]; }
    }
    const n = SS * SS;
    raw[o++] = Math.round(r / n); raw[o++] = Math.round(g / n);
    raw[o++] = Math.round(b / n); raw[o++] = Math.round(a / n);
  }
}

/* --- PNG encode --- */
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}
let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = [];
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c; }
  }
  let c = 0xFFFFFFFF;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xFF] ^ (c >>> 8);
  return c ^ 0xFFFFFFFF;
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);

/* --- ICO wrap (embedded PNG) --- */
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry[0] = 0; entry[1] = 0;               // 256x256 (0 = 256)
entry[2] = 1; entry[3] = 32;              // color count, planes... (planes=1 typically at offset 4)
entry.writeUInt16LE(1, 4);                // planes
entry.writeUInt16LE(32, 6);               // bpp
entry.writeUInt32LE(png.length, 8);       // data size
entry.writeUInt32LE(22, 12);              // offset
const ico = Buffer.concat([header, entry, png]);

const out = path.join(__dirname, 'assets', 'icon.ico');
fs.writeFileSync(out, ico);
console.log('wrote', out, ico.length, 'bytes');
