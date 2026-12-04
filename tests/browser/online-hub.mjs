// Layar Main online: tiga pilihan, Cari room, Pakai kode
// Jalankan: node tests/browser/online-hub.mjs   (atau: npm run test:browser)
import { boot, sleep, until } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

// --- bantuan untuk lembar pengaturan room (UI baru)
const OPEN_RS = `(function(){var o=document.getElementById('overlay');if(o.classList.contains('hidden'))document.getElementById('openRoomSet').click();return true})()`;
const CLOSE_RS = `(function(){var c=document.querySelector('#sheet [data-close]');if(c)c.click();return true})()`;
const RS_SET = (k, v) => `(function(){var o=document.getElementById('overlay');if(o.classList.contains('hidden'))document.getElementById('openRoomSet').click();document.querySelector('#sheet [data-set="${k}"][data-val="${v}"]').click();return true})()`;
const vis = (id) => `!document.getElementById('${id}').classList.contains('hidden')`;
try {
  // Dua room terbuka dulu (Budi normal, Sari cepat), supaya daftar berisi.
  const H1 = await openTab(URL, 800, 700);
  await H1.ev(`localStorage.setItem('g24_nick','Budi');localStorage.setItem('g24_char','1');document.getElementById('create').click()`); await sleep(1300);
  await H1.ev(RS_SET('listed', 'true')); await H1.ev(CLOSE_RS); await sleep(400);
  const H2 = await openTab(URL, 800, 700);
  await H2.ev(`localStorage.setItem('g24_nick','Sari');localStorage.setItem('g24_char','4');document.getElementById('create').click()`); await sleep(1300);
  await H2.ev(RS_SET('listed', 'true')); await sleep(300);
  await H2.ev(RS_SET('seconds', 45)); await sleep(300);
  await H2.ev(RS_SET('seats', 3)); await sleep(300); await H2.ev(CLOSE_RS);

  const A = await openTab(URL, 1100, 820);
  await A.ev(`localStorage.setItem('g24_nick','Raxzell');localStorage.setItem('g24_char','0');location.reload()`); await sleep(1500);
  await A.ev(`document.getElementById('goOnline').click()`); await sleep(1500);
  ok(await A.ev(`${vis('onHub')} && !${vis('onFind')} && !${vis('onCode')} && document.getElementById('menu').classList.contains('online-mode')`), 'online: layar awal 3 pilihan, adegan menu disembunyikan');
  ok(await A.ev(`getComputedStyle(document.getElementById('scene')).display==='none' && getComputedStyle(document.querySelector('.menu .hero')).display==='none'`), 'online: judul dan meja tidak tampil');
  ok(await A.ev(`document.getElementById('findCount').textContent==='2' && document.getElementById('profileMini').textContent.indexOf('Raxzell')>=0`), 'online: lencana Cari room = 2, profil kecil berisi nama');
  await A.shot('5c-hub-pc');
  await A.ev(`document.getElementById('goFind').click()`); await sleep(1200);
  ok(await A.ev(`${vis('onFind')} && document.getElementById('onlineTitle').textContent==='Cari room' && document.querySelectorAll('#rooms .room-row').length===2`), 'Cari room: 2 room tampil');
  ok(await A.ev(`document.getElementById('rooms').textContent.indexOf('Budi')>=0 && document.getElementById('rooms').textContent.indexOf('45 dtk')>=0 && document.getElementById('rooms').textContent.indexOf('90 dtk')>=0`), 'Cari room: nama tuan rumah dan detik tampil');
  await A.shot('5c-find-pc');
  await A.ev(`document.querySelector('[data-rspeed="fast"]').click()`); await sleep(200);
  ok(await A.ev(`document.querySelectorAll('#rooms .room-row').length===1 && document.getElementById('rooms').textContent.indexOf('Sari')>=0`), 'saring Cepat: hanya room Sari');
  await A.ev(`document.querySelector('[data-rspeed="relax"]').click()`); await sleep(200);
  ok((await A.ev(`document.getElementById('rooms').textContent`)).indexOf('Tidak ada room') >= 0, 'saring Santai: pesan tidak ada room');
  await A.ev(`document.querySelector('[data-rspeed="all"]').click()`); await sleep(200);
  await A.ev(`document.getElementById('onlineBack').click()`); await sleep(200);
  ok(await A.ev(`${vis('onHub')}`), 'Kembali dari Cari room ke layar awal');
  await A.ev(`document.getElementById('goCode').click()`); await sleep(300);
  ok(await A.ev(`${vis('onCode')} && document.activeElement.id==='code'`), 'Pakai kode: kolom kode langsung aktif');
  const code = await H1.ev(`document.getElementById('lobbyCode').textContent`);
  await A.ev(`(function(){var c=document.getElementById('code');c.value='${code.toLowerCase().slice(0, 3)}';c.dispatchEvent(new Event('input'))})()`); await sleep(100);
  ok(await A.ev(`document.querySelectorAll('#codeCells .cells i.full').length===3 && document.querySelector('#codeCells .cells i').textContent==='${code[0]}'`), 'kotak kode terisi huruf besar');
  await A.shot('5c-code-pc');
  await A.ev(`(function(){var c=document.getElementById('code');c.value='${code}';c.dispatchEvent(new Event('input'));c.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))})()`); await sleep(1500);
  ok(await A.ev(`${vis('lobby')} && document.getElementById('lobbyCode').textContent==='${code}'`), 'Enter di kotak kode: masuk room Budi');
  await A.ev(`document.getElementById('lobbyLeave').click()`); await sleep(500);
  ok(await A.ev(`${vis('onHub')} && document.getElementById('menu').classList.contains('online-mode')`), 'keluar room: kembali ke layar awal online');
  await A.ev(`document.getElementById('onlineBack').click()`); await sleep(200);
  ok(await A.ev(`${vis('menuMain')} && !document.getElementById('menu').classList.contains('online-mode')`), 'Kembali dari layar awal: menu utama dengan meja');

  const M = await openTab(URL, 390, 844, true);
  await M.ev(`localStorage.setItem('g24_nick','Raxzell');document.getElementById('goOnline').click()`); await sleep(1200);
  await M.shot('5c-hub-hp', true);
  await M.ev(`document.getElementById('goFind').click()`); await sleep(1000);
  await M.shot('5c-find-hp', true);
  // Link undangan langsung ke Pakai kode
  const I = await openTab(URL + 'r/' + code, 390, 844, true);
  ok(await I.ev(`${vis('onCode')} && document.getElementById('code').value==='${code}'`), 'link undangan: layar Pakai kode, kode terisi');
  console.log('errors:', JSON.stringify([...A.errors, ...M.errors, ...I.errors]));
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally { kill(); }
process.exit(typeof fail === 'number' && fail > 0 ? 1 : 0);
