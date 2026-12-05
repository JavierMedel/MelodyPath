/**
 * Draws the MelodyPath app icons – original artwork: three piano keys rising
 * like steps, the same mark as the "logo" icon in src/components/Icon.tsx – and
 * writes them to public/. No dependencies: a small anti-aliased rasterizer for
 * rounded rectangles plus a PNG encoder built on node:zlib.
 *
 *   npm run icons
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

const NAVY = '#7052df';
const IVORY = '#ffffff';
const TEAL = '#d9caff';

/** The logo on its 24 × 24 grid: three white keys with a black key between each pair. */
const LOGO = [
  { x: 2.5, y: 12.5, w: 5.5, h: 9, r: 1.2, color: IVORY },
  { x: 9.25, y: 8, w: 5.5, h: 13.5, r: 1.2, color: IVORY },
  { x: 16, y: 3.5, w: 5.5, h: 18, r: 1.2, color: IVORY },
  { x: 6.6, y: 12.5, w: 3.6, h: 4.6, r: 0.8, color: TEAL },
  { x: 13.35, y: 8, w: 3.6, h: 5.6, r: 0.8, color: TEAL },
];
const LOGO_CENTER = { x: 12, y: 12.5 };

/**
 * Shapes for one icon on the 24-unit grid.
 * `corner` rounds the background (0 = full square, required for iOS and maskable icons);
 * `scale` sizes the logo – maskable icons keep it inside the central safe circle.
 */
function design({ corner, scale }) {
  const dx = 12 - LOGO_CENTER.x * scale;
  const dy = 12 - LOGO_CENTER.y * scale;
  return [
    { x: 0, y: 0, w: 24, h: 24, r: corner, color: NAVY },
    ...LOGO.map((k) => ({ x: dx + k.x * scale, y: dy + k.y * scale, w: k.w * scale, h: k.h * scale, r: k.r * scale, color: k.color })),
  ];
}

const ICONS = [
  { file: 'favicon.svg', svg: true, corner: 5.4, scale: 0.78 },
  { file: 'icons/icon-192.png', size: 192, corner: 5.4, scale: 0.72 },
  { file: 'icons/icon-512.png', size: 512, corner: 5.4, scale: 0.72 },
  { file: 'icons/maskable-512.png', size: 512, corner: 0, scale: 0.6 },
  { file: 'icons/apple-touch-icon.png', size: 180, corner: 0, scale: 0.72 },
];

// ------------------------------------------------------------------ raster

function rgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function inside(shape, px, py) {
  if (px < shape.x || px > shape.x + shape.w || py < shape.y || py > shape.y + shape.h) return false;
  const cx = Math.max(shape.x + shape.r - px, 0, px - (shape.x + shape.w - shape.r));
  const cy = Math.max(shape.y + shape.r - py, 0, py - (shape.y + shape.h - shape.r));
  return cx * cx + cy * cy <= shape.r * shape.r;
}

/** RGBA pixels, 4 × 4 samples per pixel; later shapes paint over earlier ones. */
function rasterize(shapes, size) {
  const SAMPLES = 4;
  const unit = 24 / size;
  const colors = shapes.map((s) => rgb(s.color));
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let covered = 0;
      const sum = [0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const px = (x + (sx + 0.5) / SAMPLES) * unit;
          const py = (y + (sy + 0.5) / SAMPLES) * unit;
          for (let i = shapes.length - 1; i >= 0; i--) {
            if (!inside(shapes[i], px, py)) continue;
            covered++;
            for (let c = 0; c < 3; c++) sum[c] += colors[i][c];
            break;
          }
        }
      }
      const o = (y * size + x) * 4;
      if (covered > 0) for (let c = 0; c < 3; c++) pixels[o + c] = Math.round(sum[c] / covered);
      pixels[o + 3] = Math.round((covered / (SAMPLES * SAMPLES)) * 255);
    }
  }
  return pixels;
}

// --------------------------------------------------------------------- png

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(size, pixels) {
  const stride = size * 4;
  const raw = Buffer.alloc(size * (stride + 1));
  for (let y = 0; y < size; y++) pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --------------------------------------------------------------------- svg

function toSvg(shapes) {
  const n = (v) => Number(v.toFixed(3));
  const rects = shapes.map(
    (s) => `  <rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.w)}" height="${n(s.h)}" rx="${n(s.r)}" fill="${s.color}"/>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">\n${rects.join('\n')}\n</svg>\n`;
}

// -------------------------------------------------------------------- main

for (const icon of ICONS) {
  const shapes = design(icon);
  const target = join(publicDir, icon.file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, icon.svg ? toSvg(shapes) : encodePng(icon.size, rasterize(shapes, icon.size)));
  console.log(`wrote public/${icon.file}`);
}
