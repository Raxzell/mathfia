// Keamanan di browser: CSP tidak memblokir apa pun yang dipakai game, dan tidak ada galat JS di semua layar utama
// Jalankan: node tests/browser/security.mjs   (atau: npm run test:browser)
import { boot, sleep } from './lib.mjs';
const { SP, openTab, kill } = await boot();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const URL = `http://127.0.0.1:${SP}/`;
const vis = (id) => `!document.getElementById('${id}').classList.contains('hidden')`;
try {
  const r = await fetch(URL);
  const csp = r.headers.get('content-security-policy') || '';
  ok(csp.includes("script-src 'self' 'sha256-"), 'halaman utama membawa CSP dengan hash skrip');

  const A = await openTab(URL, 1100, 800);
  await A.ev(`localStorage.setItem('g24_nick','Raxzell');localStorage.setItem('g24_char','0');location.reload()`); await sleep(1500);
  ok(await A.ev(`${vis('menu')} && document.getElementById('bgSyms').children.length>0`), 'menu tampil dan latar jalan di bawah CSP');
  // solo: menu -> pilih tingkat -> mulai -> main
  await A.ev(`document.getElementById('start').click()`); await sleep(300);
  await A.ev(`document.getElementById('soloGo').click()`); await sleep(1200);
  ok(await A.ev(`${vis('game')} && document.querySelectorAll('#cards .card').length===4`), 'solo jalan');
  // atribut style di elemen buatan (kartu, kursi) tidak diblokir
  ok(await A.ev(`document.querySelector('#cards .card').style.getPropertyValue('--i')!==''`), 'atribut style di elemen buatan tetap berlaku');
  // lembar: pengaturan, cara main, tutorial, masukan
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(200);
  ok(await A.ev(`${vis('optsOverlay')}`), 'lembar pengaturan terbuka');
  await A.ev(`document.querySelector('[data-close-opts]').click();document.getElementById('toMenu')&&0`); await sleep(100);
  await A.ev(`document.getElementById('openOpts').click();document.getElementById('toMenu').click()`); await sleep(400);
  await A.ev(`document.getElementById('openHowto').click()`); await sleep(200);
  await A.ev(`document.getElementById('tutStart').click()`); await sleep(200);
  ok(await A.ev(`!!document.querySelector('#sheet .tut')`), 'tutorial terbuka');
  await A.ev(`document.querySelector('#sheet [data-close]').click();document.getElementById('fbMenu').click()`); await sleep(200);
  ok(await A.ev(`!!document.getElementById('fbForm')`), 'form masukan terbuka');
  await A.ev(`document.querySelector('#sheet [data-close]').click()`); await sleep(200);
  // online: koneksi WebSocket ke alamat sendiri
  await A.ev(`document.getElementById('goOnline').click()`); await sleep(300);
  await A.ev(`document.getElementById('create').click()`); await sleep(1500);
  ok(await A.ev(`${vis('lobby')} && /^[A-Z0-9]{5}$/.test(document.getElementById('lobbyCode').textContent)`), 'WebSocket tersambung dan room terbuat');
  await A.shot('security-lobby');

  // Ikon situs: tertaut di <head>, dan bisa dimuat sebagai gambar di bawah CSP.
  ok(await A.ev(`(function(){var l=[].map.call(document.querySelectorAll('link[rel~=icon],link[rel=apple-touch-icon]'),function(e){return e.getAttribute('href')});return l.indexOf('favicon.svg')>=0&&l.indexOf('apple-touch-icon.png')>=0&&l.indexOf('favicon-32.png')>=0})()`), 'ikon situs tertaut di head');
  ok(await A.ev(`new Promise(function(res){var i=new Image();i.onload=function(){res(i.naturalWidth>0)};i.onerror=function(){res(false)};i.src='/apple-touch-icon.png'})`), 'ikon situs bisa dimuat sebagai gambar');
  ok(A.csp.length === 0, 'tidak ada pelanggaran CSP di konsol' + (A.csp.length ? ': ' + A.csp[0].slice(0, 160) : ''));
  ok(A.errors.length === 0, 'tidak ada galat JS' + (A.errors.length ? ': ' + String(A.errors[0]).slice(0, 160) : ''));

  // halaman tidak bisa dipasang di iframe situs lain
  ok((r.headers.get('x-frame-options') || '') === 'DENY' && /frame-ancestors 'none'/.test(csp), 'halaman tidak bisa dipasang di iframe');
  // skrip yang disuntik lewat nama pemain tidak jalan: nama dibersihkan dan dilepas dari HTML
  const B = await openTab(URL, 800, 700);
  await B.ev(`localStorage.setItem('g24_nick','<img src=x onerror=window.__xss=1>');location.reload()`); await sleep(1400);
  await B.ev(`document.getElementById('goOnline').click()`); await sleep(300);
  await B.ev(`document.getElementById('create').click()`); await sleep(1500);
  ok(await B.ev(`window.__xss===undefined && document.querySelectorAll('#lobbyNames img[src="x"]').length===0`), 'nama berisi HTML tidak dijalankan');
  ok(B.errors.length === 0 && B.csp.length === 0, 'tidak ada galat atau pelanggaran CSP dengan nama berisi HTML');
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally { kill(); }
process.exit(fail > 0 ? 1 : 0);
