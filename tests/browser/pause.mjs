// Jeda di solo: Pengaturan terbuka = waktu berhenti dan kartu ditutup. Online tidak dijeda.
// Jalankan: node tests/browser/pause.mjs   (atau: npm run test:browser)
import { boot, sleep, RS_SET, CLOSE_RS } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
try {
  const A = await openTab(URL, 390, 760, true);
  await A.ev(`localStorage.setItem('g24_nick','Raxzell');localStorage.setItem('g24_lang','id');localStorage.setItem('g24_seenTut','1');localStorage.setItem('g24_seenProfile','1');localStorage.setItem('g24_mute','1');localStorage.setItem('g24_musicmute','1');location.reload()`);
  await sleep(1600);
  await A.ev(`document.getElementById('start').click();document.getElementById('soloGo').click()`);
  ok(await A.wait(`!document.getElementById('game').classList.contains('hidden')`), 'solo mulai');
  await sleep(1500);
  const cardsVisible = () => A.ev(`getComputedStyle(document.getElementById('cards')).visibility`);
  ok((await cardsVisible()) === 'visible' && await A.ev(`document.body.classList.contains('paused')===false`), 'sebelum jeda: kartu terlihat');

  // buka Pengaturan di tengah game
  await A.ev(`document.getElementById('openOpts').click()`);
  ok(await A.wait(`__g24.paused===true`, 3000), 'membuka Pengaturan menjeda game');
  const s1 = await A.ev(`document.getElementById('sec').textContent`);
  const r1 = await A.ev(`__g24.remaining()`);
  ok((await cardsVisible()) === 'hidden', 'saat jeda kartu ditutup');
  ok((await A.ev(`document.getElementById('phaseLabel').textContent`)) === 'Dijeda', 'saat jeda label fase "Dijeda"');
  await sleep(3500);
  const r2 = await A.ev(`__g24.remaining()`);
  ok(r1 === r2 && (await A.ev(`document.getElementById('sec').textContent`)) === s1, 'saat jeda sisa waktu tidak berkurang (' + r1 + ' = ' + r2 + ')');
  await A.shot('pause-opts');

  // tutup: lanjut
  await A.ev(`document.querySelector('[data-close-opts]').click()`);
  ok(await A.wait(`__g24.paused===false`, 3000), 'menutup Pengaturan melanjutkan game');
  ok((await cardsVisible()) === 'visible' && (await A.ev(`document.getElementById('phaseLabel').textContent`)) !== 'Dijeda', 'setelah lanjut kartu terlihat lagi');
  await sleep(1500);
  const r3 = await A.ev(`__g24.remaining()`);
  ok(r3 < r2 && r3 > r2 - 4000, 'setelah lanjut waktu berjalan lagi dari sisa tadi (' + r2 + ' -> ' + r3 + ')');

  // lembar Cara main dari dalam game juga menjeda
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(300);
  await A.ev(`document.getElementById('howtoOpts').click()`);
  ok(await A.wait(`__g24.paused===true && document.getElementById('overlay') && !document.getElementById('overlay').classList.contains('hidden')`, 3000), 'lembar Cara main di dalam game menjeda');
  await A.ev(`document.querySelector('#sheet [data-close]').click()`);
  ok(await A.wait(`__g24.paused===false`, 3000), 'menutup lembar melanjutkan game');

  // tab tidak dilihat menjeda
  await A.ev(`Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))`);
  ok(await A.wait(`__g24.paused===true`, 3000), 'tab tidak dilihat menjeda');
  await A.ev(`Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))`);
  ok(await A.wait(`__g24.paused===false`, 3000), 'tab terlihat lagi melanjutkan');

  // saat jeda tidak bisa menyalakan lampu lewat keyboard
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(300);
  await A.ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true}))`); await sleep(200);
  ok(await A.ev(`__g24.players[3].on===false`), 'saat jeda Spasi tidak menyalakan lampu');
  // Mulai ulang dari lembar: game baru tidak dijeda
  await A.ev(`document.getElementById('restart').click()`); await sleep(600);
  ok(await A.ev(`__g24.paused===false && document.body.classList.contains('paused')===false`), 'mulai ulang: game baru tidak dijeda');
  // kembali ke menu: tidak ada sisa jeda
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(300);
  await A.ev(`document.getElementById('toMenu').click()`); await sleep(600);
  ok(await A.ev(`document.body.classList.contains('paused')===false && __g24.paused===false`), 'ke menu: tanpa sisa jeda');
  ok(A.errors.length === 0 && A.csp.length === 0, 'tanpa error JS dan pelanggaran CSP ' + JSON.stringify(A.errors));
  A.close();

  // Online: tidak dijeda saat Pengaturan terbuka
  const B = await openTab(URL, 390, 760, true);
  await B.ev(`localStorage.setItem('g24_nick','Budi');localStorage.setItem('g24_seenProfile','1');location.reload()`); await sleep(1500);
  await B.ev(`document.getElementById('goOnline').click()`); await sleep(400);
  await B.click('#create');
  await B.wait(`!document.getElementById('lobby').classList.contains('hidden')`);
  await B.ev(RS_SET('bots', 1)); await B.ev(CLOSE_RS); await sleep(600);
  await B.wait(`!document.getElementById('startRoom').disabled`);
  await B.click('#startRoom');
  const started = await B.wait(`!document.getElementById('game').classList.contains('hidden')`, 6000);
  if (started) {
    await B.ev(`document.getElementById('openOpts').click()`); await sleep(1500);
    ok(await B.ev(`document.body.classList.contains('paused')===false && getComputedStyle(document.getElementById('cards')).visibility==='visible'`), 'online: Pengaturan tidak menjeda dan kartu tetap terlihat');
  } else ok(false, 'online: game tidak mulai untuk uji');
  ok(B.errors.length === 0, 'online: tanpa error JS ' + JSON.stringify(B.errors));
  B.close();
} catch (e) {
  fail++; console.log('ERROR:', e.message);
} finally {
  console.log(pass + ' lulus, ' + fail + ' gagal');
  kill();
  process.exit(fail ? 1 : 0);
}
