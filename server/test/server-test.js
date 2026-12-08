/* Jalankan: npm test (di folder server) */
'use strict';
var G = require('../engine');
var roomMod = require('../room');
var rooms = require('../rooms');
var Room = roomMod.Room;
var Manager = rooms.Manager;
var createServer = require('../index').createServer;
var ioc = require('socket.io-client');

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
var FORBID = ['"deck"', '"plan"', '"botPick"', '"actions"', '"onOrder"', '"knows"', '"token"', '"leaving"'];
function clean(json) { return FORBID.every(function (f) { return json.indexOf(f) < 0; }); }

/** Ruang dengan jam palsu. */
function mk(opts) {
  opts = opts || {};
  var c = { now: 0 };
  var room = new Room({ G: G, code: 'TEST2', rng: mulberry32(opts.seed || 1), clock: function () { return c.now; },
    graceMs: opts.graceMs, observeMs: opts.observeMs, roundMs: opts.roundMs });
  return { room: room, c: c };
}
function logger() {
  var log = [];
  var f = function (ev, data) { log.push({ ev: ev, data: data, json: JSON.stringify(data) }); };
  f.log = log;
  f.last = function (ev) { for (var i = log.length - 1; i >= 0; i--) if (log[i].ev === ev) return log[i].data; return null; };
  f.events = function (type) { return log.filter(function (x) { return x.ev === 'event' && x.data.type === type; }); };
  return f;
}
function advance(t, ms) { t.c.now += ms; t.room.tick(); }
function runUntil(t, cond, maxSteps) {
  var n = 0;
  while (!cond() && n++ < (maxSteps || 100000)) advance(t, 500);
  return cond();
}
function twoHumans(t, opts) {
  var a = logger(), b = logger();
  var ra = t.room.join('a', 'Ana', a), rb = t.room.join('b', 'Budi', b);
  return { a: a, b: b, ra: ra, rb: rb };
}
function solveTokens(g) {
  if (!g.solution) return null;
  var used = {};
  return G.Parser.tokenize(g.solution.expr).map(function (x) {
    if (x.t !== 'num') return x;
    for (var c = 0; c < 4; c++) if (!used[c] && G.Cards.values(g.cards[c]).indexOf(x.v) >= 0) { used[c] = 1; return { t: 'num', v: x.v, card: c }; }
    return x;
  });
}

// ---------------------------------------------------------------
// 1. Room tanpa jaringan
// ---------------------------------------------------------------
(function () {
  var t = mk({ seed: 5, observeMs: 20000 }), room = t.room, rng = mulberry32(55);
  var p = twoHumans(t);
  ok(p.ra.ok && p.ra.pid === 0 && /^[0-9a-f]{32}$/.test(p.ra.token) && p.rb.pid === 1 && p.ra.token !== p.rb.token, 'room: join memberi pid dan token acak 32 hex');
  ok(room.game.phase === 'idle', 'room: dua pemain masuk tidak otomatis mulai');
  ok(p.a.last('state').phase === 'lobby' && p.a.last('state').players.length === 2 && p.a.last('state').host === 0, 'room: lobby memuat pemain dan tuan rumah');
  ok(room.startBy('b').error === 'notHost' && room.setSettings('b', { decks: 2 }).error === 'notHost', 'room: bukan tuan rumah tidak bisa mulai atau ubah pengaturan');
  ok(room.join('a', 'Ana', logger()).error === 'joined', 'room: join dua kali ditolak');
  ok(room.join('c', 'Cici', logger()).error === 'full', 'room: kursi penuh');
  ok(room.startBy('a').ok && room.game.phase === 'observe' && room.game.players.length === 2, 'room: tuan rumah menekan mulai');
  ok(room.join('c', 'Cici', logger()).error === 'started', 'room: join di tengah game ditolak');
  ok(room.startBy('a').error === 'started' && room.setSettings('a', {}).error === 'started', 'room: mulai/ubah pengaturan saat jalan ditolak');
  ok(room.action('c', 'toggle', true).error === 'notjoined', 'room: bukan anggota ditolak');
  ok(room.action('a', 'toggle', 'yes').error === 'bad' && room.action('a', 'nuke', 1).error === 'bad', 'room: aksi salah ditolak');

  var rounds = 0, proofs = 0, guard = 0, proveRound = 0;
  while (room.game.phase !== 'end' && guard++ < 400000) {
    var g = room.game;
    if (g.phase === 'observe' && g.round !== rounds) { rounds = g.round; if (rng() < 0.75) room.action(rng() < 0.5 ? 'a' : 'b', 'toggle', true); }
    if (g.phase === 'pick') {
      var accId = g.accuser === 0 ? 'a' : 'b', other = g.accuser === 0 ? 'b' : 'a';
      ok(room.action(other, 'pick', g.accuser).ok === false, 'room: bukan penuding tidak bisa menuding');
      room.action(accId, 'pick', g.candidates[0]);
    }
    if (g.phase === 'prove' && g.round !== proveRound) {
      proveRound = g.round; // sekali per ronde, supaya tidak kena batas laju
      var acc = g.accused === 0 ? 'a' : 'b', not = g.accused === 0 ? 'b' : 'a';
      ok(room.action(not, 'submit', [{ t: 'num', v: 1, card: 0 }]).error === 'phase', 'room: bukan tertuding tidak bisa kirim rumus');
      ok(room.action(acc, 'submit', [null]).error === 'syntax', 'room: token rusak ditolak');
      var toks = solveTokens(g);
      if (toks) { var r = room.action(acc, 'submit', toks); ok(r.ok && r.is24, 'room: solusi solver diterima = 24'); proofs++; }
    }
    t.c.now += 100; room.tick();
  }
  ok(room.game.phase === 'end' && room.game.round === 13, 'room: game penuh 13 ronde selesai');
  ok(room.game.players.reduce(function (s, p) { return s + p.penalty; }, 0) + room.game.discard === 52, 'room: total kartu 52');
  ok(proofs > 0, 'room: ada pembuktian berhasil');
  var all = p.a.log.concat(p.b.log);
  ok(all.every(function (m) { return clean(m.json) && m.json.indexOf(p.ra.token) < 0 && m.json.indexOf(p.rb.token) < 0; }), 'room: pesan tidak memuat deck/plan/token');
  ok(p.a.last('state').phase === 'end' && p.a.last('state').you === 0, 'room: pemain menerima state akhir');
  ok(room.humans.length === 0 && room.finished && room.resume('z', p.ra.token, logger()).error === 'badtoken', 'room: setelah selesai kursi kosong dan token lama tidak berlaku');
  ok(room.join('c', 'Cici', logger()).ok, 'room: setelah selesai room menerima pemain baru');
})();

// --- Pengaturan
(function () {
  var t = mk(), room = t.room, a = logger();
  room.join('a', 'Ana', a);
  room.limited = function () { return false; }; // blok ini menguji nilai, bukan batas laju
  var bad = [{ speed: 'x' }, { speed: 5 }, { decks: 4 }, { decks: 0 }, { decks: 1.5 }, { seats: 5 }, { seats: 1 }, { bots: 4 }, { bots: -1 },
    { bots: 3 }, { leaveMode: 'zzz' }, { listed: 'yes' }, null, 'x', 5];
  ok(bad.every(function (p) { return room.setSettings('a', p).ok === false; }), 'pengaturan: nilai tidak sah ditolak semua');
  ok(room.settings.speed === 'normal' && room.settings.decks === 1 && room.settings.seats === 2 && room.settings.bots === 0, 'pengaturan: tetap bawaan setelah ditolak');
  ok(room.setSettings('a', { speed: 'fast', decks: 2, listed: true }).ok && room.settings.decks === 2 && room.listed === true, 'pengaturan: ubah kecepatan, dek, public');
  ok(a.last('state').settings.decks === 2 && a.last('state').settings.speed === 'fast' && a.last('state').listed === true, 'pengaturan: lobby menerima nilai baru');
  ok(room.settings.name === '' && room.info().name === '', 'nama room: bawaan kosong (browser membuat nama dari host)');
  ok(room.setSettings('a', { name: '  Room   <b>malam</b>\n Minggu  ' }).ok && room.settings.name === 'Room bmalam/b Minggu', 'nama room: spasi dirapikan, < > dan baris baru dibuang');
  ok(room.setSettings('a', { name: 'abcdefghijklmnopqrstuvwxyz0123' }).ok && room.settings.name.length === 24, 'nama room: paling panjang 24 huruf');
  ok(['https://x.id', 'buka www.x.com', 'a://b', 5, null].every(function (n) { return room.setSettings('a', { name: n }).error === 'badname'; }) && room.settings.name.length === 24, 'nama room: tautan dan bukan teks ditolak, nama lama tetap');
  ok(room.setSettings('a', { name: 'Malam 24' }).ok && room.info().name === 'Malam 24' && a.last('state').settings.name === 'Malam 24', 'nama room: masuk daftar dan lobby');
  ok(room.setSettings('a', { name: '   ' }).ok && room.settings.name === '', 'nama room: dikosongkan kembali ke bawaan');
  ok(room.setSettings('a', { leaveMode: 'bot' }).ok && room.settings.leaveMode === 'continue', 'pengaturan: tanpa bot, "diganti bot" dipaksa jadi "lanjut tanpa dia"');
  ok(room.setSettings('a', { seats: 3, bots: 1, leaveMode: 'bot' }).ok && room.cap() === 2 && room.settings.leaveMode === 'bot', 'pengaturan: 3 kursi, 1 bot: 2 kursi manusia');
  ok(room.startBy('a').ok === true && room.game.players.length === 2, 'mulai: 1 manusia + 1 bot cukup (2 kursi)');
  ok(room.game.totalRounds === 26 && room.game.observeMs === 45000, 'mulai: 2 dek = 26 ronde, kecepatan cepat = 45 detik');
  ok(room.game.players[0].human === true && room.game.players[1].human === false && room.game.players[1].name === 'Bot A' && room.game.players[1].persona === 'honest', 'mulai: manusia dulu, lalu Bot A');

  var t2 = mk(), r2 = t2.room;
  r2.join('a', 'Ana', logger());
  ok(r2.startBy('a').error === 'needplayers', 'mulai: 1 manusia tanpa bot ditolak');
  r2.setSettings('a', { seats: 4, bots: 3 });
  ok(r2.startBy('a').ok && r2.game.players.length === 4 && r2.game.players.slice(1).map(function (p) { return p.persona; }).join() === 'honest,bluffer,medium', 'mulai: 1 manusia + 3 bot');
  ok(r2.game.observeMs === 90000, 'mulai: kecepatan bawaan 90 detik');

  var t3 = mk(), r3 = t3.room;
  r3.join('a', 'Ana', logger()); r3.join('b', 'Budi', logger());
  ok(r3.setSettings('a', { seats: 3, bots: 2 }).error === 'toomany', 'pengaturan: kursi manusia kurang dari pemain yang ada ditolak');
  ok(r3.setSettings('a', { seats: 4, bots: 1 }).ok && r3.join('c', 'Cici', logger()).ok && r3.join('d', 'Dani', logger()).error === 'full', 'pengaturan: 4 kursi 1 bot = 3 manusia');
  var names = r3.humans.map(function (h) { return h.name; });
  ok(r3.join('e', 'x', logger()).error === 'full' && names.join() === 'Ana,Budi,Cici', 'pengaturan: urutan nama');
  var t4 = mk(), r4 = t4.room; r4.join('a', 'Bot A', logger());
  ok(r4.humans[0].name !== 'Bot A', 'nama: pemain tidak boleh memakai nama bot');
})();

// --- Simulasi 1 manusia diam + 3 bot sampai selesai
(function () {
  var t = mk({ seed: 8 }), room = t.room, a = logger();
  room.join('a', 'Ana', a);
  room.setSettings('a', { seats: 4, bots: 3, speed: 'fast', decks: 1 });
  room.startBy('a');
  ok(runUntil(t, function () { return room.game.phase === 'end'; }, 200000), 'bot: game dengan 3 bot selesai');
  var st = a.last('state');
  ok(st.phase === 'end' && st.players.length === 4 && st.players.slice(1).every(function (p) { return !p.human && p.persona; }), 'bot: skor akhir memuat 4 pemain, persona bot dibuka');
  ok(st.players.reduce(function (s, p) { return s + p.penalty; }, 0) + room.game.discard === 52, 'bot: total kartu 52');
  ok(a.log.every(function (m) { return clean(m.json); }), 'bot: tidak ada rencana bot yang bocor');
})();

// --- Reconnect
(function () {
  var t = mk({ seed: 11, observeMs: 20000, graceMs: 5000 }), room = t.room, p = twoHumans(t);
  room.startBy('a');
  room.drop('a');
  ok(room.game.players[0].connected === false && p.b.last('state').players[0].connected === false, 'reconnect: putus ditandai dan lawan diberi tahu');
  ok(room.members.a === undefined && room.humans[0].graceUntil === t.c.now + 5000, 'reconnect: kursi ditahan selama jendela');
  var n = logger();
  ok(room.resume('a2', 'x'.repeat(32), n).error === 'badtoken' && room.resume('a2', 5, n).error === 'badtoken' && room.resume('a2', 'abc', n).error === 'badtoken', 'reconnect: token salah ditolak');
  var rs = room.resume('a2', p.ra.token, n);
  ok(rs.ok && rs.pid === 0 && rs.kicked === null, 'reconnect: token benar memulihkan kursi');
  ok(room.game.players[0].connected === true && n.last('state').you === 0 && n.last('state').cards.length === 4, 'reconnect: dapat snapshot langsung');
  ok(p.b.last('state').players[0].connected === true, 'reconnect: lawan melihat sudah tersambung');
  ok(room.action('a2', 'toggle', true).ok === true && room.humans[0].graceUntil === null, 'reconnect: koneksi baru bisa beraksi');
  // ambil alih: koneksi lama masih hidup
  var n2 = logger();
  var rs2 = room.resume('a3', p.ra.token, n2);
  ok(rs2.ok && rs2.kicked === 'a2' && room.members.a2 === undefined && room.members.a3 === room.humans[0], 'reconnect: koneksi baru mengambil alih, yang lama dicatat untuk diputus');
  ok(room.action('a2', 'toggle', false).error === 'notjoined', 'reconnect: koneksi lama tidak bisa beraksi lagi');
  ok(n.log.every(function (m) { return m.json.indexOf(p.ra.token) < 0; }) && n2.log.every(function (m) { return clean(m.json) || m.json.indexOf('"token"') < 0; }), 'reconnect: token tidak dikirim balik lewat state');
  ok(room.resume('b9', p.ra.token, logger()).ok && room.humans[0].connId === 'b9', 'reconnect: token yang sama bisa dipakai lagi');
})();

(function () {
  // waktu jendela habis, mode lanjut tanpa dia
  var t = mk({ seed: 12, observeMs: 20000, graceMs: 5000 }), room = t.room, p = twoHumans(t);
  room.startBy('a');
  room.drop('b');
  advance(t, 4000);
  ok(room.game.players[1].leaving === false, 'jendela: belum habis, belum dianggap pergi');
  advance(t, 2000);
  ok(room.game.players[1].leaving === true && room.humans[1].gone === true, 'jendela: habis, pemain ditandai pergi');
  ok(room.game.phase === 'observe' && room.game.players[1].human === true, 'jendela: di tengah ronde dia belum diganti');
  runUntil(t, function () { return room.game.phase === 'end'; });
  ok(room.game.players[1].out === true && p.a.last('state').phase === 'end', 'jendela: tinggal 1 aktif, game selesai di batas ronde');
  var st = p.a.last('state');
  ok(st.standings[st.standings.length - 1].id === 1 && st.standings[st.standings.length - 1].out === true, 'jendela: pemain yang pergi dihitung kalah');
  ok(room.resume('b2', p.rb.token, logger()).error === 'badtoken', 'jendela: setelah game selesai token tidak berlaku');
})();

(function () {
  // mode diganti bot
  var t = mk({ seed: 13, observeMs: 20000, graceMs: 5000 }), room = t.room, p = twoHumans(t);
  room.setSettings('a', { seats: 3, bots: 1, leaveMode: 'bot' });
  room.startBy('a');
  var pre = room.game.players.length;
  room.drop('b'); advance(t, 6000);
  ok(room.game.players[1].leaving === true, 'ganti bot: pemain putus ditandai');
  runUntil(t, function () { return room.game.round === 2 || room.game.phase === 'end'; });
  var g = room.game;
  ok(g.phase !== 'end' && g.round === 2 && g.players.length === pre && g.players[1].human === false && g.players[1].persona === 'medium' && g.players[1].out === false, 'ganti bot: di batas ronde diganti bot, game lanjut');
  ok(p.a.events('replaced').length === 1 && p.a.events('replaced')[0].data.data.pid === 1, 'ganti bot: lawan diberi tahu');
  ok(g.players[1].plan !== null, 'ganti bot: bot pengganti punya rencana');
  ok(p.a.last('state').players[1].human === false, 'ganti bot: snapshot memuat status bot');
})();

(function () {
  // semua manusia hilang
  var t = mk({ seed: 14, observeMs: 20000, graceMs: 5000 }), room = t.room, p = twoHumans(t);
  room.startBy('a'); room.drop('a'); room.drop('b'); advance(t, 6000);
  ok(room.game.phase === 'idle' && room.isEmpty(), 'semua hilang: game dihentikan dan room kosong');

  // keluar sendiri: langsung, tanpa jendela
  var t2 = mk({ seed: 15, observeMs: 20000 }), r2 = t2.room, p2 = twoHumans(t2);
  r2.startBy('a');
  ok(r2.leave('b') === true && r2.game.players[1].leaving === true && r2.humans[1].graceUntil === null, 'keluar sendiri: langsung ditandai pergi, tanpa jendela');
  ok(r2.leave('b') === false && r2.resume('b2', p2.rb.token, logger()).error === 'badtoken', 'keluar sendiri: token mati');
})();

(function () {
  // lobby: jendela, pulih, pindah tuan rumah
  var t = mk({ graceMs: 5000 }), room = t.room, p = twoHumans(t);
  room.drop('b');
  ok(p.a.last('state').players[1].connected === false && room.humans.length === 2, 'lobby: putus ditahan, kursi tetap');
  var n = logger();
  ok(room.resume('b2', p.rb.token, n).ok && n.last('state').phase === 'lobby' && n.last('state').you === 1, 'lobby: sambung ulang dalam jendela');
  room.drop('b2'); advance(t, 6000);
  ok(room.humans.length === 1 && p.a.last('state').players.length === 1, 'lobby: jendela habis, kursi dihapus');
  ok(room.resume('b3', p.rb.token, logger()).error === 'badtoken', 'lobby: token pemain yang dihapus mati');

  var t2 = mk(), r2 = t2.room, q = twoHumans(t2);
  r2.leave('a');
  ok(q.b.last('state').you === 0 && q.b.last('state').host === 0 && q.b.last('state').players.length === 1, 'lobby: tuan rumah keluar, pemain berikutnya jadi kursi 0 dan tuan rumah');
  ok(r2.setSettings('b', { decks: 3 }).ok, 'lobby: tuan rumah baru bisa ubah pengaturan');

  var t3 = mk(), r3 = t3.room, w = twoHumans(t3);
  r3.drop('a');
  ok(w.b.last('state').host === 1 && r3.setSettings('b', { decks: 2 }).ok, 'lobby: tuan rumah putus, pemain tersambung memegang kendali');
})();

// --- Waktu mengamati sendiri (detik)
(function () {
  var t = mk({ seed: 21 }), room = t.room, a = logger();
  room.join('a', 'Ana', a);
  room.limited = function () { return false; };
  ok(room.settings.seconds === 90 && a.last('state').settings.seconds === 90, 'detik: bawaan 90');
  var bad = [{ seconds: 19 }, { seconds: 181 }, { seconds: 0 }, { seconds: -5 }, { seconds: 45.5 }, { seconds: '60' }, { seconds: null }, { seconds: NaN }, { seconds: Infinity }];
  ok(bad.every(function (p) { return room.setSettings('a', p).ok === false; }) && room.settings.seconds === 90, 'detik: di luar 20..180, pecahan, teks, NaN ditolak');
  ok(room.setSettings('a', { seconds: 20 }).ok && room.settings.seconds === 20 && room.settings.speed === 'fast', 'detik: batas bawah 20 (kelompok fast)');
  ok(room.setSettings('a', { seconds: 180 }).ok && room.settings.speed === 'relax', 'detik: batas atas 180 (kelompok relax)');
  ok(room.setSettings('a', { seconds: 75 }).ok && room.settings.speed === 'normal' && a.last('state').settings.seconds === 75 && a.last('state').settings.speed === 'normal', 'detik: 75 = normal, lobby menerimanya');
  ok(room.setSettings('a', { speed: 'fast' }).ok && room.settings.seconds === 45, 'detik: pilihan lama "fast" = 45 detik');
  ok(room.setSettings('a', { speed: 'relax', seconds: 100 }).ok && room.settings.seconds === 100, 'detik: kalau dua-duanya dikirim, detik yang dipakai');
  var rm = roomMod.speedOf;
  ok(rm(105) === 'relax' && rm(104) === 'normal' && rm(61) === 'normal' && rm(60) === 'fast' && rm(120) === 'relax' && rm(90) === 'normal' && rm(45) === 'fast', 'detik: batas kelompok kecepatan');
  ok(room.setSettings('a', { seconds: 37, seats: 2, bots: 1 }).ok, 'detik: atur 37 detik + 1 bot');
  room.startBy('a');
  ok(room.game.observeMs === 37000, 'detik: game memakai 37 detik (' + room.game.observeMs + ' ms)');
  ok(room.info().seconds === 37 && room.info().speed === 'fast', 'detik: info room memuat detik dan kelompok (37 = fast)');
})();

// --- Emote
(function () {
  var t = mk({ seed: 16, observeMs: 20000 }), room = t.room, p = twoHumans(t);
  ok(room.action('a', 'emote', 1).error === 'phase', 'emote: sebelum game mulai ditolak');
  room.startBy('a');
  ok(room.action('a', 'emote', 2).ok, 'emote: terkirim');
  ok(p.a.events('emote').length === 1 && p.b.events('emote').length === 1 && p.b.events('emote')[0].data.data.pid === 0 && p.b.events('emote')[0].data.data.id === 2, 'emote: kedua pemain menerima, memuat pengirim dan id');
  ok(room.action('a', 'emote', 1).error === 'cooldown', 'emote: jeda 3 detik per pemain');
  ok(room.action('b', 'emote', 1).ok, 'emote: pemain lain tidak terkena jeda');
  advance(t, 3100);
  ok(room.action('a', 'emote', 1).ok, 'emote: boleh lagi setelah jeda');
  advance(t, 3100);
  ok(room.action('a', 'emote', 4).error === 'bad' && room.action('a', 'emote', -1).error === 'bad' && room.action('a', 'emote', '1').error === 'bad' && room.action('a', 'emote', 1.5).error === 'bad', 'emote: id di luar 0..3 ditolak');
})();

// --- Pilih tokoh
(function () {
  var t = mk({ seed: 18, observeMs: 20000 }), room = t.room, p = twoHumans(t);
  var lob = p.a.last('state');
  ok(lob.players.length === 2 && lob.players[0].char >= 0 && lob.players[1].char >= 0 && lob.players[0].char !== lob.players[1].char, 'tokoh: tanpa memilih, tiap pemain tetap dapat tokoh berbeda');
  ok(room.setChar('a', 4).ok && p.b.last('state').players[0].char === 4, 'tokoh: pilihan Ana terlihat oleh Budi');
  ok(room.setChar('b', 4).error === 'taken', 'tokoh: tokoh milik pemain lain ditolak');
  ok(p.b.last('state').taken.indexOf(4) >= 0 && p.a.last('state').taken.indexOf(4) < 0, 'tokoh: daftar "taken" hanya berisi tokoh pemain lain');
  ok(room.setChar('a', 9).error === 'bad' && room.setChar('a', -1).error === 'bad' && room.setChar('a', '2').error === 'bad' && room.setChar('a', 1.5).error === 'bad', 'tokoh: nilai di luar 0..8 ditolak');
  ok(room.setChar('zz', 1).error === 'notjoined', 'tokoh: bukan anggota ditolak');
  room.setChar('b', 7);
  room.setSettings('a', { seats: 4, bots: 2 });
  var st = p.a.last('state'), all = st.players.map(function (x) { return x.char; }).concat(st.botChars);
  ok(all.length === 4 && all[0] === 4 && all[1] === 7 && all.every(function (k, i) { return k >= 0 && k < roomMod.CHAR_COUNT && all.indexOf(k) === i; }), 'tokoh: bot dapat tokoh sisa, tidak ada yang dobel');
  advance(t, 1100);
  room.startBy('a');
  var snap = p.b.last('state');
  ok(snap.phase === 'observe' && JSON.stringify(snap.chars) === JSON.stringify(all), 'tokoh: snapshot game memuat tokoh yang sama dengan lobby');
  ok(room.setChar('a', 1).error === 'started', 'tokoh: tidak bisa ganti saat game berjalan');
})();

// --- cleanTokens
(function () {
  var ct = roomMod.cleanTokens;
  ok(ct(null) === null && ct('x') === null && ct([]) === null, 'cleanTokens: bukan array / kosong ditolak');
  var long = []; for (var i = 0; i < 25; i++) long.push({ t: '(' });
  ok(ct(long) === null, 'cleanTokens: lebih dari 24 ditolak');
  ok(ct([{ t: 'num', v: 1.5, card: 0 }]) === null && ct([{ t: 'num', v: 1, card: '0' }]) === null, 'cleanTokens: angka aneh ditolak');
  var c = ct([{ t: 'num', v: 3, card: 1, evil: 'x' }, { t: 'op', v: '+', __proto__: { z: 1 } }]);
  ok(c && Object.keys(c[0]).join() === 't,v,card' && Object.keys(c[1]).join() === 't,v', 'cleanTokens: field asing dibuang');
})();

// --- Batas laju
(function () {
  var t = mk({ seed: 17, observeMs: 20000 }), room = t.room;
  twoHumans(t); room.startBy('a');
  t.c.now += 1001; // startBy sudah dihitung sebagai satu pesan
  var rate = 0;
  for (var i = 0; i < 20; i++) if (room.action('a', 'pick', 9).error === 'rate') rate++;
  ok(rate === 10, 'laju: lebih dari 10 pesan per detik ditolak');
  t.c.now += 1001;
  ok(room.action('a', 'pick', 9).error !== 'rate', 'laju: pulih setelah 1 detik');
})();

// ---------------------------------------------------------------
// 1b. RoomManager tanpa jaringan
// ---------------------------------------------------------------
function newMgr(seed, graceMs) {
  var clock = { now: 0 };
  var m = new Manager({ G: G, rng: mulberry32(seed || 1), clock: function () { return clock.now; }, graceMs: graceMs });
  return { m: m, c: clock };
}
function sink() { return logger(); }

(function () {
  var t = newMgr(1), m = t.m;
  var seen = {}, okFmt = true;
  for (var i = 0; i < 2000; i++) { var c = m.newCode(); if (!/^[A-HJKMNP-Z2-9]{5}$/.test(c)) okFmt = false; seen[c] = 1; }
  ok(okFmt && Object.keys(seen).length > 1990, 'kode: 5 karakter dari alfabet tanpa 0 O 1 I L, acak');
  ok(m.normalize(' abcde ') === 'ABCDE' && m.normalize('ABCD') === null && m.normalize('ABCD0') === null && m.normalize(null) === null && m.normalize({}) === null, 'normalize: rapikan huruf, tolak bentuk salah');
})();

(function () {
  var t = newMgr(2), m = t.m;
  var s1 = sink();
  var r1 = m.create('c1', '1.1.1.1', 'Ana', true, s1);
  ok(r1.ok && r1.pid === 0 && /^[0-9a-f]{32}$/.test(r1.token) && m.roomOf('c1').code === r1.code, 'mgr: create memberi kode dan token');
  ok(s1.last('state').code === r1.code && s1.last('state').listed === true && s1.last('state').players[0].name === 'Ana', 'mgr: lobby memuat kode, status, nama');
  ok(m.list().length === 1 && m.list()[0].host === 'Ana', 'mgr: public tampil di daftar');
  var r2 = m.create('c2', '2.2.2.2', 'Rahasia', false, sink());
  ok(r2.ok && m.list().length === 1, 'mgr: private tidak tampil di daftar');
  ok(m.create('c1', '1.1.1.1', 'Ana', true, s1).error === 'joined', 'mgr: satu koneksi satu room');
  var j = m.join('c3', '3.3.3.3', r1.code.toLowerCase(), 'ana', sink());
  ok(j.ok && j.pid === 1 && m.roomOf('c1').humans[1].name === 'ana 2', 'mgr: join pakai kode huruf kecil, nama kembar diberi nomor');
  ok(m.list().length === 0 && m.roomOf('c1').game.phase === 'idle', 'mgr: penuh, hilang dari daftar, belum mulai');
  ok(m.roomOf('c1').startBy('c1').ok && m.join('c4', '4.4.4.4', r1.code, 'X', sink()).error === 'started', 'mgr: setelah mulai, join ditolak');
  ok(m.join('c6', '6.6.6.6', 'ZZZZZ', 'X', sink()).error === 'notfound' && m.join('c6', '6.6.6.6', 'xx', 'X', sink()).error === 'badcode' && m.join('c6', '6.6.6.6', null, 'X', sink()).error === 'badcode', 'mgr: kode tidak ada / salah bentuk');
  // 5 huruf/angka yang memuat 0 O 1 I L (tidak mungkin ada) dijawab "tidak ketemu", bukan "salah bentuk"
  ok(m.join('c7', '7.7.7.7', '1DH21', 'X', sink()).error === 'notfound' && m.join('c7', '7.7.7.7', ' o0il1 ', 'X', sink()).error === 'notfound', 'mgr: kode 5 karakter dengan 1/0/O/I/L = tidak ketemu');
  ok(m.join('c7', '7.7.7.7', 'AB-12', 'X', sink()).error === 'badcode' && m.join('c7', '7.7.7.7', 'ABCDEF', 'X', sink()).error === 'badcode' && m.join('c7', '7.7.7.7', 12345, 'X', sink()).error === 'badcode', 'mgr: simbol, terlalu panjang, bukan teks = salah bentuk');
})();

(function () {
  // sambung ulang lewat manager
  var t = newMgr(3, 5000), m = t.m;
  var r = m.create('a', 'i1', 'Ana', true, sink());
  var jb = m.join('b', 'i2', r.code, 'Budi', sink());
  m.roomOf('a').startBy('a');
  m.drop('a');
  ok(m.roomOf('a') === null && m.count() === 1, 'mgr: putus, koneksi lepas, room tetap');
  ok(m.resume('a2', 'i1', r.code, 'f'.repeat(32), sink()).error === 'badtoken', 'mgr: token salah ditolak');
  var rs = m.resume('a2', 'i1', r.code.toLowerCase(), r.token, sink());
  ok(rs.ok && rs.pid === 0 && m.roomOf('a2').code === r.code, 'mgr: sambung ulang pakai kode dan token');
  var rs2 = m.resume('a3', 'i1', r.code, r.token, sink());
  ok(rs2.ok && rs2.kicked === 'a2' && m.roomOf('a2') === null && m.roomOf('a3') !== null, 'mgr: ambil alih, koneksi lama dilepas');
  ok(m.resume('a3', 'i1', r.code, r.token, sink()).error === 'joined', 'mgr: koneksi yang sudah di room tidak bisa sambung lagi');
  ok(m.resume('z', 'i9', 'ZZZZZ', r.token, sink()).error === 'notfound' && m.resume('z', 'i9', 'zz', r.token, sink()).error === 'badcode', 'mgr: kode tidak ada / salah bentuk');
  // tebak token dibatasi
  var errs = [];
  for (var i = 0; i < 12; i++) errs.push(m.resume('q' + i, '9.9.9.9', r.code, ('e' + i).repeat(16).slice(0, 32), sink()).error);
  ok(errs.slice(0, rooms.FAIL_MAX).every(function (e) { return e === 'badtoken'; }) && errs[rooms.FAIL_MAX] === 'rate', 'mgr: tebakan token dibatasi per IP');
  m.leave('b');
  ok(m.roomOf('b') === null && m.roomOf('a3').game.players[1].leaving === true, 'mgr: leave = keluar sekarang');
})();

(function () {
  var t = newMgr(4), m = t.m, errs = [];
  for (var i = 0; i < 12; i++) errs.push(m.join('x' + i, '9.9.9.9', 'ZZZZ' + (i % 8 + 2), 'X', sink()).error);
  ok(errs.slice(0, rooms.FAIL_MAX).every(function (e) { return e === 'notfound'; }) && errs[rooms.FAIL_MAX] === 'rate', 'mgr: setelah 10 tebakan kode gagal, IP diblokir');
  ok(m.join('y', '8.8.8.8', 'ZZZZZ', 'X', sink()).error === 'notfound', 'mgr: IP lain tidak ikut diblokir');
  var o = m.create('o', '7.7.7.7', 'Owner', true, sink());
  ok(m.join('z', '9.9.9.9', o.code, 'X', sink()).error === 'rate', 'mgr: IP terblokir tidak bisa masuk walau kodenya benar');
  t.c.now += 61000;
  ok(m.join('z', '9.9.9.9', o.code, 'X', sink()).ok, 'mgr: blokir lepas setelah 60 detik');

  var t2 = newMgr(5), m2 = t2.m, res = [];
  for (var j = 0; j < 12; j++) res.push(m2.create('k' + j, '5.5.5.5', 'N', false, sink()).error || 'ok');
  ok(res.slice(0, rooms.CREATE_MAX).every(function (r) { return r === 'ok'; }) && res[rooms.CREATE_MAX] === 'rate', 'mgr: buat room dibatasi 10 per menit per IP');
  var t3 = newMgr(6), m3 = t3.m;
  for (var k = 0; k < rooms.MAX_ROOMS; k++) m3.create('q' + k, 'ip' + k, 'N', false, sink());
  ok(m3.count() === rooms.MAX_ROOMS && m3.create('qx', 'ipx', 'N', false, sink()).error === 'busy', 'mgr: jumlah room dibatasi ' + rooms.MAX_ROOMS);
})();

(function () {
  var t = newMgr(7), m = t.m;
  var r = m.create('a', 'ip', 'Ana', true, sink());
  m.leave('a'); m.tick();
  ok(m.count() === 0 && m.join('b', 'ip2', r.code, 'Budi', sink()).error === 'notfound', 'mgr: lobby kosong langsung dihapus');
  // putus di lobby: room hidup selama jendela
  var t2 = newMgr(8, 5000), m2 = t2.m;
  var r2 = m2.create('a', 'ip', 'Ana', true, sink());
  m2.drop('a'); m2.tick();
  ok(m2.count() === 1, 'mgr: lobby yang pembuatnya putus masih hidup selama jendela');
  t2.c.now += 6000; m2.tick();
  ok(m2.count() === 0, 'mgr: jendela habis, room dihapus');

  // game selesai: kode hidup 60 detik, bisa main lagi
  var t3 = newMgr(9), m3 = t3.m;
  var r3 = m3.create('a', 'i1', 'Ana', true, sink());
  m3.join('b', 'i2', r3.code, 'Budi', sink());
  var room = m3.rooms[r3.code], guard = 0;
  room.startBy('a');
  while (room.game.phase !== 'end' && guard++ < 100000) { t3.c.now += 500; m3.tick(); }
  ok(room.game.phase === 'end' && room.finished && room.isEmpty() && m3.count() === 1 && m3.roomOf('a') === null, 'mgr: game selesai, kursi kosong, kode masih hidup');
  ok(m3.list().length === 0, 'mgr: room kosong tidak tampil di daftar');
  ok(m3.join('a', 'i1', r3.code, 'Ana', sink()).pid === 0 && m3.join('b', 'i2', r3.code, 'Budi', sink()).pid === 1, 'mgr: Main lagi masuk ke kode yang sama');
  ok(room.startBy('a').ok && room.game.round === 1, 'mgr: host memulai game baru');
  while (room.game.phase !== 'end' && guard++ < 200000) { t3.c.now += 500; m3.tick(); }
  t3.c.now += 30000; m3.tick();
  ok(m3.count() === 1, 'mgr: 30 detik setelah selesai, room masih ada');
  t3.c.now += 31000; m3.tick();
  ok(m3.count() === 0, 'mgr: lewat 60 detik, room dihapus');
})();

// Tombol Mustahil lewat room: pilihan tersembunyi dari lawan, dan bisa diumumkan saat dituding.
(function () {
  var t = mk({ seed: 9, observeMs: 20000 }), room = t.room;
  var p = twoHumans(t);
  room.startBy('a');
  var g = room.game;
  g.cards = [{ rank: '2', suit: 'S' }, { rank: '2', suit: 'H' }, { rank: '2', suit: 'D' }, { rank: '2', suit: 'C' }];
  g.solution = null;
  ok(room.action('a', 'toggle', 'impossible').ok === true && g.players[0].claim === 'impossible', 'mustahil: room menerima toggle impossible');
  ok(room.action('a', 'toggle', 'maybe').error === 'bad', 'mustahil: nilai asing ditolak');
  var sb = p.b.last('state'), sa = p.a.last('state');
  ok(sb.players[0].on === true && !('claim' in sb.players[0]) && sb.json === undefined, 'mustahil: lawan hanya melihat lampu menyala');
  ok(p.b.log.every(function (x) { return x.json.indexOf('impossible') < 0; }), 'mustahil: kata impossible tidak pernah sampai ke lawan');
  ok(sa.players[0].claim === 'impossible', 'mustahil: pemilik melihat pilihannya sendiri');
  ok(room.action('b', 'impossible').error === 'phase', 'mustahil: umumkan di luar fase membuktikan ditolak');
  // 2 pemain: satu menyala, ronde terkunci, b menuding a
  ok(g.phase === 'pick' && g.accuser === 1, 'mustahil: 1 menyala 1 mati, ronde terkunci');
  room.action('b', 'pick', 0);
  ok(room.action('b', 'impossible').error === 'phase', 'mustahil: bukan yang dituding ditolak');
  ok(room.action('a', 'impossible').ok === true && g.result.reason === 'impossible' && g.players[1].penalty === 4, 'mustahil: diumumkan benar, penuding +4');
  ok(p.b.last('state').result.claims.some(function (c) { return c.pid === 0 && c.claim === 'impossible'; }), 'mustahil: setelah ronde, pilihan asli terlihat lawan');
})();

// Blitz lewat room: pengaturan, 8 kursi, rumus lawan tidak bocor, skor, pemain keluar.
(function () {
  var t = mk({ seed: 21 }), room = t.room;
  var p = twoHumans(t);
  var st0 = p.a.last('state').settings;
  ok(st0.mode === 'classic' && st0.rounds === 10, 'blitz room: bawaan Classic, panjang Blitz 10 ronde');
  ok(room.setSettings('a', { seats: 5 }).error === 'bad', 'blitz room: Classic paling banyak 4 kursi');
  ok(room.setSettings('a', { mode: 'blitz' }).ok && room.settings.mode === 'blitz' && room.settings.seconds === 45 && room.game === room.blitz, 'blitz room: ganti ke Blitz, waktu jadi 45 detik');
  ok(room.setSettings('a', { mode: 'turbo' }).error === 'bad' && room.setSettings('a', { rounds: 31 }).error === 'bad' && room.setSettings('a', { rounds: 4 }).error === 'bad' && room.setSettings('a', { seats: 9 }).error === 'bad' && room.setSettings('a', { bots: 8 }).error === 'bad', 'blitz room: mode, ronde, kursi, bot salah ditolak');
  ok(room.setSettings('a', { seats: 8, bots: 6, rounds: 15, seconds: 37 }).ok && room.settings.seats === 8 && room.settings.bots === 6 && room.settings.rounds === 15 && room.settings.seconds === 37, 'blitz room: 8 kursi, 6 bot, 15 ronde, 37 detik');
  t.c.now += 1100; // batas laju: 10 pesan per detik
  ok(room.setSettings('a', { rounds: 27 }).ok && room.settings.rounds === 27 && room.setSettings('a', { rounds: 15 }).ok, 'blitz room: panjang sendiri 27 ronde diterima');
  ok(room.settings.leaveMode === 'continue' && p.b.last('state').settings.mode === 'blitz' && p.b.last('state').bots === 6, 'blitz room: tamu melihat pengaturan Blitz');
  ok(room.info().mode === 'blitz', 'blitz room: daftar room menyebut mode');
  // kembali ke Classic: kursi dibatasi 4, bot ikut turun, waktu 90
  ok(room.setSettings('a', { mode: 'classic' }).ok && room.settings.seats === 4 && room.settings.bots === 2 && room.settings.seconds === 90 && room.game === room.classic, 'blitz room: kembali ke Classic, kursi jadi 4, bot turun ke 2 supaya 2 manusia muat, waktu 90');
  t.c.now += 1100; // batas laju: 10 pesan per detik
  room.setSettings('a', { mode: 'blitz' }); room.setSettings('a', { seats: 8, bots: 6, rounds: 10 });
  ok(room.startBy('a').ok && room.game.phase === 'play' && room.game.players.length === 8 && room.game.roundMs === 45000, 'blitz room: mulai, 8 kursi, 45 detik');
  var sa = p.a.last('state');
  ok(sa.mode === 'blitz' && sa.chars.length === 8 && new Set(sa.chars).size === 8, 'blitz room: snapshot Blitz dengan 8 tokoh berbeda');
  ok(JSON.stringify(sa).indexOf('"solution"') < 0 && JSON.stringify(sa).indexOf('"plan"') < 0, 'blitz room: tanpa solusi dan rencana bot');
  ok(room.action('a', 'toggle', true).error === 'phase' && room.action('a', 'pick', 1).error === 'phase' && room.action('a', 'impossible').error === 'phase', 'blitz room: aksi Classic ditolak');
  // salah dulu, lalu benar
  var g = room.game;
  g.players.forEach(function (q) { q.plan = null; });
  var vals = g.cards.map(function (c) { return G.Cards.values(c)[0]; });
  var sum = [{ t: 'num', v: vals[0], card: 0 }, { t: 'op', v: '+' }, { t: 'num', v: vals[1], card: 1 }, { t: 'op', v: '+' }, { t: 'num', v: vals[2], card: 2 }, { t: 'op', v: '+' }, { t: 'num', v: vals[3], card: 3 }];
  var wr = room.action('b', 'submit', sum);
  if (!wr.is24) ok(wr.ok && wr.is24 === false && wr.wait === 1500, 'blitz room: bukan 24, server minta tunggu');
  t.c.now += 2000;
  var before = g.deadline - t.c.now;
  var r = room.action('a', 'submit', solveTokens(g));
  ok(r.ok && r.is24 && r.points > 0, 'blitz room: benar, dapat skor ' + r.points);
  ok(g.deadline - t.c.now === Math.max(10000, Math.round(before * 8 / 9)), 'blitz room: 8 pemain, waktu dipotong sepersembilan');
  var ev = p.b.events('solve').map(function (e) { return e.data; }).filter(function (e) { return e.data.pid === 0; });
  ok(ev.length === 1 && ev[0].data.pid === 0 && JSON.stringify(ev[0].data).indexOf('"t"') < 0 && JSON.stringify(ev[0].data).indexOf('expr') < 0, 'blitz room: lawan hanya tahu siapa benar, bukan rumusnya');
  ok(p.b.events('cut').length === 1, 'blitz room: lawan diberi tahu waktunya dipotong');
  var sb = p.b.last('state');
  ok(sb.players[0].solved === true && sb.players[0].score === r.points && !('wait' in sb.players[0]) && sb.first === 0, 'blitz room: lawan melihat centang dan skor, tidak melihat jeda orang lain');
  // b keluar: dia keluar dari hitungan, ronde selesai karena semua yang tersisa (a dan bot) sudah benar
  g.players.forEach(function (q) { if (!q.human) q.solved = true; });
  room.leave('b');
  ok(g.players[1].out === true && g.phase === 'result', 'blitz room: pemain keluar, yang tersisa sudah benar, ronde selesai');
  t.c.now += 6000; room.tick();
  ok(g.phase === 'play' && g.round === 2, 'blitz room: ronde 2 jalan tanpa dia');
  // a keluar juga: room kosong dan berhenti
  room.leave('a');
  ok(room.humans.length === 0 && g.phase === 'idle', 'blitz room: semua manusia pergi, room berhenti');
})();

// Blitz sampai selesai dengan bot saja yang menjawab
(function () {
  var t = mk({ seed: 22, roundMs: 20000 }), room = t.room;
  var p = twoHumans(t);
  room.setSettings('a', { mode: 'blitz' }); room.setSettings('a', { seats: 4, bots: 2, rounds: 10 });
  room.startBy('a');
  ok(room.game.roundMs === 20000, 'blitz room: waktu tes 20 detik');
  var guard = 0;
  while (room.game.phase !== 'end' && guard++ < 100000) advance(t, 500);
  var end = p.a.events('end');
  ok(room.blitz.round === 10 && end.length === 1, 'blitz room: 10 ronde selesai');
  var fin = p.a.log.filter(function (x) { return x.ev === 'state' && x.data.phase === 'end'; }).pop();
  ok(fin && fin.data.standings.length === 4 && fin.data.standings[0].rank === 1, 'blitz room: layar akhir dengan peringkat');
  ok(room.humans.length === 0 && room.finished, 'blitz room: kursi dikosongkan setelah selesai');
})();

// Sambung ulang: kursi ditahan 90 detik
(function () {
  ok(roomMod.GRACE_MS === 90000, 'reconnect: jendela 90 detik');
  var t = mk({ seed: 3 }), room = t.room;
  var p = twoHumans(t);
  room.drop('b'); advance(t, 89000);
  ok(room.humans.length === 2, 'reconnect: kursi masih ada di detik 89');
  ok(room.resume('b2', p.rb.token, logger()).ok, 'reconnect: masuk lagi dengan token');
})();

// Kick dan blokir
var CA = 'a'.repeat(32), CB = 'b'.repeat(32), CC = 'c'.repeat(32);
(function () {
  var t = mk({ seed: 4 }), room = t.room, a = logger(), b = logger(), c = logger();
  room.join('a', 'Ana', a, { cid: CA, ip: '1.1.1.1' });
  room.setSettings('a', { seats: 3 });
  room.join('b', 'Budi', b, { cid: CB, ip: '2.2.2.2' });
  room.join('c', 'Cici', c, { cid: CC, ip: '2.2.2.2' });
  ok(room.kick('b', 0).error === 'notHost' && room.kick('a', 0).error === 'self' && room.kick('a', 9).error === 'bad' && room.kick('a', 'x').error === 'bad', 'kick: hanya tuan rumah, bukan diri sendiri, pid sah');
  var r = room.kick('a', 1);
  ok(r.ok && r.connId === 'b' && room.humans.length === 2 && !room.members.b, 'kick lobby: Budi keluar, kursi dihapus');
  ok(b.events('kicked').length === 1, 'kick lobby: yang dikeluarkan diberi tahu');
  ok(a.events('kick').length === 1 && a.events('kick')[0].data.data.name === 'Budi', 'kick lobby: yang lain dapat kabar');
  ok(room.join('b2', 'Orang lain', logger(), { cid: CB, ip: '9.9.9.9' }).error === 'blocked', 'blokir: ID browser yang sama ditolak walau nama dan IP beda');
  ok(room.join('b3', 'budi', logger(), { cid: '', ip: '2.2.2.2' }).error === 'blocked', 'blokir: IP sama dan nama sama (huruf kecil) ditolak');
  ok(room.join('b4', 'Dodi', logger(), { cid: 'd'.repeat(32), ip: '2.2.2.2' }).ok, 'blokir: IP sama tapi nama lain boleh (satu Wi-Fi)');
  ok(room.join('b5', 'Budi', logger(), { cid: 'ZZ', ip: '3.3.3.3' }).ok === false, 'blokir: room penuh / ID salah bentuk diabaikan');
  var t2 = mk({ seed: 4 });
  ok(t2.room.join('x', 'Budi', logger(), { cid: CB, ip: '2.2.2.2' }).ok, 'blokir: hanya berlaku di room itu');
  ok(JSON.stringify(room.info()).indexOf('2.2.2.2') < 0 && JSON.stringify(room.lobbyState(room.humans[0])).indexOf(CA) < 0, 'blokir: IP dan ID browser tidak pernah dikirim');
})();
(function () {
  var t = mk({ seed: 6, observeMs: 20000 }), room = t.room;
  var p = twoHumans(t);
  room.setSettings('a', { seats: 3 });
  room.join('c', 'Cici', logger(), { cid: CC, ip: '4.4.4.4' });
  room.startBy('a');
  ok(room.kick('a', 2).ok && room.game.players[2].out === false && room.game.players[2].leaving === true, 'kick saat main (Classic): keluar di batas ronde, seperti pemain pergi');
  ok(room.resume('c2', 'x'.repeat(32), logger()).error === 'badtoken', 'kick saat main: token lama tidak bisa dipakai');
  ok(room.join('c3', 'Cici', logger(), { cid: CC }).error === 'blocked', 'kick saat main: tidak bisa gabung lagi');
})();

// Gabung saat main: ambil kursi bot di batas ronde
(function () {
  var t = mk({ seed: 8, observeMs: 20000 }), room = t.room, a = logger();
  room.join('a', 'Ana', a);
  room.setSettings('a', { seats: 3, bots: 2, listed: true });
  ok(room.lobbyState(room.humans[0]).settings.lateJoin === false, 'gabung saat main: bawaannya mati');
  room.startBy('a');
  ok(room.join('n', 'Nia', logger()).error === 'started', 'gabung saat main: mati = ditolak');
  ok(room.info().playing === true && room.info().late === false && room.info().round === 1, 'daftar: room yang main ditandai, tanpa tombol gabung');
  room.game.stop(); room.reset();

  var t2 = mk({ seed: 8, observeMs: 20000 }), r2 = t2.room, a2 = logger(), n = logger(), o = logger(), q = logger();
  r2.join('a', 'Ana', a2);
  r2.setSettings('a', { seats: 3, bots: 2, lateJoin: true, listed: true });
  r2.startBy('a');
  ok(r2.info().late === true, 'daftar: gabung saat main menyala kalau ada kursi bot');
  var rn = r2.join('n', 'Nia', n);
  ok(rn.ok && rn.late && rn.pid === 1 && r2.game.players[1].human === false, 'gabung saat main: Nia memesan kursi bot 1');
  var st = n.last('state');
  ok(st && st.lateWait === true && st.you === 1 && !('claim' in st.players[1]), 'gabung saat main: Nia menonton dulu, pilihan lampu bot tidak terlihat');
  ok(r2.action('n', 'toggle', true).ok === false, 'gabung saat main: belum bisa main di ronde ini');
  ok(r2.join('o', 'Oki', o).ok && r2.join('q', 'Qia', q).error === 'full', 'gabung saat main: kursi bot habis = penuh');
  ok(r2.info().late === false, 'daftar: tombol gabung mati saat kursi bot habis');
  r2.leave('o');
  ok(r2.humans.length === 2 && r2.game.freeBotSeat() === 2 && r2.info().late === true, 'gabung saat main: yang batal melepas kursi lagi');
  var r0 = r2.game.round;
  runUntil(t2, function () { return r2.game.round > r0 || r2.game.phase === 'end'; });
  ok(r2.game.players[1].human === true && r2.game.players[1].name === 'Nia' && !r2.humans[1].pending && n.events('joined').length === 1, 'gabung saat main: Nia duduk di ronde berikutnya');
  ok(!n.last('state').lateWait && n.last('state').you === 1, 'gabung saat main: layar Nia sekarang pemain biasa');
  ok(r2.action('n', 'emote', 0).ok, 'gabung saat main: Nia bisa beraksi');
})();
// Datang lagi ke kursi sendiri (lewat kode, tanpa token), bukan ke kursi bot
(function () {
  // Blitz: Tes keluar, lalu masuk lagi lewat kode. Harus kembali ke kursinya dengan skornya, bukan ke Bot.
  var t = mk({ seed: 9, roundMs: 30000 }), room = t.room, a = logger(), b = logger(), c = logger(), d = logger();
  room.join('a', 'Ana', a, { cid: CA, ip: '1.1.1.1' });
  room.setSettings('a', { mode: 'blitz' });
  room.setSettings('a', { seats: 5, bots: 2, lateJoin: true });
  room.join('b', 'Tes', b, { cid: CB, ip: '2.2.2.2' });
  room.join('c', 'Cici', c, { cid: CC, ip: '3.3.3.3' });
  room.startBy('a');
  room.blitz.players[1].score = 50;
  room.leave('b');
  ok(room.blitz.players[1].out === true, 'kembali (Blitz): Tes keluar, kursinya keluar dari hitungan');
  var r = room.join('b2', 'Tes', logger(), { cid: CB, ip: '2.2.2.2' });
  ok(r.ok && r.pid === 1 && r.back && r.late, 'kembali (Blitz): masuk lewat kode ke kursi 1 sendiri, bukan kursi bot');
  ok(room.blitz.freeBotSeat() === 3, 'kembali (Blitz): kursi bot tetap bebas untuk orang baru');
  var r0 = room.blitz.round;
  runUntil(t, function () { return room.blitz.round > r0 || room.blitz.phase === 'end'; });
  ok(room.blitz.players[1].out === false && room.blitz.players[1].human && room.blitz.players[1].score === 50, 'kembali (Blitz): main lagi di ronde berikutnya dengan skornya');
  ok(room.humans.filter(function (h) { return h.name.indexOf('Tes') === 0; }).length === 1, 'kembali (Blitz): tidak ada nama kembar "Tes 2"');
  var rn = room.join('d', 'Dodi', d, { cid: 'd'.repeat(32), ip: '4.4.4.4' });
  ok(rn.ok && rn.pid === 3 && !rn.back, 'orang baru tetap mengambil kursi bot');
  // IP sama, nama sama, browser lain (misalnya HP yang sama pakai tab penyamaran)
  room.leave('c');
  var rc = room.join('c2', 'cici', logger(), { cid: '', ip: '3.3.3.3' });
  ok(rc.ok && rc.pid === 2 && rc.back, 'kembali: IP dan nama sama juga dikenali');
})();
(function () {
  // Classic: keluar lalu kembali di ronde yang sama = tetap di kursinya, tanpa menunggu.
  var t = mk({ seed: 10, observeMs: 20000 }), room = t.room;
  room.join('a', 'Ana', logger(), { cid: CA, ip: '1.1.1.1' });
  room.setSettings('a', { seats: 4, bots: 2, leaveMode: 'bot', lateJoin: true });
  room.join('b', 'Tes', logger(), { cid: CB, ip: '2.2.2.2' });
  room.startBy('a');
  room.leave('b');
  var r = room.join('b2', 'Tes', logger(), { cid: CB });
  ok(r.ok && r.pid === 1 && !r.late && room.game.players[1].leaving === false && room.game.players[1].human, 'kembali (Classic): ronde yang sama, langsung main di kursinya');
  // Keluar lagi, lalu kursinya dipegang bot pengganti di batas ronde. Kembali = ambil lagi kursi itu.
  room.leave('b2');
  var r0 = room.game.round;
  runUntil(t, function () { return room.game.round > r0 || room.game.phase === 'end'; });
  ok(room.game.players[1].human === false, 'kembali (Classic): kursi Tes dipegang bot pengganti');
  var pen = room.game.players[1].penalty;
  var r2 = room.join('b3', 'Tes', logger(), { cid: CB });
  ok(r2.ok && r2.pid === 1 && r2.late, 'kembali (Classic): memesan kursinya lagi dari bot pengganti');
  var r1 = room.game.round;
  runUntil(t, function () { return room.game.round > r1 || room.game.phase === 'end'; });
  ok(room.game.phase === 'end' || (room.game.players[1].human && room.game.players[1].penalty >= pen), 'kembali (Classic): duduk lagi di ronde berikutnya, kartunya ikut');
})();
(function () {
  var t = mk({ seed: 11, observeMs: 20000 }), room = t.room;
  room.join('a', 'Ana', logger(), { cid: CA });
  room.setSettings('a', { seats: 3, bots: 1 });
  room.join('b', 'Tes', logger(), { cid: CB });
  room.startBy('a');
  room.leave('b');
  ok(room.join('b2', 'Tes', logger(), { cid: CB }).ok, 'kembali: boleh walau "gabung saat main" mati');
  ok(room.join('x', 'Asing', logger(), { cid: 'e'.repeat(32) }).error === 'started', 'orang baru tetap ditolak kalau "gabung saat main" mati');
})();
(function () {
  var mg = new Manager({ G: G, clock: function () { return 0; } });
  var ra = mg.create('a', '1.1.1.1', 'Ana', true, logger(), CA);
  var room = mg.rooms[ra.code];
  room.setSettings('a', { bots: 1 });
  room.startBy('a');
  var l = mg.list();
  ok(l.length === 1 && l[0].playing === true, 'daftar: room yang sedang main tetap tampil');
  var rb = mg.create('b', '2.2.2.2', 'Budi', true, logger(), CB);
  ok(mg.list()[0].code === rb.code && mg.list()[1].code === ra.code, 'daftar: room yang menunggu di atas, yang main di bawah');
})();

// ---------------------------------------------------------------
// 2. Lewat Socket.IO sungguhan (127.0.0.1, port acak)
// ---------------------------------------------------------------
function connect(url) {
  return new Promise(function (res) {
    var s = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    s.states = []; s.events = []; s.fails = [];
    s.on('state', function (st) { s.states.push(st); });
    s.on('event', function (e) { s.events.push(e); });
    s.on('fail', function (e) { s.fails.push(e); });
    s.on('connect', function () { res(s); });
  });
}
function call(s, ev, data) { return new Promise(function (res) { s.emit(ev, data, res); }); }
function waitFor(fn, ms) {
  return new Promise(function (res, rej) {
    var t0 = Date.now();
    (function loop() { if (fn()) return res(); if (Date.now() - t0 > (ms || 3000)) return rej(new Error('timeout: ' + fn)); setTimeout(loop, 20); })();
  });
}
function last(s) { return s.states[s.states.length - 1]; }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function socketTest() {
  var srv = createServer({ rng: mulberry32(3) });
  await new Promise(function (r) { srv.listen(0, '127.0.0.1', r); });
  var addr = srv.httpServer.address();
  ok(addr.address === '127.0.0.1', 'socket: server terikat ke 127.0.0.1');
  var url = 'http://127.0.0.1:' + addr.port;
  var open = [];
  async function conn() { var s = await connect(url); open.push(s); return s; }
  function get(p) {
    return new Promise(function (res) {
      require('http').get(url + p, function (r) {
        var chunks = []; r.on('data', function (d) { chunks.push(d); });
        r.on('end', function () { res({ code: r.statusCode, type: r.headers['content-type'], headers: r.headers, body: Buffer.concat(chunks).toString() }); });
      });
    });
  }
  try {
    // --- file statis: hanya daftar putih
    var home = await get('/');
    ok(home.code === 200 && /text\/html/.test(home.type) && home.body.indexOf('Mathfia') >= 0 && home.headers['referrer-policy'] === 'no-referrer', 'static: / = index.html, tanpa referrer');
    ok((await get('/js/net.js')).code === 200 && /javascript/.test((await get('/js/ui.js')).type) && (await get('/style.css')).code === 200, 'static: file js dan css ada');
    ok((await get('/dev')).code === 404, 'static: /dev tidak disajikan secara bawaan');
  var icons = [['/favicon.svg', /image\/svg\+xml/], ['/favicon-32.png', /image\/png/], ['/apple-touch-icon.png', /image\/png/]];
  for (var ii = 0; ii < icons.length; ii++) {
    var ir = await get(icons[ii][0]);
    ok(ir.code === 200 && icons[ii][1].test(ir.type) && ir.headers['x-content-type-options'] === 'nosniff', 'static: ikon ' + icons[ii][0] + ' ada dengan tipe yang benar');
  }
  ok((await get('/favicon.ico')).code === 404 && (await get('/promo/brand/logo.svg')).code === 404, 'static: hanya ikon yang terdaftar, folder promo tidak disajikan');
    // header keamanan
    var hh = home.headers, csp = hh['content-security-policy'] || '';
    var inl = /<script>([\s\S]*?)<\/script>/.exec(home.body);
    var expectHash = inl ? "'sha256-" + require('crypto').createHash('sha256').update(inl[1], 'utf8').digest('base64') + "'" : '';
    ok(csp.indexOf("default-src 'self'") === 0 && csp.indexOf("object-src 'none'") >= 0 && csp.indexOf("frame-ancestors 'none'") >= 0 && csp.indexOf("base-uri 'self'") >= 0, 'header: CSP dasar terpasang');
    ok(expectHash && csp.indexOf(expectHash) >= 0 && !/script-src[^;]*unsafe-inline/.test(csp) && !/unsafe-eval/.test(csp), 'header: skrip di halaman dicek lewat hash, tanpa unsafe-inline/eval untuk skrip');
    ok(csp.indexOf('ws://127.0.0.1:') >= 0 && !/connect-src[^;]*\*/.test(csp), 'header: koneksi hanya ke alamat sendiri');
    ok(hh['x-frame-options'] === 'DENY' && hh['x-content-type-options'] === 'nosniff' && hh['referrer-policy'] === 'no-referrer' && /camera=\(\)/.test(hh['permissions-policy'] || '') && hh['cross-origin-opener-policy'] === 'same-origin', 'header: frame, nosniff, referrer, permissions, COOP');
    ok(!hh['strict-transport-security'], 'header: tanpa HSTS lewat HTTP biasa');
    ok((await get('/js/ui.js')).headers['x-frame-options'] === 'DENY' && !(await get('/js/ui.js')).headers['content-security-policy'], 'header: file js punya header dasar, CSP hanya di halaman');
    ok((await get('/nope')).headers['x-content-type-options'] === 'nosniff' && (await get('/api/rooms')).headers['x-frame-options'] === 'DENY', 'header: 404 dan API juga membawa header dasar');
    var hz = await get('/healthz');
    ok(hz.code === 200 && hz.body === 'ok' && hz.headers['cache-control'] === 'no-store', 'healthz: 200 "ok"');
    ok((await get('/r/ABCDE')).headers['content-security-policy'] === csp, 'header: halaman undangan /r/KODE memakai CSP yang sama');
    var blocked = ['/server/room.js', '/server/package.json', '/README.md', '/ONLINE_PLAN.md', '/.git/config', '/../package.json',
      '/js/../server/index.js', '/%2e%2e/README.md', '/js/', '/js/nope.js', '/constructor', '/__proto__'];
    for (var bi = 0; bi < blocked.length; bi++) ok((await get(blocked[bi])).code === 404, 'static: ' + blocked[bi] + ' ditolak');
    ok((await get('/r/ABCDE')).code === 200 && (await get('/r/abcde')).code === 200 && (await get('/r/ABCD')).code === 404 && (await get('/r/ABCDEF')).code === 404 &&
      (await get('/r/ABCDE/../server/room.js')).code === 404, 'http: /r/KODE = index.html, bentuk salah 404');
    var emptyList = await get('/api/rooms');
    ok(emptyList.code === 200 && /json/.test(emptyList.type) && JSON.parse(emptyList.body).rooms.length === 0, 'http: /api/rooms kosong di awal');

    // --- buat room, gabung, atur, mulai
    var a = await conn(), b = await conn();
    var ca = await call(a, 'create', { nickname: 'Ana', listed: true });
    ok(ca.ok && ca.pid === 0 && /^[A-HJKMNP-Z2-9]{5}$/.test(ca.code) && /^[0-9a-f]{32}$/.test(ca.token), 'socket: Ana buat room, kode ' + ca.code);
    await waitFor(function () { return last(a) && last(a).phase === 'lobby'; });
    ok(last(a).code === ca.code && last(a).listed === true && last(a).need === 2 && last(a).canStart === false, 'socket: lobby memuat kode, public, belum bisa mulai');
    var listed = JSON.parse((await get('/api/rooms')).body).rooms;
    ok(listed.length === 1 && listed[0].code === ca.code && Object.keys(listed[0]).sort().join() === 'code,count,host,hostChar,mode,name,need,seconds,speed' && listed[0].name === '' && listed[0].mode === 'classic' && listed[0].speed === 'normal' && listed[0].seconds === 90 &&
      Number.isInteger(listed[0].hostChar) && listed[0].hostChar >= 0, 'http: room public tampil, field terbatas (termasuk tokoh tuan rumah)');
    ok((await call(a, 'create', { nickname: 'Ana' })).error === 'joined', 'socket: sudah di room, buat lagi ditolak');
    var bad = await call(b, 'join', { code: 'abc', nickname: 'Budi' });
    ok(bad.error === 'badcode' && (await call(b, 'join', { code: 'ZZZZZ', nickname: 'Budi' })).error === 'notfound' && (await call(b, 'join', { nickname: 'Budi' })).error === 'badcode', 'socket: kode salah / tidak ada');
    var jb = await call(b, 'join', { code: ca.code.toLowerCase(), nickname: 'Budi' });
    ok(jb.ok && jb.pid === 1 && jb.token !== ca.token, 'socket: Budi join pakai kode huruf kecil');
    await waitFor(function () { return last(b) && last(b).phase === 'lobby' && last(a).players.length === 2; });
    ok((await call(b, 'start')).error === 'notHost' && (await call(b, 'settings', { decks: 2 })).error === 'notHost', 'socket: Budi bukan tuan rumah');
    ok((await call(a, 'settings', { speed: 'fast', decks: 'x' })).error === 'bad', 'socket: pengaturan salah ditolak');
    ok((await call(a, 'settings', { speed: 'fast' })).ok, 'socket: Ana ubah kecepatan');
    await waitFor(function () { return last(b).settings.speed === 'fast'; });
    ok((await call(a, 'char', 5)).ok && (await call(b, 'char', 5)).error === 'taken', 'socket: pilih tokoh, tokoh yang dipakai ditolak');
    await waitFor(function () { return last(b).players[0].char === 5; });
    ok(JSON.parse((await get('/api/rooms')).body).rooms.length === 0, 'http: room penuh hilang dari daftar');
    ok((await call(a, 'start')).ok, 'socket: Ana mulai');
    await waitFor(function () { return last(a).phase === 'observe' && last(b).phase === 'observe'; });
    ok(last(a).you === 0 && last(b).you === 1 && last(a).cards.length === 4 && last(a).players.every(function (p) { return p.connected === true; }), 'socket: tiap pemain dapat snapshot sendiri');
    var c = await conn();
    ok((await call(c, 'join', { code: ca.code, nickname: 'Cici' })).error === 'started', 'socket: pemain ketiga ditolak');

    // --- main satu ronde
    ok((await call(a, 'toggle', true)).ok === true, 'socket: Ana ON');
    await waitFor(function () { return last(b).phase === 'pick'; });
    ok(last(b).accuser === 1 && last(b).candidates.join() === '0', 'socket: Budi jadi penuding');
    ok((await call(a, 'pick', 0)).ok === false && (await call(b, 'pick', 0)).ok === true, 'socket: hanya Budi yang bisa menuding');
    await waitFor(function () { return last(a).phase === 'prove'; });
    ok((await call(b, 'submit', [{ t: 'num', v: 1, card: 0 }])).error === 'phase' && (await call(a, 'submit', 'DROP TABLE')).error === 'syntax', 'socket: kirim rumus salah ditolak');

    // --- emote lewat jaringan
    ok((await call(b, 'emote', 3)).ok && (await call(b, 'emote', 1)).error === 'cooldown', 'socket: emote terkirim, jeda 3 detik');
    await waitFor(function () { return a.events.some(function (e) { return e.type === 'emote'; }); });
    var em = a.events.filter(function (e) { return e.type === 'emote'; })[0];
    ok(em.data.pid === 1 && em.data.id === 3, 'socket: Ana menerima emote dari Budi');

    // --- Budi putus lalu sambung ulang dengan token
    b.disconnect();
    var room = srv.mgr.rooms[ca.code];
    await waitFor(function () { return room.game.players[1].connected === false; });
    ok(room.game.phase === 'prove', 'reconnect: Budi putus, game tetap jalan');
    await waitFor(function () { return last(a).players[1].connected === false; });
    ok(last(a).players[1].connected === false, 'reconnect: Ana melihat Budi putus');
    var b2 = await conn();
    ok((await call(b2, 'resume', { code: ca.code, token: 'a'.repeat(32) })).error === 'badtoken', 'reconnect: token salah ditolak');
    ok((await call(b2, 'resume', { code: 'ZZZZZ', token: jb.token })).error === 'notfound', 'reconnect: kode salah ditolak');
    var rsm = await call(b2, 'resume', { code: ca.code.toLowerCase(), token: jb.token });
    ok(rsm.ok && rsm.pid === 1 && rsm.token === undefined && rsm.kicked === undefined, 'reconnect: Budi sambung lagi, balasan tanpa token baru');
    await waitFor(function () { return last(b2) && last(b2).you === 1 && last(b2).phase === 'prove'; });
    await waitFor(function () { return last(a).players[1].connected === true; });
    ok(last(a).players[1].connected === true && last(b2).cards.length === 4, 'reconnect: Budi dapat snapshot, Ana melihat dia tersambung');
    ok((await call(b2, 'toggle', true)).error !== 'notjoined', 'reconnect: koneksi baru dikenali server');

    // ambil alih oleh koneksi lain
    var b3 = await conn();
    ok((await call(b3, 'resume', { code: ca.code, token: jb.token })).ok, 'ambil alih: koneksi ketiga memakai token yang sama');
    await waitFor(function () { return b2.disconnected; });
    ok(b2.disconnected === true && b2.fails.some(function (f) { return f.error === 'replaced'; }), 'ambil alih: koneksi lama diberi tahu dan diputus');
    ok(room.members[b2.id] === undefined && room.members[b3.id] === room.humans[1] && srv.mgr.roomOf(b3.id) === room, 'ambil alih: kursi Budi sekarang di koneksi baru');

    // hasil ronde dan kebocoran
    var cards = last(a).cards;
    var vals = cards.map(function (cd, i) { return { t: 'num', v: G.Cards.values(cd)[0], card: i }; });
    var toks = [vals[0], { t: 'op', v: '+' }, vals[1], { t: 'op', v: '+' }, vals[2], { t: 'op', v: '+' }, vals[3]];
    var sr = await call(a, 'submit', toks);
    ok(sr.ok === true && typeof sr.is24 === 'boolean', 'socket: rumus sah diterima server');
    await waitFor(function () { return last(a).phase === 'result' && last(b3).phase === 'result'; });
    ok(last(a).result && last(a).result.kind === 'proof', 'socket: hasil ronde terkirim');
    var all = a.states.concat(b.states, b2.states, b3.states).map(function (x) { return JSON.stringify(x); });
    ok(all.every(clean) && all.every(function (j) { return j.indexOf(jb.token) < 0 && j.indexOf(ca.token) < 0; }), 'socket: tidak ada deck/plan/token yang bocor');

    // keluar sendiri
    ok((await call(a, 'leave')).ok === true, 'socket: leave dibalas');
    await waitFor(function () { return room.game.players[0].leaving === true; });
    ok(room.humans[0].graceUntil === null && room.game.players[0].leaving === true, 'socket: leave = pergi sekarang, tanpa jendela');
    ok((await call(a, 'toggle', true)).error === 'notjoined', 'socket: setelah leave tidak bisa beraksi');

    // --- room dengan bot, 1 manusia
    var d = await conn();
    var cd = await call(d, 'create', { nickname: 'Dina', listed: false });
    var lst = JSON.parse((await get('/api/rooms')).body).rooms;
    ok(lst.every(function (r) { return r.code !== cd.code && r.playing === true; }), 'http: room private tidak tampil di daftar (yang tersisa hanya room yang sedang main)');
    ok((await call(d, 'start')).error === 'needplayers', 'bot: sendirian tanpa bot belum bisa mulai');
    ok((await call(d, 'settings', { seats: 4, bots: 3, speed: 'fast' })).ok, 'bot: tuan rumah menambah 3 bot');
    await waitFor(function () { return last(d).canStart === true && last(d).bots === 3; });
    ok((await call(d, 'start')).ok, 'bot: mulai sendirian dengan 3 bot');
    await waitFor(function () { return last(d).phase === 'observe'; });
    ok(last(d).players.length === 4 && last(d).players.filter(function (p) { return p.human; }).length === 1 &&
      last(d).players.map(function (p) { return p.name; }).join() === 'Dina,Bot A,Bot B,Bot C', 'bot: meja berisi 1 manusia dan Bot A, B, C');
    ok(JSON.stringify(last(d)).indexOf('persona') < 0, 'bot: sifat bot belum dibuka sebelum game selesai');
    d.disconnect();
    await waitFor(function () { return srv.mgr.rooms[cd.code].humans[0].graceUntil !== null; });
    ok(srv.mgr.rooms[cd.code].game.players[0].connected === false, 'bot: pemain putus, bot tetap main');
  } finally {
    open.forEach(function (s) { if (s) s.disconnect(); });
    await new Promise(function (r) { srv.close(r); });
  }
}

// ---------------------------------------------------------------
// 3. Masukan pemain (feedback): validasi, Discord, HTTP
// ---------------------------------------------------------------
var Fb = require('../feedback');
(function () {
  var base = { rating: 4, dev: 'no' };
  ok(Fb.validate(null).error === 'bad' && Fb.validate([]).error === 'bad', 'fb: body bukan objek ditolak');
  ok(Fb.validate({ dev: 'no' }).error === 'rating' && Fb.validate({ rating: 6, dev: 'no' }).error === 'rating' && Fb.validate({ rating: 2.5, dev: 'no' }).error === 'rating', 'fb: rating wajib 1..5');
  ok(Fb.validate({ rating: 3 }).error === 'dev' && Fb.validate({ rating: 3, dev: 'maybe' }).error === 'dev', 'fb: pertanyaan developer wajib');
  var v = Fb.validate(Object.assign({}, base, {
    conn: 'lag', observe: 'nope', ui: 'ace', balance: ['impossible', 'x', 'impossible'], wish: ['ranked', 'other'], wishOther: 'mode turnamen',
    bug: 'a\u0000b\r\nc' + new Array(1200).join('z'), sync: ['race'], security: 'xss', notes: 'n', evil: '<script>', __proto__: { polluted: 1 },
    meta: { mode: 'online', room: 'ABCDE', round: 3, totalRounds: 13, players: 4, vw: 390, vh: 844, ua: 'UA', token: 'rahasia', conn: 'connected', device: 'mobile', lang: 'id' }
  }));
  var fb = v.fb;
  ok(v.ok && fb.conn === 'lag' && fb.observe === undefined && fb.ui === 'ace', 'fb: pilihan dicek ke daftar');
  ok(JSON.stringify(fb.balance) === '["impossible"]' && fb.wishOther === 'mode turnamen', 'fb: kotak centang tanpa nilai asing dan tanpa dobel');
  ok(fb.bug.length === 1000 && fb.bug.indexOf('\u0000') < 0 && fb.bug.indexOf('\r') < 0, 'fb: teks dibersihkan dan dipotong 1000');
  ok(fb.sync === undefined && fb.security === undefined && fb.notes === undefined, 'fb: jawaban teknis dibuang kalau bukan developer');
  ok(fb.evil === undefined && fb.polluted === undefined && fb.meta.token === undefined && fb.meta.room === 'ABCDE' && fb.meta.vw === 390, 'fb: field asing dan token tidak disalin');
  ok(Fb.validate(Object.assign({}, base, { meta: { room: 'bad!!' } })).fb.meta.room === undefined, 'fb: kode room salah bentuk dibuang');
  var dv = Fb.validate({ rating: 5, dev: 'yes', sync: ['drift', 'none'], security: 'sec', notes: 'arsitektur' }).fb;
  ok(dv.sync.length === 2 && dv.security === 'sec' && dv.notes === 'arsitektur', 'fb: developer menyimpan jawaban teknis');
  var d = Fb.toDiscord(Fb.validate(Object.assign({}, base, { bug: 'pakai ``` dan @everyone' })).fb, '2026-01-01T00:00:00.000Z');
  var dj = JSON.stringify(d);
  ok(d.allowed_mentions && d.allowed_mentions.parse.length === 0, 'fb: Discord tidak boleh me-mention siapa pun');
  ok(dj.indexOf('```\\npakai ˋˋˋ') >= 0 && d.embeds[0].title.indexOf('★★★★☆') >= 0, 'fb: teks pemain tidak bisa keluar dari blok kode, bintang tampil');
  ok(d.embeds[0].fields.every(function (f) { return f.value.length <= 1024; }), 'fb: tiap field Discord paling panjang 1024');
})();

async function feedbackTest() {
  var os = require('os'), fs = require('fs'), path = require('path'), http = require('http');
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mathfia-fb-'));
  var file = path.join(dir, 'fb.jsonl');
  // Webhook palsu di 127.0.0.1. Tidak ada yang dikirim ke Discord sungguhan.
  var hooks = [], hookStatus = 204;
  var hook = http.createServer(function (req, res) {
    var c = []; req.on('data', function (x) { c.push(x); });
    req.on('end', function () { hooks.push(JSON.parse(Buffer.concat(c).toString())); res.writeHead(hookStatus); res.end(); });
  });
  await new Promise(function (r) { hook.listen(0, '127.0.0.1', r); });
  var hookUrl = 'http://127.0.0.1:' + hook.address().port + '/api/webhooks/1/x';

  async function withServer(opts, fn) {
    var s = createServer(opts);
    await new Promise(function (r) { s.listen(0, '127.0.0.1', r); });
    var base = 'http://127.0.0.1:' + s.httpServer.address().port;
    try { await fn(base); } finally { await new Promise(function (r) { s.close(r); }); }
  }
  function post(base, body, headers) {
    return new Promise(function (res) {
      var data = typeof body === 'string' ? body : JSON.stringify(body);
      var u = new URL(base + '/api/feedback');
      var req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }, headers || {}) }, function (r) {
        var c = []; r.on('data', function (x) { c.push(x); }); r.on('end', function () { res({ code: r.statusCode, body: Buffer.concat(c).toString() }); });
      });
      req.on('error', function () { res({ code: 0, body: '' }); });
      req.end(data);
    });
  }
  var good = { rating: 5, dev: 'no', bug: 'lancar', meta: { mode: 'solo' } };
  try {
    // tanpa webhook: tulis ke file
    await withServer({ feedbackUrl: '', feedbackFile: file }, async function (base) {
      var r = await post(base, good);
      ok(r.code === 200 && JSON.parse(r.body).ok === true, 'fb http: masukan diterima');
      var lines = fs.readFileSync(file, 'utf8').trim().split('\n');
      ok(lines.length === 1 && JSON.parse(lines[0]).rating === 5 && /^\d{4}-/.test(JSON.parse(lines[0]).receivedAt), 'fb http: tanpa webhook ditulis ke file');
      ok((await post(base, { rating: 9, dev: 'no' })).code === 400, 'fb http: isi salah 400');
      ok((await post(base, '{bukan json')).code === 400, 'fb http: JSON rusak 400');
      ok((await post(base, good, { 'Content-Type': 'text/plain' })).code === 415, 'fb http: bukan JSON 415');
      ok((await post(base, good, { Origin: 'https://jahat.example' })).code === 403, 'fb http: situs lain ditolak');
      ok((await post(base, { rating: 1, dev: 'no', bug: new Array(20000).join('x') })).code === 413, 'fb http: body lebih dari 16 KB ditolak');
      ok((await post(base, good, { Origin: base })).code === 200 && (await post(base, good)).code === 200, 'fb http: asal yang sama boleh');
      ok((await post(base, good)).code === 429, 'fb http: lebih dari 3 masukan per 10 menit ditolak');
      var g = await new Promise(function (res) { http.get(base + '/api/feedback', function (r) { r.resume(); res(r.statusCode); }); });
      ok(g === 405, 'fb http: GET ditolak');
    });
    // dengan webhook: diteruskan, alamat tidak bocor
    await withServer({ feedbackUrl: hookUrl, feedbackFile: file }, async function (base) {
      var before = fs.readFileSync(file, 'utf8').split('\n').length;
      var r = await post(base, { rating: 2, dev: 'yes', sync: ['race'], notes: 'catatan' });
      ok(r.code === 200 && hooks.length === 1 && hooks[0].embeds[0].fields.some(function (f) { return f.name === 'sync'; }), 'fb http: diteruskan ke webhook');
      ok(r.body.indexOf('webhooks') < 0 && fs.readFileSync(file, 'utf8').split('\n').length === before, 'fb http: alamat webhook tidak dikirim ke klien, file tidak ditulis');
      hookStatus = 500;
      var origErr = console.error; console.error = function () {};
      var r2 = await post(base, good);
      console.error = origErr;
      ok(r2.code === 200 && fs.readFileSync(file, 'utf8').split('\n').length === before + 1, 'fb http: webhook gagal, masukan tetap disimpan ke file');
    });
  } finally {
    await new Promise(function (r) { hook.close(r); });
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------
// 4. Alamat pemain di balik proxy (TRUST_PROXY)
// ---------------------------------------------------------------
var Cip = require('../clientip');
(function () {
  var rh = require('../index').resolveHost;
  ok(rh({}) === '127.0.0.1', 'host: bawaan hanya komputer sendiri');
  ok(rh({ RENDER: 'true' }) === '0.0.0.0', 'host: di Render membuka 0.0.0.0');
  ok(rh({ RENDER: 'true', HOST: '127.0.0.1' }) === '127.0.0.1' && rh({ HOST: '0.0.0.0' }) === '0.0.0.0', 'host: HOST selalu menang');
  ok(rh({ PORT: '10000' }) === '127.0.0.1', 'host: PORT saja tidak membuka ke jaringan');
  ok(Cip.clientIp('::ffff:10.0.0.5', '', 0) === '10.0.0.5', 'ip: ::ffff: dibuang');
  ok(Cip.clientIp('10.0.0.5', '1.1.1.1', 0) === '10.0.0.5', 'ip: TRUST_PROXY 0 mengabaikan header');
  ok(Cip.clientIp('10.0.0.5', '1.1.1.1', 1) === '1.1.1.1', 'ip: 1 proxy, alamat pemain = entri terakhir');
  ok(Cip.clientIp('10.0.0.5', '6.6.6.6, 1.1.1.1', 1) === '1.1.1.1', 'ip: entri palsu di kiri tidak dipakai');
  ok(Cip.clientIp('10.0.0.5', '1.1.1.1, 172.16.0.1', 2) === '1.1.1.1', 'ip: 2 proxy, alamat pemain = entri ke-2 dari kanan');
  ok(Cip.clientIp('10.0.0.5', '', 1) === '10.0.0.5' && Cip.clientIp('10.0.0.5', undefined, 1) === '10.0.0.5' && Cip.clientIp('10.0.0.5', '1.1.1.1', 2) === '10.0.0.5', 'ip: header hilang atau terlalu pendek, pakai alamat langsung');
  ok(Cip.clientIp('10.0.0.5', ' , ,1.1.1.1', 1) === '1.1.1.1' && Cip.clientIp(undefined, '', 0) === '?', 'ip: entri kosong dilewati, tanpa alamat jadi "?"');
  ok(Cip.parseHops('1') === 1 && Cip.parseHops(2) === 2 && Cip.parseHops('') === 0 && Cip.parseHops(undefined) === 0 && Cip.parseHops('abc') === 0 && Cip.parseHops('-1') === 0 && Cip.parseHops('1.5') === 0 && Cip.parseHops('99') === 0, 'ip: TRUST_PROXY hanya angka 0..5');
})();

async function headersTest() {
  var http = require('http');
  function req(base, p, headers) {
    return new Promise(function (res) {
      var u = new URL(base + p);
      http.get({ host: u.hostname, port: u.port, path: u.pathname, headers: headers || {} }, function (r) {
        var c = []; r.on('data', function (x) { c.push(x); }); r.on('end', function () { res({ code: r.statusCode, headers: r.headers, body: Buffer.concat(c).toString() }); });
      });
    });
  }
  async function withServer(opts, fn) {
    var s = createServer(opts);
    await new Promise(function (r) { s.listen(0, '127.0.0.1', r); });
    try { await fn('http://127.0.0.1:' + s.httpServer.address().port); } finally { await new Promise(function (r) { s.close(r); }); }
  }
  // /dev hanya kalau diminta, dan tanpa CSP (skripnya ada di dalam halaman)
  await withServer({ devPage: true }, async function (base) {
    var d = await req(base, '/dev');
    ok(d.code === 200 && d.body.indexOf('dev client') >= 0 && !d.headers['content-security-policy'] && d.headers['x-frame-options'] === 'DENY', 'dev: halaman uji hanya saat diminta, tanpa CSP tapi dengan header dasar');
  });
  await withServer({ trustProxy: 1 }, async function (base) {
    ok((await req(base, '/', { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '5.5.5.5' })).headers['strict-transport-security'] === 'max-age=15552000', 'hsts: dikirim kalau proxy tepercaya bilang HTTPS');
    ok(!(await req(base, '/', { 'X-Forwarded-Proto': 'http', 'X-Forwarded-For': '5.5.5.5' })).headers['strict-transport-security'], 'hsts: tidak dikirim kalau proxy bilang HTTP');
  });
  await withServer({ trustProxy: 0 }, async function (base) {
    ok(!(await req(base, '/', { 'X-Forwarded-Proto': 'https' })).headers['strict-transport-security'], 'hsts: pemain tidak bisa memalsukannya tanpa TRUST_PROXY');
    // host aneh tidak boleh masuk ke CSP
    var evil = await req(base, '/', { Host: "a.com; script-src *" });
    ok(evil.headers['content-security-policy'] === undefined || evil.headers['content-security-policy'].indexOf('script-src *') < 0, 'csp: header Host yang aneh tidak disalin ke kebijakan');
  });
  var S = require('../security');
  ok(S.safeHost('a.com:3000') === 'a.com:3000' && S.safeHost('a.com; x') === '' && S.safeHost(undefined) === '' && S.safeHost('a b') === '', 'csp: safeHost menolak karakter di luar nama host');
  ok(S.inlineScriptHashes('<script src="x.js"></script><script>  </script><script>var a=1;</script>').length === 1, 'csp: hanya skrip bawaan halaman yang berisi yang di-hash');
}

async function proxyTest() {
  var os = require('os'), fs = require('fs'), path = require('path'), http = require('http');
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mathfia-ip-'));
  var file = path.join(dir, 'fb.jsonl');
  async function withServer(opts, fn) {
    var s = createServer(Object.assign({ feedbackUrl: '', feedbackFile: file }, opts));
    await new Promise(function (r) { s.listen(0, '127.0.0.1', r); });
    try { await fn('http://127.0.0.1:' + s.httpServer.address().port, s); } finally { await new Promise(function (r) { s.close(r); }); }
  }
  function postFb(base, xff) {
    return new Promise(function (res) {
      var data = JSON.stringify({ rating: 4, dev: 'no' }), u = new URL(base + '/api/feedback');
      var h = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) };
      if (xff) h['X-Forwarded-For'] = xff;
      var req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: h }, function (r) { r.resume(); r.on('end', function () { res(r.statusCode); }); });
      req.on('error', function () { res(0); });
      req.end(data);
    });
  }
  async function socketCreate(base, xff, n) {
    var results = [];
    for (var i = 0; i < n; i++) {
      var s = ioc(base, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: xff ? { 'x-forwarded-for': xff } : {} });
      await new Promise(function (r) { s.on('connect', r); });
      results.push((await call(s, 'create', { nickname: 'P' + i, listed: false })).error || 'ok');
      s.disconnect();
    }
    return results;
  }
  var warn = [], origWarn = console.warn;
  try {
    // Tanpa TRUST_PROXY: header diabaikan, semua permintaan dianggap satu alamat (perilaku lama, aman).
    await withServer({ trustProxy: 0 }, async function (base) {
      console.warn = function (m) { warn.push(String(m)); };
      var codes = [await postFb(base, '5.5.5.1'), await postFb(base, '5.5.5.2'), await postFb(base, '5.5.5.3'), await postFb(base, '5.5.5.4')];
      console.warn = origWarn;
      ok(codes.join() === '200,200,200,429', 'proxy 0: header palsu tidak memberi jatah baru (' + codes.join() + ')');
      ok(warn.length === 1 && /TRUST_PROXY/.test(warn[0]) && warn[0].indexOf('5.5.5') < 0, 'proxy 0: satu peringatan di log, tanpa mencetak alamat');
    });
    // Dengan 1 proxy tepercaya: tiap pemain punya jatah sendiri.
    await withServer({ trustProxy: 1 }, async function (base) {
      var a = [await postFb(base, '5.5.5.1'), await postFb(base, '5.5.5.1'), await postFb(base, '5.5.5.1'), await postFb(base, '5.5.5.1')];
      ok(a.join() === '200,200,200,429', 'proxy 1: satu pemain tetap dibatasi 3 (' + a.join() + ')');
      ok(await postFb(base, '5.5.5.2') === 200, 'proxy 1: pemain lain punya jatah sendiri');
      ok(await postFb(base, '9.9.9.9, 5.5.5.1') === 429, 'proxy 1: entri palsu di kiri tidak membuat jatah baru');
      ok(await postFb(base) === 200, 'proxy 1: tanpa header, dipakai alamat langsung (jatah terpisah)');
      // Lewat Socket.IO: batas buat room 10 per menit per pemain
      var r1 = await socketCreate(base, '7.7.7.7', 11);
      ok(r1.slice(0, 10).every(function (x) { return x === 'ok'; }) && r1[10] === 'rate', 'proxy 1 socket: pemain yang sama kena batas buat room ke-11 (' + r1.slice(8).join() + ')');
      var r2 = await socketCreate(base, '8.8.8.8', 1);
      ok(r2[0] === 'ok', 'proxy 1 socket: pemain lain tidak ikut terblokir');
    });
  } finally {
    console.warn = origWarn;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------
// Situs lain (build itch.io): CORS dan socket hanya untuk daftar izin
// ---------------------------------------------------------------
async function corsTest() {
  var http = require('http'), os = require('os'), fs = require('fs'), path = require('path');
  var Sec = require('../security');
  var ITCH = 'https://html-classic.itch.zone', EXTRA = 'https://teman.example', EVIL = 'https://jahat.example';
  var list = Sec.parseOrigins(' https://teman.example/ , bukan-url, javascript:alert(1), https://a.example/path');
  ok(list.length === 2 && list[0] === ITCH && list[1] === EXTRA, 'cors: daftar izin = itch.io + isian env yang sah saja');
  ok(Sec.originAllowed(undefined, 'h', list) && Sec.originAllowed('http://h:1', 'h:1', list) && Sec.originAllowed(ITCH, 'h', list) && !Sec.originAllowed(EVIL, 'h', list), 'cors: tanpa Origin, host sama, dan daftar izin boleh; situs lain tidak');

  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mathfia-cors-'));
  var s = createServer({ allowedOrigins: EXTRA, feedbackUrl: '', feedbackFile: path.join(dir, 'fb.jsonl') });
  await new Promise(function (r) { s.listen(0, '127.0.0.1', r); });
  var port = s.httpServer.address().port, base = 'http://127.0.0.1:' + port;
  function req(method, p, headers, body) {
    return new Promise(function (res) {
      var r = http.request({ host: '127.0.0.1', port: port, path: p, method: method, headers: headers || {} }, function (x) {
        var c = []; x.on('data', function (d) { c.push(d); }); x.on('end', function () { res({ code: x.statusCode, headers: x.headers, body: Buffer.concat(c).toString() }); });
      });
      r.on('error', function () { res({ code: 0, headers: {} }); });
      r.end(body);
    });
  }
  function sock(origin) {
    return new Promise(function (res) {
      var c = ioc(base, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: origin ? { Origin: origin } : {} });
      c.on('connect', function () { c.close(); res(true); });
      c.on('connect_error', function () { c.close(); res(false); });
    });
  }
  try {
    var a = await req('GET', '/api/rooms', { Origin: ITCH });
    ok(a.code === 200 && a.headers['access-control-allow-origin'] === ITCH && /Origin/.test(a.headers.vary || ''), 'cors: /api/rooms menjawab itch.io dengan Allow-Origin');
    ok(!(await req('GET', '/api/rooms', { Origin: EVIL })).headers['access-control-allow-origin'], 'cors: situs lain tidak mendapat Allow-Origin');
    ok(!(await req('GET', '/api/rooms', { Origin: base })).headers['access-control-allow-origin'], 'cors: halaman sendiri tidak perlu Allow-Origin');
    var pre = await req('OPTIONS', '/api/feedback', { Origin: EXTRA, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' });
    ok(pre.code === 204 && pre.headers['access-control-allow-origin'] === EXTRA && /POST/.test(pre.headers['access-control-allow-methods'] || ''), 'cors: preflight masukan dari situs terdaftar 204');
    ok((await req('OPTIONS', '/api/feedback', { Origin: EVIL })).code === 403, 'cors: preflight dari situs lain 403');
    var body = JSON.stringify({ rating: 4, dev: 'no', bug: 'dari itch' });
    var fb = await req('POST', '/api/feedback', { Origin: ITCH, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, body);
    ok(fb.code === 200 && fb.headers['access-control-allow-origin'] === ITCH, 'cors: masukan dari itch.io diterima');
    var fe = await req('POST', '/api/feedback', { Origin: EVIL, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, body);
    ok(fe.code === 403, 'cors: masukan dari situs lain tetap ditolak');
    ok(await sock(ITCH), 'socket: itch.io boleh menyambung');
    ok(await sock(null), 'socket: tanpa Origin (alat, tes) boleh');
    ok(await sock('http://127.0.0.1:' + port), 'socket: halaman sendiri boleh');
    ok(!(await sock(EVIL)), 'socket: situs lain ditolak');
  } finally {
    await new Promise(function (r) { s.close(r); });
  }
}

// ---------------------------------------------------------------
// Jeda: READY_MS dan LOCK_MS dibaca dari env, dan room memakai hitung mundur sebelum ronde 1
// ---------------------------------------------------------------
async function delayTest() {
  var delayMs = require('../index').delayMs;
  ok(delayMs('0', 3000) === 0 && delayMs('1500', 3000) === 1500 && delayMs('10000', 3000) === 10000, 'jeda env: angka sah dipakai (0 mematikan)');
  ok(delayMs(undefined, 3000) === 3000 && delayMs('abc', 3000) === 3000 && delayMs('-5', 3000) === 3000 && delayMs('10001', 3000) === 3000 && delayMs('1.5', 3000) === 3000 && delayMs('', 3000) === 3000, 'jeda env: salah atau di luar batas = bawaan');

  var srv = createServer({ readyMs: 400, lockMs: 400, rng: mulberry32(4) });
  await new Promise(function (r) { srv.listen(0, '127.0.0.1', r); });
  var url = 'http://127.0.0.1:' + srv.httpServer.address().port, c = null;
  try {
    c = await connect(url);
    var made = await call(c, 'create', { nickname: 'Dina', listed: false });
    ok(made.ok, 'jeda: room dibuat');
    await waitFor(function () { return last(c) && last(c).phase === 'lobby'; });
    ok((await call(c, 'settings', { seats: 4, bots: 3 })).ok, 'jeda: 3 bot');
    var t0 = Date.now();
    ok((await call(c, 'start')).ok, 'jeda: tuan rumah mulai');
    await waitFor(function () { return last(c).phase === 'ready'; });
    var s = last(c);
    ok(s.round === 0 && s.cards.length === 0 && s.deadline - s.serverNow > 0 && s.deadline - s.serverNow <= 400 && s.phaseTotal === 400, 'jeda: klien melihat hitung mundur, belum ada kartu');
    ok((await call(c, 'toggle', true)).ok === false, 'jeda: saklar ditolak saat hitung mundur');
    await waitFor(function () { return last(c).phase === 'observe'; }, 3000);
    ok(last(c).round === 1 && last(c).cards.length === 4 && Date.now() - t0 >= 380, 'jeda: ronde 1 mulai setelah hitung mundur');
  } finally {
    if (c) c.close();
    await new Promise(function (r) { srv.close(r); });
  }
}

socketTest().catch(function (e) { failN++; console.log('FAIL: socket test error', e && e.stack || e); })
  .then(function () { return proxyTest(); })
  .catch(function (e) { failN++; console.log('FAIL: proxy test error', e && e.stack || e); })
  .then(function () { return headersTest(); })
  .catch(function (e) { failN++; console.log('FAIL: headers test error', e && e.stack || e); })
  .then(function () { return feedbackTest(); })
  .catch(function (e) { failN++; console.log('FAIL: feedback test error', e && e.stack || e); })
  .then(function () { return corsTest(); })
  .catch(function (e) { failN++; console.log('FAIL: cors test error', e && e.stack || e); })
  .then(function () { return delayTest(); })
  .catch(function (e) { failN++; console.log('FAIL: delay test error', e && e.stack || e); })
  .then(function () {
    console.log(pass + ' lulus, ' + failN + ' gagal');
    process.exit(failN ? 1 : 0);
  });
