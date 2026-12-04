// Profil: nama dan tokoh di menu, solo, dan online
// Jalankan: node tests/browser/characters.mjs   (atau: npm run test:browser)
import { boot, sleep, until } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const youChar = `(function(){var s=document.querySelector('#lineup .you .ava').innerHTML;return s.length})()`;
try {
  const A = await openTab(URL, 1100, 1300);
  ok(await A.ev(`document.getElementById('soloBox').classList.contains('hidden') && !!document.getElementById('profile') && document.getElementById('profile').classList.contains('fresh') && document.getElementById('profile').classList.contains('noname')`), 'menu: kartu profil tampil, belum ada nama, tombol Ubah berdenyut');
  ok(await A.ev(`!document.getElementById('openHowto').classList.contains('hidden') && !document.getElementById('fbMenu').classList.contains('hidden')`), 'menu: Cara main dan Kasih masukan di baris bawah');
  await A.shot('4a-menu');
  await A.ev(`document.getElementById('profile').click()`);
  await sleep(400);
  ok(await A.ev(`!document.getElementById('overlay').classList.contains('hidden') && !!document.getElementById('profName') && document.querySelectorAll('#sheet [data-char]').length===9`), 'menu: lembar profil terbuka, ada nama dan 9 tokoh');
  ok(await A.ev(`!document.getElementById('profile').classList.contains('fresh')`), 'menu: setelah dibuka sekali, tidak berdenyut lagi');
  await A.ev(`document.querySelector('#sheet [data-char="2"]').click()`); await sleep(150);
  ok(await A.ev(`!document.getElementById('overlay').classList.contains('hidden') && document.querySelector('#sheet [data-char="2"]').getAttribute('aria-pressed')==='true' && localStorage.getItem('g24_char')===null`), 'menu: pilih tokoh belum tersimpan sebelum Simpan');
  await A.ev(`document.getElementById('profSave').click()`); await sleep(150);
  ok((await A.ev(`document.getElementById('profMsg').textContent`)).length > 0, 'menu: simpan tanpa nama ditolak');
  await A.ev(`document.getElementById('profName').value='Ana'`);
  await A.shot('ui1-picker');
  await A.ev(`document.getElementById('profSave').click()`); await sleep(300);
  ok(await A.ev(`document.getElementById('overlay').classList.contains('hidden') && localStorage.getItem('g24_char')==='2' && localStorage.getItem('g24_nick')==='Ana'`), 'menu: Simpan menyimpan nama dan tokoh');
  ok(await A.ev(`document.getElementById('profile').textContent.indexOf('Ana')>=0 && document.getElementById('profile').textContent.indexOf('Babi Ngepet')>=0`), 'menu: kartu profil menampilkan nama dan tokoh baru');
  await A.ev(`document.getElementById('goOnline').click()`); await sleep(300);
  ok(await A.ev(`document.getElementById('menuMain').classList.contains('hidden') && !document.getElementById('onlineBox').classList.contains('hidden') && document.getElementById('profileMini').textContent.indexOf('Ana')>=0`), 'online: menu utama tersembunyi, profil kecil tampil');
  await A.shot('4a-online');
  await A.ev(`document.getElementById('onlineBack').click()`); await sleep(200);
  await A.ev(`document.getElementById('openHowto').click()`); await sleep(300);
  ok(await A.ev(`!!document.querySelector('#sheet .howto-sheet') && document.getElementById('optsOverlay').classList.contains('hidden')`), 'Cara main: lembar sendiri, bukan Pengaturan');
  await A.ev(`document.querySelector('#sheet [data-close]').click()`); await sleep(200);
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(200);
  ok(await A.ev(`!document.querySelector('#opts details') && document.getElementById('howtoOpts').classList.contains('hidden')`), 'Pengaturan di menu: tanpa Cara main');
  await A.ev(`document.querySelector('[data-close-opts]').click()`); await sleep(200);
  await A.ev(`document.getElementById('profile').click()`); await sleep(200);
  ok(await A.ev(`document.querySelector('#sheet [data-char="2"]').getAttribute('aria-pressed')==='true' && document.getElementById('profName').value==='Ana'`), 'menu: pilihan ditandai saat dibuka lagi');
  await A.ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`); await sleep(200);
  ok(await A.ev(`document.getElementById('overlay').classList.contains('hidden')`), 'menu: Esc menutup');
  // solo: tokoh kamu = pilihan
  const ref = await A.ev(`document.querySelector('#sheet')&&0`);
  await A.ev(`document.getElementById('start').click();document.getElementById('soloGo').click()`); await sleep(1200);
  const meSvg = await A.ev(`document.querySelector('#me .ava').innerHTML`);
  ok(meSvg.indexOf('#5b4a6e') >= 0, 'solo: panel kamu memakai Babi Ngepet');
  ok(await A.ev(`Array.from(document.querySelectorAll('#bots .ava')).every(function(e){return e.innerHTML.indexOf('#5b4a6e')<0})`), 'solo: bot tidak memakai tokohmu');
  await A.ev(`document.getElementById('toMenu').click()`); await sleep(300);

  // online: Ana bawa tokoh 2 dari menu. Budi juga memilih 2 di menu, jadi dapat tokoh lain.
  await A.ev(`localStorage.setItem('g24_nick','Ana');document.getElementById('create').click()`);
  await sleep(1500);
  const code = await A.ev(`document.getElementById('lobbyCode').textContent`);
  const B = await openTab(URL, 1100, 1000);
  await B.ev(`localStorage.setItem('g24_char','2');localStorage.setItem('g24_nick','Budi');document.getElementById('code').value='${code}';document.getElementById('joinCode').click()`);
  await sleep(1500);
  const chars = `JSON.stringify(G24 && 0 || Array.from(document.querySelectorAll('#lobbyNames .ava')).map(function(e){return e.innerHTML.length}))`;
  ok(await A.ev(`document.querySelectorAll('#lobbyNames .ava')[0].innerHTML.indexOf('#5b4a6e')>=0`), 'online: Ana memakai tokoh pilihan dari menu');
  ok(await B.ev(`document.querySelectorAll('#lobbyNames .ava')[1].innerHTML.indexOf('#5b4a6e')<0`), 'online: Budi tidak dapat tokoh yang sama');
  ok(await A.ev(chars) === await B.ev(chars), 'online: kedua layar sama');
  // Budi membuka lembar: tokoh Ana mati, pilih Selkie (4)
  await B.ev(`document.querySelector('#lobbyNames [data-open="profile"]').click()`); await sleep(300);
  ok(await B.ev(`document.querySelector('#sheet [data-char="2"]').disabled===true`), 'online: tokoh Ana tidak bisa dipilih Budi');
  await B.ev(`document.querySelector('#sheet [data-char="4"]').click()`); await sleep(700);
  ok(await A.ev(`document.querySelectorAll('#lobbyNames .ava')[1].innerHTML.indexOf('#8ea0c4')>=0`), 'online: Ana melihat Budi berganti ke Selkie');
  await A.shot('ui1-lobby-pick', true);
  // mulai: tokoh di meja sama
  await A.ev(`document.getElementById('startRoom').click()`); await sleep(1500);
  ok(await B.ev(`document.querySelector('#me .ava').innerHTML.indexOf('#8ea0c4')>=0`) && await B.ev(`document.querySelector('#bots .ava').innerHTML.indexOf('#5b4a6e')>=0`), 'online: di meja, Budi Selkie dan Ana Babi Ngepet');
  console.log('errors:', JSON.stringify([...A.errors, ...B.errors]));
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally {
  kill();
}
process.exit(typeof fail === 'number' && fail > 0 ? 1 : 0);
