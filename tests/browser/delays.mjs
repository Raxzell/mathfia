// Jeda 3 detik: sebelum ronde 1 (Bersiap) dan sebelum penudingan (penuding terkunci). Solo, di layar sungguhan.
// Server dan halaman memakai jeda aslinya di tes ini (di tes lain jeda dimatikan lewat READY_MS=0, LOCK_MS=0).
// Jalankan: node tests/browser/delays.mjs   (atau: npm run test:browser)
import { boot, sleep, until } from './lib.mjs';
const { SP, openTab, kill } = await boot({ env: { READY_MS: '3000', LOCK_MS: '3000' } });

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const banner = `document.getElementById('banner').textContent`;
try {
  const A = await openTab(URL, 1100, 1000, false, 1, { delays: true });
  await A.ev(`localStorage.clear();localStorage.setItem('g24_lang','id');localStorage.setItem('g24_nick','R');localStorage.setItem('g24_seenTut','1');localStorage.setItem('g24_seenProfile','1');localStorage.setItem('g24_mute','1');localStorage.setItem('g24_musicmute','1');location.reload()`);
  await sleep(1500);
  ok(await A.ev(`G24.DELAYS.ready===3000 && G24.DELAYS.lock===3000`), 'jeda: halaman memakai 3 detik');

  // --- sebelum ronde 1
  await A.ev(`document.getElementById('start').click()`); await sleep(300);
  await A.ev(`document.getElementById('soloGo').click()`); await sleep(500);
  ok(await A.ev(`__g24.phase==='ready' && __g24.round===0`), 'Bersiap: fase ready, ronde belum jalan');
  ok(await A.ev(`!document.getElementById('game').classList.contains('hidden') && document.getElementById('cards').children.length===0`), 'Bersiap: layar game tampil, belum ada kartu');
  const b1 = await A.ev(banner);
  ok(/Bersiap/.test(b1) && /Ronde 1 mulai dalam/.test(b1) && !!(await A.ev(`document.getElementById('cdn')`)), 'Bersiap: pengumuman dan hitung mundur tampil: ' + b1);
  const n1 = +(await A.text('#cdn'));
  ok(n1 >= 1 && n1 <= 3, 'Bersiap: angka hitung mundur 1 sampai 3 (' + n1 + ')');
  ok(await A.ev(`document.getElementById('sw').disabled===true && document.getElementById('phaseLabel').textContent==='Bersiap'`), 'Bersiap: saklar mati, label fase "Bersiap"');
  const seen = await until(async () => (await A.ev(`__g24.phase`)) === 'observe', 5000, 100);
  ok(seen && await A.ev(`__g24.round===1 && __g24.cards.length===4 && document.getElementById('cards').children.length===4`), 'ronde 1 mulai setelah hitung mundur, kartu dibagi');
  ok(await A.ev(`document.getElementById('sw').disabled===false`), 'ronde 1: saklar menyala lagi');

  // --- sebelum penudingan: bot diam, tiga bot menyala, tinggal kamu yang OFF
  await A.ev(`__g24.players.forEach(function(p){ if (p.plan) p.plan.actions = []; })`);
  await A.ev(`[0,1,2].forEach(function(i){ __g24.setOn(i, true); })`); await sleep(400);
  ok(await A.ev(`__g24.phase==='lock' && __g24.accuser===3`), 'Terkunci: fase lock, kamu penuding');
  const b2 = await A.ev(banner);
  ok(/Kamu yang menuding/.test(b2) && /Penudingan dalam/.test(b2) && !!(await A.ev(`document.getElementById('cdn')`)), 'Terkunci: pengumuman dan hitung mundur tampil: ' + b2);
  ok(await A.ev(`document.getElementById('sw').disabled===true && document.getElementById('impBtn').disabled===true`), 'Terkunci: kedua tombol lampu mati');
  ok(await A.ev(`document.getElementById('phaseLabel').textContent==='Terkunci'`), 'Terkunci: label fase');
  await A.ev(`document.getElementById('sw').click()`); await sleep(100);
  ok(await A.ev(`__g24.phase==='lock' && __g24.players[3].on===false && __g24.accuser===3`), 'Terkunci: menekan lampu tidak mengubah apa pun');
  ok(await until(async () => (await A.ev(`__g24.phase`)) === 'pick', 5000, 100), 'setelah 3 detik masuk penudingan');
  ok(await A.ev(`__g24.accuser===3 && !document.getElementById('banner').classList.contains('hidden')`), 'penudingan: penuding sama, kamu memilih');
  console.log('errors:', JSON.stringify(A.errors));
  ok(A.errors.length === 0, 'tanpa galat halaman');
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally { kill(); }
process.exit(fail > 0 ? 1 : 0);
