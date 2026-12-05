// Semua layar muat satu layar di beberapa ukuran
// Jalankan: node tests/browser/fit.mjs   (atau: npm run test:browser)
import { boot, sleep, until } from './lib.mjs';
const { SP, openTab, kill } = await boot();

const URL = `http://127.0.0.1:${SP}/`;
// Ukur berapa piksel tiap layar meluber ke bawah (scrollHeight - innerHeight). 0 = muat satu layar.
// Bawaan: 5 ukuran yang mewakili laptop, monitor besar, dan HP. FULL=1 memakai 9 ukuran.
const DEFAULT_VPS = process.env.FULL ? '1366x650,1280x720,1920x940,1024x600,768x1024,414x740,390x700,360x640,320x568' : '1366x650,1920x940,1024x600,390x700,320x568';
const VPS = (process.env.VPS || DEFAULT_VPS).split(',').map((s) => s.split('x').map(Number));
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const over = `Math.max(0, document.documentElement.scrollHeight - window.innerHeight)`;
const rows = [];
async function run(w, h) {
  const mobile = w <= 768;
  const A = await openTab(URL, w, h, mobile);
  const rec = {};
  const m = async (name) => { if (!ONLY.length || ONLY.includes(name)) { await sleep(250); rec[name] = await A.ev(over); } };
  await A.ev(`localStorage.setItem('g24_nick','Raxzell');localStorage.setItem('g24_char','0');localStorage.setItem('g24_seenTut','1');localStorage.setItem('g24_seenProfile','1');location.reload()`); await sleep(1600);
  await m('menu');
  await A.ev(`document.getElementById('start').click()`); await sleep(300); await m('solo');
  await A.ev(`document.getElementById('soloBack').click();document.getElementById('goOnline').click()`); await sleep(400); await m('hub');
  await A.ev(`document.getElementById('goCode').click()`); await sleep(300); await m('code');
  await A.ev(`document.getElementById('onlineBack').click();document.getElementById('create').click()`); await sleep(1400); await m('lobby1');
  await A.ev(`document.getElementById('openRoomSet').click()`); await sleep(300);
  await A.ev(`document.querySelector('#sheet [data-set="seats"][data-val="4"]').click()`); await sleep(300);
  await A.ev(`document.querySelector('#sheet [data-set="bots"][data-val="3"]').click()`); await sleep(500);
  await A.ev(`document.querySelector('#sheet [data-close]').click()`); await sleep(900); await m('lobby4');
  await A.ev(`document.getElementById('lobbyLeave').click()`); await sleep(500);
  await A.ev(`document.getElementById('onlineBack').click()`); await sleep(300);
  // game (solo, 3 lawan = kasus terpadat)
  await A.ev(`document.getElementById('start').click();document.getElementById('soloGo').click()`); await sleep(1500);
  await m('observe');
  await A.ev(`(function(){var g=__g24;g.rng=function(){return 0.999};[0,1,2].forEach(function(p){g.setOn(p,true)})})()`);
  for (let i = 0; i < 20 && !(await A.ev(`!!document.querySelector('#bots [data-pick]')`)); i++) await sleep(300);
  await m('pick');
  await A.ev(`document.querySelector('#bots [data-pick]').click()`); await sleep(600); await m('prove-bot');
  await A.ev(`document.getElementById('openOpts').click()`); await sleep(200);
  await A.ev(`document.getElementById('restart').click()`); await sleep(1500);
  // giliran membuktikan: bot terakhir menuding, manusia yang dituding
  await A.ev(`(function(){var g=__g24;g.rng=function(){return 0.999};[0,1,3].forEach(function(p){g.setOn(p,true)})})()`);
  for (let i = 0; i < 60 && !(await A.ev(`!!document.getElementById('sub')`)); i++) await sleep(300);
  await m('prove');
  // layar akhir: majukan jam mesin
  await A.ev(`(function(){var g=__g24;g.totalRounds=1;var off=0;for(var i=0;i<8;i++){off+=1000000;g.clock=function(){return Date.now()+off};g.tick()}})()`); await sleep(800);
  await m('final');
  rec.shown = await A.ev(`!document.getElementById('final').classList.contains('hidden')`);
  // Blitz: layar Main solo, ronde berjalan (kalkulator Gabung dengan dua As), hasil ronde, layar akhir
  await A.ev(`document.getElementById('backMenu').click()`); await sleep(400);
  await A.ev(`document.getElementById('start').click()`); await sleep(200);
  await A.ev(`document.querySelector('[data-smode="blitz"]').click()`); await sleep(200); await m('bz-solo');
  await A.ev(`document.getElementById('soloGo').click()`); await sleep(1500);
  await A.ev(`(function(){var g=__blitz;g.players.forEach(function(p){p.plan=null});g.cards=[{rank:'A',suit:'S',id:'AS'},{rank:'10',suit:'H',id:'10H'},{rank:'K',suit:'D',id:'KD'},{rank:'A',suit:'C',id:'AC'}];g.emit('change');return true})()`);
  await sleep(300); await m('bz-play');
  await A.ev(`(function(){var g=__blitz;g.deadline=Date.now()-1;g.tick();return 1})()`); await sleep(400); await m('bz-result');
  await A.ev(`(function(){var g=__blitz;g.totalRounds=g.round;g.players[0].score=150;g.players[1].score=90;g.players[3].score=40;g.deadline=Date.now()-1;g.tick();return 1})()`); await sleep(800); await m('bz-final');
  await A.ev(`document.querySelector('[data-smode]') && localStorage.setItem('g24_smode','classic')`);
  A.close && A.close();
  rows.push([w + 'x' + h, rec]);
}
try {
  for (const [w, h] of VPS) await run(w, h);
  const names = ['menu', 'solo', 'hub', 'code', 'lobby1', 'lobby4', 'observe', 'pick', 'prove-bot', 'prove', 'final', 'bz-solo', 'bz-play', 'bz-result', 'bz-final'].filter((n) => !ONLY.length || ONLY.includes(n));
  console.log('viewport'.padEnd(10) + names.map((n) => n.padStart(10)).join(''));
  for (const [vp, r] of rows) console.log(vp.padEnd(10) + names.map((n) => String(r[n] === undefined ? '-' : r[n]).padStart(10)).join('') + (r.shown === false ? '   (layar akhir tidak tercapai)' : ''));
  // Tiap layar harus muat tanpa gulir. Hanya daftar room dan lembar yang boleh menggulir (bukan bagian dari halaman).
  let pass = 0, fail = 0;
  for (const [vp, r] of rows) for (const [k, v] of Object.entries(r)) {
    if (k === 'shown') continue;
    if (v > 0) { fail++; console.log('FAIL: ' + vp + ' layar ' + k + ' meluber ' + v + ' px'); } else pass++;
  }
  const missing = rows.filter(([, r]) => r.shown === false);
  if (missing.length) { fail++; console.log('FAIL: layar akhir tidak tercapai di ' + missing.map((m) => m[0]).join(', ')); }
  console.log(pass + ' lulus, ' + fail + ' gagal');
  globalThis.__fail = fail;
} finally { kill(); }
process.exit(globalThis.__fail > 0 ? 1 : 0);
