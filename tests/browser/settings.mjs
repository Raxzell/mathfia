// Label beta dan pengaturan suara (efek dan musik, mute dan volume)
// Jalankan: node tests/browser/settings.mjs   (atau: npm run test:browser)
import { boot, sleep } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const ls = (k) => `localStorage.getItem('${k}')`;
const setRange = (id, v) => `(function(){var e=document.getElementById('${id}');e.value=${v};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`;
try {
  const A = await openTab(URL, 800, 700);
  await A.ev(`localStorage.clear();location.reload()`); await sleep(1500);
  ok(await A.ev(`!!document.querySelector('.brand .beta') && document.querySelector('.brand .beta').textContent==='Beta'`), 'label Beta tampil di samping nama');
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(300);
  ok(await A.ev(`document.getElementById('sfxVol').value==='100' && document.getElementById('musicVol').value==='60'`), 'volume bawaan: efek 100, musik 60');
  ok(await A.ev(`document.getElementById('musicVolOut').textContent`) === '60%', 'angka volume musik tampil');
  await A.ev(setRange('musicVol', 25));
  ok((await A.ev(ls('g24_musicvol'))) === '25', 'volume musik tersimpan');
  ok(await A.ev(`document.getElementById('musicVolOut').textContent`) === '25%', 'angka volume musik ikut berubah');
  await A.ev(setRange('sfxVol', 40));
  ok((await A.ev(ls('g24_sfxvol'))) === '40', 'volume efek tersimpan');
  await A.ev(`document.getElementById('musicBtn').click()`); await sleep(150);
  ok((await A.ev(ls('g24_musicmute'))) === '1' && await A.ev(`document.getElementById('musicVol').disabled`), 'musik dimatikan: tersimpan dan penggeser mati');
  ok((await A.ev(ls('g24_mute'))) !== '1', 'mute musik tidak mematikan efek suara');
  await A.ev(`document.getElementById('sound').click()`); await sleep(150);
  ok((await A.ev(ls('g24_mute'))) === '1' && await A.ev(`document.getElementById('sfxVol').disabled`), 'efek dimatikan: tersimpan dan penggeser mati');
  // muat ulang: semua nilai kembali
  await A.ev(`location.reload()`); await sleep(1500);
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(300);
  ok(await A.ev(`document.getElementById('musicVol').value==='25' && document.getElementById('sfxVol').value==='40' && document.getElementById('musicVol').disabled && document.getElementById('sfxVol').disabled`), 'nilai kembali setelah muat ulang');
  // nilai rusak di penyimpanan tidak merusak halaman
  await A.ev(`localStorage.setItem('g24_musicvol','abc');localStorage.setItem('g24_sfxvol','999');location.reload()`); await sleep(1500);
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(300);
  ok(await A.ev(`document.getElementById('musicVol').value==='60' && document.getElementById('sfxVol').value==='100'`), 'nilai rusak: musik kembali 60, efek dibatasi 100');
  // bahasa Inggris dan HP kecil
  await A.ev(`document.querySelector('[data-lang="en"]').click()`); await sleep(200);
  ok((await A.ev(`document.getElementById('musicBtn').parentNode.querySelector('.opts-l').textContent`)) === 'Music', 'teks Inggris: Music');
  const M = await openTab(URL, 320, 568, true);
  await M.ev(`localStorage.clear();location.reload()`); await sleep(1500);
  await M.ev(`document.getElementById('openOpts').click()`); await sleep(300);
  const box = await M.ev(`(function(){var s=document.getElementById('opts').getBoundingClientRect();return s.left>=0&&s.right<=window.innerWidth})()`);
  ok(box, 'lembar pengaturan muat lebar layar 320');
  ok(await M.ev(`document.documentElement.scrollWidth<=window.innerWidth`), 'tanpa gulir menyamping di 320');
  await M.shot('settings-hp');
  // musik latar: diam sebelum disentuh, santai di menu, berhenti saat dimatikan, tegang bisa dipilih
  const Q = await openTab(URL, 800, 700);
  await Q.ev(`localStorage.clear();location.reload()`); await sleep(1500);
  ok(await Q.ev(`G24.Sound.mood==='calm' && G24.Sound.playing===null`), 'musik: menu minta santai, diam sebelum disentuh');
  await Q.ev(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));document.getElementById('openOpts').click();true`); await sleep(400);
  ok(await Q.ev(`G24.Sound.playing`) === 'calm', 'musik: setelah sentuhan pertama, santai diputar');
  await Q.ev(`document.getElementById('musicBtn').click()`); await sleep(200);
  ok(await Q.ev(`G24.Sound.playing`) === null, 'musik: mute menghentikan musik');
  await Q.ev(`document.getElementById('musicBtn').click()`); await sleep(200);
  ok(await Q.ev(`G24.Sound.playing`) === 'calm', 'musik: nyala lagi, santai kembali');
  await Q.ev(`G24.Sound.setMood('tense')`); await sleep(200);
  ok(await Q.ev(`G24.Sound.playing`) === 'tense', 'musik: nuansa tegang bisa diputar');
  await Q.ev(`G24.Sound.setMood('calm')`);
  await Q.ev(`document.querySelector('#sheet [data-close]') && document.querySelector('#sheet [data-close]').click()`);
  await Q.ev(`document.getElementById('start').click();document.getElementById('soloGo').click();document.getElementById('soloGo').click();true`);
  ok(await Q.wait(`!document.getElementById('game').classList.contains('hidden')`) && await Q.ev(`G24.Sound.mood`) === 'calm', 'musik: fase mengamati tetap santai');
  ok(Q.errors.length === 0, 'musik: tanpa error JS ' + JSON.stringify(Q.errors));
  console.log('errors:', JSON.stringify(A.errors), JSON.stringify(M.errors));
  console.log(pass + ' lulus, ' + fail + ' gagal');
} finally { kill(); }
process.exit(fail > 0 ? 1 : 0);
