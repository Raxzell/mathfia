// itch.io build: the zipped game, opened from another address than the game server, still plays online.
// Builds into tests/browser/out/itch with the local test server as its server, serves it from http://localhost:<port>
// (a different origin from the game server at 127.0.0.1), then checks the room list, a room, and the feedback form.
// Jalankan: node tests/browser/itch-build.mjs   (atau: npm run test:browser)
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boot, sleep } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

// static server for the build (like itch.io's file host), on its own port
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
let DIR = '';
const files = createServer((req, res) => {
  const p = decodeURIComponent((req.url || '/').split('?')[0]);
  const f = path.join(DIR, p === '/' ? 'index.html' : p);
  if (!f.startsWith(DIR) || !existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((r) => files.listen(0, '127.0.0.1', r));
const FP = files.address().port, PAGE = `http://localhost:${FP}`;

const { SP, openTab, kill } = await boot({ env: { ALLOWED_ORIGINS: PAGE } });
const GAME = `http://127.0.0.1:${SP}`;
try {
  const outDir = path.join(HERE, 'out', 'itch-build');
  const b = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-itch.mjs')], { env: { ...process.env, ITCH_SERVER: GAME, ITCH_OUT: outDir }, encoding: 'utf8' });
  ok(b.status === 0 && /19 files/.test(b.stdout), 'build: zip dibuat dengan 19 file');
  DIR = path.join(outDir, 'itch');
  ok(readFileSync(path.join(DIR, 'js', 'version.js'), 'utf8').indexOf(`G.SERVER = '${GAME}'`) >= 0, 'build: version.js menunjuk ke server game');
  ok(readFileSync(path.join(ROOT, 'js', 'version.js'), 'utf8').indexOf("G.SERVER = '';") >= 0, 'build: file asli tidak berubah');

  const A = await openTab(PAGE + '/', 1000, 760);
  await A.ev(`localStorage.setItem('g24_lang','en');localStorage.setItem('g24_nick','Itch');localStorage.setItem('g24_seenTut','1');localStorage.setItem('g24_seenProfile','1');localStorage.setItem('g24_mute','1');localStorage.setItem('g24_musicmute','1');location.reload()`);
  await sleep(1500);
  ok(await A.ev(`location.origin`) === PAGE && await A.ev(`G24.SERVER`) === GAME, 'itch: halaman dari alamat lain, server tetap');
  ok(await A.ev(`fetch(G24.SERVER + '/api/rooms').then(function(r){return r.ok}).catch(function(){return false})`), 'itch: daftar room terbaca lintas situs (CORS)');
  ok(await A.ev(`!document.getElementById('fbMenu').classList.contains('hidden')`), 'itch: tombol masukan tampil');

  // a room opens over the socket and the invite link points to the game server
  await A.ev(`document.getElementById('create').click()`);
  let code = '';
  for (let i = 0; i < 40 && !/^[A-Z0-9]{5}$/.test(code); i++) { await sleep(200); code = ((await A.text('#lobbyCode').catch(() => '')) || '').trim(); }
  ok(/^[A-Z0-9]{5}$/.test(code), 'itch: room dibuat lewat socket (' + code + ')');
  ok(await A.ev(`location.pathname`) === '/', 'itch: alamat halaman tidak diubah ke /r/KODE');
  const list = await (await fetch(`${GAME}/api/rooms`)).json();
  ok(Array.isArray(list.rooms), 'itch: server tetap menjawab');
  await A.shot('itch-lobby');

  // the feedback form posts across sites (preflight + POST)
  const fb = await A.ev(`fetch(G24.SERVER + '/api/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rating:5,dev:'no',bug:'itch test'})}).then(function(r){return r.status}).catch(function(){return 0})`);
  ok(fb === 200, 'itch: masukan terkirim lintas situs (' + fb + ')');
  ok(A.errors.length === 0, 'itch: tanpa galat di halaman ' + A.errors.join(' | '));
} finally {
  kill();
  files.close();
}
console.log(pass + ' lulus, ' + fail + ' gagal');
process.exit(fail ? 1 : 0);
