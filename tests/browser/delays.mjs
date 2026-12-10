// Jeda 3 detik. Online: hitung mundur 3-2-1 di lobby sebelum game mulai. Solo: hitung mundur sebelum penudingan,
// dan lampu yang menyala masih bisa dimatikan untuk membatalkan. Di layar sungguhan.
// Server dan halaman memakai jeda aslinya di tes ini (di tes lain jeda dimatikan lewat READY_MS=0, LOCK_MS=0).
// Jalankan: node tests/browser/delays.mjs   (atau: npm run test:browser)
import { boot, sleep, until, CLOSE_RS, RS_SET } from './lib.mjs';
const { SP, openTab, kill } = await boot({ env: { READY_MS: '3000', LOCK_MS: '3000' } });

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const banner = `document.getElementById('banner').textContent`;
const vis = (id) => `!document.getElementById('${id}').classList.contains('hidden')`;
const PREP = (nick) => `localStorage.clear();localStorage.setItem('g24_lang','id');localStorage.setItem('g24_nick','${nick}');localStorage.setItem('g24_seenTut','1');localStorage.setItem('g24_seenProfile','1');localStorage.setItem('g24_mute','1');localStorage.setItem('g24_musicmute','1');location.reload()`;
try {
  // ---------- online: 3-2-1 di lobby ----------
  const O = await openTab(URL, 1100, 900, false, 1, { delays: true });
  await O.ev(PREP('Dina')); await sleep(1500);
  await O.ev(`document.getElementById('create').click()`);
  ok(await O.wait(vis('lobby'), 8000), 'online: masuk lobby');
  await O.ev(RS_SET('bots', 1)); await sleep(500); await O.ev(CLOSE_RS); await sleep(300);
  ok(await O.wait(`!document.getElementById('startRoom').disabled`, 8000), 'online: tombol Mulai aktif (1 manusia + bot)');
  await O.ev(`document.getElementById('startRoom').click()`);
  ok(await O.wait(`__session().view.phase==='ready'`, 5000), 'online: fase ready dimulai');
  ok(await O.ev(`${vis('countdown')} && ${vis('lobby')} && !${vis('game')}`), 'online: angka 3-2-1 tampil di atas lobby, layar game belum');
  const n1 = +(await O.text('#cdBig'));
  ok(n1 >= 1 && n1 <= 3, 'online: angka hitung mundur 1 sampai 3 (' + n1 + ')');
  ok(/Bersiap/.test(await O.text('#cdTxt')), 'online: tulisan "Bersiap"');
  ok(await O.wait(`__session().view.phase==='observe'`, 6000), 'online: setelah hitung mundur game mulai');
  ok(await O.ev(`${vis('game')} && !${vis('countdown')} && document.getElementById('cards').children.length===4 && __session().view.round===1`), 'online: layar game tampil, hitung mundur hilang, kartu dibagi');

  // ---------- solo: tidak ada hitung mundur awal ----------
  const A = await openTab(URL, 1100, 1000, false, 1, { delays: true });
  await A.ev(PREP('R')); await sleep(1500);
  ok(await A.ev(`G24.DELAYS.lock===3000`), 'solo: jeda sebelum menuding 3 detik');
  await A.ev(`document.getElementById('start').click()`); await sleep(300);
  await A.ev(`document.getElementById('soloGo').click()`); await sleep(600);
  ok(await A.ev(`__g24.phase==='observe' && __g24.round===1 && ${vis('game')} && !${vis('countdown')}`), 'solo: langsung ronde 1, tanpa hitung mundur awal');

  // ---------- solo: terkunci, kamu penuding ----------
  await A.ev(`__g24.players.forEach(function(p){ if (p.plan) p.plan.actions = []; })`);
  await A.ev(`[0,1,2].forEach(function(i){ __g24.setOn(i, true); })`); await sleep(400);
  ok(await A.ev(`__g24.phase==='lock' && __g24.accuser===3`), 'terkunci: fase lock, kamu penuding');
  const b2 = await A.ev(banner);
  ok(/Kamu yang menuding/.test(b2) && /Penudingan dalam/.test(b2) && /Matikan lampu/.test(b2) && !!(await A.ev(`document.getElementById('cdn')`)), 'terkunci: pengumuman dan hitung mundur tampil: ' + b2);
  ok(await A.ev(`document.getElementById('sw').disabled===true && document.getElementById('impBtn').disabled===true`), 'terkunci: kamu yang masih mati tidak bisa menyalakan lampu');
  ok(await A.ev(`document.getElementById('phaseLabel').textContent==='Terkunci'`), 'terkunci: label fase');
  await A.ev(`document.getElementById('sw').click()`); await sleep(100);
  ok(await A.ev(`__g24.phase==='lock' && __g24.players[3].on===false && __g24.accuser===3`), 'terkunci: menekan lampu yang mati tidak mengubah apa pun');
  ok(await until(async () => (await A.ev(`__g24.phase`)) === 'pick', 5000, 100), 'setelah 3 detik masuk penudingan');
  ok(await A.ev(`__g24.accuser===3 && !document.getElementById('banner').classList.contains('hidden')`), 'penudingan: penuding sama, kamu memilih');
  ok(await A.wait(`document.querySelectorAll('[data-pick]').length===3 && !/Terkunci/.test(document.getElementById('phaseLabel').textContent)`, 2000), 'penudingan: layar ikut berubah, ketiga bot bisa dipilih');
  await A.ev(`document.getElementById('seat1').click()`); await sleep(300);
  ok(await A.ev(`__g24.phase==='prove' && __g24.accused===1`), 'penudingan: kamu memilih Bot B, dia yang dituding (bukan dipilih otomatis)');

  // ---------- solo: kamu menyala, bot akan menuding, kamu membatalkan ----------
  await A.ev(`__session().again()`); await sleep(500);
  await A.ev(`__g24.players.forEach(function(p){ if (p.plan) p.plan.actions = []; })`);
  await A.ev(`__g24.pressured = true;`); // bot tidak ikut bluff sendiri, supaya tes ini tentu
  await A.ev(`__g24.setOn(3, true); __g24.setOn(0, true); __g24.setOn(1, true);`); await sleep(400);
  ok(await A.ev(`__g24.phase==='lock' && __g24.accuser===2`), 'batal: terkunci, bot C akan menuding');
  const b3 = await A.ev(banner);
  ok(/yang menuding/.test(b3) && !/Kamu yang menuding/.test(b3), 'batal: pengumuman menyebut bot: ' + b3);
  ok(await A.ev(`document.getElementById('sw').disabled===false && document.getElementById('impBtn').disabled===true`), 'batal: tombol Bisa jawab menyala (bisa dimatikan), Mustahil mati');
  ok(/Ketuk lampumu/.test(await A.text('.me-hint')), 'batal: petunjuk cara membatalkan');
  await A.ev(`document.getElementById('sw').click()`); await sleep(300);
  ok(await A.ev(`__g24.phase==='observe' && __g24.players[3].on===false && __g24.accuser===null`), 'batal: lampu dimatikan -> kembali mengamati');
  ok(await A.ev(`document.getElementById('sw').disabled===false && document.getElementById('banner').classList.contains('hidden')`), 'batal: tombol bisa dipakai lagi, pengumuman hilang');
  await sleep(3500);
  ok(await A.ev(`__g24.phase==='observe'`), 'batal: hitung mundur lama tidak jalan sendiri setelah dibatalkan');
  console.log('errors:', JSON.stringify([...O.errors, ...A.errors]));
  ok(O.errors.length === 0 && A.errors.length === 0, 'tanpa galat halaman');
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally { kill(); }
process.exit(fail > 0 ? 1 : 0);
