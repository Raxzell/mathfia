// Layar Main solo dan tingkat kesulitan
// Jalankan: node tests/browser/solo-levels.mjs   (atau: npm run test:browser)
import { boot, sleep, until } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
try {
  const A = await openTab(URL, 1100, 1200);
  await A.ev(`localStorage.setItem('g24_speed','fast');localStorage.removeItem('g24_level');location.reload()`); await sleep(1500);
  await A.ev(`document.getElementById('start').click()`); await sleep(300);
  ok(await A.ev(`document.querySelector('#levels [data-level="hard"]').getAttribute('aria-checked')==='true'`), 'pilihan lama "Cepat" jadi tingkat Sulit');
  await A.ev(`document.getElementById('soloBack').click()`); await sleep(200);
  ok(await A.ev(`document.getElementById('start').textContent.trim()==='Main solo' && document.getElementById('goOnline').textContent.trim()==='Main online' && !document.querySelector('#start small, #goOnline small')`), 'tombol menu: hanya "Main solo", tanpa waktu');
  ok(await A.ev(`document.getElementById('soloBox').classList.contains('hidden') && !document.getElementById('speed')`), 'menu: tanpa lineup bot, pilihan waktu tidak di Pengaturan');
  await A.ev(`document.getElementById('start').click()`); await sleep(300);
  ok(await A.ev(`!document.getElementById('soloBox').classList.contains('hidden') && document.getElementById('menuMain').classList.contains('hidden')`), 'Main solo membuka layar solo');
  ok(await A.ev(`document.querySelectorAll('#lineup .suspect').length===4 && document.querySelectorAll('#levels [data-level]').length===3`), 'layar solo: 3 bot + kamu, 3 tingkat');
  ok(await A.ev(`document.querySelector('#levels [data-level="hard"]').getAttribute('aria-checked')==='true'`), 'tingkat terakhir terpilih');
  await A.ev(`document.querySelector('#levels [data-level="hard"]').focus()`);
  await A.ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`); await sleep(100);
  ok(await A.ev(`document.querySelector('#levels [data-level="easy"]').getAttribute('aria-checked')==='true' && localStorage.getItem('g24_level')==='easy'`), 'panah kanan dari Sulit berputar ke Mudah, tersimpan');
  await A.ev(`document.querySelector('#levels [data-level="normal"]').click()`); await sleep(100);
  await A.shot('4b-solo');
  await A.ev(`document.getElementById('soloBack').click()`); await sleep(200);
  ok(await A.ev(`!document.getElementById('menuMain').classList.contains('hidden')`), 'Kembali ke menu utama');
  await A.ev(`document.getElementById('start').click()`); await sleep(200);
  await A.ev(`document.querySelector('#levels [data-level="hard"]').click();document.getElementById('soloGo').click()`); await sleep(1000);
  ok(await A.ev(`!document.getElementById('game').classList.contains('hidden') && __g24.botLevel==='hard' && __g24.observeMs===45000`), 'Mulai: game jalan dengan bot sulit dan 45 detik');
  ok(await A.ev(`__session().botLevel==='hard'`), 'sesi solo mengingat tingkat');
  await A.ev(`__session().again()`); await sleep(300);
  ok(await A.ev(`__g24.botLevel==='hard'`), 'Main lagi memakai tingkat yang sama');
  await A.ev(`document.getElementById('toMenu').click()`); await sleep(300);
  ok(await A.ev(`!document.getElementById('menuMain').classList.contains('hidden')`), 'keluar dari solo kembali ke menu utama');

  const M = await openTab(URL, 390, 844, true);
  await M.ev(`document.getElementById('start').click()`); await sleep(400);
  await M.shot('4b-solo-hp', true);
  console.log('errors:', JSON.stringify([...A.errors, ...M.errors]));
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally { kill(); }
process.exit(typeof fail === 'number' && fail > 0 ? 1 : 0);
