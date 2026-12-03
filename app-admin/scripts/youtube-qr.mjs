// QR Code para os vídeos do YouTube (@eafitapp): leva quem assiste direto ao app.
// O link vai com ?origem=youtube, então os cadastros aparecem como "YouTube" na contagem de visitas.
//
//   node app-admin/scripts/youtube-qr.mjs                      → app-admin/music/../youtube-qr.png
//   URL="https://eafit.com.br/app/?origem=youtube" OUT="qr.png" node app-admin/scripts/youtube-qr.mjs
//
// PNG preto sobre branco, com margem de 4 módulos (exigida pelos leitores), sem serviço externo.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// A biblioteca já é dependência do app (app-react/src/lib/qr.js).
const qrcode = createRequire(join(root, 'app-react', 'package.json'))('qrcode-generator');

export const YOUTUBE_URL = 'https://eafit.com.br/app/?origem=youtube';

export function qrMatrix(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// PNG em tons de cinza (8 bits): 0 = módulo escuro, 255 = fundo.
export function qrPng(text, scale = 16, quiet = 4) {
  const m = qrMatrix(text);
  const size = (m.length + quiet * 2) * scale;
  const rowLen = size + 1; // 1 byte de filtro por linha
  const raw = Buffer.alloc(rowLen * size, 255);
  for (let y = 0; y < size; y++) {
    raw[y * rowLen] = 0;
    const r = Math.floor(y / scale) - quiet;
    if (r < 0 || r >= m.length) continue;
    for (let x = 0; x < size; x++) {
      const c = Math.floor(x / scale) - quiet;
      if (c >= 0 && c < m.length && m[r][c]) raw[y * rowLen + 1 + x] = 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 0; // 8 bits, cinza
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const url = process.env.URL || YOUTUBE_URL;
  const out = resolve(process.env.OUT || join(root, 'marketing', 'youtube-qr.png'));
  writeFileSync(out, qrPng(url));
  console.log('ok', out, url);
}
