// Tombol Mustahil: saklar, tampilan sama dengan Bisa jawab, umumkan saat dituding, hasil ronde
// Jalankan: node tests/browser/impossible.mjs   (atau: npm run test:browser)
import { boot, sleep } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
// Kartu 2-2-2-2 (mustahil) dan bot dibuat diam, supaya hasilnya pasti.
const IMP = `(function(){var g=__g24;g.cards=[{rank:'2',suit:'S'},{rank:'2',suit:'H'},{rank:'2',suit:'D'},{rank:'2',suit:'C'}];g.solution=null;g.players.forEach(function(p){if(p.plan)p.plan.actions=[]});return true})()`;
const SKIP = `(function(){var g=__g24,off=0;var c0=g.clock;g.clock=function(){return c0()+off};off=g.deadline-c0()+10;g.tick();g.clock=c0;return g.phase})()`;
try {
  for (const [w, h, lang] of [[390, 700, 'id'], [1366, 650, 'en']]) {
    const A = await openTab(URL, w, h, w < 700);
    await A.ev(`localStorage.setItem('g24_nick','Raxzell');localStorage.setItem('g24_lang','${lang}');localStorage.setItem('g24_seenTut','1');localStorage.setItem('g24_seenProfile','1');localStorage.setItem('g24_mute','1');localStorage.setItem('g24_musicmute','1');location.reload()`);
    await sleep(1600);
    await A.ev(`document.getElementById('start').click();document.getElementById('soloGo').click()`);
    ok(await A.wait(`!document.getElementById('game').classList.contains('hidden') && !!document.getElementById('impBtn')`), w + ': tombol Mustahil ada saat mengamati');
    await A.ev(IMP);
    await A.ev(`document.getElementById('impBtn').click()`); await sleep(300);
    ok(await A.ev(`__g24.players[3].claim==='impossible' && __g24.players[3].on===true`), w + ': Mustahil menyalakan lampu');
    ok(await A.ev(`document.getElementById('impBtn').classList.contains('is-on') && !document.getElementById('sw').classList.contains('is-on') && document.getElementById('me').classList.contains('on')`), w + ': Mustahil menyala, Bisa jawab tidak, panel menyala');
    ok(await A.ev(`(function(){var a=document.getElementById('sw').getBoundingClientRect(),b=document.getElementById('impBtn').getBoundingClientRect();return Math.abs(a.width-b.width)<2&&Math.abs(a.height-b.height)<2&&Math.abs(a.top-b.top)<2})()`), w + ': dua tombol sama besar dan sejajar');
    // Bisa jawab saat Mustahil menyala: pindah ke Bisa jawab, lampu tetap menyala
    await A.ev(`document.getElementById('sw').click()`); await sleep(200);
    ok(await A.ev(`__g24.players[3].claim==='answer' && document.getElementById('sw').classList.contains('is-on') && !document.getElementById('impBtn').classList.contains('is-on')`), w + ': Mustahil -> Bisa jawab');
    await A.ev(`document.getElementById('impBtn').click()`); await sleep(200);
    ok(await A.ev(`document.getElementById('impBtn').getAttribute('aria-pressed')==='true'`), w + ': aria-pressed ikut');
    await A.shot('imp-observe-' + w);
    // tekan Mustahil lagi: lampu mati
    await A.ev(`document.getElementById('impBtn').click()`); await sleep(200);
    ok(await A.ev(`__g24.players[3].on===false && __g24.players[3].claim===null`), w + ': tekan lagi mematikan Mustahil');
    await A.ev(`document.getElementById('sw').click()`); await sleep(200);
    const order = await A.ev(`__g24.players[3].onOrder`);
    await A.ev(`document.getElementById('impBtn').click()`); await sleep(200);
    ok(order > 0 && await A.ev(`__g24.players[3].claim==='impossible' && __g24.players[3].onOrder===${order}`), w + ': Bisa jawab ke Mustahil, urutan menyala tetap');
    ok(await A.ev(`document.documentElement.scrollWidth<=window.innerWidth+1 && document.documentElement.scrollHeight<=window.innerHeight`), w + ': layar mengamati tetap muat');
    // waktu habis: yang mati +1, ada baris "bilang mustahil"
    ok((await A.ev(SKIP)) === 'result', w + ': waktu habis');
    await sleep(500);
    ok(await A.ev(`__g24.result.kind==='impsplit' && __g24.players[3].penalty===0 && __g24.players[0].penalty===1`), w + ': kartu mustahil: yang mati +1, kamu aman');
    const claimTxt = await A.ev(`(document.querySelector('#result .claims')||{}).textContent||''`);
    ok(claimTxt.length > 0, w + ': hasil ronde menyebut siapa yang bilang mustahil: ' + claimTxt);
    await A.shot('imp-result-split-' + w);
    // ronde 2: kamu dituding, umumkan Mustahil
    await A.ev(SKIP); await sleep(800);
    await A.ev(IMP);
    await A.ev(`(function(){var g=__g24;g.rng=function(){return 0.999};g.setOn(0,true);g.setOn(1,true);return true})()`);
    await A.ev(`document.getElementById('impBtn').click()`);
    for (let i = 0; i < 40 && !(await A.ev(`!!document.getElementById('declImp')`)); i++) await sleep(300);
    ok(await A.ev(`!!document.getElementById('declImp') && document.getElementById('declImp').classList.contains('hot')`), w + ': saat dituding, tombol Mustahil menyala');
    ok(await A.ev(`document.getElementById('banner').textContent.length>0`), w + ': pengumuman tampil');
    ok(await A.ev(`document.documentElement.scrollWidth<=window.innerWidth+1 && document.documentElement.scrollHeight<=window.innerHeight`), w + ': layar membuktikan tetap muat dengan tombol baru');
    ok(await A.ev(`(function(){var p=document.getElementById('me').getBoundingClientRect();return ['undo','clr','declImp','sub'].every(function(id){var r=document.getElementById(id).getBoundingClientRect();return r.left>=p.left-1&&r.right<=p.right+1&&document.getElementById(id).scrollWidth<=document.getElementById(id).clientWidth+1})})()`), w + ': empat tombol aksi muat di panel, teks tidak terpotong');
    await sleep(1800); // tunggu pita TUDINGAN lewat, supaya gambar bersih
    await A.shot('imp-prove-' + w);
    const accuser = await A.ev(`__g24.accuser`);
    await A.ev(`document.getElementById('declImp').click()`); await sleep(700);
    ok(await A.ev(`__g24.result && __g24.result.reason==='impossible' && __g24.players[${accuser}].penalty>=4`), w + ': umumkan Mustahil benar: penuding +4');
    ok((await A.ev(`document.querySelector('#result .stamp').textContent`)).length > 0, w + ': cap hasil tampil');
    await A.shot('imp-result-proof-' + w);
    ok(A.errors.length === 0, w + ': tanpa error JS ' + JSON.stringify(A.errors));
    ok(A.csp.length === 0, w + ': tanpa pelanggaran CSP');
    A.close();
  }
} catch (e) {
  fail++; console.log('ERROR:', e.message);
} finally {
  console.log(pass + ' lulus, ' + fail + ' gagal');
  kill();
  process.exit(fail ? 1 : 0);
}
