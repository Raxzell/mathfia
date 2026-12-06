// Kontrol room: tuan rumah mengeluarkan pemain, blokir, lanjut ke kursi dari tab baru, gabung saat main
// Jalankan: node tests/browser/room-control.mjs   (atau: npm run test:browser)
import { boot, sleep, OPEN_RS, CLOSE_RS, RS_SET } from './lib.mjs';
const { SP, openTab, kill } = await boot();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

const URL = `http://127.0.0.1:${SP}/`;
const GAME = `!document.getElementById('game').classList.contains('hidden')`;
const LOBBY = `!document.getElementById('lobby').classList.contains('hidden')`;
// Semua tab satu Chrome berbagi localStorage, jadi ID browser diatur tepat sebelum masuk.
const AS = (nick, cid) => `localStorage.setItem('g24_nick','${nick}');localStorage.setItem('g24_cid','${cid.repeat(32)}')`;
const JOIN_CODE = (code) => `(function(){document.getElementById('goOnline').click();document.getElementById('code').value='${code}';document.getElementById('joinCode').click();return true})()`;

try {
  // ---- Ana membuat room: 3 kursi, 1 bot, boleh gabung saat main, terbuka
  const A = await openTab(URL);
  await A.ev(AS('Ana', 'a'));
  await A.ev(`document.getElementById('goOnline').click()`);
  await A.click('#create');
  ok(await A.wait(LOBBY), 'A: lobby');
  const code = await A.text('#lobbyCode');
  await A.ev(OPEN_RS); await sleep(200);
  ok(await A.ev(`document.querySelector('#sheet [data-set="lateJoin"][data-val="false"]').getAttribute('aria-checked')==='true'`), 'gabung saat main: bawaannya Tidak boleh');
  ok(await A.ev(`document.querySelector('#sheet [data-set="lateJoin"][data-val="true"]').disabled===true`), 'gabung saat main: tanpa bot, pilihan Boleh mati');
  await A.ev(RS_SET('seats', 3)); await sleep(300);
  await A.ev(RS_SET('bots', 1)); await sleep(300);
  await A.ev(RS_SET('lateJoin', 'true')); await sleep(300);
  await A.ev(RS_SET('listed', 'true')); await sleep(300);
  ok(await A.ev(`__session().view.settings.lateJoin===true`), 'gabung saat main: dinyalakan');
  await A.ev(CLOSE_RS);
  ok(await A.wait(`document.getElementById('roomSum').textContent.indexOf('Boleh gabung saat main')>=0`), 'lobby: ringkasan menyebut boleh gabung saat main');

  // ---- Budi masuk, lalu dikeluarkan
  const B = await openTab(URL);
  await B.ev(AS('Budi', 'b'));
  await B.ev(JOIN_CODE(code));
  ok(await B.wait(LOBBY), 'B: masuk lobby');
  ok(await A.wait(`document.querySelectorAll('#lobbyNames [data-kick]').length===1`), 'A (tuan rumah): satu tombol keluarkan, di foto Budi');
  ok(await B.ev(`document.querySelectorAll('#lobbyNames [data-kick]').length`) === 0, 'B: bukan tuan rumah, tidak ada tombol keluarkan');
  await A.click('#lobbyNames [data-kick]');
  ok(await A.wait(`document.querySelector('#lobbyNames [data-kick]').textContent==='Yakin?'`), 'keluarkan: ketuk pertama minta yakin');
  await A.shot('rc-kick-armed');
  await A.click('#lobbyNames [data-kick]');
  ok(await B.wait(`document.getElementById('onlineMsg').textContent.indexOf('mengeluarkanmu')>=0`), 'B: kembali ke menu dengan pesan dikeluarkan');
  ok(await A.wait(`document.getElementById('lobbyNames').textContent.indexOf('Budi')<0`), 'A: Budi hilang dari meja');
  ok(await A.wait(`document.getElementById('lobbyMsg').textContent.indexOf('Budi dikeluarkan')>=0`), 'A: kabar Budi dikeluarkan');
  await B.ev(AS('Budi', 'b'));
  await B.ev(`document.getElementById('code').value='${code}';document.getElementById('joinCode').click()`);
  ok(await B.wait(`document.getElementById('onlineMsg').textContent.indexOf('sudah dikeluarkan')>=0`), 'B: masuk lagi ditolak (diblokir di room ini)');

  // ---- Cici masuk, Ana mulai
  const C = await openTab(URL);
  await C.ev(AS('Cici', 'c'));
  await C.ev(JOIN_CODE(code));
  ok(await C.wait(LOBBY), 'C: masuk lobby');
  await A.wait("!document.getElementById('startRoom').disabled");
  await A.click('#startRoom');
  ok(await A.wait(GAME) && await C.wait(GAME), 'game mulai');

  // ---- Tuan rumah melihat daftar pemain di Pengaturan saat main
  await A.click('#openOpts');
  ok(await A.wait(`!document.getElementById('kickOpts').classList.contains('hidden') && document.getElementById('kickOpts').textContent.indexOf('Cici')>=0`), 'saat main: daftar pemain di Pengaturan tuan rumah');
  await A.shot('rc-kick-list');
  await A.ev(`document.querySelector('[data-close-opts]').click()`);
  await C.click('#openOpts');
  ok(await C.ev(`document.getElementById('kickOpts').classList.contains('hidden')`), 'saat main: bukan tuan rumah tidak melihat daftar itu');
  await C.ev(`document.querySelector('[data-close-opts]').click()`);

  // ---- Cici menutup tab (koneksi putus). Tab baru menawarkan "Lanjut ke room"
  await C.ev(`(function(){__session().socket.disconnect();return true})()`);
  const F = await openTab(URL);
  ok(await F.wait(`!document.getElementById('resumeSeat').classList.contains('hidden')`, 6000), 'tab baru: tombol Lanjut ke room tampil');
  ok((await F.text('#resumeSeatTitle')) === 'Lanjut ke room ' + code, 'tab baru: tombol menyebut kode room');
  await F.shot('rc-resume');
  const P = await openTab(URL, 320, 568, true, 2);
  ok(await P.wait(`!document.getElementById('resumeSeat').classList.contains('hidden')`, 6000), 'HP 320: tombol Lanjut ke room tampil');
  ok(await P.ev(`document.documentElement.scrollWidth<=innerWidth && document.getElementById('resumeSeat').getBoundingClientRect().right<=innerWidth`), 'HP 320: tombol muat, tanpa geser samping');
  await P.shot('rc-resume-320');
  P.close();
  await F.click('#resumeSeat');
  ok(await F.wait(GAME), 'tab baru: kembali ke kursi Cici saat main');
  ok(await F.ev(`__session().view.players[__session().view.you].name`) === 'Cici', 'tab baru: kursinya milik Cici');

  // ---- Dodi gabung saat main dari daftar room, mengambil kursi bot
  const D = await openTab(URL);
  await D.ev(AS('Dodi', 'd'));
  await D.ev(`document.getElementById('goOnline').click()`); await sleep(200);
  await D.ev(`document.getElementById('goFind').click()`);
  ok(await D.wait(`(function(){var r=document.querySelector('#rooms [data-room="${code}"]');return !!r && !r.disabled})()`, 8000), 'daftar: room yang sedang main bisa dimasuki');
  ok(await D.ev(`document.getElementById('rooms').textContent.indexOf('Ronde 1/')>=0`), 'daftar: menyebut ronde yang sedang jalan');
  await D.shot('rc-list-playing');
  await D.click(`#rooms [data-room="${code}"]`);
  ok(await D.wait(GAME), 'D: masuk layar game');
  ok(await D.wait(`!document.getElementById('netBanner').classList.contains('hidden') && document.getElementById('netBanner').textContent.indexOf('ronde berikutnya')>=0`), 'D: diberi tahu masuk di ronde berikutnya');
  await D.shot('rc-late-wait');
  ok(await D.wait(`__session().view.round>=2 && !__session().view.lateWait`, 200000), 'D: duduk di ronde berikutnya');
  ok(await D.ev(`__session().view.players[__session().view.you].human===true && __session().view.players[__session().view.you].name==='Dodi'`), 'D: kursi bot sekarang milik Dodi');
  ok(await D.ev(`document.getElementById('netBanner').classList.contains('hidden')`), 'D: pemberitahuan hilang');
  ok(await A.ev(`__session().view.players.filter(function(p){return p.human}).length`) === 3, 'A: sekarang 3 manusia di meja');

  // ---- Room penuh manusia: Gabung mati di daftar
  const E = await openTab(URL);
  await E.ev(`document.getElementById('goOnline').click()`); await sleep(200);
  await E.ev(`document.getElementById('goFind').click()`);
  ok(await E.wait(`(function(){var r=document.querySelector('#rooms [data-room="${code}"]');return !!r && r.disabled && r.textContent==='Sedang main'})()`, 8000), 'daftar: tanpa kursi bot, tombolnya "Sedang main" dan mati');

  const errs = [A, B, C, D, E, F].map((t) => t.errors).flat();
  ok(errs.length === 0, 'tanpa error JS: ' + errs.join(' | '));
} catch (e) {
  fail++; console.log('ERROR:', e && e.stack || e);
} finally {
  kill();
}
console.log(pass + ' lulus, ' + fail + ' gagal');
process.exit(fail ? 1 : 0);
