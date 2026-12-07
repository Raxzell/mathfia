// itch.io browser build: copies only the game files into dist/itch/ and zips them into dist/mathfia-itch.zip
// (index.html at the top of the zip, as itch.io wants). The copy of js/version.js points online play at the
// public server, because itch.io serves the page from its own address (https://html-classic.itch.zone).
//
// Run from the repo root:   npm run build:itch
// Other server:             ITCH_SERVER=https://example.com npm run build:itch
import {mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {deflateRawSync} from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// ITCH_OUT: other output folder (the browser test builds into tests/browser/out so dist/ keeps the real build)
const DIST = process.env.ITCH_OUT ? path.resolve(process.env.ITCH_OUT) : path.join(ROOT, 'dist');
const OUT = path.join(DIST, 'itch');
const ZIP = path.join(DIST, 'mathfia-itch.zip');
const SERVER = (process.env.ITCH_SERVER || 'https://mathfia.onrender.com').replace(/\/+$/, '');
// https only, except a server on this computer for tests
if (!/^(https:\/\/[A-Za-z0-9.-]+(:\d+)?|http:\/\/(127\.0\.0\.1|localhost):\d+)$/.test(SERVER)) throw new Error('ITCH_SERVER must be an https origin without a path: ' + SERVER);

// Same list as the files the server hands out (server/index.js STATIC). Nothing else goes in the zip.
const JS = ['version', 'fraction', 'cards', 'deck', 'solver', 'parser', 'combine', 'bot', 'game', 'blitz', 'i18n', 'sound', 'net', 'ui'];
const FILES = ['index.html', 'style.css', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', ...JS.map((f) => `js/${f}.js`)];

// every script and file the page asks for must be in the list
const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="(?!https?:|#|data:|\/)([^"]+)"/g)) { // "/" = the <base> for invite pages, not a file
  if (!FILES.includes(m[1])) throw new Error('index.html uses a file that is not in the build: ' + m[1]);
}

rmSync(OUT, {recursive: true, force: true});
const entries = [];
for (const f of FILES) {
  let buf = readFileSync(path.join(ROOT, f));
  if (f === 'js/version.js') {
    const src = buf.toString('utf8');
    if (!/G\.SERVER = '';/.test(src)) throw new Error("js/version.js has no line G.SERVER = '';");
    buf = Buffer.from(src.replace("G.SERVER = '';", `G.SERVER = '${SERVER}';`), 'utf8');
  }
  mkdirSync(path.dirname(path.join(OUT, f)), {recursive: true});
  writeFileSync(path.join(OUT, f), buf);
  entries.push({name: f, data: buf});
}

// ---- minimal zip writer (deflate), no packages needed ----
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const now = new Date();
const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
const locals = [], centrals = [];
let offset = 0;
for (const e of entries) {
  const name = Buffer.from(e.name, 'utf8'), comp = deflateRawSync(e.data, {level: 9}), crc = crc32(e.data);
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
  lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12); lh.writeUInt32LE(crc, 14);
  lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(e.data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
  const ch = Buffer.alloc(46);
  ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
  ch.writeUInt16LE(dosTime, 12); ch.writeUInt16LE(dosDate, 14); ch.writeUInt32LE(crc, 16);
  ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(e.data.length, 24); ch.writeUInt16LE(name.length, 28);
  ch.writeUInt32LE(offset, 42);
  locals.push(lh, name, comp);
  centrals.push(ch, name);
  offset += lh.length + name.length + comp.length;
}
const cd = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
writeFileSync(ZIP, Buffer.concat([...locals, cd, end]));

const kb = (readFileSync(ZIP).length / 1024).toFixed(0);
console.log(`itch build: ${entries.length} files, server ${SERVER}`);
console.log(`  folder ${path.relative(ROOT, OUT)}`);
console.log(`  zip    ${path.relative(ROOT, ZIP)} (${kb} KB)`);
