import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const TARGETS = ['chrome', 'firefox'];
const ICON_SIZES = [16, 48, 128];
const BRAND_COLOR = [0xb3, 0x26, 0x1e];
const RING_COLOR = [0xff, 0xff, 0xff];

function buildTarget(target) {
  const outDir = join(DIST, target);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  for (const entry of readdirSync(SRC)) {
    if (entry === 'manifests' || entry.startsWith('.')) continue;
    cpSync(join(SRC, entry), join(outDir, entry), { recursive: true });
  }

  const manifestPath = join(SRC, 'manifests', `${target}.json`);
  const manifestText = readFileSync(manifestPath, 'utf8');
  JSON.parse(manifestText); // Fail the build on malformed manifest JSON.
  writeFileSync(join(outDir, 'manifest.json'), manifestText);

  const iconsDir = join(outDir, 'icons');
  mkdirSync(iconsDir, { recursive: true });
  for (const size of ICON_SIZES) {
    writeFileSync(join(iconsDir, `icon-${size}.png`), createIconPng(size));
  }

  console.log(`Built ${target}: ${outDir}`);
}

// Draws a red disc with a white ring and centre dot, anti-aliased by
// supersampling. Hand-rolled PNG encoding keeps the build dependency-free.
function createIconPng(size) {
  const samples = 4;
  const rowLength = size * 4 + 1;
  const raw = Buffer.alloc(rowLength * size);

  for (let y = 0; y < size; y++) {
    const rowStart = y * rowLength;
    raw[rowStart] = 0; // PNG filter type: none

    for (let x = 0; x < size; x++) {
      let covered = 0;
      let red = 0;
      let green = 0;
      let blue = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const nx = ((x + (sx + 0.5) / samples) / size) * 2 - 1;
          const ny = ((y + (sy + 0.5) / samples) / size) * 2 - 1;
          const distance = Math.hypot(nx, ny);
          if (distance > 0.92) continue;
          const isRing = Math.abs(distance - 0.56) <= 0.1 || distance <= 0.17;
          const color = isRing ? RING_COLOR : BRAND_COLOR;
          covered += 1;
          red += color[0];
          green += color[1];
          blue += color[2];
        }
      }

      if (covered === 0) continue;
      const offset = rowStart + 1 + x * 4;
      raw[offset] = Math.round(red / covered);
      raw[offset + 1] = Math.round(green / covered);
      raw[offset + 2] = Math.round(blue / covered);
      raw[offset + 3] = Math.round((255 * covered) / (samples * samples));
    }
  }

  return encodePng(size, size, raw);
}

function encodePng(width, height, raw) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  return Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let k = 0; k < 8; k++) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, checksum]);
}

for (const target of TARGETS) {
  buildTarget(target);
}
