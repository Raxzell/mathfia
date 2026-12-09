/* Jalankan: node tests/run-tests.js */
'use strict';
var path = require('path');
['version', 'fraction', 'cards', 'deck', 'solver', 'parser', 'combine', 'bot', 'game', 'blitz'].forEach(function (f) {
  require(path.join(__dirname, '..', 'js', f + '.js'));
});
var G = globalThis.G24;
var pass = 0, failN = 0;
function ok(cond, msg) { if (cond) pass++; else { failN++; console.log('FAIL:', msg); } }

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function card(rank, suit) { return { rank: rank, suit: suit || 'S' }; }
function evalStr(s) { var r = G.Parser.evaluate(G.Parser.tokenize(s)); return r.ok ? G.Frac.toString(r.value) : r.error; }

// --- Dek
var deck = G.Deck.makeDeck();
ok(deck.length === 52, 'dek 52');
ok(new Set(deck.map(function (c) { return c.id; })).size === 52, 'dek unik');
ok(G.Deck.shuffle(deck).length === 52, 'kocok tetap 52');
ok(JSON.stringify(G.Deck.values(card('A'))) === '[1,11]', 'As 1/11');
ok(G.Deck.values(card('K'))[0] === 10 && G.Deck.values(card('7'))[0] === 7, 'nilai K dan 7');

// --- Parser
ok(evalStr('(1 + 11) * 2') === '24', 'kurung');
ok(evalStr('2 + 3 * 4') === '14', 'urutan operasi');
ok(evalStr('8 / (3 - 8 / 3)') === '24', 'pecahan pasti');
ok(evalStr('8 / (3 - 3)') === 'div0', 'bagi nol');
ok(evalStr('(2 + 3') === 'syntax', 'kurung tidak tutup');
ok(evalStr('2 3') === 'syntax', 'angka berdempet');
ok(evalStr('- 2 + 3') === 'syntax', 'minus depan ditolak');
ok(G.Parser.tokenize('alert(1)') === null, 'huruf ditolak');

var cards = [card('A'), card('Q', 'H'), card('4', 'C'), card('6', 'D')];
function tk(list) { return list.map(function (x) { return typeof x === 'object' ? x : (x === '(' || x === ')' ? { t: x } : { t: 'op', v: x }); }); }
var good = tk([{ t: 'num', v: 10, card: 1 }, '*', { t: 'num', v: 6, card: 3 }, '/', { t: 'num', v: 4, card: 2 }, '+', { t: 'num', v: 9, card: 0 }]);
ok(G.Parser.check(good, cards).error === 'value', 'nilai As 9 ditolak');
var r1 = G.Parser.check(tk([{ t: 'num', v: 11, card: 0 }, '-', { t: 'num', v: 10, card: 1 }, '+', { t: 'num', v: 4, card: 2 }, '*', { t: 'num', v: 6, card: 3 }]), cards);
ok(r1.ok && r1.is24 === false, '11-10+24 = 25 bukan 24');
var r2 = G.Parser.check(tk(['(', { t: 'num', v: 1, card: 0 }, '-', { t: 'num', v: 10, card: 1 }, '+', { t: 'num', v: 4, card: 2 }, ')', '*', { t: 'num', v: 6, card: 3 }]), cards);
ok(r2.ok && G.Frac.toString(r2.value) === '-30', '(1-10+4)*6 = -30');
var dup = tk([{ t: 'num', v: 10, card: 1 }, '+', { t: 'num', v: 10, card: 1 }, '+', { t: 'num', v: 4, card: 2 }]);
ok(G.Parser.check(dup, cards).error === 'cards', 'kartu dipakai dua kali ditolak');

// --- Parser tahan input sembarangan (dari jaringan)
function noThrow(fn) { try { return fn(); } catch (e) { return 'THROW:' + e.message; } }
[null, undefined, 5, 'abc', {}, [null], [undefined], [5], ['+'], [{}], [{ t: 'num', v: '7' }], [{ t: 'num', v: 1.5 }],
  [{ t: 'op', v: '%' }], [{ t: 'op', v: 'constructor' }], [{ t: 'x' }], [{ t: 'num', v: Infinity }]
].forEach(function (bad, i) {
  var e = noThrow(function () { return G.Parser.evaluate(bad); });
  var c = noThrow(function () { return G.Parser.check(bad, cards); });
  ok(e && e.ok === false && c && c.ok === false, 'token rusak ditolak tanpa crash #' + i);
});
ok(G.Parser.evaluate([]).error === 'empty' && G.Parser.check([], cards).error === 'empty', 'array kosong = empty');
var deep = [];
for (var d = 0; d < 5000; d++) deep.push({ t: '(' });
ok(noThrow(function () { return G.Parser.evaluate(deep).error; }) === 'syntax', 'array sangat panjang ditolak');
var deep9 = G.Parser.tokenize('(((((((((1)))))))))');
ok(deep9.length <= 24 && G.Parser.evaluate(deep9).error === 'syntax', 'kurung lebih dari 8 lapis ditolak');
ok(evalStr('((((((((24))))))))') === '24', 'kurung 8 lapis masih boleh');

// --- Solver
function verify(vals) {
  var s = G.Solver.solve(vals);
  if (!s) return null;
  return evalStr(s.expr) === '24' ? s : 'BAD:' + s.expr;
}
var s338 = verify([[3], [3], [8], [8]]);
ok(s338 && typeof s338 === 'object', '3 3 8 8 bisa');
ok(verify([[1, 11], [1, 11], [1, 11], [1, 11]]) !== null, 'empat As bisa (11+11+1+1)');
ok(verify([[2], [2], [2], [2]]) === null, '2 2 2 2 mustahil');
var solvable = 0, total = 0, bad = 0;
for (var t = 0; t < 400; t++) {
  var hand = G.Deck.shuffle(deck, mulberry32(t)).slice(0, 4);
  var v = verify(hand);
  total++;
  if (typeof v === 'string') bad++;
  if (v) solvable++;
}
ok(bad === 0, 'semua rumus solver benar-benar 24');
console.log('Kartu acak yang bisa: ' + solvable + '/' + total);

// --- Simulasi satu game penuh
function simulate(seed, humanPlays) {
  var now = 0, rng = mulberry32(seed);
  var g = new G.Game({ rng: rng, clock: function () { return now; } });
  g.newGame();
  var steps = 0;
  while (g.phase !== 'end' && steps < 200000) {
    if (humanPlays && g.phase === 'observe' && rng() < 0.002) g.setOn(3, !g.players[3].on);
    if (humanPlays && g.phase === 'prove' && g.accused === 3 && g.solution && rng() < 0.01) {
      var usedC = {};
      var toks = G.Parser.tokenize(g.solution.expr).map(function (x) {
        if (x.t !== 'num') return x;
        for (var c = 0; c < 4; c++) {
          if (!usedC[c] && G.Deck.values(g.cards[c]).indexOf(x.v) >= 0) { usedC[c] = 1; return { t: 'num', v: x.v, card: c }; }
        }
        return x;
      });
      var sr = g.submit(toks);
      ok(sr.ok && sr.is24, 'manusia kirim solusi solver = 24');
    }
    now += 100; g.tick(); steps++;
  }
  var pens = g.players.reduce(function (a, p) { return a + p.penalty; }, 0);
  return { g: g, pens: pens };
}
for (var sd = 1; sd <= 30; sd++) {
  var res = simulate(sd, sd % 2 === 0);
  ok(res.g.phase === 'end', 'game selesai (seed ' + sd + ')');
  ok(res.g.round === 13, '13 ronde (seed ' + sd + ')');
  ok(res.pens + res.g.discard === 52, 'kartu total 52 (seed ' + sd + ')');
}

// --- Aturan tudingan
(function () {
  var now = 0;
  var g = new G.Game({ rng: mulberry32(7), clock: function () { return now; } });
  g.newGame();
  g.players.forEach(function (p) { if (p.plan) p.plan.actions = []; });
  g.setOn(0, true); g.setOn(1, true); g.setOn(3, true);
  ok(g.phase === 'pick' && g.accuser === 2, 'yang OFF terakhir jadi penuding');
  ok(g.candidates.join() === '0,1,3', 'kandidat = yang ON');
  now += 3000; g.tick();
  ok(g.phase === 'prove', 'bot penuding memilih');
})();
(function () {
  var now = 0;
  var g = new G.Game({ rng: mulberry32(9), clock: function () { return now; } });
  g.newGame();
  g.players.forEach(function (p) { if (p.plan) p.plan.actions = []; });
  g.setOn(0, true);
  now = g.observeMs + 1; g.tick();
  ok(g.result.kind === 'split' && g.result.discarded === 1, '1 ON: 3 OFF dapat 1, 1 dibuang');
  ok(g.players[1].penalty === 1 && g.players[0].penalty === 0, 'yang ON aman');
})();
(function () {
  var now = 0;
  var g = new G.Game({ rng: mulberry32(11), clock: function () { return now; } });
  g.newGame();
  g.players.forEach(function (p) { if (p.plan) p.plan.actions = []; });
  g.setOn(0, true); g.setOn(3, true);
  now = g.observeMs + 1; g.tick();
  ok(g.players[1].penalty === 2 && g.players[2].penalty === 2, '2 ON: 2 OFF dapat 2');
})();
(function () {
  var now = 0;
  var g = new G.Game({ rng: mulberry32(13), clock: function () { return now; } });
  g.newGame();
  g.players.forEach(function (p) { if (p.plan) p.plan.actions = []; });
  now = g.observeMs + 1; g.tick();
  ok(g.result.kind === 'pass' && g.discard === 4, 'semua OFF: dibuang');
})();

// =====================================================================
// Langkah 1 online: kursi dinamis, banyak dek, keluar, snapshot
// =====================================================================
var H = function (n) { return { human: true, name: n || 'H' }; };
var B = function (n, persona) { return { human: false, name: n || 'B', persona: persona || 'honest' }; };

/** Game dengan jam palsu. Bot dibuat diam (tanpa aksi) kalau quiet = true. */
function mk(cfg, seed, quiet) {
  var clock = { now: 0 };
  var g = new G.Game({ rng: mulberry32(seed || 1), clock: function () { return clock.now; } });
  if (quiet) g.on(function (type, d, gg) { if (type === 'round') gg.players.forEach(function (p) { if (p.plan) p.plan.actions = []; }); });
  g.newGame(cfg);
  return { g: g, c: clock };
}
function timeOut(t) { t.c.now = t.g.deadline + 1; t.g.tick(); }
function sameSet(a, b) { return a.slice().sort().join() === b.slice().sort().join(); }

// --- Bawaan solo tidak berubah
(function () {
  var g0 = new G.Game();
  ok(g0.totalRounds === 13, 'totalRounds bawaan 13 sebelum newGame');
  var t = mk(undefined, 3);
  ok(t.g.players.length === 4 && t.g.totalRounds === 13 && t.g.decks === 1, 'newGame() tanpa argumen: 4 pemain, 13 ronde, 1 dek');
  ok(t.g.players[3].human && !t.g.players[0].human && t.g.players[1].persona === 'bluffer', 'bawaan: 3 bot + manusia di kursi 3');
  ok(G.Game.HUMAN === 3 && G.Game.ROUNDS === 13, 'Game.HUMAN dan Game.ROUNDS tetap diekspor');
  ok(t.g.players.every(function (p) { return p.out === false && p.connected === true; }), 'flag out/connected bawaan');
})();

// --- Validasi pengaturan
(function () {
  function throws(cfg) { try { new G.Game().newGame(cfg); return false; } catch (e) { return true; } }
  ok(throws({ seats: [H()] }), '1 kursi ditolak');
  ok(throws({ seats: [H(), H(), H(), H(), H()] }), '5 kursi ditolak');
  ok(throws({ decks: 4 }) && throws({ decks: 0 }), 'jumlah dek di luar 1..3 ditolak');
})();

// --- 2 pemain
(function () {
  var t = mk({ seats: [H('P'), H('Q')] }, 21, true), g = t.g;
  g.setOn(0, true);
  ok(g.phase === 'pick' && g.accuser === 1 && g.candidates.join() === '0', '2 pemain: 1 ON langsung terkunci, yang OFF menuding');
  ok(g.pressured === false, '2 pemain: bluff tekanan tidak terpicu');
  ok(g.accuse(0, 0) === false && g.accuse(1, 1) === false, 'accuse: bukan penuding / tuding diri sendiri ditolak');
  ok(g.accuse(1, 0) === true && g.phase === 'prove' && g.accused === 0, 'accuse(pid, tid) oleh penuding');
  ok(g.submit(1, [{ t: 'num', v: 1, card: 0 }]).error === 'phase', 'submit dari bukan tertuding ditolak');
  ok(noThrow(function () { return g.submit(0, null).ok; }) === false && g.phase === 'prove', 'submit token rusak ditolak, ronde lanjut');
  timeOut(t);
  ok(g.result.reason === 'timeout' && g.players[0].penalty === 4 && g.players[1].penalty === 0, '2 pemain: waktu bukti habis, tertuding ambil 4');
})();
(function () {
  var t = mk({ seats: [H(), H()] }, 22, true);
  timeOut(t);
  ok(t.g.result.kind === 'pass' && t.g.discard === 4, '2 pemain: tidak ada yang ON, kartu dibuang');
})();
(function () {
  var t = mk({ seats: [H(), H()] }, 23, true), g = t.g;
  g.setOn(0, true); g.accuse(1, 0);
  var toks = null;
  if (g.solution) {
    var used = {};
    toks = G.Parser.tokenize(g.solution.expr).map(function (x) {
      if (x.t !== 'num') return x;
      for (var c = 0; c < 4; c++) if (!used[c] && G.Deck.values(g.cards[c]).indexOf(x.v) >= 0) { used[c] = 1; return { t: 'num', v: x.v, card: c }; }
      return x;
    });
  }
  if (toks) {
    var r = g.submit(0, toks);
    ok(r.ok && r.is24 && g.players[1].penalty === 4, '2 pemain: rumus benar, penuding ambil 4');
  } else ok(true, 'kartu mustahil, lewati');
})();

// --- 3 pemain
(function () {
  var t = mk({ seats: [H(), H(), H()] }, 31, true), g = t.g;
  g.setOn(0, true);
  ok(g.phase === 'observe' && g.pressured === true, '3 pemain: 1 ON 2 OFF belum terkunci, tekanan terpicu');
  g.setOn(1, true);
  ok(g.phase === 'pick' && g.accuser === 2 && sameSet(g.candidates, [0, 1]), '3 pemain: tepat 1 OFF menuding');
})();
(function () {
  var t = mk({ seats: [H(), H(), H()] }, 32, true), g = t.g;
  g.setOn(0, true); timeOut(t);
  ok(g.result.kind === 'split' && g.players[1].penalty === 2 && g.players[2].penalty === 2 && g.result.discarded === 0, '3 pemain: waktu habis, 2 OFF dapat 2');
  var t2 = mk({ seats: [H(), H(), H()] }, 33, true);
  timeOut(t2);
  ok(t2.g.result.kind === 'pass', '3 pemain: tidak ada ON, dibuang');
})();
(function () {
  var t = mk({ seats: [B('x', 'medium'), B('y', 'medium'), H()] }, 34, true), g = t.g;
  g.setOn(2, true);
  ok(g.pressured === true, '3 pemain dengan bot: tekanan di 1 ON 2 OFF');
})();

// --- Semua ON (jalur cadangan: dengan saklar satu per satu, ronde terkunci lebih dulu)
[2, 3, 4].forEach(function (n) {
  var seats = []; for (var i = 0; i < n; i++) seats.push(H());
  var t = mk({ seats: seats }, 40 + n, true), g = t.g;
  g.players.forEach(function (p, i) { p.on = true; p.onOrder = i + 1; });
  g.checkTrigger();
  ok(g.phase === 'pick' && g.accuser === n - 1 && g.candidates.length === n - 1 && g.candidates.indexOf(n - 1) < 0,
    n + ' pemain semua ON: yang ON paling akhir menuding');
});

// --- 4 pemain dengan pid eksplisit
(function () {
  var t = mk({ seats: [H(), H(), H(), H()] }, 44, true), g = t.g;
  g.setOn(0, true); g.setOn(1, true);
  ok(g.phase === 'observe', '4 pemain: 2 ON belum terkunci');
  g.setOn(3, true);
  ok(g.phase === 'pick' && g.accuser === 2, '4 pemain: tepat 1 OFF menuding');
  ok(g.accuse(0, 1) === false && g.accuse(2, 3) === true, '4 pemain: hanya penuding yang boleh menuding');
})();

// --- Bot pengganti di batas ronde
(function () {
  var t = mk({ seats: [B('A'), B('B'), H('X'), H('Y')], leaveMode: 'bot' }, 51, true), g = t.g;
  g.setOn(0, true);
  g.leave(3);
  ok(g.players[3].human === true && g.players[3].connected === false && g.phase === 'observe', 'keluar di tengah ronde: kursi belum diganti');
  timeOut(t);
  ok(g.players[3].penalty === 1, 'yang pergi tetap kena aturan waktu habis');
  timeOut(t); // hasil ronde -> batas ronde
  ok(g.round === 2 && g.players[3].human === false && g.players[3].persona === 'medium', 'bot mengganti di batas ronde');
  ok(g.players[3].penalty === 1 && g.players[3].plan !== null && g.players[3].out === false, 'penalti tetap, bot punya rencana');
})();
(function () {
  var t = mk({ seats: [H(), H(), H()], leaveMode: 'bot' }, 52, true), g = t.g;
  g.setOn(0, true); g.setOn(1, true); g.accuse(2, 0);
  g.leave(0);
  ok(g.players[0].human === true, 'tertuding pergi: tetap manusia, tidak dapat solver');
  timeOut(t);
  // Kartu seed ini bisa mustahil. Mustahil + gagal membuktikan = hanya ejekan, tanpa kartu.
  ok(g.handImpossible() ? (g.result.reason === 'pretend' && g.players[0].penalty === 0)
    : (g.result.reason === 'timeout' && g.players[0].penalty === 4), 'tertuding pergi: waktu habis, ambil 4 (atau diejek kalau kartu mustahil)');
})();

// --- Gabung saat main: pesan kursi bot, jadi manusia di batas ronde
(function () {
  var t = mk({ seats: [H('X'), B('A'), B('B')] }, 53, true), g = t.g;
  ok(g.freeBotSeat() === 1 && g.reserveSeat(0, 'Z') === false, 'gabung saat main: kursi manusia tidak bisa dipesan');
  ok(g.reserveSeat(1, 'Nia') === true && g.reserveSeat(1, 'Lain') === false && g.freeBotSeat() === 2, 'gabung saat main: satu kursi satu pemesan, kursi bebas berikutnya');
  timeOut(t);
  var pen = g.players[1].penalty;
  ok(g.players[1].human === false, 'gabung saat main: masih bot saat hasil ronde');
  timeOut(t);
  ok(g.round === 2 && g.players[1].human === true && g.players[1].name === 'Nia' && g.players[1].plan === null && g.players[1].penalty === pen, 'gabung saat main: jadi manusia di ronde 2, penalti bot ikut');
  ok(g.reserveSeat(2, 'Oki') && g.cancelSeat(2) && g.freeBotSeat() === 2, 'gabung saat main: pesanan bisa dibatalkan');
})();
(function () {
  var Z = new G.Blitz({ rng: mulberry32(9), clock: function () { return 0; } });
  Z.newGame({ seats: [{ name: 'X', human: true }, { name: 'Bot A' }, { name: 'Bot B' }], rounds: 10 });
  Z.players[1].score = 120;
  ok(Z.reserveSeat(1, 'Nia') && Z.freeBotSeat() === 2, 'Blitz gabung: kursi bot dipesan');
  Z.endRound(); Z.next();
  ok(Z.round === 2 && Z.players[1].human && Z.players[1].name === 'Nia' && Z.players[1].score === 120 && Z.players[1].plan === null, 'Blitz gabung: jadi manusia di ronde 2 dengan skor bot');
})();

// --- Lanjut tanpa dia
(function () {
  var t = mk({ seats: [H('P'), H('Q'), H('R')], leaveMode: 'continue' }, 61, true), g = t.g;
  g.leave(2); timeOut(t); timeOut(t);
  ok(g.round === 2 && g.players[2].out === true && g.players.length === 3, 'continue: kursi ditandai out, tidak dihapus');
  ok(g.setOn(2, true) === false, 'pemain out tidak bisa menyalakan saklar');
  g.setOn(0, true);
  ok(g.phase === 'pick' && g.accuser === 1 && g.candidates.join() === '0', 'continue: penuding dihitung dari pemain aktif');
  var st = g.standings();
  ok(st[st.length - 1].id === 2 && st[st.length - 1].tag === 'loser' && st[st.length - 1].out === true, 'standings memuat pemain out sebagai kalah');
  g.accuse(1, 0); timeOut(t);
  g.leave(1); timeOut(t);
  ok(g.phase === 'end' && g.round === 2, 'continue: tinggal 1 pemain aktif, game selesai');
})();
(function () {
  var t = mk({ seats: [H(), H(), H()], leaveMode: 'continue' }, 62, true), g = t.g;
  g.leave(1); timeOut(t); timeOut(t);
  g.setOn(0, true);
  ok(g.phase === 'pick' && g.accuser === 2 && g.candidates.join() === '0', 'continue: 2 aktif, 1 ON langsung terkunci');
  var t2 = mk({ seats: [H(), H(), H()], leaveMode: 'continue' }, 63, true), g2 = t2.g;
  g2.leave(1); timeOut(t2); timeOut(t2);
  timeOut(t2);
  ok(g2.result.kind === 'pass' && g2.players[1].penalty === 0, 'continue: pemain out tidak kena bagi kartu');
})();

// --- Banyak dek + simulasi berbagai ukuran meja
function simulateCfg(seed, cfg) {
  var clock = { now: 0 }, rng = mulberry32(seed);
  var g = new G.Game({ rng: rng, clock: function () { return clock.now; } });
  var byDeck = {};
  g.on(function (type, d, gg) {
    if (type === 'round') (byDeck[gg.deckNo] = byDeck[gg.deckNo] || []).push.apply(byDeck[gg.deckNo], gg.cards.map(function (c) { return c.id; }));
  });
  g.newGame(cfg);
  var steps = 0;
  while (g.phase !== 'end' && steps < 2000000) { clock.now += 100; g.tick(); steps++; }
  return { g: g, byDeck: byDeck, pens: g.players.reduce(function (a, p) { return a + p.penalty; }, 0) };
}
var BOTS4 = [B('A', 'honest'), B('B', 'bluffer'), B('C', 'medium'), B('D', 'medium')];
[1, 2, 3].forEach(function (decks) {
  var r = simulateCfg(70 + decks, { seats: BOTS4, decks: decks });
  ok(r.g.phase === 'end' && r.g.round === 13 * decks && r.g.totalRounds === 13 * decks, decks + ' dek: ' + 13 * decks + ' ronde');
  ok(r.pens + r.g.discard === 52 * decks, decks + ' dek: total kartu ' + 52 * decks);
  var keys = Object.keys(r.byDeck);
  ok(keys.length === decks && keys.every(function (k) { return r.byDeck[k].length === 52 && new Set(r.byDeck[k]).size === 52; }),
    decks + ' dek: tiap dek 52 kartu, tidak ada yang dobel');
});
[2, 3].forEach(function (n) {
  for (var s = 0; s < 10; s++) {
    var r = simulateCfg(100 * n + s, { seats: BOTS4.slice(0, n), decks: 1 + (s % 3) });
    ok(r.g.phase === 'end' && r.pens + r.g.discard === 52 * r.g.decks, n + ' bot, seed ' + s + ': selesai dan kartu pas');
  }
});

// --- snapshotFor: hanya whitelist
(function () {
  var TOP = ['you', 'phase', 'round', 'totalRounds', 'cards', 'deckLeft', 'accuser', 'accused', 'candidates',
    'deadline', 'phaseTotal', 'serverNow', 'result', 'standings', 'players'];
  var PL = ['id', 'name', 'human', 'on', 'penalty', 'out', 'connected'];
  var FORBID = ['"plan"', '"deck"', '"botPick"', '"onOrder"', '"actions"', '"knows"', '"leaving"', '"token"'];
  var t = mk({ seats: [B('A', 'bluffer'), B('B', 'honest'), H('X')] }, 81, false), g = t.g;

  function checkSnap(label, allowSolution, allowPersona) {
    var s = g.snapshotFor(2), js = JSON.stringify(s);
    ok(sameSet(Object.keys(s), TOP), label + ': field atas = whitelist');
    ok(s.players.every(function (p) {
      var want = allowPersona ? PL.concat(['persona']) : PL;
      return sameSet(Object.keys(p), p.id === s.you ? want.concat(['claim']) : want);
    }), label + ': field pemain = whitelist (claim hanya milik sendiri)');
    ok(FORBID.every(function (f) { return js.indexOf(f) < 0; }), label + ': tidak memuat deck/plan/botPick');
    if (!allowSolution) ok(js.indexOf('"solution"') < 0 && js.indexOf('"expr"') < 0, label + ': tidak memuat solusi');
    return s;
  }
  var s1 = checkSnap('observe', false, false);
  ok(s1.standings.length === 0, 'observe: standings kosong sebelum game selesai');
  ok(s1.you === 2 && s1.cards.length === 4 && s1.deckLeft === 48 && s1.totalRounds === 13, 'observe: isi snapshot benar');
  s1.cards[0].rank = 'Z'; s1.players[0].penalty = 99;
  ok(g.cards[0].rank !== 'Z' && g.players[0].penalty !== 99, 'snapshot adalah salinan');

  g.players.forEach(function (p) { if (p.plan) p.plan.actions = []; });
  g.setOn(0, true); g.setOn(1, true);
  checkSnap('pick', false, false);
  g.accuse(2, 0);
  checkSnap('prove', false, false);
  timeOut(t);
  var s4 = checkSnap('result', true, false);
  ok(s4.result && s4.result.hasOwnProperty('solution'), 'result: solusi boleh tampil');
  while (g.phase !== 'end') { t.c.now += 100; g.tick(); }
  var s5 = checkSnap('end', true, true);
  ok(s5.players[0].persona === 'bluffer', 'end: persona dibuka');
  ok(s5.standings.length === 3 && s5.standings.every(function (x) { return sameSet(Object.keys(x), ['id', 'penalty', 'tag', 'out']); }), 'end: standings ada, field terbatas');
  var g0 = new G.Game();
  ok(noThrow(function () { return g0.snapshotFor(0).phase; }) === 'idle', 'snapshot saat idle tidak crash');
})();

// --- Tingkat bot (solo)
(function () {
  var B = G.Bot;
  var n = B.traits('honest', 'normal'), e = B.traits('honest', 'easy'), h = B.traits('honest', 'hard');
  ok(n.find === B.PERSONAS.honest.find && n.speed[0] === B.PERSONAS.honest.speed[0] && B.traits('bluffer').bluff === B.PERSONAS.bluffer.bluff, 'tingkat: normal = persona asli (online tidak berubah)');
  ok(e.find < n.find && n.find < h.find && h.find <= 0.97, 'tingkat: peluang nemu mudah < normal < sulit, paling tinggi 0.97');
  ok(e.speed[0] > n.speed[0] && h.speed[1] < n.speed[1], 'tingkat: bot mudah lebih lambat, bot sulit lebih cepat');
  ok(B.traits('bluffer', 'hard').bluff > B.traits('bluffer', 'easy').bluff && B.traits('bluffer', 'hard').pressure <= 0.9, 'tingkat: bot sulit lebih sering menggertak, tetap dibatasi');
  ok(B.PERSONAS.honest.find === 0.85, 'tingkat: persona asli tidak ikut berubah');
  // Ukur dari banyak ronde: berapa kali bot benar-benar nemu, dan rata-rata detiknya.
  function stats(level) {
    var rng = mulberry32(7), sol = { expr: 'x' }, knows = 0, at = 0, N = 3000;
    for (var i = 0; i < N; i++) {
      var p = B.planRound('medium', sol, rng, 90, level);
      if (p.knows) { knows++; at += p.actions[0].at; }
    }
    return { rate: knows / N, avg: at / knows };
  }
  var se = stats('easy'), sn = stats('normal'), sh = stats('hard');
  ok(se.rate < sn.rate && sn.rate < sh.rate, 'tingkat: simulasi, bot sulit paling sering nemu (' + se.rate.toFixed(2) + ' / ' + sn.rate.toFixed(2) + ' / ' + sh.rate.toFixed(2) + ')');
  ok(se.avg > sn.avg && sn.avg > sh.avg, 'tingkat: simulasi, bot sulit paling cepat (' + se.avg.toFixed(0) + ' / ' + sn.avg.toFixed(0) + ' / ' + sh.avg.toFixed(0) + ' dtk)');
  // Game memakai tingkat dari cfg. Nilai asing jadi normal.
  var g = new G.Game({ rng: mulberry32(3) });
  g.newGame({ botLevel: 'hard' }); ok(g.botLevel === 'hard', 'tingkat: game menyimpan botLevel');
  g.newGame({ botLevel: 'jahat' }); ok(g.botLevel === 'normal', 'tingkat: nilai asing jadi normal');
  g.newGame(); ok(g.botLevel === 'normal', 'tingkat: tanpa cfg = normal');
  ok(JSON.stringify(g.snapshotFor(3)).indexOf('botLevel') < 0, 'tingkat: tidak masuk snapshot');
  var r = simulateCfg(901, { seats: [B2('A', 'honest'), B2('B', 'bluffer'), B2('C', 'medium')], botLevel: 'easy' });
  ok(r.g.phase === 'end' && r.pens + r.g.discard === 52, 'tingkat: game penuh bot mudah selesai, kartu pas');
  function B2(name, persona) { return { name: name, human: false, persona: persona }; }
})();

// --- Tombol Mustahil
(function () {
  var IMP = [card('2'), card('2', 'H'), card('2', 'D'), card('2', 'C')]; // 2-2-2-2 mustahil
  var OK = [card('6'), card('2', 'H'), card('6', 'D'), card('2', 'C')];  // 6 x 2 + 6 x 2
  function hand(t, cards) { t.g.cards = cards; t.g.solution = G.Solver.solve(cards); }
  function four(seed, cards) { var t = mk({ seats: [H('A'), H('B'), H('C'), H('D')] }, seed, true); hand(t, cards); return t; }
  function pens(g) { return g.players.map(function (p) { return p.penalty; }).join(','); }

  ok(G.Solver.solve(IMP) === null && G.Solver.solve(OK) !== null, 'mustahil: kartu uji benar');

  // Mustahil terlihat sama seperti Bisa jawab
  var t = four(1, IMP), g = t.g;
  ok(g.setOn(0, 'impossible') && g.players[0].on === true && g.players[0].claim === 'impossible', 'mustahil: lampu menyala');
  var other = g.snapshotFor(1).players[0], mine = g.snapshotFor(0).players[0];
  ok(other.on === true && !('claim' in other) && mine.claim === 'impossible', 'mustahil: pemain lain hanya melihat lampu menyala');
  ok(JSON.stringify(g.snapshotFor(1)).indexOf('impossible') < 0, 'mustahil: kata impossible tidak bocor ke pemain lain');
  var order = g.players[0].onOrder;
  ok(g.setOn(0, 'answer') && g.players[0].claim === 'answer' && g.players[0].onOrder === order, 'mustahil -> bisa jawab: urutan menyala tetap');
  ok(g.setOn(0, 'answer') === false && g.setOn(0, 'nonsense') === false, 'mustahil: nilai sama atau asing ditolak');
  ok(g.setOn(0, false) && g.players[0].on === false && g.players[0].claim === null, 'mustahil: bisa dimatikan');

  // Waktu habis, kartu mustahil, ada yang bilang Mustahil: yang mati ambil 1, yang bisa jawab diejek
  t = four(2, IMP); g = t.g;
  g.setOn(0, 'impossible'); g.setOn(1, true);
  timeOut(t);
  ok(g.result.kind === 'impsplit' && pens(g) === '0,0,1,1' && g.result.discarded === 2, 'waktu habis mustahil: yang mati +1, sisa dibuang');
  ok(g.result.taunts.join() === '1', 'waktu habis mustahil: Bisa jawab diejek');
  ok(g.result.claims.length === 2 && g.snapshotFor(3).result.claims.some(function (c) { return c.pid === 0 && c.claim === 'impossible'; }), 'hasil ronde: pilihan asli terlihat semua');

  // Waktu habis, kartu mustahil, tidak ada yang bilang Mustahil: aturan lama
  t = four(3, IMP); g = t.g;
  g.setOn(0, true);
  timeOut(t);
  ok(g.result.kind === 'split' && pens(g) === '0,1,1,1' && g.result.taunts.join() === '0', 'waktu habis mustahil tanpa Mustahil: aturan lama, bluff diejek');

  // Waktu habis, kartu bisa, Mustahil yang salah ikut pembagian
  t = four(4, OK); g = t.g;
  g.setOn(0, 'impossible');
  timeOut(t);
  ok(g.result.kind === 'split' && pens(g) === '1,1,1,1' && g.result.discarded === 0, 'waktu habis bisa: Mustahil salah sama seperti mati, masing-masing +1');
  t = four(5, OK); g = t.g;
  g.setOn(0, 'impossible'); g.setOn(1, true);
  timeOut(t);
  ok(pens(g) === '1,0,1,1' && g.result.discarded === 1, 'waktu habis bisa: Bisa jawab aman, Mustahil salah +1');

  // Tuding: yang bilang Mustahil dan kartunya mustahil -> penuding +4
  t = four(6, IMP); g = t.g;
  g.setOn(0, 'impossible'); g.setOn(1, true); g.setOn(2, true);
  ok(g.phase === 'pick' && g.accuser === 3, 'Mustahil ikut mengunci ronde');
  g.accuse(3, 0);
  ok(g.declareImpossible(1).ok === false, 'hanya yang dituding boleh bilang mustahil');
  ok(g.declareImpossible(0).ok && g.result.success === true && g.result.reason === 'impossible' && pens(g) === '0,0,0,4', 'tuding Mustahil benar: penuding +4');

  // Tuding: bilang mustahil padahal ada jawaban -> yang dituding +4
  t = four(7, OK); g = t.g;
  g.setOn(0, 'impossible'); g.setOn(1, true); g.setOn(2, true); g.accuse(3, 0);
  g.declareImpossible(0);
  ok(g.result.success === false && g.result.reason === 'notimpossible' && pens(g) === '4,0,0,0', 'tuding Mustahil salah: yang dituding +4');

  // Tuding: Mustahil, waktu habis tanpa menekan apa pun -> tetap dianggap Mustahil
  t = four(8, IMP); g = t.g;
  g.setOn(0, 'impossible'); g.setOn(1, true); g.setOn(2, true); g.accuse(3, 0);
  timeOut(t);
  ok(g.result.reason === 'impossible' && pens(g) === '0,0,0,4', 'tuding Mustahil, waktu habis: tetap Mustahil');

  // Tuding: Bisa jawab di kartu mustahil -> hanya ejekan, tanpa kartu
  t = four(9, IMP); g = t.g;
  g.setOn(0, true); g.setOn(1, true); g.setOn(2, true); g.accuse(3, 0);
  timeOut(t);
  ok(g.result.reason === 'pretend' && g.result.via === 'timeout' && pens(g) === '0,0,0,0' && g.result.taunts.join() === '0' && g.result.discarded === 4, 'Bisa jawab di kartu mustahil: diejek, 4 kartu dibuang');
  t = four(10, IMP); g = t.g;
  g.setOn(0, true); g.setOn(1, true); g.setOn(2, true); g.accuse(3, 0);
  var r = g.submit(0, [{ t: 'num', v: 2, card: 0 }, { t: 'op', v: '+' }, { t: 'num', v: 2, card: 1 }, { t: 'op', v: '+' }, { t: 'num', v: 2, card: 2 }, { t: 'op', v: '+' }, { t: 'num', v: 2, card: 3 }]);
  ok(r.ok && g.result.reason === 'pretend' && g.result.via === 'wrong' && pens(g) === '0,0,0,0', 'rumus salah di kartu mustahil: diejek saja');
  // Yang dituding juga boleh bilang mustahil walau tadi menekan Bisa jawab
  t = four(11, IMP); g = t.g;
  g.setOn(0, true); g.setOn(1, true); g.setOn(2, true); g.accuse(3, 0);
  g.declareImpossible(0);
  ok(g.result.reason === 'impossible' && pens(g) === '0,0,0,4', 'Bisa jawab lalu bilang mustahil saat dituding: penuding +4');
  // Kartu bisa, bisa jawab, dituding: aturan lama tidak berubah
  t = four(12, OK); g = t.g;
  g.setOn(0, true); g.setOn(1, true); g.setOn(2, true); g.accuse(3, 0);
  timeOut(t);
  ok(g.result.reason === 'timeout' && pens(g) === '4,0,0,0', 'kartu bisa: waktu habis tetap +4');

  // Bot: kartu mustahil, bot yakin -> menekan Mustahil
  var hits = 0, wrong = 0;
  for (var s = 0; s < 200; s++) {
    var pl = G.Bot.planRound('honest', null, mulberry32(s), 90, 'hard');
    if (pl.actions.some(function (a) { return a.claim === 'impossible'; })) hits++;
    var pl2 = G.Bot.planRound('medium', { expr: '1' }, mulberry32(s), 90, 'easy');
    if (pl2.actions.some(function (a) { return a.claim === 'impossible'; })) wrong++;
  }
  ok(hits > 150, 'bot sulit: biasanya menekan Mustahil di kartu mustahil (' + hits + '/200)');
  ok(wrong > 0 && wrong < 40, 'bot mudah: kadang salah menekan Mustahil (' + wrong + '/200)');

  // Bot yang dituding dan tadi menekan Mustahil
  t = mk({ seats: [B('A', 'honest'), H('X'), H('Y')] }, 13, true); g = t.g; hand(t, IMP);
  g.setOn(0, 'impossible'); g.setOn(1, true);
  g.accuse(2, 0);
  t.c.now = g.proveAt + 1; g.tick();
  ok(g.result.reason === 'impossible' && g.players[2].penalty === 4, 'bot Mustahil dituding: penuding +4');

  // Game penuh dengan bot: kartu tetap pas
  for (var s2 = 0; s2 < 6; s2++) {
    var rr = simulateCfg(500 + s2, { seats: BOTS4, decks: 1 });
    ok(rr.g.phase === 'end' && rr.pens + rr.g.discard === 52, 'game penuh bot dengan Mustahil, seed ' + s2 + ': kartu pas');
  }
})();

// --- Jeda (solo)
(function () {
  var t = mk({ seats: [B('A', 'honest'), B('B', 'honest'), H('X')] }, 31, true), g = t.g;
  ok(g.paused === false && g.pause.length === 0, 'jeda: awalnya tidak dijeda');
  t.c.now = 30000; g.tick();
  var rem = g.remaining();
  ok(g.pause() === true && g.paused === true && g.pause() === false, 'jeda: pause sekali jalan, kedua kali ditolak');
  t.c.now += 600000; g.tick(); // 10 menit berlalu
  ok(g.phase === 'observe' && g.remaining() === rem, 'jeda: sisa waktu tetap dan ronde tidak habis walau jam berjalan');
  ok(g.setOn(2, true) === false && g.players[2].on === false, 'jeda: saklar ditolak saat dijeda');
  ok(g.resume() === true && g.resume() === false && g.paused === false, 'jeda: lanjut sekali jalan');
  ok(g.remaining() === rem, 'jeda: setelah lanjut sisa waktu sama seperti sebelum jeda');
  g.tick(); ok(g.phase === 'observe', 'jeda: setelah lanjut ronde belum habis');
  t.c.now += rem + 1; g.tick();
  ok(g.phase === 'result', 'jeda: setelah sisa waktu habis, ronde selesai seperti biasa');
  // fase hasil: otomatis lanjut tertahan saat jeda
  g.pause(); t.c.now += 100000; g.tick(); g.next();
  ok(g.phase === 'result' && g.round === 1, 'jeda: hasil ronde tidak lanjut sendiri saat dijeda');
  g.resume(); t.c.now += 9000; g.tick();
  ok(g.round === 2, 'jeda: setelah lanjut hasil ronde berlanjut');

  // bot tidak melompat: aksi bot terjadi pada waktu bermain yang sama, bukan waktu jam
  var t2 = mk({ seats: [B('A', 'honest'), B('B', 'honest'), H('X')] }, 32, true), g2 = t2.g;
  g2.players[0].plan = { knows: false, expr: null, actions: [{ at: 5, on: true }] };
  t2.c.now = 3000; g2.tick();
  ok(g2.players[0].on === false, 'jeda bot: pada detik 3 belum menyala');
  g2.pause(); t2.c.now += 500000; g2.tick(); g2.resume();
  ok(g2.players[0].on === false, 'jeda bot: lanjut setelah jeda lama, bot belum menyala');
  t2.c.now += 1900; g2.tick();
  ok(g2.players[0].on === false, 'jeda bot: 1,9 detik main setelah lanjut (total 4,9) belum menyala');
  t2.c.now += 200; g2.tick();
  ok(g2.players[0].on === true, 'jeda bot: tepat setelah detik ke-5 waktu main bot menyala');

  // fase pick dan prove: batas waktu dan waktu bot membuktikan ikut bergeser
  var t3 = mk({ seats: [B('A', 'honest'), B('B', 'honest'), H('X')] }, 33, true), g3 = t3.g;
  g3.setOn(1, true); g3.setOn(2, true);
  g3.botPick = 1; // yang dituding adalah bot B, supaya ada waktu bot membuktikan
  ok(g3.phase === 'pick' && g3.accuser === 0, 'jeda pick: bot menuding');
  var remPick = g3.remaining();
  g3.pause(); t3.c.now += 300000; g3.tick();
  ok(g3.phase === 'pick' && g3.accuse(0, 1) === false, 'jeda pick: tidak berubah dan tuding ditolak saat dijeda');
  g3.resume();
  ok(g3.remaining() === remPick, 'jeda pick: sisa waktu sama');
  t3.c.now += remPick + 1; g3.tick();
  ok(g3.phase === 'prove', 'jeda pick: setelah sisa habis, bot menuding');
  var proveRem = g3.remaining(), pa = g3.proveAt - t3.c.now;
  g3.pause(); t3.c.now += 100000; g3.tick(); g3.resume();
  ok(g3.remaining() === proveRem && g3.proveAt - t3.c.now === pa, 'jeda prove: sisa waktu dan waktu bot membuktikan sama');

  // kirim rumus dan umumkan mustahil ditolak saat dijeda
  var t4 = mk({ seats: [B('A', 'honest'), H('X'), H('Y')] }, 34, true), g4 = t4.g;
  g4.setOn(1, true); g4.setOn(2, true); g4.accuse(0, 1);
  g4.pause();
  ok(g4.submit(1, [{ t: 'num', v: 1, card: 0 }]).ok === false && g4.declareImpossible(1).ok === false, 'jeda: kirim rumus dan Mustahil ditolak saat dijeda');
  g4.resume();

  // di luar game: tidak bisa dijeda; game baru dan stop mereset
  var g5 = new G.Game();
  ok(g5.pause() === false, 'jeda: tidak bisa saat belum ada game');
  var t6 = mk({ seats: [B('A', 'honest'), B('B', 'honest'), H('X')] }, 35, true);
  t6.g.pause(); t6.g.newGame({ seats: [B('A', 'honest'), B('B', 'honest'), H('X')] });
  ok(t6.g.paused === false, 'jeda: game baru mereset jeda');
  t6.g.pause(); t6.g.stop();
  ok(t6.g.paused === false && t6.g.pause() === false, 'jeda: berhenti mereset jeda, dan tidak bisa dijeda saat idle');
})();

// --- Versi: satu nomor di js/version.js, package.json, dan server/package.json
(function () {
  var root = require(path.join(__dirname, '..', 'package.json')), srv = require(path.join(__dirname, '..', 'server', 'package.json'));
  ok(/^\d+\.\d+\.\d+$/.test(G.VERSION) && G.VERSION === root.version && G.VERSION === srv.version,
    'versi sama di js/version.js (' + G.VERSION + '), package.json (' + root.version + ') dan server/package.json (' + srv.version + ')');
})();

// --- Gabung dua kartu
(function () {
  var C = G.Combine, Fr = G.Frac;
  var cards = [card('6', 'H'), card('2', 'S'), card('6', 'D'), card('2', 'C')];
  var st = C.init(cards);
  ok(st.tiles.length === 4 && !C.done(st) && C.tokens(st) === null, 'gabung: 4 ubin awal, belum selesai');
  ok(C.combine(st, 0, '*', 1).ok && Fr.isInt(st.tiles[0].v, 12) && st.tiles.length === 3, 'gabung: 6 x 2 = 12, sisa 3 ubin');
  ok(C.combine(st, 1, '*', 2).ok && Fr.isInt(st.tiles[1].v, 12), 'gabung: 6 x 2 = 12 lagi');
  ok(C.combine(st, 0, '+', 1).ok && C.done(st) && C.is24(st), 'gabung: 12 + 12 = 24, selesai');
  var r = G.Parser.check(C.tokens(st), cards);
  ok(r.ok && r.is24, 'gabung: token akhir lolos parser dan = 24 (' + G.Parser.toText(C.tokens(st)) + ')');
  ok(C.undo(st) && st.tiles.length === 2 && C.undo(st) && C.undo(st) && st.tiles.length === 4 && !C.undo(st), 'gabung: undo kembali sampai awal');

  // urutan hitung tidak bisa salah: (6 + 2) x ... dihitung sesuai urutan gabung
  var c3388 = [card('3'), card('3', 'H'), card('8'), card('8', 'H')];
  st = C.init(c3388);
  C.combine(st, 2, '/', 0);        // ubin baru di tempat ubin pertama, ubin kedua hilang: [3, 8/3, 8]
  ok(Fr.toString(st.tiles[1].v) === '8/3' && st.tiles.length === 3, 'gabung: 8 / 3 = 8/3 (pecahan boleh)');
  C.combine(st, 0, '-', 1);        // 3 - 8/3 = 1/3: [1/3, 8]
  ok(Fr.toString(st.tiles[0].v) === '1/3', 'gabung: pecahan di tengah (3 - 8/3 = 1/3)');
  C.combine(st, 1, '/', 0);        // 8 / (1/3) = 24
  ok(C.is24(st) && G.Parser.check(C.tokens(st), c3388).is24, 'gabung: 8 / (3 - 8/3) = 24 lewat parser (' + G.Parser.toText(C.tokens(st)) + ')');

  // bagi nol ditolak, As 1 atau 11
  st = C.init([card('5'), card('5', 'H'), card('A'), card('K')]);
  C.combine(st, 0, '-', 1);        // 0
  ok(C.combine(st, 1, '/', 0).error === 'div0', 'gabung: bagi nol ditolak');
  st = C.init([card('A'), card('2'), card('K'), card('Q')]);
  ok(Fr.isInt(st.tiles[0].v, 1) && C.setAce(st, 0, 11) && Fr.isInt(st.tiles[0].v, 11) && st.tiles[0].toks[0].v === 11, 'gabung: As bisa jadi 11');
  ok(C.setAce(st, 1, 11) === false && C.setAce(st, 0, 5) === false, 'gabung: hanya As, hanya 1 atau 11');
  C.combine(st, 0, '+', 1);        // 13
  ok(C.setAce(st, 0, 1) === false, 'gabung: As yang sudah digabung tidak bisa diganti');
  ok(C.combine(st, 0, '?', 1).ok === false && C.combine(st, 0, '+', 0).ok === false && C.combine(st, 0, '+', 9).ok === false, 'gabung: tanda atau ubin salah ditolak');
})();

// --- Blitz
(function () {
  var Bz = G.Blitz;
  function seats(n) { var s = []; for (var i = 0; i < n - 1; i++) s.push(B2('Bot ' + 'ABCDEFG'[i], ['honest', 'bluffer', 'medium'][i % 3])); s.push({ name: null, human: true }); return s; }
  function B2(name, persona) { return { name: name, human: false, persona: persona }; }
  function bz(seed, cfg, quiet) {
    var clock = { now: 0 };
    var g = new Bz({ rng: mulberry32(seed), clock: function () { return clock.now; } });
    if (quiet) g.on(function (type, d, gg) { if (type === 'round') gg.players.forEach(function (p) { p.plan = null; }); });
    g.newGame(cfg);
    return { g: g, c: clock };
  }
  function solveTokens(g) {
    var used = {};
    return G.Parser.tokenize(g.solution.expr).map(function (x) {
      if (x.t !== 'num') return x;
      for (var c = 0; c < 4; c++) if (!used[c] && G.Cards.values(g.cards[c]).indexOf(x.v) >= 0) { used[c] = 1; return { t: 'num', v: x.v, card: c }; }
      return x;
    });
  }
  var YOU = 3;

  ok(Bz.pointsFor(0, 45000, false) === 100 && Bz.pointsFor(0, 45000, true) === 120 && Bz.pointsFor(45000, 45000, false) === 10 && Bz.pointsFor(22500, 45000, false) === 50, 'blitz: skor 100 sampai 10, pertama +20%');

  var t = bz(1, { seats: seats(4), rounds: 10 }, true), g = t.g;
  ok(g.phase === 'play' && g.round === 1 && g.cards.length === 4 && g.solution !== null && g.totalRounds === 10, 'blitz: ronde 1 mulai, kartu pasti bisa');
  var snap = g.snapshotFor(YOU), js = JSON.stringify(snap);
  ok(snap.mode === 'blitz' && js.indexOf('"solution"') < 0 && js.indexOf('"plan"') < 0 && js.indexOf('"deck"') < 0, 'blitz: snapshot tanpa solusi, rencana bot, dan dek');
  ok(snap.players[YOU].wait === 0 && !('wait' in snap.players[0]), 'blitz: jeda salah hanya terlihat oleh pemiliknya');

  // salah: jeda 1,5 detik
  var wrong = [{ t: 'num', v: G.Cards.values(g.cards[0])[0], card: 0 }, { t: 'op', v: '+' }, { t: 'num', v: G.Cards.values(g.cards[1])[0], card: 1 }, { t: 'op', v: '+' }, { t: 'num', v: G.Cards.values(g.cards[2])[0], card: 2 }, { t: 'op', v: '+' }, { t: 'num', v: G.Cards.values(g.cards[3])[0], card: 3 }];
  var wr = g.submit(YOU, wrong);
  if (wr.is24) { ok(true, 'blitz: (jumlah biasa kebetulan 24, lewati uji salah)'); }
  else {
    ok(wr.ok && wr.is24 === false && wr.wait === 1500, 'blitz: rumus bukan 24 diterima tapi jeda 1,5 detik');
    ok(g.submit(YOU, solveTokens(g)).error === 'wait', 'blitz: kirim lagi saat jeda ditolak');
    t.c.now += 1600;
  }
  ok(g.submit(YOU, [{ t: 'num', v: 1, card: 0 }]).ok === false, 'blitz: rumus belum lengkap ditolak');
  t.c.now += 4000;
  var res = g.submit(YOU, solveTokens(g));
  ok(res.ok && res.is24 && res.points > 100 && g.players[YOU].solved && g.firstPid === YOU, 'blitz: benar pertama dapat skor dengan tambahan (' + res.points + ')');
  var before = 45000 - t.c.now;
  ok(g.remaining() === Math.max(10000, Math.round(before * 4 / 5)) && g.cut === true, 'blitz: 4 pemain, setelah benar sisa waktu dikurangi seperlima (' + before + ' -> ' + g.remaining() + ')');
  ok(g.submit(YOU, solveTokens(g)).error === 'done', 'blitz: tidak bisa benar dua kali');
  ok(g.submit(0, solveTokens(g)).error === 'phase', 'blitz: bot tidak lewat submit');
  t.c.now += g.remaining() + 1; g.tick();
  ok(g.phase === 'result' && g.result.solvers.length === 1 && g.result.solvers[0].pid === YOU && g.result.gains[0].k === res.points, 'blitz: waktu habis, hasil ronde mencatat yang benar');
  ok(g.snapshotFor(YOU).result.solution !== null, 'blitz: solusi boleh terlihat setelah ronde');
  t.c.now += 5001; g.tick();
  ok(g.phase === 'play' && g.round === 2 && !g.players[YOU].solved && g.players[YOU].score === res.points, 'blitz: ronde 2 mulai, skor tetap');

  // semua benar: ronde langsung selesai. Waktu belum dipotong kalau sisanya sudah di bawah 15 detik.
  var t2 = bz(2, { seats: [B2('Bot A', 'honest'), { human: true }] }, true), g2 = t2.g;
  t2.c.now += 35000;
  g2.submit(1, solveTokens(g2));
  ok(g2.phase === 'play' && g2.cut === false && g2.remaining() === 10000, 'blitz: benar saat sisa 10 detik, waktu tidak diperpanjang');
  g2.players[0].plan = { at: 0 }; t2.c.now += 100; g2.tick();
  ok(g2.phase === 'result' && g2.result.solvers.length === 2 && g2.result.solvers[0].pid === 1, 'blitz: semua benar, ronde selesai; urutan sesuai waktu');
  ok(g2.players[0].gained < g2.players[1].gained, 'blitz: yang lebih lambat dapat lebih sedikit');

  // tiap jawaban benar memotong sisa waktu 1/(n+1), tidak di bawah 10 detik
  var t8 = bz(12, { seats: seats(4) }, true), g8 = t8.g;
  t8.c.now = 5000; g8.players[0].plan = { at: 0 }; g8.tick();          // 4 pemain: sisa 40 -> 32
  ok(g8.remaining() === 32000, 'blitz potong: 4 pemain, 40 detik jadi 32');
  t8.c.now += 2000; g8.players[1].plan = { at: 0 }; g8.tick();         // 30 -> 24
  ok(g8.remaining() === 24000, 'blitz potong: benar kedua, 30 detik jadi 24');
  t8.c.now += 12000; g8.players[2].plan = { at: 0 }; g8.tick();        // 12 -> 9,6, jadi 10
  ok(g8.remaining() === 10000, 'blitz potong: 12 detik jadi 10, tidak di bawah 10');
  ok(g8.players[0].gained > g8.players[1].gained && g8.players[1].gained > g8.players[2].gained, 'blitz potong: skor tetap turun sesuai waktu');
  var t8b = bz(14, { seats: seats(4) }, true), g8b = t8b.g;
  t8b.c.now = 37000; g8b.players[0].plan = { at: 0 }; g8b.tick();      // sisa 8: tidak dipotong
  ok(g8b.remaining() === 8000, 'blitz potong: sisa di bawah 10 detik tidak dipotong');
  var t8c = bz(15, { seats: seats(8) }, true), g8c = t8c.g;
  t8c.c.now = 5000; g8c.players[0].plan = { at: 0 }; g8c.tick();       // 8 pemain: 40 -> 35,6
  ok(g8c.remaining() === Math.round(40000 * 8 / 9), 'blitz potong: 8 pemain, potongan hanya sepersembilan (' + g8c.remaining() + ')');
  var left8 = g8c.remaining(), cuts = 0;
  for (var p8 = 1; p8 < 7; p8++) { t8c.c.now += 1000; g8c.players[p8].plan = { at: 0 }; g8c.tick(); cuts++; }
  ok(g8c.phase === 'play' && g8c.remaining() >= 10000, 'blitz potong: 7 dari 8 benar, yang terakhir masih punya waktu (' + g8c.remaining() + ' ms)');

  // pilihan waktu: 30 detik, bot dan skor ikut skala
  var t9 = bz(13, { seats: seats(4), seconds: 30 }, true), g9 = t9.g;
  ok(g9.roundMs === 30000 && g9.remaining() === 30000 && g9.phaseTotal === 30000, 'blitz waktu: ronde 30 detik');
  t9.c.now = 15000; g9.players[0].plan = { at: 0 }; g9.tick();
  ok(g9.players[0].gained === 60, 'blitz waktu: benar di tengah ronde 30 detik = 50 poin +20% (' + g9.players[0].gained + ')');
  var bad = 0;
  [19, 181, 45.5, '45'].forEach(function (s) { try { new Bz({ rng: mulberry32(1) }).newGame({ seats: seats(4), seconds: s }); } catch (e) { bad++; } });
  ok(bad === 4, 'blitz waktu: di luar 20 sampai 180 detik atau bukan bilangan bulat ditolak');
  ok(Bz.TIME_OPTIONS.join() === '30,45,60', 'blitz waktu: pilihan solo 30, 45, 60');

  // bot: tingkat sulit lebih sering dan lebih cepat dari mudah
  function botStats(level) {
    var solved = 0, ms = 0;
    for (var s = 0; s < 40; s++) {
      var tt = bz(100 + s, { seats: seats(4), botLevel: level, rounds: 10 }), gg = tt.g;
      for (var step = 0; step < 460 && gg.phase === 'play'; step++) { tt.c.now += 100; gg.tick(); }
      gg.players.forEach(function (p) { if (!p.human && p.solved) { solved++; ms += p.solvedMs; } });
    }
    return { solved: solved, avg: solved ? ms / solved : 0 };
  }
  var easy = botStats('easy'), hard = botStats('hard');
  ok(hard.solved > easy.solved && hard.avg < easy.avg, 'blitz: bot sulit lebih sering dan lebih cepat (' + hard.solved + ' vs ' + easy.solved + ', ' + Math.round(hard.avg) + ' vs ' + Math.round(easy.avg) + ' ms)');

  // game penuh: selesai, standings urut skor
  var t3 = bz(7, { seats: seats(4), rounds: 15, botLevel: 'hard' }), g3 = t3.g, guard = 0;
  while (g3.phase !== 'end' && guard++ < 100000) { t3.c.now += 200; g3.tick(); }
  var stn = g3.standings();
  ok(g3.phase === 'end' && g3.round === 15 && stn.length === 4, 'blitz: 15 ronde selesai');
  ok(stn.every(function (s, i) { return i === 0 || stn[i - 1].score >= s.score; }) && stn[0].rank === 1 && stn[0].tag === 'r1', 'blitz: urutan akhir skor tertinggi di atas');
  ok(g3.snapshotFor(YOU).standings.length === 4 && g3.snapshotFor(YOU).players[0].persona, 'blitz: akhir: standings dan sifat bot terlihat');

  // skor sama = peringkat sama
  var t4 = bz(8, { seats: seats(3) }, true), g4 = t4.g;
  g4.players[0].score = 50; g4.players[1].score = 50; g4.players[2].score = 10;
  var s4 = g4.standings();
  ok(s4[0].rank === 1 && s4[1].rank === 1 && s4[2].rank === 3, 'blitz: skor sama, peringkat sama');

  // jeda: waktu dan bot berhenti
  var t5 = bz(9, { seats: seats(4) }, true), g5 = t5.g;
  g5.players[0].plan = { at: 5000 };
  t5.c.now += 3000; g5.tick();
  var rem = g5.remaining();
  ok(g5.pause() && g5.submit(YOU, solveTokens(g5)).error === 'phase', 'blitz jeda: kirim ditolak saat dijeda');
  t5.c.now += 600000; g5.tick();
  ok(g5.phase === 'play' && !g5.players[0].solved && g5.remaining() === rem, 'blitz jeda: tidak ada yang berubah selama jeda');
  g5.resume(); t5.c.now += 1900; g5.tick();
  ok(!g5.players[0].solved, 'blitz jeda: bot belum benar pada detik 4,9 waktu main');
  t5.c.now += 200; g5.tick();
  ok(g5.players[0].solved && Math.abs(g5.players[0].solvedMs - 5100) < 1, 'blitz jeda: bot benar tepat setelah detik ke-5 waktu main');

  // pengaturan salah ditolak; kartu sangat banyak ronde tetap bisa
  var g6 = new Bz({ rng: mulberry32(10) });
  var threw = 0;
  try { g6.newGame({ seats: [{ human: true }] }); } catch (e) { threw++; }
  try { g6.newGame({ seats: seats(9) }); } catch (e) { threw++; }
  try { g6.newGame({ seats: seats(4), rounds: 31 }); } catch (e) { threw++; }
  try { g6.newGame({ seats: seats(4), rounds: 4 }); } catch (e) { threw++; }
  try { g6.newGame({ seats: seats(4), rounds: 12.5 }); } catch (e) { threw++; }
  ok(threw === 5, 'blitz: kursi 1 atau 9, ronde 4, 31, dan 12,5 ditolak');
  g6.newGame({ seats: seats(4), rounds: 12 });
  ok(g6.totalRounds === 12, 'blitz: panjang sendiri 12 ronde diterima');
  g6.newGame({ seats: seats(4), rounds: 30 });
  ok(g6.totalRounds === 30, 'blitz: paling panjang 30 ronde');
  var t7 = bz(11, { seats: seats(8), rounds: 20 }), g7 = t7.g, allOk = true, n7 = 0;
  while (g7.phase !== 'end' && n7++ < 200000) { if (g7.phase === 'play' && !G.Solver.solve(g7.cards)) allOk = false; t7.c.now += 250; g7.tick(); }
  ok(g7.phase === 'end' && allOk && g7.round === 20, 'blitz: 8 kursi, 20 ronde, semua kartu bisa jadi 24');
})();

// =====================================================================
// Jeda: hitung mundur sebelum ronde 1 (ready) dan sebelum penudingan (lock)
// =====================================================================
(function () {
  function mkD(opts, cfg, seed) {
    var clock = { now: 0 };
    var o = { rng: mulberry32(seed || 5), clock: function () { return clock.now; } };
    Object.keys(opts).forEach(function (k) { o[k] = opts[k]; });
    var g = new G.Game(o);
    g.on(function (type, d, gg) { if (type === 'round') gg.players.forEach(function (p) { if (p.plan) p.plan.actions = []; }); }); // bot diam
    g.newGame(cfg || { seats: [{ human: false, name: 'A', persona: 'honest' }, { human: false, name: 'B', persona: 'honest' }, { human: false, name: 'C', persona: 'honest' }, { human: true, name: 'X' }] });
    return { g: g, c: clock };
  }
  ok(G.Game.READY_MS === 3000 && G.Game.LOCK_MS === 3000 && G.Blitz.READY_MS === 3000, 'jeda: bawaan UI dan server 3 detik');

  // tanpa opsi: sama seperti dulu
  var t0 = mkD({});
  ok(t0.g.phase === 'observe' && t0.g.round === 1 && t0.g.cards.length === 4, 'jeda: tanpa opsi, ronde 1 langsung mulai');

  // ready
  var t1 = mkD({ readyMs: 3000 }), g1 = t1.g;
  ok(g1.phase === 'ready' && g1.round === 0 && g1.cards.length === 0 && g1.deadline - g1.phaseStart === 3000, 'ready: fase ready, belum ada kartu, 3 detik');
  var s1 = g1.snapshotFor(3);
  ok(s1.phase === 'ready' && s1.cards.length === 0 && s1.accuser === null && s1.result === null && s1.deadline === g1.deadline, 'ready: snapshot aman (tanpa kartu)');
  ok(g1.setOn(3, true) === false && g1.players[3].on === false, 'ready: saklar belum bisa ditekan');
  t1.c.now = 2999; g1.tick();
  ok(g1.phase === 'ready', 'ready: belum habis di 2999 ms');
  t1.c.now = 3000; g1.tick();
  ok(g1.phase === 'observe' && g1.round === 1 && g1.cards.length === 4, 'ready: habis -> ronde 1 mulai');
  ok(g1.deadline - g1.phaseStart === g1.observeMs && g1.phaseStart === 3000, 'ready: waktu mengamati mulai setelah hitung mundur');
  // ronde berikutnya tidak punya ready
  g1.setOn(0, true); g1.setOn(1, true); g1.setOn(2, true); // semua ON kecuali kamu: tinggal 1 OFF
  ok(g1.phase !== 'ready', 'ready: hanya sebelum ronde 1');

  // jeda solo selama ready
  var t2 = mkD({ readyMs: 3000 }), g2 = t2.g;
  t2.c.now = 1000; ok(g2.pause() === true, 'ready: bisa dijeda');
  t2.c.now = 9000; g2.tick(); ok(g2.phase === 'ready', 'ready: dijeda, hitung mundur berhenti');
  ok(g2.resume() === true && g2.remaining() === 2000, 'ready: lanjut, sisa 2 detik');
  t2.c.now = 11000; g2.tick(); ok(g2.phase === 'observe', 'ready: selesai setelah sisa waktu');

  // lock: penuding terkunci
  var t3 = mkD({ lockMs: 3000 }), g3 = t3.g;
  g3.setOn(0, true); g3.setOn(1, true);
  ok(g3.phase === 'observe', 'lock: sisa 2 OFF, belum terkunci');
  g3.setOn(2, true); // tinggal kamu (3) yang OFF -> kamu menuding
  ok(g3.phase === 'lock' && g3.accuser === 3 && g3.deadline - g3.phaseStart === 3000, 'lock: ronde terkunci, hitung mundur 3 detik, kamu penuding');
  var s3 = g3.snapshotFor(3);
  ok(s3.phase === 'lock' && s3.accuser === 3 && s3.candidates.length === 0 && s3.accused === null, 'lock: snapshot membawa penuding, belum ada calon');
  ok(g3.setOn(3, true) === false && g3.players[3].on === false && g3.accuser === 3, 'lock: yang OFF tidak bisa ikut menyalakan, penuding tetap');
  ok(g3.setOn(0, 'impossible') === false && g3.players[0].claim === 'answer', 'lock: yang ON tidak bisa pindah ke Mustahil, penuding tidak bergeser');
  t3.c.now = 2999; g3.tick();
  ok(g3.phase === 'lock', 'lock: belum habis di 2999 ms');
  var changes3 = 0; g3.on(function (type) { if (type === 'change') changes3++; });
  t3.c.now = 3000; g3.tick();
  ok(g3.phase === 'pick' && g3.accuser === 3 && sameSet(g3.candidates, [0, 1, 2]), 'lock: habis -> penudingan, penuding sama, calon = yang ON');
  ok(changes3 === 1, 'lock: pindah ke penudingan lewat tick mengirim "change" (layar dan server baru tahu dari sini)');
  ok(g3.snapshotFor(3).phase === 'pick' && g3.snapshotFor(3).candidates.length === 3, 'lock: snapshot sesudahnya sudah fase pick dengan calon');

  // lock: waktu mengamati berhenti, tidak habis saat hitung mundur
  var t4 = mkD({ lockMs: 3000 }), g4 = t4.g;
  t4.c.now = g4.observeMs - 1000; g4.tick();
  g4.setOn(0, true); g4.setOn(1, true); g4.setOn(2, true);
  ok(g4.phase === 'lock', 'lock: terkunci 1 detik sebelum waktu mengamati habis');
  t4.c.now += 2500; g4.tick();
  ok(g4.phase === 'lock', 'lock: waktu mengamati lama tidak ikut menghabiskan hitung mundur');
  t4.c.now += 600; g4.tick();
  ok(g4.phase === 'pick' && g4.accuser === 3, 'lock: lalu menuding, bukan "waktu habis"');

  // lock: yang terakhir OFF tidak bisa menyalakan lampu di hitung mundur (kalau bisa, "yang ON paling akhir" bisa pindah orang)
  var t5 = mkD({ lockMs: 3000 }), g5 = t5.g;
  g5.setOn(3, true); g5.setOn(0, true); g5.setOn(1, true); // 3, 0, 1 menyala; tinggal 2 yang OFF
  ok(g5.phase === 'lock' && g5.accuser === 2, 'lock: yang masih OFF jadi penuding');
  ok(g5.setOn(2, true) === false && g5.players[2].on === false && g5.accuser === 2, 'lock: penuding tidak bisa ikut menyala, tetap penuding');
  ok(g5.setOn(3, 'impossible') === false && g5.players[3].claim === 'answer', 'lock: pilihan lampu tidak bisa diganti');
  t5.c.now = 3000; g5.tick();
  ok(g5.phase === 'pick' && g5.accuser === 2 && sameSet(g5.candidates, [0, 1, 3]), 'lock: tetap yang tadi menuding, calon = yang ON');

  // lock: bot menuding, lalu bot memilih setelah hitung mundur
  var t6 = mkD({ lockMs: 3000 }), g6 = t6.g;
  g6.setOn(3, true); g6.setOn(0, true); g6.setOn(1, true); // tinggal bot C (2) yang OFF
  ok(g6.phase === 'lock' && g6.accuser === 2, 'lock: bot yang OFF jadi penuding');
  t6.c.now = 3000; g6.tick();
  ok(g6.phase === 'pick' && g6.accuser === 2 && g6.botPick !== null && g6.botPick !== undefined, 'lock: bot memilih target setelah hitung mundur');
  ok(g6.deadline - g6.phaseStart >= 400 && g6.deadline - g6.phaseStart <= 900, 'lock: bot yang menuding berpikir 0,4 sampai 0,9 detik (jeda sudah ada di hitung mundur)');
  t6.c.now = g6.deadline + 1; g6.tick();
  ok(g6.phase === 'prove' && g6.accuser === 2, 'lock: alur lanjut ke pembuktian');
  // tanpa hitung mundur penudingan, bot tetap berpikir lama seperti dulu
  var t6b = mkD({}), g6b = t6b.g;
  g6b.setOn(3, true); g6b.setOn(0, true); g6b.setOn(1, true);
  ok(g6b.phase === 'pick' && g6b.accuser === 2 && g6b.deadline - g6b.phaseStart >= 1600 && g6b.deadline - g6b.phaseStart <= 2800, 'tanpa lock: bot berpikir 1,6 sampai 2,8 detik seperti dulu');

  // jeda solo selama lock
  var t7 = mkD({ lockMs: 3000 }), g7 = t7.g;
  g7.setOn(0, true); g7.setOn(1, true); g7.setOn(2, true);
  t7.c.now = 1000; ok(g7.pause() === true, 'lock: bisa dijeda');
  t7.c.now = 20000; g7.tick(); ok(g7.phase === 'lock', 'lock: dijeda, hitung mundur berhenti');
  g7.resume(); t7.c.now = 21999; g7.tick(); ok(g7.phase === 'lock', 'lock: sisa waktu tetap setelah lanjut');
  t7.c.now = 22000; g7.tick(); ok(g7.phase === 'pick', 'lock: lalu menuding');

  // lock: lampu yang menyala masih bisa dimatikan (membatalkan), lalu kembali mengamati dengan jam yang sama
  var t8 = mkD({ lockMs: 3000 }), g8 = t8.g, obsDeadline = g8.deadline, obsStart = g8.phaseStart;
  g8.setOn(1, true); g8.setOn(2, true); t8.c.now = 1000; g8.setOn(0, true);
  ok(g8.phase === 'lock' && g8.accuser === 3, 'batal: terkunci, kamu penuding');
  t8.c.now = 2500;
  ok(g8.setOn(0, false) === true && g8.phase === 'observe' && g8.accuser === null && g8.players[0].on === false, 'batal: lampu dimatikan saat hitung mundur -> kembali mengamati');
  ok(g8.deadline === obsDeadline && g8.phaseStart === obsStart && g8.phaseTotal === g8.observeMs, 'batal: jam mengamati sama seperti sebelum terkunci (tidak bertambah)');
  t8.c.now = 3000; g8.setOn(0, true);
  ok(g8.phase === 'lock' && g8.accuser === 3 && g8.deadline === 6000, 'batal: menyalakan lagi mengunci ulang, hitung mundur 3 detik dari awal');
  t8.c.now = 6000; g8.tick();
  ok(g8.phase === 'pick' && g8.accuser === 3, 'batal: setelah itu tetap menuding seperti biasa');

  // batal setelah jam mengamati habis: ronde langsung berakhir, hitung mundur tidak dipakai menahan ronde
  var t9 = mkD({ lockMs: 3000 }), g9 = t9.g;
  t9.c.now = g9.observeMs - 1000; g9.setOn(1, true); g9.setOn(2, true); g9.setOn(0, true);
  ok(g9.phase === 'lock', 'batal lambat: terkunci 1 detik sebelum jam habis');
  t9.c.now += 2000;
  ok(g9.setOn(0, false) === true && g9.phase === 'observe', 'batal lambat: dibatalkan setelah jam habis');
  g9.tick();
  ok(g9.phase === 'result' && g9.result.kind === 'split', 'batal lambat: jam sudah lewat, ronde selesai di tick berikutnya');

  // bot yang menuding, manusia yang menyala membatalkan
  var t10 = mkD({ lockMs: 3000 }), g10 = t10.g;
  g10.setOn(3, true); g10.setOn(0, true); g10.setOn(1, true);
  ok(g10.phase === 'lock' && g10.accuser === 2, 'batal bot: bot C akan menuding');
  ok(g10.setOn(3, false) === true && g10.phase === 'observe', 'batal bot: kamu mematikan lampumu, tudingan batal');

  // pause saat terkunci, lalu batal: jam mengamati ikut bergeser
  var t11 = mkD({ lockMs: 3000 }), g11 = t11.g, od = g11.deadline;
  g11.setOn(0, true); g11.setOn(1, true); g11.setOn(2, true);
  t11.c.now = 1000; g11.pause(); t11.c.now = 5000; g11.resume();
  ok(g11.setOn(0, false) === true && g11.deadline === od + 4000, 'batal setelah jeda: jam mengamati bergeser sebesar lama jeda');

  // Blitz ready
  var clockB = { now: 0 };
  var zb = new G.Blitz({ rng: mulberry32(8), clock: function () { return clockB.now; }, readyMs: 3000 });
  zb.newGame({ seats: [{ human: false, name: 'A', persona: 'honest' }, { human: true, name: 'X' }], rounds: 10 });
  ok(zb.phase === 'ready' && zb.round === 0 && zb.cards.length === 0 && zb.snapshotFor(1).cards.length === 0, 'blitz ready: belum ada kartu');
  ok(zb.submit(1, [{ t: 'num', v: 1, card: 0 }]).ok === false, 'blitz ready: belum bisa menjawab');
  clockB.now = 2999; zb.tick(); ok(zb.phase === 'ready', 'blitz ready: belum habis di 2999 ms');
  clockB.now = 3000; zb.tick();
  ok(zb.phase === 'play' && zb.round === 1 && zb.cards.length === 4 && zb.roundStart === 3000, 'blitz ready: habis -> ronde 1 mulai, jam ronde mulai dari sini');
  var zn = new G.Blitz({ rng: mulberry32(8), clock: function () { return 0; } });
  zn.newGame({ seats: [{ human: false, name: 'A', persona: 'honest' }, { human: true, name: 'X' }], rounds: 10 });
  ok(zn.phase === 'play', 'blitz: tanpa opsi, langsung main');
})();

console.log(pass + ' lulus, ' + failN + ' gagal');
process.exit(failN ? 1 : 0);
