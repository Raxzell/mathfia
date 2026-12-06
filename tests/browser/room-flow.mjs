// Lobby, pengaturan host, bot, emote, sambung ulang, pindah tab
// Jalankan: node tests/browser/room-flow.mjs   (atau: npm run test:browser)
import { boot, sleep, until, OPEN_RS, CLOSE_RS, RS_SET } from './lib.mjs';
const { SP, openTab, kill } = await boot();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

const URL = `http://127.0.0.1:${SP}/`;
const GAME = `!document.getElementById('game').classList.contains('hidden')`;
const LOBBY = `!document.getElementById('lobby').classList.contains('hidden')`;
const STARTABLE = `!document.getElementById('startRoom').disabled && !document.getElementById('startRoom').classList.contains('hidden')`;
const opt = (k, v) => `#sheet [data-set="${k}"][data-val="${v}"]`;
const pressed = (k, v) => `document.querySelector('${opt(k, v)}').getAttribute('aria-checked')==='true'`;

try {
  // ---- Ana membuat room, Budi masuk
  const A = await openTab(URL), B = await openTab(URL);
  await A.ev(`localStorage.setItem('g24_nick','Ana')`);
  await A.click('#create');
  ok(await A.wait(LOBBY), 'A: lobby');
  const code = await A.text('#lobbyCode');
  ok((await A.text('#lobbyKind')) === 'Pribadi', 'A: room baru bawaannya Pribadi');
  await A.ev(OPEN_RS); await sleep(300);
  ok(await A.ev(`document.querySelectorAll('#sheet .rs-card').length`) === 2 + 4 + 3 + 4 + 3 + 2 + 2 + 2, 'A: lembar pengaturan berisi semua kartu (mode, waktu, pemain, bot, panjang, keluar, gabung saat main, room)');
  ok(await A.ev(`${pressed('seconds', 90)} && ${pressed('decks', 1)} && ${pressed('seats', 2)} && ${pressed('bots', 0)} && ${pressed('leaveMode', 'continue')} && ${pressed('listed', 'false')}`), 'A: nilai bawaan terpilih');
  ok(await A.ev(`document.querySelector('${opt('leaveMode', 'bot')}').disabled===true`), 'A: tanpa bot, "diganti bot" mati');
  await A.click(opt('listed', 'true'));
  ok(await A.wait(pressed('listed', 'true')) && await A.wait(`document.getElementById('lobbyKind').textContent==='Terbuka'`), 'A: dibuka untuk umum');
  ok(await A.ev(`document.getElementById('roomSum').textContent.indexOf('90')>=0 && document.getElementById('roomSum').textContent.indexOf('1 lawan 1')>=0`), 'A: ringkasan di lobby: 90 dtk, 1 lawan 1');
  // waktu sendiri
  await A.click(opt('customTime', 1));
  ok(await A.wait(`document.getElementById('secInput')!==null`), 'A: kartu Sendiri membuka kolom detik');
  await A.ev(`document.querySelector('[data-step="5"]').click()`);
  ok(await A.wait(`document.getElementById('secInput').value==='95'`) && await A.ev(`__session().view.settings.seconds`) === 95, 'A: tombol + menambah 5 detik (95)');
  await A.ev(`(function(){var i=document.getElementById('secInput');i.value='37';i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  ok(await A.wait(`__session().view.settings.seconds===37`), 'A: ketik 37 detik diterima');
  await A.ev(`(function(){var i=document.getElementById('secInput');i.value='500';i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  ok(await A.wait(`__session().view.settings.seconds===180`), 'A: angka terlalu besar dipotong ke 180');
  await A.ev(`(function(){var i=document.getElementById('secInput');i.value='abc';i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await sleep(300);
  ok(await A.ev(`__session().view.settings.seconds`) === 180, 'A: isian bukan angka diabaikan');
  await A.click(opt('seconds', 45));
  ok(await A.wait(pressed('seconds', 45)) && await A.ev(`document.getElementById('secInput')`) === null, 'A: pilih Cepat 45 detik, kolom detik hilang');
  ok(await A.visible('startRoom') && await A.ev(`document.getElementById('startRoom').disabled`) === true, 'A: tombol Mulai ada tapi mati (baru 1 pemain)');
  await A.click(opt('bots', 1));
  ok(await A.wait(`${pressed('bots', 1)} && ${pressed('seats', 2)}`), 'A: 1 bot, kursi tetap 2');
  ok(await A.wait(`document.querySelector('${opt('leaveMode', 'bot')}').disabled===false`), 'A: dengan bot, "diganti bot" aktif');
  ok(await A.wait(`document.getElementById('lobbyNames').textContent.indexOf('Bot A')>=0`), 'A: Bot A tampil di meja');
  ok(await A.ev(`document.getElementById('startRoom').disabled`) === false, 'A: dengan 1 manusia + 1 bot, Mulai aktif');
  await A.click(opt('leaveMode', 'bot'));
  ok(await A.wait(pressed('leaveMode', 'bot')), 'A: pilih diganti bot');
  await A.click(opt('seats', 3));
  ok(await A.wait(pressed('seats', 3)), 'A: 3 pemain');
  await A.ev(CLOSE_RS);

  await B.ev(`localStorage.setItem('g24_nick','Budi')`);
  await B.ev(`document.getElementById('goOnline').click()`);
  ok(await B.wait(`document.querySelector('#rooms [data-room]')!==null`, 8000), 'B: room terlihat di daftar (1/2)');
  await B.click('#rooms [data-room]');
  ok(await B.wait(LOBBY), 'B: masuk lobby');
  await B.ev(OPEN_RS); await sleep(300);
  ok(await B.ev(`Array.prototype.every.call(document.querySelectorAll('#sheet .rs-card'),function(b){return b.disabled})`), 'B: pengaturan hanya bisa dilihat');
  ok(await B.ev(`document.getElementById('sheet').textContent.indexOf('tuan rumah')>=0`) && await B.ev(`document.getElementById('startRoom').classList.contains('hidden')`), 'B: ada catatan tuan rumah, tombol Mulai tersembunyi');
  ok(await B.ev(`document.querySelector('${opt('seconds', 45)}').getAttribute('aria-checked')`) === 'true', 'B: melihat pengaturan dari Ana');
  ok(await B.ev(`document.getElementById('openRoomSet').textContent`) === 'Lihat pengaturan', 'B: tombolnya "Lihat pengaturan"');
  await B.ev(CLOSE_RS);
  ok(await A.wait(`document.getElementById('lobbyNames').textContent.indexOf('Budi')>=0 && document.getElementById('lobbyNames').textContent.indexOf('Tuan rumah')>=0`), 'A: Budi muncul, Ana bertanda tuan rumah');

  // pengaturan yang tidak muat dimatikan di UI: 3 kursi + 1 bot = 2 manusia, jadi bot 2 tidak bisa dipilih
  await A.ev(OPEN_RS); await sleep(300);
  ok(await A.ev(`document.querySelector('${opt('bots', 2)}').disabled===true`), 'A: bot 2 dimatikan karena 2 manusia sudah ada');
  await A.shot('3c-lobby-settings');
  await A.ev(CLOSE_RS); await sleep(200);

  // ---- mulai
  await A.click('#startRoom');
  ok(await A.wait(GAME) && await B.wait(GAME), 'A dan B: game mulai');
  ok(await A.ev(`document.querySelectorAll('.seat').length`) === 2 && await B.ev(`document.querySelectorAll('.seat').length`) === 2, 'A dan B: dua lawan (satu manusia, satu bot)');
  ok(await A.ev(`Array.prototype.map.call(document.querySelectorAll('.seat .name'),function(e){return e.textContent}).join()`) === 'Budi,Bot A', 'A: lawan Budi dan Bot A');
  ok(await A.ev(`document.querySelectorAll('#me .emote').length`) === 4, 'A: 4 tombol emote');
  ok(await A.ev(`document.querySelectorAll('#me .emote svg').length`) === 4 && !(await A.ev(`/[\\u{1F300}-\\u{1FAFF}]/u.test(document.getElementById('me').textContent)`)), 'A: emote berupa ikon garis, bukan emoji');
  await A.shot('3c-game');

  // ---- emote
  await B.click('#me [data-emote="2"]');
  ok(await B.wait(`document.getElementById('myPop').classList.contains('show') && document.querySelector('#myPop svg')!==null`), 'B: emote sendiri tampil');
  const budiSeat = await A.ev(`(function(){var n=document.querySelectorAll('.seat');for(var i=0;i<n.length;i++){if(n[i].querySelector('.name').textContent==='Budi')return n[i].id}})()`);
  ok(await A.wait(`document.querySelector('#${budiSeat} .bubble').classList.contains('show') && document.querySelector('#${budiSeat} .bubble svg')!==null`), 'A: emote Budi tampil di kursinya');
  ok(await B.ev(`document.querySelector('#me .emote').disabled`) === true, 'B: tombol emote mati selama jeda');
  await A.shot('3c-emote');
  ok(await B.wait(`!document.querySelector('#me .emote').disabled`, 6000), 'B: tombol emote hidup lagi setelah jeda');

  // ---- putus jaringan Budi, sambung ulang otomatis
  await B.ev(`window.__session().socket.io.engine.close(); true`);
  ok(await B.wait(`!document.getElementById('netBanner').classList.contains('hidden')`, 4000), 'B: banner "menyambung ulang" muncul');
  ok(await A.wait(`document.querySelector('.seat.offline')!==null && document.querySelector('.off-tag:not(.hidden)')!==null`, 4000), 'A: kursi Budi bertanda putus');
  await A.shot('3c-offline');
  ok(await B.wait(`document.getElementById('netBanner').classList.contains('hidden')`, 10000), 'B: tersambung lagi, banner hilang');
  ok(await A.wait(`document.querySelector('.seat.offline')===null`, 5000), 'A: tanda putus hilang');
  ok(await B.visible('game') && await B.ev(`document.querySelectorAll('.seat').length`) === 2, 'B: tetap di layar game dengan meja yang sama');

  // ---- muat ulang halaman Budi
  const roundBefore = await B.text('#rn');
  await B.ev(`location.reload(); true`);
  await sleep(500);
  await B.ready();
  ok(await B.wait(GAME, 8000), 'B: setelah muat ulang langsung kembali ke game');
  ok(await B.ev(`location.pathname`) === '/r/' + code && await B.text('#rn') === roundBefore, 'B: ronde dan URL sama setelah muat ulang');
  ok(await B.ev(`document.querySelectorAll('.seat').length`) === 2 && await B.ev(`sessionStorage.getItem('g24_session')!==null`), 'B: meja utuh, sesi tersimpan');

  // ---- ambil alih oleh tab lain dengan sesi yang sama
  const sess = await B.ev(`sessionStorage.getItem('g24_session')`);
  const C = await openTab(URL);
  await C.ev(`sessionStorage.setItem('g24_session', ${JSON.stringify(sess)}); location.reload(); true`);
  await sleep(500);
  await C.ready();
  ok(await C.wait(GAME, 8000), 'C: tab baru dengan sesi yang sama mengambil kursi Budi');
  ok(await B.wait(`!document.getElementById('menu').classList.contains('hidden')`, 6000), 'B: tab lama keluar ke menu');
  ok((await B.text('#onlineMsg')).indexOf('tab lain') >= 0, 'B: pesan "kursimu dipakai tab lain"');
  ok(await B.ev(`sessionStorage.getItem('g24_session')`) === null, 'B: sesi lama dihapus');

  // ---- Budi keluar sendiri lewat Menu: Ana melihat game lanjut
  await C.click('#toMenu');
  ok(await C.wait(`!document.getElementById('menu').classList.contains('hidden')`), 'C: keluar ke menu');
  ok(await C.ev(`sessionStorage.getItem('g24_session')`) === null && await C.ev(`location.pathname`) === '/', 'C: sesi dihapus, URL kembali ke /');
  ok(await A.visible('game'), 'A: tetap di game');

  // ---- sesi kadaluarsa tidak dipakai
  const D = await openTab(URL);
  await D.ev(`sessionStorage.setItem('g24_session', JSON.stringify({code:'ZZZZZ',token:'${'a'.repeat(32)}',nick:'X',t:Date.now()})); location.reload(); true`);
  await sleep(500); await D.ready();
  ok(await D.wait(`document.getElementById('onlineMsg').textContent===''`, 3000) && await D.ev(`sessionStorage.getItem('g24_session')`) === null, 'D: sesi ke room yang tidak ada dibersihkan diam-diam');
  D.close();

  // ---- solo tidak terganggu
  const E = await openTab(URL);
  await E.ev(`document.getElementById('start').click();document.getElementById('soloGo').click();document.getElementById('soloGo').click();true`);
  ok(await E.wait(GAME) && await E.ev(`document.querySelectorAll('.seat').length`) === 3 && await E.ev(`document.querySelectorAll('#me .emote').length`) === 0, 'solo: 3 bot, tanpa emote');
  E.close();

  // ---- HP: lobby dengan pengaturan
  const M = await openTab(URL, 390, 1200);
  await M.ev(`localStorage.setItem('g24_nick','Mia')`);
  await M.click('#create');
  await M.wait(LOBBY);
  await M.ev(OPEN_RS); await M.click(opt('bots', 3)); await M.ev(CLOSE_RS);
  await M.wait(`document.querySelectorAll('#lobbyNames .bot').length===3`);
  await M.shot('3c-lobby-mobile');
  ok(await M.ev(`document.documentElement.scrollWidth<=window.innerWidth+1`), 'HP: lobby dengan pengaturan tidak geser samping');
  await M.click('#startRoom');
  await M.wait(GAME);
  await M.shot('3c-game-mobile');
  ok(await M.ev(`document.querySelectorAll('.seat').length`) === 3 && await M.ev(`document.documentElement.scrollWidth<=window.innerWidth+1`), 'HP: meja 3 bot tidak geser samping');
  M.close();

  for (const [n, t] of Object.entries({ A, B, C })) ok(t.errors.length === 0, n + ': tanpa error JS ' + JSON.stringify(t.errors));
  [A, B, C].forEach((t) => t.close());
} catch (e) {
  fail++; console.log('ERROR:', e.message);
} finally {
  console.log(pass + ' lulus, ' + fail + ' gagal');
  kill();
  process.exit(fail ? 1 : 0);
}
