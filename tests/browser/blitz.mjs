// Mode Blitz (adu cepat) dan cara hitung Gabung, di Chrome sungguhan.
// Jalankan: node tests/browser/blitz.mjs   (atau: npm run test:browser)
import { boot, sleep } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

// Di halaman: cari urutan Gabung yang menghasilkan 24 untuk kartu sekarang. Hasil: { aces: {i: v}, steps: [[i, op, j], ...] }
const PLAN = `(function(cards){
  var C=G24.Combine, ops=['+','-','*','/'];
  var aceIdx=cards.map(function(c,i){return c.rank==='A'?i:-1}).filter(function(i){return i>=0});
  for (var m=0;m<(1<<aceIdx.length);m++){
    var st=C.init(cards), aces={};
    aceIdx.forEach(function(i,b){var v=(m>>b)&1?11:1; C.setAce(st,i,v); aces[i]=v;});
    var steps=[];
    var found=(function dfs(){
      if (C.done(st)) return C.is24(st);
      var n=st.tiles.length;
      for (var i=0;i<n;i++) for (var j=0;j<n;j++) { if (i===j) continue;
        for (var k=0;k<4;k++){ var r=C.combine(st,i,ops[k],j); if(!r.ok) continue; steps.push([i,ops[k],j]); if (dfs()) return true; steps.pop(); C.undo(st); } }
      return false;
    })();
    if (found) return {aces:aces, steps:steps};
  }
  return null;
})(__blitz.phase==='play'?__blitz.cards:__g24.cards)`;
const TILE = (i) => `(document.querySelector('#me [data-ct="${i}"][data-av].on')||document.querySelector('#me [data-ct="${i}"]:not([data-av])'))`;
// Jalankan rencana lewat klik, seperti pemain.
async function play(A, plan) {
  for (const i of Object.keys(plan.aces)) {
    if (plan.aces[i] === 11) await A.ev(`document.querySelector('#me [data-ct="${i}"][data-av="11"]').click()`);
  }
  // Ubin yang dipilih As tadi jadi terpilih; mulai bersih.
  await A.ev(`(function(){var b=document.querySelector('#me .key.sel [data-av].on, #me .key.sel');return true})()`);
  for (const [i, op, j] of plan.steps) {
    const selNow = await A.ev(`(function(){var s=document.querySelector('#me .cb-keys .sel');if(!s)return -1;var b=s.matches('[data-ct]')?s:s.querySelector('[data-ct]');return +b.getAttribute('data-ct')})()`);
    // Ubin As punya tombol 1 dan 11. Tekan tombol yang sedang menyala, supaya nilai As yang dipilih tadi tidak berubah lagi.
    if (selNow !== i) await A.ev(`(function(){${TILE(i)}.click();return true})()`);
    await A.ev(`document.querySelector('#me [data-cop="${op}"]').click()`);
    await A.ev(`${TILE(j)}.click()`);
    await sleep(60);
  }
}
const quiet = `(function(){__blitz.players.forEach(function(p){p.plan=null});return true})()`;
const timeUp = `(function(){var g=__blitz;g.deadline=Date.now()-1;g.tick();return g.phase})()`;

try {
  for (const [w, h, lang] of [[390, 700, 'id'], [1366, 650, 'en'], [320, 568, 'id']]) {
    const A = await openTab(URL, w, h, w < 700);
    await A.ev(`localStorage.clear();localStorage.setItem('g24_nick','Raxzell');localStorage.setItem('g24_lang','${lang}');localStorage.setItem('g24_seenTut','1');localStorage.setItem('g24_seenProfile','1');localStorage.setItem('g24_mute','1');localStorage.setItem('g24_musicmute','1');location.reload()`);
    await sleep(1600);
    const fits = () => A.ev(`document.documentElement.scrollWidth<=window.innerWidth+1 && document.documentElement.scrollHeight<=window.innerHeight`);
    // versi di Pengaturan
    await A.ev(`document.getElementById('openOpts').click()`); await sleep(200);
    ok((await A.text('#appVer')) === 'Mathfia ' + (await A.ev(`G24.VERSION`)) + ' beta', w + ': versi tampil di Pengaturan');
    await A.ev(`document.querySelector('[data-close-opts]').click()`); await sleep(200);

    // layar Main solo: pilih Blitz
    await A.ev(`document.getElementById('start').click()`); await sleep(300);
    ok(await A.ev(`document.querySelectorAll('#modeTabs [data-smode]').length===2 && document.querySelector('[data-smode="classic"]').getAttribute('aria-checked')==='true'`), w + ': dua mode, bawaan Classic');
    ok(await A.ev(`document.getElementById('bzLen').classList.contains('hidden') && !!document.querySelector('#levels .lv-time')`), w + ': Classic: tanpa pilihan panjang Blitz, ada waktu per tingkat');
    await A.ev(`document.querySelector('[data-smode="blitz"]').click()`); await sleep(200);
    ok(await A.ev(`document.querySelector('[data-smode="blitz"]').getAttribute('aria-checked')==='true' && localStorage.getItem('g24_smode')==='blitz'`), w + ': Blitz terpilih dan tersimpan');
    ok(await A.ev(`!document.getElementById('bzLen').classList.contains('hidden') && document.querySelectorAll('#bzRounds [data-bzr]').length===3 && !document.querySelector('#levels .lv-time')`), w + ': Blitz: pilihan 10/15/20 ronde, tanpa angka waktu');
    await A.ev(`document.querySelector('[data-bzr="15"]').click()`); await sleep(150);
    ok(await A.ev(`document.querySelector('[data-bzr="15"]').getAttribute('aria-pressed')==='true' && localStorage.getItem('g24_bzrounds')==='15'`), w + ': 15 ronde terpilih');
    ok(await A.ev(`document.querySelectorAll('#bzTime [data-bzt]').length===3 && document.querySelector('[data-bzt="45"]').getAttribute('aria-pressed')==='true'`), w + ': pilihan waktu 30/45/60, bawaan 45');
    await A.ev(`document.querySelector('[data-bzt="60"]').click()`); await sleep(150);
    ok(await A.ev(`document.querySelector('[data-bzt="60"]').getAttribute('aria-pressed')==='true' && localStorage.getItem('g24_bztime')==='60'`), w + ': 60 detik terpilih dan tersimpan');
    ok(await fits(), w + ': layar Main solo (Blitz) muat satu layar');
    await A.shot('blitz-solo-' + w);

    // mulai
    await A.ev(`document.getElementById('soloGo').click()`);
    ok(await A.wait(`!document.getElementById('game').classList.contains('hidden') && document.getElementById('game').classList.contains('blitz')`), w + ': Blitz mulai di layar game');
    await A.ev(quiet);
    ok(await A.ev(`__blitz.totalRounds===15 && document.getElementById('rnTotal').textContent==='/15'`), w + ': 15 ronde');
    ok(await A.ev(`__blitz.roundMs===60000`), w + ': ronde 60 detik');
    ok(await A.ev(`document.querySelectorAll('#bzStrip .bz-chip').length===4 && getComputedStyle(document.getElementById('bots')).display==='none'`), w + ': papan skor 4 pemain, kursi Classic tersembunyi');
    ok(await A.ev(`document.querySelectorAll('#me .cb-keys [data-ct]').length>=4 && document.querySelectorAll('#me [data-cop]').length===4 && !document.getElementById('declImp')`), w + ': kalkulator Gabung terbuka, tanpa tombol Mustahil');
    ok(await A.ev(`document.getElementById('deckInfo').textContent===''`), w + ': tanpa info sisa dek');
    ok(await fits(), w + ': layar Blitz muat satu layar');
    await A.shot('blitz-play-' + w);

    // jalur salah: gabung sembarang sampai tinggal satu, bukan 24 -> Kirim mati, Hapus menyala
    const wrongPath = await A.ev(`(function(){var st=G24.Combine.init(__blitz.cards);G24.Combine.combine(st,0,'+',1);G24.Combine.combine(st,0,'+',1);G24.Combine.combine(st,0,'+',1);return G24.Frac.isInt(st.tiles[0].v,24)?null:true})()`);
    if (wrongPath) {
      for (let s = 0; s < 3; s++) {
        // Hasil gabungan langsung terpilih; ketuk ubin pertama hanya kalau belum terpilih.
        if (await A.ev(`!document.querySelector('#me .cb-keys .sel')`)) await A.ev(`document.querySelector('#me [data-ct="0"]:not([data-av="11"])').click()`);
        await A.ev(`document.querySelector('#me [data-cop="+"]').click()`);
        await A.ev(`document.querySelector('#me [data-ct="1"]:not([data-av="11"])').click()`);
        await sleep(50);
      }
      ok(await A.ev(`document.querySelectorAll('#me .cb-keys [data-ct]').length<=2 && document.getElementById('sub').disabled && !!document.querySelector('#me .res.no')`), w + ': hasil bukan 24: Kirim mati, pesan merah');
      ok(await A.ev(`!__blitz.players[3].solved`), w + ': hasil bukan 24 tidak dikirim');
      await A.ev(`document.getElementById('clr').click()`); await sleep(100);
      ok(await A.ev(`document.querySelectorAll('#me .cb-keys .tile').length===4`), w + ': Kosongkan: 4 ubin lagi');
    }
    // jalur benar: langsung terkirim
    const plan = await A.ev(PLAN);
    ok(!!plan, w + ': ada urutan Gabung untuk kartu ini');
    await play(A, plan);
    ok(await A.wait(`__blitz.players[3].solved===true`, 3000), w + ': hasil 24 langsung terkirim, kamu benar');
    await sleep(300);
    ok(await A.ev(`__blitz.players[3].score>100 && document.querySelector('#bzStrip .bz-chip.me.ok')!==null && !!document.querySelector('#me .bz-done')`), w + ': skor masuk, papan skor dan panel menandai benar');
    ok(await A.ev(`!document.getElementById('banner').classList.contains('hidden') && __blitz.cut===true`), w + ': kamu yang pertama: pengumuman tampil, sisa waktu dipotong');
    ok(await fits(), w + ': layar setelah benar tetap muat');
    await A.shot('blitz-solved-' + w);

    // hasil ronde
    ok((await A.ev(timeUp)) === 'result', w + ': waktu habis, hasil ronde');
    await sleep(500);
    ok(await A.ev(`!document.getElementById('result').classList.contains('hidden') && document.querySelectorAll('#result .bz-row').length===1 && document.querySelector('#result .bz-row.me')!==null`), w + ': hasil ronde menampilkan yang benar');
    await A.shot('blitz-result-' + w);
    await A.ev(`document.getElementById('next').click()`); await sleep(500);
    ok(await A.ev(`__blitz.round===2 && __blitz.phase==='play'`), w + ': ronde 2');
    await A.ev(quiet);

    // As: dua tombol 1 dan 11
    await A.ev(`(function(){var g=__blitz;g.cards=[{rank:'A',suit:'S',id:'AS'},{rank:'2',suit:'H',id:'2H'},{rank:'K',suit:'D',id:'KD'},{rank:'A',suit:'C',id:'AC'}];g.solution=G24.Solver.solve(g.cards);g.emit('change');return true})()`); await sleep(300);
    ok(await A.ev(`document.querySelectorAll('#me .key.ace [data-av]').length===4`), w + ': As punya tombol 1 dan 11');
    await A.ev(`document.querySelector('#me [data-ct="0"][data-av="11"]').click()`); await sleep(100);
    ok(await A.ev(`document.querySelector('#me [data-ct="0"][data-av="11"]').classList.contains('on') && document.querySelector('#me .key.ace.sel')!==null`), w + ': As jadi 11 dan terpilih');
    await A.ev(`document.getElementById('clr').click()`); await sleep(100);

    // mode Rumus: kirim yang salah -> tunggu 1,5 detik
    await A.ev(`document.getElementById('calcMode').click()`); await sleep(200);
    ok(await A.ev(`localStorage.getItem('g24_calc')==='expr' && document.querySelectorAll('#me [data-card]').length>=4 && document.querySelectorAll('#me [data-op]').length===6`), w + ': pindah ke Rumus, pilihan tersimpan');
    // A(1) + 2 + K(10) + A(1) = 14
    for (const sel of ['[data-card="0"][data-v="1"]', '[data-op="+"]', '[data-card="1"]', '[data-op="+"]', '[data-card="2"]', '[data-op="+"]', '[data-card="3"][data-v="1"]']) {
      await A.ev(`document.querySelector('#me ${sel}').click()`);
    }
    await A.ev(`document.getElementById('sub').click()`); await sleep(250);
    ok(await A.ev(`document.getElementById('sub').disabled && document.querySelector('#me .err').textContent.length>0 && !__blitz.players[3].solved`), w + ': rumus bukan 24: tunggu sebentar, Kirim mati');
    await sleep(1700);
    ok(await A.ev(`!document.getElementById('sub').disabled`), w + ': setelah 1,5 detik Kirim menyala lagi');
    await A.ev(`document.getElementById('calcMode').click()`); await sleep(150);
    ok(await A.ev(`localStorage.getItem('g24_calc')==='combine' && !!document.querySelector('#me .cb-keys')`), w + ': kembali ke Gabung');

    // jeda saat Pengaturan terbuka
    await A.ev(`document.getElementById('openOpts').click()`);
    ok(await A.wait(`__blitz.paused===true`, 3000), w + ': Pengaturan menjeda Blitz');
    await A.ev(`document.querySelector('[data-close-opts]').click()`);
    ok(await A.wait(`__blitz.paused===false`, 3000), w + ': tutup Pengaturan, lanjut');

    // akhir game
    await A.ev(`(function(){var g=__blitz;g.totalRounds=g.round;g.players[0].score=150;g.players[1].score=90;return true})()`);
    await A.ev(timeUp); await sleep(300);
    await A.ev(`(function(){var g=__blitz;g.deadline=Date.now()-1;g.tick();return g.phase})()`);
    ok(await A.wait(`!document.getElementById('final').classList.contains('hidden')`, 3000), w + ': layar akhir');
    await sleep(600);
    ok(await A.ev(`document.querySelectorAll('#board tr').length===5 && document.querySelector('#board th:last-child').textContent.length>0 && document.querySelectorAll('#podium .champ').length>=2`), w + ': papan skor akhir dan podium');
    ok((await A.text('#final [data-i18n="endSub"]')) === (lang === 'id' ? 'Skor tertinggi menang.' : 'Highest score wins.'), w + ': teks akhir Blitz');
    ok(await fits(), w + ': layar akhir muat');
    await A.shot('blitz-final-' + w);
    // main lagi: Blitz lagi
    await A.ev(`document.getElementById('again').click()`); await sleep(600);
    ok(await A.ev(`__blitz.phase==='play' && __blitz.round===1 && document.getElementById('game').classList.contains('blitz')`), w + ': Main lagi memulai Blitz lagi');
    await A.ev(`document.getElementById('openOpts').click()`); await sleep(200);
    await A.ev(`document.getElementById('toMenu').click()`); await sleep(500);
    ok(await A.ev(`!document.getElementById('menu').classList.contains('hidden') && __blitz.phase==='idle'`), w + ': keluar ke menu');

    // Classic memakai Gabung juga, dengan tombol Mustahil
    await A.ev(`document.getElementById('start').click()`); await sleep(200);
    await A.ev(`document.querySelector('[data-smode="classic"]').click()`); await sleep(100);
    await A.ev(`document.getElementById('soloGo').click()`); await sleep(1500);
    ok(await A.ev(`!document.getElementById('game').classList.contains('blitz') && getComputedStyle(document.getElementById('bots')).display!=='none' && document.getElementById('bzStrip').classList.contains('hidden')`), w + ': Classic: kursi lawan kembali, papan Blitz tersembunyi');
    await A.ev(`(function(){var g=__g24;g.cards=[{rank:'6',suit:'H',id:'6H'},{rank:'2',suit:'S',id:'2S'},{rank:'6',suit:'D',id:'6D'},{rank:'2',suit:'C',id:'2C'}];g.solution=G24.Solver.solve(g.cards);g.players.forEach(function(p){if(p.plan)p.plan.actions=[]});g.rng=function(){return 0.999};[0,1,3].forEach(function(p){g.setOn(p,true)});return true})()`);
    for (let i = 0; i < 40 && !(await A.ev(`!!document.getElementById('declImp')`)); i++) await sleep(300);
    ok(await A.ev(`!!document.querySelector('#me .cb-keys') && !!document.getElementById('declImp') && !!document.getElementById('sub') && document.getElementById('sub').disabled`), w + ': Classic dituding: Gabung, Mustahil, Kirim mati sebelum 24');
    ok(await fits(), w + ': Classic membuktikan dengan Gabung tetap muat');
    const cplan = await A.ev(PLAN);
    await play(A, cplan);
    await sleep(200);
    ok(await A.ev(`!document.getElementById('sub').disabled && !!document.querySelector('#me .res.ok')`), w + ': Classic: setelah 24, Kirim menyala (tidak terkirim sendiri)');
    await A.shot('classic-combine-' + w);
    await A.ev(`document.getElementById('sub').click()`); await sleep(600);
    ok(await A.ev(`__g24.result && __g24.result.kind==='proof' && __g24.result.success===true`), w + ': Classic: rumus Gabung terbukti');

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
