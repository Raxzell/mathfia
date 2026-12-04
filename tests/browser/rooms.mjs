// Room: buat, gabung lewat kode dan link, daftar room, dua room bersamaan
// Jalankan: node tests/browser/rooms.mjs   (atau: npm run test:browser)
import { boot, sleep, until, OPEN_RS, CLOSE_RS, RS_SET, ROOT } from './lib.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { SP, openTab, kill } = await boot();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

const URL = `http://127.0.0.1:${SP}/`;
try {
  // ---- Ana membuat room public
  const A = await openTab(URL);
  await A.ev(`document.getElementById('goOnline').click()`);
  ok(await A.ev(`document.getElementById('rooms').textContent.indexOf('Belum ada room terbuka')>=0`) || await A.wait(`document.getElementById('rooms').textContent.indexOf('Belum ada room terbuka')>=0`), 'menu: daftar room kosong');
  await A.click('#create');
  ok(await A.wait(`!!document.getElementById('profMsg') && document.getElementById('profMsg').textContent.indexOf('Isi nama')>=0`), 'create tanpa nama: lembar profil minta isi nama');
  await A.ev(`document.querySelector('#sheet [data-close]').click()`);
  await A.ev(`localStorage.setItem('g24_nick','Ana')`);
  await A.click('#create');
  ok(await A.wait(`!document.getElementById('lobby').classList.contains('hidden')`), 'A: lobby tampil');
  ok((await A.text('#lobbyKind')) === 'Pribadi', 'A: room baru bawaannya Pribadi');
  await A.ev(RS_SET('listed', 'true')); await A.ev(CLOSE_RS); await sleep(500);
  const code = await A.text('#lobbyCode');
  ok(/^[A-HJKMNP-Z2-9]{5}$/.test(code), 'A: kode room tampil: ' + code);
  ok((await A.text('#lobbyKind')) === 'Terbuka', 'A: label Terbuka');
  ok(await A.ev(`location.pathname`) === '/r/' + code, 'A: URL jadi /r/' + code);
  await A.shot('3b-lobby');

  // Bagikan: headless tanpa navigator.share -> salin link
  await A.ev(`window.__copied=null; Object.defineProperty(navigator,'share',{value:undefined,configurable:true}); navigator.clipboard.writeText=function(t){window.__copied=t;return Promise.resolve()}`);
  await A.click('#share');
  ok(await A.wait(`window.__copied!==null`), 'Bagikan: menyalin sesuatu');
  ok(await A.ev(`window.__copied`) === `http://127.0.0.1:${SP}/r/${code}`, 'Bagikan: link /r/KODE yang disalin');
  ok((await A.text('#lobbyMsg')).indexOf('Link disalin') >= 0, 'Bagikan: pesan "Link disalin"');
  await A.ev(`window.__copied=null`);
  await A.click('#copyCode');
  ok(await A.wait(`window.__copied!==null`) && await A.ev(`window.__copied`) === code, 'Salin kode: kode saja');

  // Bagikan dengan navigator.share (HP)
  await A.ev(`window.__shared=null; Object.defineProperty(navigator,'share',{value:function(d){window.__shared=d;return Promise.resolve()},configurable:true})`);
  await A.click('#share');
  ok(await A.wait(`window.__shared!==null`), 'Bagikan HP: memanggil navigator.share');
  const sh = await A.ev(`JSON.stringify(window.__shared)`).then(JSON.parse);
  ok(sh.url === `http://127.0.0.1:${SP}/r/${code}` && sh.text.indexOf(code) >= 0 && sh.title === 'Mathfia', 'Bagikan HP: url dan teks benar');

  // ---- Budi melihat daftar, lalu masuk dari daftar
  const B = await openTab(URL);
  await B.ev(`document.getElementById('goOnline').click()`);
  ok(await B.wait(`document.querySelector('#rooms .room-row')!==null`, 8000), 'B: room public tampil di daftar');
  ok((await B.text('#rooms .room-code')) === code && (await B.text('#rooms .room-host')).indexOf('Ana') >= 0 && (await B.text('#rooms .room-count')) === '1/2', 'B: baris daftar: kode, tuan rumah, 1/2');
  await B.shot('3b-menu-list');
  await B.ev(`localStorage.setItem('g24_nick','Budi')`);
  await B.click('#rooms [data-room]');
  await A.wait("!document.getElementById('startRoom').disabled");
  await A.click('#startRoom');
  ok(await B.wait(`!document.getElementById('game').classList.contains('hidden')`), 'B: masuk dari daftar, game mulai');
  ok(await A.wait(`!document.getElementById('game').classList.contains('hidden')`), 'A: game mulai');
  ok(await A.ev(`location.pathname`) === '/r/' + code, 'A: URL tetap /r/KODE saat main');
  ok((await A.text('.seat .name')) === 'Budi' && (await B.text('.seat .name')) === 'Ana', 'nama lawan benar');

  // ---- Cici dibuka lewat link undangan ke room yang sudah jalan -> ditolak
  const C = await openTab(URL + 'r/' + code.toLowerCase());
  ok(await C.ev(`document.getElementById('code').value`) === code, 'link undangan: kolom kode terisi (huruf besar)');
  ok((await C.text('#onlineMsg')).indexOf(code) >= 0, 'link undangan: pesan sebut kode');
  ok(await C.ev(`getComputedStyle(document.body).backgroundColor!=='rgba(0, 0, 0, 0)'`) && await C.ev(`document.querySelectorAll('link[rel=stylesheet]').length>=1 && typeof G24.Session==='object'`), 'link undangan: CSS dan JS termuat dari /r/');
  await C.ev(`localStorage.removeItem('g24_nick')`);
  await C.click('#joinCode');
  ok(await C.wait(`!!document.getElementById('profMsg') && document.getElementById('profMsg').textContent.indexOf('Isi nama')>=0`), 'link undangan: tanpa nama, lembar profil terbuka dan minta isi nama');
  await C.type('#profName', 'Cici');
  await C.click('#profSave'); // simpan lalu lanjut gabung
  ok(await C.wait(`document.getElementById('onlineMsg').textContent.indexOf('sudah mulai')>=0`), 'link undangan: room yang sudah jalan ditolak');
  await C.shot('3b-invite');

  // kode salah
  await C.type('#code', 'ZZZZZ');
  await C.click('#joinCode');
  ok(await C.wait(`document.getElementById('onlineMsg').textContent.indexOf('tidak ketemu')>=0`), 'kode tidak ada: pesan jelas');
  await C.type('#code', 'ab');
  await C.click('#joinCode');
  ok(await C.wait(`document.getElementById('onlineMsg').textContent.indexOf('5 huruf')>=0`), 'kode pendek: pesan jelas');

  // ---- Room private: tidak tampil di daftar, masuk lewat kode
  await C.ev(`localStorage.setItem('g24_nick','Cici')`);
  await C.click('#create');
  ok(await C.wait(`!document.getElementById('lobby').classList.contains('hidden')`), 'C: buat room private');
  const code2 = await C.text('#lobbyCode');
  ok((await C.text('#lobbyKind')) === 'Pribadi' && code2 !== code, 'C: label Pribadi, kode lain');
  const D = await openTab(URL);
  await D.ev(`document.getElementById('goOnline').click()`);
  await sleep(1500);
  ok(await D.ev(`document.querySelectorAll('#rooms .room-row').length`) === 0, 'D: room private tidak tampil di daftar');
  await D.ev(`localStorage.setItem('g24_nick','Dani')`);
  await D.type('#code', code2.toLowerCase());
  await D.click('#joinCode');
  await C.wait("!document.getElementById('startRoom').disabled");
  await C.click('#startRoom');
  ok(await D.wait(`!document.getElementById('game').classList.contains('hidden')`), 'D: masuk room private lewat kode');
  ok(await C.wait(`!document.getElementById('game').classList.contains('hidden')`), 'C: game mulai');

  // dua room main bersamaan: Ana menyalakan saklar, Cici tidak terpengaruh
  await A.click('#sw');
  ok(await B.wait(`document.querySelector('#bots [data-pick]')!==null && !document.querySelector('#me [data-pick]')`), 'room 1: aksi Ana sampai ke Budi');
  ok(await C.ev(`document.getElementById('sw').getAttribute('aria-checked')`) === 'false' && await D.ev(`document.querySelector('.seat .lamp').className.indexOf('on')<0`), 'room 2: tidak terpengaruh');

  // Cici keluar lewat Menu -> URL kembali ke /
  await C.click('#toMenu');
  ok(await C.wait(`!document.getElementById('menu').classList.contains('hidden')`), 'C: kembali ke menu');
  ok(await C.ev(`location.pathname`) === '/', 'C: URL kembali ke /');

  // solo masih jalan
  const E = await openTab(URL);
  await E.ev(`document.getElementById('start').click();document.getElementById('soloGo').click();document.getElementById('soloGo').click();true`);
  ok(await E.wait(`!document.getElementById('game').classList.contains('hidden')`) && await E.ev(`document.querySelectorAll('.seat').length`) === 3, 'solo: tetap jalan');

  // lobby: pembuat batal -> room hilang dari daftar
  const F = await openTab(URL);
  await F.ev(`localStorage.setItem('g24_nick','Fira')`); 
  await F.click('#create');
  await F.wait(`!document.getElementById('lobby').classList.contains('hidden')`);
  await F.ev(RS_SET('listed', 'true')); await F.ev(CLOSE_RS); await sleep(500);
  const code3 = await F.text('#lobbyCode');
  const G2 = await openTab(URL);
  await G2.click('#goOnline');
  ok(await G2.wait(`document.getElementById('rooms').textContent.indexOf(${JSON.stringify(code3)})>=0`, 8000), 'G: room Fira tampil');
  await F.click('#lobbyLeave');
  ok(await G2.wait(`document.getElementById('rooms').textContent.indexOf(${JSON.stringify(code3)})<0`, 8000), 'G: room hilang setelah Fira batal');

  // tampilan HP
  const M = await openTab(URL, 390, 1100);
  await M.ev(`localStorage.setItem('g24_nick','Mia')`);
  await M.shot('3b-menu-mobile');
  await M.click('#create');
  await M.wait(`!document.getElementById('lobby').classList.contains('hidden')`);
  await M.shot('3b-lobby-mobile');
  ok(await M.ev(`document.documentElement.scrollWidth<=window.innerWidth+1`), 'HP: tidak ada geser samping di lobby');
  await M.click('#lobbyLeave');
  await M.shot('3b-menu-mobile2');
  ok(await M.ev(`document.documentElement.scrollWidth<=window.innerWidth+1`), 'HP: tidak ada geser samping di menu');

  for (const [n, t] of Object.entries({ A, B, C, D, E, F, G2, M })) ok(t.errors.length === 0, n + ': tanpa error JS ' + JSON.stringify(t.errors));
  [A, B, C, D, E, F, G2, M].forEach((t) => t.close());

  // dari file: online tidak jalan, solo jalan
  const FL = await openTab(pathToFileURL(path.join(ROOT, 'index.html')).href);
  await FL.ev(`localStorage.setItem('g24_nick','Fil')`);
  await FL.click('#create');
  ok(await FL.wait(`document.getElementById('onlineMsg').textContent.indexOf('file')>=0`), 'file://: pesan "tidak jalan dari file"');
  ok(await FL.ev(`document.querySelector('#rooms').textContent===''`), 'file://: tanpa daftar room');
  FL.close();
} catch (e) {
  fail++; console.log('ERROR:', e.message);
} finally {
  console.log(pass + ' lulus, ' + fail + ' gagal');
  kill();
  process.exit(fail ? 1 : 0);
}



