// Form masukan sampai tersimpan di server
// Jalankan: node tests/browser/feedback.mjs   (atau: npm run test:browser)
import { boot, sleep, until } from './lib.mjs';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const FB_FILE = join(tmpdir(), 'mathfia-feedback-test-' + process.pid + '.jsonl');
const { SP, openTab, kill } = await boot({ env: { FEEDBACK_FILE: FB_FILE } });

const URL = `http://127.0.0.1:${SP}/`;
const FILE = FB_FILE;
if (existsSync(FILE)) rmSync(FILE);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

// --- bantuan untuk lembar pengaturan room (UI baru)
const OPEN_RS = `(function(){var o=document.getElementById('overlay');if(o.classList.contains('hidden'))document.getElementById('openRoomSet').click();return true})()`;
const CLOSE_RS = `(function(){var c=document.querySelector('#sheet [data-close]');if(c)c.click();return true})()`;
const RS_SET = (k, v) => `(function(){var o=document.getElementById('overlay');if(o.classList.contains('hidden'))document.getElementById('openRoomSet').click();document.querySelector('#sheet [data-set="${k}"][data-val="${v}"]').click();return true})()`;
try {
  const A = await openTab(URL, 1100, 1300);
  ok(await A.ev(`!document.getElementById('fbMenu').classList.contains('hidden') && document.getElementById('fbOpts').classList.contains('hidden')`), 'menu: tombol masukan di baris bawah, tidak dobel di Pengaturan');
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(200);
  await A.ev(`document.getElementById('fbOpts').click()`); await sleep(300);
  ok(await A.ev(`document.getElementById('optsOverlay').classList.contains('hidden') && !!document.getElementById('fbForm')`), 'dari Pengaturan: lembar pengaturan tutup, form terbuka');
  ok(await A.ev(`!!document.querySelector('input[name=conn]') && !!document.querySelector('input[name=bots]')`), 'belum pernah main: pertanyaan koneksi dan bot dua-duanya ada');
  ok(await A.ev(`document.getElementById('fbTech').classList.contains('hidden')`), 'bagian teknis tersembunyi di awal');
  await A.ev(`document.getElementById('overlay').click()`); await sleep(200);
  ok(await A.ev(`!!document.getElementById('fbForm')`), 'klik di luar tidak menutup form');
  await A.ev(`document.getElementById('fbSend').click()`); await sleep(200);
  ok((await A.ev(`document.getElementById('fbErr').textContent`)).length > 0, 'kirim tanpa bintang: muncul pesan');
  await A.ev(`document.querySelector('input[name=rating][value="4"]').click()`); await sleep(100);
  ok(await A.ev(`document.querySelectorAll('#fbStars .fb-star.on').length===4`), '4 bintang menyala');
  await A.ev(`document.querySelector('input[name=dev][value=yes]').click()`); await sleep(100);
  ok(await A.ev(`!document.getElementById('fbTech').classList.contains('hidden')`), 'developer: bagian teknis muncul');
  await A.ev(`document.querySelector('input[name=dev][value=no]').click()`); await sleep(100);
  ok(await A.ev(`document.getElementById('fbTech').classList.contains('hidden')`), 'bukan developer: bagian teknis hilang lagi');
  await A.ev(`document.querySelector('input[name=dev][value=yes]').click()`);
  await A.ev(`document.querySelector('input[name=wish][value=other]').click()`); await sleep(100);
  ok(await A.ev(`!document.querySelector('.fb-other').classList.contains('hidden')`), 'Lainnya: kolom teks muncul');
  await A.ev(`(function(){var f=document.getElementById('fbForm');f.elements.wishOther.value='mode turnamen';f.elements.bug.value='tes bug';f.elements.notes.value='catatan';
    document.querySelector('input[name=sync][value=drift]').click();document.querySelector('input[name=ui][value=ace]').click();document.querySelector('input[name=balance][value=impossible]').click()})()`);
  await A.shot('fb-form', true);
  await A.ev(`document.getElementById('fbSend').click()`); await sleep(1200);
  ok(await A.ev(`!!document.querySelector('.fb-done')`), 'terkirim: layar terima kasih');
  await A.shot('fb-done');
  const rec = JSON.parse(readFileSync(FILE, 'utf8').trim().split('\n').pop());
  ok(rec.rating === 4 && rec.dev === 'yes' && rec.sync[0] === 'drift' && rec.notes === 'catatan' && rec.ui === 'ace' && rec.wishOther === 'mode turnamen' && rec.bug === 'tes bug', 'server menyimpan jawaban');
  ok(rec.meta.device === 'desktop' && rec.meta.vw === 1100 && rec.meta.lang === 'id' && rec.meta.mode === 'solo' && /Chrome/.test(rec.meta.ua) && rec.meta.version, 'metadata ikut: perangkat, layar, bahasa, mode, userAgent');
  ok(JSON.stringify(rec).indexOf('g24_') < 0 && rec.meta.token === undefined, 'tanpa token atau isi penyimpanan');

  // HP + online: dari layar akhir game, koneksi tampil, bot tidak
  const M = await openTab(URL, 390, 844, true);
  await M.ev(`localStorage.setItem('g24_nick','Ana');document.getElementById('create').click()`); await sleep(1300);
  await M.ev(RS_SET('bots', 1)); await sleep(400); await M.ev(CLOSE_RS); await sleep(200);
  await M.ev(`document.getElementById('startRoom').click()`); await sleep(1300);
  await M.ev(`document.getElementById('openOpts').click()`); await sleep(200);
  await M.ev(`document.getElementById('fbOpts').click()`); await sleep(300);
  ok(await M.ev(`!!document.querySelector('.fb-note') && !!document.querySelector('input[name=conn]') && !document.querySelector('input[name=bots]')`), 'online di tengah game: ada peringatan, ada koneksi, tanpa bot');
  await M.ev(`document.querySelector('input[name=rating][value="5"]').click();document.querySelector('input[name=dev][value=no]').click();document.querySelector('input[name=conn][value=lag]').click()`);
  await M.shot('fb-form-hp');
  await M.ev(`document.getElementById('fbSend').click()`); await sleep(1200);
  const rec2 = JSON.parse(readFileSync(FILE, 'utf8').trim().split('\n').pop());
  ok(rec2.conn === 'lag' && rec2.meta.mode === 'online' && /^[A-Z0-9]{5}$/.test(rec2.meta.room) && rec2.meta.players === 2 && rec2.meta.bots === 1 && rec2.meta.device === 'mobile' && rec2.meta.conn === 'connected' && rec2.meta.phase === 'observe', 'online: metadata room, pemain, bot, koneksi, fase');
  ok(rec2.sync === undefined, 'bukan developer: tanpa jawaban teknis');
  console.log('errors:', JSON.stringify([...A.errors, ...M.errors]));
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally {
  kill();
}
process.exit(typeof fail === 'number' && fail > 0 ? 1 : 0);
