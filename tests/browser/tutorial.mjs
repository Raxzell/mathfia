// Cara main dan tutorial 6 langkah
// Jalankan: node tests/browser/tutorial.mjs   (atau: npm run test:browser)
import { boot, sleep, until } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const step = `(function(){var e=document.querySelector('#sheet .tut-count');return e?e.textContent:''})()`;
try {
  const M = await openTab(URL, 390, 844, true);
  await M.ev(`localStorage.setItem('g24_level','hard');localStorage.setItem('g24_char','5');location.reload()`); await sleep(1500);
  ok(await M.ev(`document.getElementById('openHowto').classList.contains('new')`), 'menu: tanda baru di Cara main');
  await M.ev(`document.getElementById('openHowto').click()`); await sleep(300);
  ok(await M.ev(`!!document.getElementById('tutStart') && !!document.querySelector('#sheet .howto-sheet ol')`), 'Cara main: tombol tutorial + aturan singkat');
  await M.shot('4c-howto-hp');
  await M.ev(`document.getElementById('tutStart').click()`); await sleep(300);
  ok((await M.ev(step)).indexOf('1 dari 6') >= 0 && await M.ev(`document.querySelector('[data-tut="prev"]').disabled`), 'tutorial langkah 1, Kembali mati');
  ok(!(await M.ev(`document.getElementById('openHowto').classList.contains('new')`)), 'tanda baru hilang setelah tutorial dibuka');
  await M.shot('4c-tut1-hp');
  for (let s = 2; s <= 6; s++) {
    await M.ev(`document.querySelector('[data-tut="next"]').click()`); await sleep(250);
    ok((await M.ev(step)).indexOf(s + ' dari 6') >= 0, 'Lanjut ke langkah ' + s);
    if (s === 2 || s === 4 || s === 5) await M.shot('4c-tut' + s + '-hp');
  }
  ok(await M.ev(`!document.querySelector('[data-tut="next"]') && !!document.getElementById('tutPlay')`), 'langkah terakhir: tombol Coba main');
  await M.ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))`); await sleep(200);
  ok((await M.ev(step)).indexOf('5 dari 6') >= 0, 'panah kiri mundur satu langkah');
  await M.ev(`document.querySelector('[data-tut="2"]').click()`); await sleep(200);
  ok((await M.ev(step)).indexOf('3 dari 6') >= 0, 'titik langkah bisa ditekan');
  await M.ev(`document.querySelector('[data-tut="5"]').click()`); await sleep(200);
  await M.ev(`document.getElementById('tutPlay').click()`); await sleep(400);
  ok(await M.ev(`document.getElementById('overlay').classList.contains('hidden') && !document.getElementById('soloBox').classList.contains('hidden') && document.querySelector('#levels [data-level="easy"]').getAttribute('aria-checked')==='true'`), 'Coba main: lembar tutup, layar solo terbuka di tingkat Mudah');
  // Bahasa Inggris
  await M.ev(`document.querySelector('[data-lang="en"]').click();document.getElementById('soloBack').click();document.getElementById('openHowto').click()`); await sleep(200);
  await M.ev(`document.getElementById('tutStart').click()`); await sleep(200);
  ok((await M.ev(step)).indexOf('Step 1 of 6') >= 0 && (await M.ev(`document.querySelector('.tut-title').textContent`)) === 'Make 24', 'tutorial bahasa Inggris');
  console.log('errors:', JSON.stringify(M.errors));
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally { kill(); }
process.exit(typeof fail === 'number' && fail > 0 ? 1 : 0);
