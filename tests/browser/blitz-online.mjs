// Blitz online (dua browser), waktu sendiri di Main solo, dan tutorial Blitz.
// Jalankan: node tests/browser/blitz-online.mjs   (atau: npm run test:browser)
import { boot, sleep, RS_SET, CLOSE_RS } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const prep = (nick, lang) => `localStorage.clear();localStorage.setItem('g24_nick','${nick}');localStorage.setItem('g24_lang','${lang}');localStorage.setItem('g24_seenTut','1');localStorage.setItem('g24_seenProfile','1');localStorage.setItem('g24_mute','1');localStorage.setItem('g24_musicmute','1');location.reload()`;
// Geser penggeser pengaturan room ke angka v (seperti pemain: input saat digeser, change saat dilepas).
const SLIDE = (k, v) => `(function(){var e=document.querySelector('#sheet [data-range="${k}"]');e.value=${v};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`;
// Ubin As punya tombol 1 dan 11: tekan yang sedang menyala supaya nilai As tidak berubah.
const TILE = (i) => `(document.querySelector('#me [data-ct="${i}"][data-av].on')||document.querySelector('#me [data-ct="${i}"]:not([data-av])'))`;
const TYPE_NUM = (k, v) => `(function(){var e=document.querySelector('#sheet [data-num="${k}"]');e.value='${v}';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`;
const fits = (t) => t.ev(`document.documentElement.scrollWidth<=window.innerWidth+1 && document.documentElement.scrollHeight<=window.innerHeight`);

try {
  // ---------- Main solo: waktu sendiri ----------
  for (const [w, h] of [[320, 568], [390, 700], [1366, 650]]) {
    const S = await openTab(URL, w, h, w < 700);
    await S.ev(prep('Solo', 'id')); await sleep(1500);
    await S.ev(`document.getElementById('start').click()`); await sleep(200);
    await S.ev(`document.querySelector('[data-smode="blitz"]').click()`); await sleep(200);
    ok(await S.ev(`!!document.getElementById('bzTimeEdit') && document.querySelectorAll('#bzTime [data-bzt]').length===3`), w + ': waktu: 3 pilihan + tombol sendiri');
    await S.ev(`document.getElementById('bzTimeEdit').click()`); await sleep(150);
    ok(await S.ev(`document.querySelectorAll('#bzTime [data-bzstep]').length===2 && document.querySelector('#bzTime .bz-tval').textContent.indexOf('45')===0`), w + ': waktu sendiri: tombol - dan +, mulai dari 45');
    for (let i = 0; i < 2; i++) await S.ev(`document.querySelector('[data-bzstep="5"]').click()`);
    ok(await S.ev(`localStorage.getItem('g24_bztime')==='55' && document.querySelector('#bzTime .bz-tval').textContent.indexOf('55')===0`), w + ': waktu sendiri 55 detik tersimpan');
    ok(await fits(S), w + ': Main solo muat saat mengubah waktu sendiri');
    await S.shot('bzo-custom-' + w);
    await S.ev(`document.getElementById('bzTimeOk').click()`); await sleep(150);
    ok(await S.ev(`document.getElementById('bzTimeEdit').getAttribute('aria-pressed')==='true' && document.getElementById('bzTimeEdit').textContent.indexOf('55')===0 && !document.querySelector('#bzTime [data-bzt][aria-pressed="true"]')`), w + ': kembali: tombol sendiri menyala dengan 55 detik');
    // batas 20 dan 180
    await S.ev(`document.getElementById('bzTimeEdit').click()`);
    for (let i = 0; i < 12; i++) await S.ev(`(function(){var b=document.querySelector('[data-bzstep="-5"]');if(b&&!b.disabled)b.click();return 1})()`);
    ok(await S.ev(`localStorage.getItem('g24_bztime')==='20' && document.querySelector('[data-bzstep="-5"]').disabled`), w + ': waktu sendiri paling sedikit 20 detik');
    await S.ev(`document.getElementById('bzTimeOk').click()`);
    await S.ev(`document.getElementById('soloGo').click()`); await sleep(1200);
    ok(await S.ev(`__blitz.roundMs===20000 && document.getElementById('game').classList.contains('blitz')`), w + ': Blitz solo mulai dengan 20 detik');
    ok(S.errors.length === 0, w + ': solo tanpa error JS ' + JSON.stringify(S.errors));
    S.close();
  }

  // ---------- tutorial Blitz ----------
  const Tt = await openTab(URL, 390, 700, true);
  await Tt.ev(prep('Tut', 'en')); await sleep(1400);
  await Tt.ev(`document.getElementById('openHowto').click()`); await sleep(300);
  ok(await Tt.ev(`!!document.getElementById('tutStart') && !!document.getElementById('tutStartBz')`), 'tutorial: Cara main punya tutorial Classic dan Blitz');
  await Tt.ev(`document.getElementById('tutStartBz').click()`); await sleep(300);
  ok(await Tt.ev(`document.querySelectorAll('#sheet .tut-dot').length===5 && document.querySelector('#sheet .tut-bz')!==null`), 'tutorial Blitz: 5 langkah');
  const titles = [];
  for (let i = 0; i < 5; i++) {
    titles.push(await Tt.text('#sheet .tut-title'));
    ok(await Tt.ev(`document.querySelector('#sheet .tut-vis').children.length>0`), 'tutorial Blitz: langkah ' + (i + 1) + ' punya gambar');
    await Tt.shot('bzo-tut-' + i);
    if (i < 4) { await Tt.ev(`document.querySelector('#sheet [data-tut="next"]').click()`); await sleep(250); }
  }
  ok(new Set(titles).size === 5 && titles.every((x) => x && x.length > 3), 'tutorial Blitz: 5 judul berbeda ' + JSON.stringify(titles));
  ok(await Tt.ev(`document.getElementById('tutPlay').textContent.indexOf('Blitz')>=0`), 'tutorial Blitz: tombol akhir mengajak main Blitz');
  await Tt.ev(`document.getElementById('tutPlay').click()`); await sleep(400);
  ok(await Tt.ev(`!document.getElementById('soloBox').classList.contains('hidden') && document.querySelector('[data-smode="blitz"]').getAttribute('aria-checked')==='true' && document.querySelector('[data-level="easy"]').getAttribute('aria-checked')==='true'`), 'tutorial Blitz: membuka Main solo dengan Blitz dan Mudah');
  // tautan dari Main solo
  ok(await Tt.ev(`!!document.getElementById('bzHow')`), 'Main solo Blitz: ada tautan cara main Blitz');
  await Tt.ev(`document.getElementById('bzHow').click()`); await sleep(300);
  ok(await Tt.ev(`document.querySelectorAll('#sheet .tut-dot').length===5`), 'tautan cara main membuka tutorial Blitz');
  await Tt.ev(`document.querySelector('#sheet [data-close]').click()`); await sleep(200);
  // tutorial Classic tetap 6 langkah
  await Tt.ev(`document.getElementById('soloBack').click(); document.getElementById('openHowto').click()`); await sleep(300);
  await Tt.ev(`document.getElementById('tutStart').click()`); await sleep(300);
  ok(await Tt.ev(`document.querySelectorAll('#sheet .tut-dot').length===6 && !document.querySelector('#sheet .tut-bz')`), 'tutorial Classic tetap 6 langkah');
  ok(Tt.errors.length === 0, 'tutorial: tanpa error JS ' + JSON.stringify(Tt.errors));
  Tt.close();

  // ---------- Blitz online, dua browser ----------
  for (const [w, h] of [[390, 700], [1366, 650], [320, 568]]) {
    const A = await openTab(URL, w, h, w < 700), B = await openTab(URL, w, h, w < 700);
    await A.ev(prep('Ana', 'id')); await B.ev(prep('Budi', 'en')); await sleep(1500);
    await A.ev(`document.getElementById('goOnline').click()`); await sleep(300);
    await A.click('#create');
    ok(await A.wait(`!document.getElementById('lobby').classList.contains('hidden')`), w + ': A: lobby');
    const code = await A.text('#lobbyCode');
    // pengaturan: Blitz, 8 kursi, 6 bot, 15 ronde, waktu sendiri 50
    await A.ev(RS_SET('mode', 'blitz')); await sleep(500);
    ok(await A.ev(`document.querySelector('#sheet [data-set="mode"][data-val="blitz"]').getAttribute('aria-checked')==='true' && !document.querySelector('#sheet [data-set="leaveMode"]') && !!document.querySelector('#sheet [data-set="rounds"]')`), w + ': A: Blitz: pilihan ronde, tanpa pilihan keluar');
    ok(await A.ev(`(function(){var s=document.querySelector('#sheet [data-range="seats"]'),b=document.querySelector('#sheet [data-range="bots"]');return !document.querySelector('#sheet [data-set="seats"]')&&s&&s.min==='2'&&s.max==='8'&&b&&b.min==='0'&&b.max==='7'&&document.querySelectorAll('#sheet .rs-slide').length===2&&!!document.querySelector('#sheet [data-num="seats"]')})()`), w + ': A: Blitz: penggeser kursi 2-8 dan bot 0-7 dengan kotak angka');
    ok(await A.ev(`document.querySelectorAll('#sheet .rs-slide')[0].querySelectorAll('.rs-ticks i').length===7`), w + ': A: penggeser kursi punya 7 tanda (tiap angka)');
    ok(await A.ev(`document.querySelector('#sheet [data-set="seconds"][data-val="45"]').getAttribute('aria-checked')==='true'`), w + ': A: Blitz: waktu bawaan 45');
    await A.ev(SLIDE('seats', 8)); await sleep(400);
    ok(await A.ev(`__session().view.settings.seats===8 && document.querySelector('#sheet [data-num="seats"]').value==='8'`), w + ': A: geser kursi ke 8');
    // bot 7 ditolak di penggeser (1 manusia sudah di lobby, jadi paling banyak 7). Kotak angka diketik 9: dibatasi.
    await A.ev(TYPE_NUM('bots', 9)); await sleep(400);
    ok(await A.ev(`__session().view.settings.bots===7 && __session().view.settings.seats===8`), w + ': A: ketik 9 bot: dibatasi jadi 7');
    await A.ev(TYPE_NUM('bots', 6)); await sleep(400);
    ok(await A.ev(`__session().view.settings.bots===6`), w + ': A: ketik 6 bot');
    await A.ev(SLIDE('seats', 4)); await sleep(400);
    ok(await A.ev(`__session().view.settings.seats===4 && __session().view.settings.bots===3`), w + ': A: kursi dikurangi ke 4, bot ikut turun ke 3');
    await A.ev(SLIDE('seats', 8)); await sleep(400); await A.ev(SLIDE('bots', 6)); await sleep(400);
    await A.ev(`document.querySelector('#sheet [data-set="customRounds"]').click()`); await sleep(200);
    ok(await A.ev(`(function(){var r=document.querySelector('#sheet [data-range="rounds"]');return r&&r.min==='5'&&r.max==='30'})()`), w + ': A: panjang sendiri: penggeser 5 sampai 30');
    await A.ev(SLIDE('rounds', 27)); await sleep(400);
    ok(await A.ev(`__session().view.settings.rounds===27 && !!document.querySelector('#sheet [data-range="rounds"]')`), w + ': A: panjang 27 ronde, penggeser tetap terbuka');
    await A.ev(TYPE_NUM('rounds', 40)); await sleep(400);
    ok(await A.ev(`__session().view.settings.rounds===30`), w + ': A: ketik 40 ronde: dibatasi jadi 30');
    await A.ev(RS_SET('rounds', '15')); await sleep(400);
    await A.ev(`document.querySelector('#sheet [data-set="customTime"]').click()`); await sleep(200);
    await A.ev(`document.querySelector('#sheet [data-step="5"]').click()`); await sleep(300);
    ok(await A.ev(`(function(){var s=__session().view.settings;return s.mode==='blitz'&&s.seats===8&&s.bots===6&&s.rounds===15&&s.seconds===50})()`), w + ': A: server menyimpan Blitz, 8 kursi, 6 bot, 15 ronde, 50 detik');
    await A.shot('bzo-settings-' + w);
    await A.ev(CLOSE_RS); await sleep(600);
    ok((await A.text('#roomSum')).indexOf('Blitz') >= 0 && (await A.text('#roomSum')).indexOf('50') >= 0, w + ': A: ringkasan lobby menyebut Blitz dan 50 detik');
    ok(await A.ev(`document.querySelectorAll('#lobbyNames .photo').length===8 && document.getElementById('lobbyNames').classList.contains('many')`), w + ': A: papan kasus 8 foto');
    ok(await fits(A), w + ': A: lobby 8 kursi muat satu layar');
    await A.shot('bzo-lobby-' + w);
    // B masuk lewat kode
    await B.ev(`document.getElementById('goOnline').click()`); await sleep(200);
    await B.ev(`document.getElementById('goCode').click()`); await sleep(200);
    await B.type('#code', code);
    await B.click('#joinCode');
    ok(await B.wait(`!document.getElementById('lobby').classList.contains('hidden')`), w + ': B: masuk lobby');
    ok(await B.ev(`(__session().view.settings||{}).mode==='blitz'`), w + ': B: melihat pengaturan Blitz');
    await A.wait(`!document.getElementById('startRoom').disabled`);
    await A.click('#startRoom');
    ok(await A.wait(`!document.getElementById('game').classList.contains('hidden') && document.getElementById('game').classList.contains('blitz')`), w + ': A: Blitz online mulai');
    ok(await B.wait(`!document.getElementById('game').classList.contains('hidden') && document.getElementById('game').classList.contains('blitz')`), w + ': B: Blitz online mulai');
    ok(await A.ev(`document.querySelectorAll('#bzStrip .bz-chip').length===8 && document.getElementById('bzStrip').classList.contains('many')`), w + ': A: papan skor 8 pemain, dua baris');
    ok(await A.ev(`!!document.querySelector('#me .cb-keys') && !document.getElementById('declImp') && document.getElementById('rnTotal').textContent==='/15'`), w + ': A: kalkulator Gabung, 15 ronde');
    ok(await fits(A) && await fits(B), w + ': layar Blitz online muat');
    await A.shot('bzo-play-' + w);
    // A menjawab benar lewat Gabung (urutan dicari di halaman dari kartu yang terlihat)
    const plan = await A.ev(`(function(cards){var C=G24.Combine,ops=['+','-','*','/'];var ai=cards.map(function(c,i){return c.rank==='A'?i:-1}).filter(function(i){return i>=0});
      for(var m=0;m<(1<<ai.length);m++){var st=C.init(cards),aces={};ai.forEach(function(i,b){var v=(m>>b)&1?11:1;C.setAce(st,i,v);aces[i]=v;});var steps=[];
      var f=(function dfs(){if(C.done(st))return C.is24(st);var n=st.tiles.length;for(var i=0;i<n;i++)for(var j=0;j<n;j++){if(i===j)continue;for(var k=0;k<4;k++){var r=C.combine(st,i,ops[k],j);if(!r.ok)continue;steps.push([i,ops[k],j]);if(dfs())return true;steps.pop();C.undo(st);}}return false})();
      if(f)return{aces:aces,steps:steps};}return null})(__session().view.cards)`);
    ok(!!plan, w + ': ada jalan Gabung untuk kartu online');
    for (const i of Object.keys(plan.aces)) if (plan.aces[i] === 11) await A.ev(`document.querySelector('#me [data-ct="${i}"][data-av="11"]').click()`);
    for (const [i, op, j] of plan.steps) {
      if (await A.ev(`(function(){var s=document.querySelector('#me .cb-keys .sel');if(!s)return true;var b=s.matches('[data-ct]')?s:s.querySelector('[data-ct]');return +b.getAttribute('data-ct')!==${i}})()`)) await A.ev(`${TILE(i)}.click()`);
      await A.ev(`document.querySelector('#me [data-cop="${op}"]').click()`);
      await A.ev(`${TILE(j)}.click()`);
      await sleep(80);
    }
    ok(await A.wait(`(__session().view.players[0]||{}).solved===true`, 4000), w + ': A: benar, server mencatat');
    ok(await B.wait(`(__session().view.players[0]||{}).solved===true && document.querySelector('#bzStrip .bz-chip.ok')!==null`, 4000), w + ': B: melihat centang di nama A');
    ok(await B.ev(`JSON.stringify(__session().view).indexOf('"expr"')<0`), w + ': B: rumus A tidak sampai ke B');
    ok(await B.ev(`!document.getElementById('banner').classList.contains('hidden')`), w + ': B: pengumuman yang pertama tampil');
    ok(await A.ev(`!!document.querySelector('#me .bz-done')`) || await A.ev(`document.getElementById('me').textContent.indexOf('+')>=0`), w + ': A: panel menandai benar');
    await B.shot('bzo-b-after-' + w);
    // B keluar: A tetap main
    await B.ev(`document.getElementById('openOpts').click()`); await sleep(200);
    ok(await B.ev(`__session().view.phase==='play'`), w + ': B: online tidak dijeda saat Pengaturan terbuka');
    await B.ev(`document.getElementById('toMenu').click()`); await sleep(800);
    ok(await A.wait(`(__session().view.players[1]||{}).out===true && document.querySelector('#bzStrip .bz-chip.gone')!==null`, 4000), w + ': A: B keluar, namanya diredupkan');
    ok(A.errors.length === 0 && B.errors.length === 0, w + ': tanpa error JS ' + JSON.stringify(A.errors.concat(B.errors)));
    ok(A.csp.length === 0 && B.csp.length === 0, w + ': tanpa pelanggaran CSP');
    await A.ev(`document.getElementById('openOpts').click()`); await sleep(200);
    await A.ev(`document.getElementById('toMenu').click()`); await sleep(400);
    A.close(); B.close();
  }

  // ---------- daftar room: tanda Blitz ----------
  const L = await openTab(URL, 390, 700, true), M = await openTab(URL, 390, 700, true);
  await L.ev(prep('Lia', 'id')); await M.ev(prep('Mia', 'id')); await sleep(1400);
  await L.ev(`document.getElementById('goOnline').click()`); await sleep(200);
  await L.click('#create'); await L.wait(`!document.getElementById('lobby').classList.contains('hidden')`);
  await L.ev(RS_SET('mode', 'blitz')); await sleep(300);
  await L.ev(RS_SET('listed', 'true')); await sleep(300); await L.ev(CLOSE_RS);
  await M.ev(`document.getElementById('goOnline').click()`); await sleep(200);
  await M.ev(`document.getElementById('goFind').click()`);
  ok(await M.wait(`document.querySelector('#rooms .room-tag.bz')!==null`, 8000), 'daftar room: room Blitz diberi tanda');
  ok(await M.ev(`document.querySelectorAll('#roomFilter [data-rmode]').length===3 && document.querySelectorAll('#roomFilter [data-rspeed]').length===4`), 'daftar room: saringan mode (3) dan waktu (4)');
  await M.ev(`document.querySelector('[data-rmode="classic"]').click()`); await sleep(200);
  ok(await M.ev(`document.querySelectorAll('#rooms .room-row').length===0 && document.querySelector('#rooms .rooms-empty')!==null`), 'daftar room: saringan Classic menyembunyikan room Blitz');
  await M.ev(`document.querySelector('[data-rmode="blitz"]').click()`); await sleep(200);
  ok(await M.ev(`document.querySelectorAll('#rooms .room-row').length===1`), 'daftar room: saringan Blitz menampilkan room Blitz');
  ok(await fits(M), 'daftar room: saringan muat satu layar di HP');
  await M.shot('bzo-filter-390');
  ok(L.errors.length === 0 && M.errors.length === 0, 'daftar room: tanpa error JS');
  L.close(); M.close();
} catch (e) {
  fail++; console.log('ERROR:', e.message);
} finally {
  console.log(pass + ' lulus, ' + fail + ' gagal');
  kill();
  process.exit(fail ? 1 : 0);
}
