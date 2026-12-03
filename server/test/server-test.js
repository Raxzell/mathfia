/* Jalankan: npm test (di folder server) */
'use strict';
var G = require('../engine');
var roomMod = require('../room');
var Room = roomMod.Room;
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
var FORBID = ['"deck"', '"plan"', '"botPick"', '"actions"', '"onOrder"', '"knows"'];

// ---------------------------------------------------------------
// 1. Room tanpa jaringan: dua pemain palsu main 1 game penuh
// ---------------------------------------------------------------
function fakeMember(log) { return function (ev, data) { log.push({ ev: ev, data: data, json: JSON.stringify(data) }); }; }

(function () {
  var now = 0, rng = mulberry32(5);
  var room = new Room({ G: G, rng: rng, clock: function () { return now; } });
  var la = [], lb = [], lc = [];
  ok(room.join('a', 'Ana', fakeMember(la)).pid === 0, 'room: pemain pertama kursi 0');
  ok(la[la.length - 1].data.phase === 'lobby', 'room: lobby saat baru 1 pemain');
  ok(room.join('a', 'Ana', fakeMember(la)).error === 'joined', 'room: join dua kali ditolak');
  ok(room.join('b', '<b>Budi</b>', fakeMember(lb)).pid === 1, 'room: pemain kedua kursi 1');
  ok(room.game.phase === 'observe' && room.game.players.length === 2, 'room: game mulai otomatis saat 2 pemain');
  ok(room.game.players[1].name === 'bBudi/b', 'room: nama dibersihkan dari < >');
  ok(room.join('c', 'Cici', fakeMember(lc)).error === 'started', 'room: join di tengah game ditolak');

  ok(room.action('c', 'toggle', true).error === 'notjoined', 'room: bukan anggota ditolak');
  ok(room.action('a', 'toggle', 'yes').error === 'bad', 'room: toggle bukan boolean ditolak');
  ok(room.action('a', 'nuke', 1).error === 'bad', 'room: aksi tak dikenal ditolak');

  var rounds = 0, proofs = 0, steps = 0, leak = false, proveRound = 0;
  while (room.game.phase !== 'end' && steps < 400000) {
    var g = room.game;
    if (g.phase === 'observe' && g.round !== rounds) {
      rounds = g.round;
      if (rng() < 0.75) room.action(rng() < 0.5 ? 'a' : 'b', 'toggle', true);
    }
    if (g.phase === 'pick') {
      var accId = g.accuser === 0 ? 'a' : 'b', other = g.accuser === 0 ? 'b' : 'a';
      ok(room.action(other, 'pick', g.accuser).ok === false, 'room: bukan penuding tidak bisa menuding');
      room.action(accId, 'pick', g.candidates[0]);
    }
    if (g.phase === 'prove' && g.round !== proveRound) {
      proveRound = g.round; // sekali per ronde, supaya tidak kena batas laju
      var accused = g.accused === 0 ? 'a' : 'b', notAcc = g.accused === 0 ? 'b' : 'a';
      ok(room.action(notAcc, 'submit', [{ t: 'num', v: 1, card: 0 }]).error === 'phase', 'room: bukan tertuding tidak bisa kirim rumus');
      ok(room.action(accused, 'submit', [null]).error === 'syntax', 'room: token rusak ditolak');
      if (g.solution) {
        var used = {};
        var toks = G.Parser.tokenize(g.solution.expr).map(function (x) {
          if (x.t !== 'num') return x;
          for (var c = 0; c < 4; c++) if (!used[c] && G.Deck.values(g.cards[c]).indexOf(x.v) >= 0) { used[c] = 1; return { t: 'num', v: x.v, card: c }; }
          return x;
        });
        var r = room.action(accused, 'submit', toks);
        ok(r.ok && r.is24, 'room: solusi solver diterima = 24');
        proofs++;
      }
    }
    now += 100; room.tick(); steps++;
  }
  ok(room.game.phase === 'end' && room.game.round === 13, 'room: game penuh 13 ronde selesai');
  var pens = room.game.players.reduce(function (s, p) { return s + p.penalty; }, 0);
  ok(pens + room.game.discard === 52, 'room: total kartu 52');
  ok(proofs > 0, 'room: ada pembuktian yang berhasil');
  la.concat(lb).forEach(function (m) {
    if (m.ev === 'state' && FORBID.some(function (f) { return m.json.indexOf(f) >= 0; })) leak = true;
  });
  ok(!leak, 'room: pesan state tidak memuat deck/plan/botPick');
  var lastA = la.filter(function (m) { return m.ev === 'state'; }).pop();
  ok(lastA.data.phase === 'end' && lastA.data.you === 0, 'room: pemain menerima state akhir');
  ok(room.seats.length === 0 && room.join('c', 'Cici', fakeMember(lc)).ok, 'room: setelah selesai, room menerima pemain baru');
})();

// --- Batas laju
(function () {
  var now = 0;
  var room = new Room({ G: G, rng: mulberry32(9), clock: function () { return now; } });
  room.join('a', 'A', function () {}); room.join('b', 'B', function () {});
  var rate = 0;
  for (var i = 0; i < 20; i++) if (room.action('a', 'pick', 9).error === 'rate') rate++;
  ok(rate === 10, 'room: lebih dari 10 pesan per detik ditolak');
  now += 1001;
  ok(room.action('a', 'pick', 9).error !== 'rate', 'room: batas laju pulih setelah 1 detik');
})();

// --- Putus koneksi
(function () {
  var now = 0;
  var room = new Room({ G: G, rng: mulberry32(10), clock: function () { return now; } });
  room.join('a', 'A', function () {});
  room.leave('a');
  ok(room.seats.length === 0, 'room: keluar dari lobby mengosongkan kursi');
  room.join('a', 'A', function () {}); room.join('b', 'B', function () {});
  room.leave('b');
  ok(room.game.players[1].connected === false && room.game.phase === 'observe', 'room: putus di tengah game ditandai, game lanjut');
  room.leave('a');
  ok(room.game.phase === 'idle' && room.seats.length === 0, 'room: semua putus, room direset');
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

// ---------------------------------------------------------------
// 1b. RoomManager tanpa jaringan
// ---------------------------------------------------------------
var rooms = require('../rooms');
var Manager = rooms.Manager;
function newMgr(seed) {
  var clock = { now: 0 };
  var m = new Manager({ G: G, rng: mulberry32(seed || 1), clock: function () { return clock.now; } });
  return { m: m, c: clock };
}
function sink() { var log = []; var f = function (ev, data) { log.push({ ev: ev, data: data }); }; f.log = log; return f; }

(function () {
  var t = newMgr(1), m = t.m;
  var seen = {}, okFmt = true;
  for (var i = 0; i < 2000; i++) {
    var c = m.newCode();
    if (!/^[A-HJKMNP-Z2-9]{5}$/.test(c)) okFmt = false;
    seen[c] = 1;
  }
  ok(okFmt, 'kode: 5 karakter dari alfabet tanpa 0 O 1 I L');
  ok(Object.keys(seen).length > 1990, 'kode: acak, hampir tidak ada yang kembar');
  ok(rooms.ALPHABET.indexOf('0') < 0 && rooms.ALPHABET.indexOf('O') < 0 && rooms.ALPHABET.indexOf('1') < 0 &&
    rooms.ALPHABET.indexOf('I') < 0 && rooms.ALPHABET.indexOf('L') < 0, 'alfabet: tanpa karakter yang mirip');
  ok(m.normalize(' abcde ') === 'ABCDE' && m.normalize('ABCD') === null && m.normalize('ABCD0') === null &&
    m.normalize('ABCDEF') === null && m.normalize(null) === null && m.normalize({}) === null && m.normalize('AB-DE') === null, 'normalize: rapikan huruf, tolak bentuk salah');
})();

(function () {
  var t = newMgr(2), m = t.m;
  var s1 = sink(), s2 = sink();
  var r1 = m.create('c1', '1.1.1.1', 'Ana', true, s1);
  ok(r1.ok && r1.pid === 0 && m.count() === 1 && m.roomOf('c1').code === r1.code, 'mgr: create membuat room dan mencatat koneksi');
  var lobby = s1.log[s1.log.length - 1].data;
  ok(lobby.phase === 'lobby' && lobby.code === r1.code && lobby.listed === true && lobby.players.join() === 'Ana', 'mgr: lobby memuat kode, status, nama');
  ok(m.list().length === 1 && m.list()[0].host === 'Ana', 'mgr: public tampil di daftar');
  var r2 = m.create('c2', '2.2.2.2', 'Rahasia', false, sink());
  ok(r2.ok && m.count() === 2 && m.list().length === 1, 'mgr: private tidak tampil di daftar');
  ok(m.create('c1', '1.1.1.1', 'Ana', true, s1).error === 'joined', 'mgr: satu koneksi satu room');

  var s3 = sink();
  var j = m.join('c3', '3.3.3.3', r1.code.toLowerCase(), 'ana', s3);
  ok(j.ok && j.pid === 1 && m.roomOf('c3') === m.roomOf('c1'), 'mgr: join pakai kode huruf kecil');
  ok(m.roomOf('c1').members.c3.name === 'ana 2', 'mgr: nama kembar diberi nomor');
  ok(m.roomOf('c1').game.phase === 'observe' && m.list().length === 0, 'mgr: penuh, game mulai, hilang dari daftar');
  ok(m.join('c4', '4.4.4.4', r1.code, 'X', sink()).error === 'started', 'mgr: join room yang sudah jalan ditolak');
  ok(m.join('c5', '5.5.5.5', r2.code, 'Budi', sink()).ok, 'mgr: join room private lewat kode');

  ok(m.join('c6', '6.6.6.6', 'ZZZZZ', 'X', sink()).error === 'notfound', 'mgr: kode tidak ada');
  ok(m.join('c6', '6.6.6.6', 'xx', 'X', sink()).error === 'badcode', 'mgr: kode salah bentuk');
  ok(m.join('c6', '6.6.6.6', null, 'X', sink()).error === 'badcode', 'mgr: tanpa kode');
})();

(function () {
  // tebak kode: dibatasi per IP
  var t = newMgr(3), m = t.m;
  var errs = [];
  for (var i = 0; i < 12; i++) errs.push(m.join('x' + i, '9.9.9.9', 'ZZZZ' + (i % 8 + 2), 'X', sink()).error);
  ok(errs.slice(0, rooms.FAIL_MAX).every(function (e) { return e === 'notfound'; }) && errs[rooms.FAIL_MAX] === 'rate' && errs[11] === 'rate', 'mgr: setelah 10 tebakan gagal, IP diblokir');
  ok(m.join('y', '8.8.8.8', 'ZZZZZ', 'X', sink()).error === 'notfound', 'mgr: IP lain tidak ikut diblokir');
  var ownerRoom = m.create('o', '7.7.7.7', 'Owner', true, sink());
  ok(m.join('z', '9.9.9.9', ownerRoom.code, 'X', sink()).error === 'rate', 'mgr: IP terblokir tidak bisa masuk walau kodenya benar');
  t.c.now += 61000;
  ok(m.join('z', '9.9.9.9', ownerRoom.code, 'X', sink()).ok, 'mgr: blokir lepas setelah 60 detik');
})();

(function () {
  // buat room: dibatasi per IP dan jumlah total
  var t = newMgr(4), m = t.m;
  var res = [];
  for (var i = 0; i < 12; i++) res.push(m.create('k' + i, '5.5.5.5', 'N', false, sink()).error || 'ok');
  ok(res.slice(0, rooms.CREATE_MAX).every(function (r) { return r === 'ok'; }) && res[rooms.CREATE_MAX] === 'rate', 'mgr: buat room dibatasi 10 per menit per IP');
  var t2 = newMgr(5), m2 = t2.m, last2 = null;
  for (var j = 0; j < rooms.MAX_ROOMS; j++) m2.create('q' + j, 'ip' + j, 'N', false, sink());
  last2 = m2.create('qx', 'ipx', 'N', false, sink());
  ok(m2.count() === rooms.MAX_ROOMS && last2.error === 'busy', 'mgr: jumlah room dibatasi ' + rooms.MAX_ROOMS);
})();

(function () {
  // room kosong disapu
  var t = newMgr(6), m = t.m;
  var r = m.create('a', 'ip', 'Ana', true, sink());
  m.leave('a');
  ok(m.roomOf('a') === null && m.count() === 1, 'mgr: setelah pergi, koneksi tidak lagi di room');
  m.tick();
  ok(m.count() === 0 && m.list().length === 0, 'mgr: lobby kosong langsung dihapus');
  ok(m.join('b', 'ip2', r.code, 'Budi', sink()).error === 'notfound', 'mgr: kode lama tidak bisa dipakai');

  // lobby 1 orang pergi lalu orang lain: kursi 0 jadi tuan rumah
  var r2 = m.create('c', 'ip3', 'Cici', true, sink());
  m.leave('c'); m.tick();
  ok(m.count() === 0, 'mgr: sapu lagi');
})();

(function () {
  // game selesai: room hidup 60 detik, bisa dipakai main lagi, lalu dihapus
  var t = newMgr(7), m = t.m;
  var r = m.create('a', 'i1', 'Ana', true, sink());
  m.join('b', 'i2', r.code, 'Budi', sink());
  var room = m.rooms[r.code], guard = 0;
  while (room.game.phase !== 'end' && guard++ < 100000) { t.c.now += 500; m.tick(); }
  ok(room.game.phase === 'end' && room.finished && room.isEmpty(), 'mgr: game selesai, room dikosongkan');
  ok(m.count() === 1 && m.roomOf('a') === null, 'mgr: room masih hidup sebentar, koneksi sudah lepas');
  ok(m.list().length === 0, 'mgr: room kosong tidak tampil di daftar');
  var again = m.join('a', 'i1', r.code, 'Ana', sink());
  ok(again.ok && again.pid === 0 && room.game.phase === 'end', 'mgr: Main lagi: masuk ke kode yang sama');
  ok(m.join('b', 'i2', r.code, 'Budi', sink()).ok && room.game.phase === 'observe' && room.game.round === 1, 'mgr: pemain kedua masuk, game baru mulai');
  while (room.game.phase !== 'end' && guard++ < 200000) { t.c.now += 500; m.tick(); }
  t.c.now += 30000; m.tick();
  ok(m.count() === 1, 'mgr: 30 detik setelah selesai, room masih ada');
  t.c.now += 31000; m.tick();
  ok(m.count() === 0, 'mgr: lewat 60 detik, room dihapus');
})();

// ---------------------------------------------------------------
// 2. Lewat Socket.IO sungguhan (127.0.0.1, port acak)
// ---------------------------------------------------------------
function connect(url) {
  return new Promise(function (res) {
    var s = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    s.states = [];
    s.on('state', function (st) { s.states.push(st); });
    s.on('connect', function () { res(s); });
  });
}
function call(s, ev, data) { return new Promise(function (res) { s.emit(ev, data, res); }); }
function waitFor(fn, ms) {
  return new Promise(function (res, rej) {
    var t0 = Date.now();
    (function loop() { if (fn()) return res(); if (Date.now() - t0 > (ms || 3000)) return rej(new Error('timeout')); setTimeout(loop, 20); })();
  });
}
function last(s) { return s.states[s.states.length - 1]; }

async function socketTest() {
  var srv = createServer({ rng: mulberry32(3) });
  await new Promise(function (r) { srv.listen(0, '127.0.0.1', r); });
  var addr = srv.httpServer.address();
  ok(addr.address === '127.0.0.1', 'socket: server terikat ke 127.0.0.1');
  var url = 'http://127.0.0.1:' + addr.port;
  var a, b, c;
  try {
    // --- file statis: hanya daftar putih
    function get(p) {
      return new Promise(function (res) {
        require('http').get(url + p, function (r) {
          var chunks = []; r.on('data', function (d) { chunks.push(d); });
          r.on('end', function () { res({ code: r.statusCode, type: r.headers['content-type'], body: Buffer.concat(chunks).toString() }); });
        });
      });
    }
    var home = await get('/');
    ok(home.code === 200 && /text\/html/.test(home.type) && home.body.indexOf('Mathfia') >= 0, 'static: / = index.html');
    ok((await get('/js/net.js')).code === 200 && /javascript/.test((await get('/js/ui.js')).type), 'static: file js ada');
    ok((await get('/style.css')).code === 200, 'static: style.css ada');
    ok((await get('/dev')).body.indexOf('dev client') >= 0, 'static: /dev = halaman uji');
    var blocked = ['/server/room.js', '/server/package.json', '/README.md', '/ONLINE_PLAN.md', '/.git/config', '/../package.json',
      '/js/../server/index.js', '/%2e%2e/README.md', '/js/', '/js/nope.js', '/constructor', '/__proto__'];
    for (var bi = 0; bi < blocked.length; bi++) {
      var br = await get(blocked[bi]);
      ok(br.code === 404, 'static: ' + blocked[bi] + ' ditolak');
    }

    // --- halaman undangan dan daftar room (HTTP)
    var inv = await get('/r/ABCDE');
    ok(inv.code === 200 && /text\/html/.test(inv.type) && inv.body.indexOf('Mathfia') >= 0, 'http: /r/KODE = index.html');
    ok((await get('/r/abcde')).code === 200, 'http: /r/kode huruf kecil juga');
    ok((await get('/r/ABCD')).code === 404 && (await get('/r/ABCDEF')).code === 404 && (await get('/r/AB%20DE')).code === 404, 'http: kode salah bentuk = 404');
    ok((await get('/r/ABCDE/../server/room.js')).code === 404, 'http: /r/ tidak bisa dipakai keluar folder');
    var emptyList = await get('/api/rooms');
    ok(emptyList.code === 200 && /json/.test(emptyList.type) && JSON.parse(emptyList.body).rooms.length === 0, 'http: /api/rooms kosong di awal');

    a = await connect(url); b = await connect(url);
    var ca = await call(a, 'create', { nickname: 'Ana', listed: true });
    ok(ca.ok && ca.pid === 0 && /^[A-HJKMNP-Z2-9]{5}$/.test(ca.code), 'socket: Ana buat room, kode ' + ca.code);
    await waitFor(function () { return last(a) && last(a).phase === 'lobby'; });
    ok(last(a).code === ca.code && last(a).listed === true && last(a).need === 2, 'socket: lobby memuat kode dan status public');
    var listed = JSON.parse((await get('/api/rooms')).body).rooms;
    ok(listed.length === 1 && listed[0].code === ca.code && listed[0].host === 'Ana' && listed[0].count === 1 && listed[0].need === 2 &&
      Object.keys(listed[0]).sort().join() === 'code,count,host,need', 'http: room public tampil di daftar, field terbatas');
    ok((await call(a, 'create', { nickname: 'Ana' })).error === 'joined', 'socket: sudah di room, buat lagi ditolak');
    ok((await call(a, 'join', { code: ca.code, nickname: 'Ana' })).error === 'joined', 'socket: sudah di room, join lagi ditolak');
    ok((await call(b, 'join', { code: 'ZZZZZ', nickname: 'Budi' })).error === 'notfound', 'socket: kode tidak ada');
    ok((await call(b, 'join', { code: 'abc', nickname: 'Budi' })).error === 'badcode', 'socket: kode salah bentuk');
    ok((await call(b, 'join', { nickname: 'Budi' })).error === 'badcode', 'socket: join tanpa kode ditolak');
    ok((await call(b, 'join', { code: 12345, nickname: 'Budi' })).error === 'badcode', 'socket: kode bukan teks ditolak');
    ok((await call(b, 'join', { code: ca.code.toLowerCase(), nickname: 'Budi' })).pid === 1, 'socket: Budi join pakai kode huruf kecil');
    await waitFor(function () { return last(a) && last(a).phase === 'observe' && last(b) && last(b).phase === 'observe'; });
    ok(last(a).you === 0 && last(b).you === 1 && last(a).cards.length === 4, 'socket: tiap pemain dapat snapshot sendiri');
    ok(JSON.parse((await get('/api/rooms')).body).rooms.length === 0, 'http: room penuh/mulai hilang dari daftar');

    c = await connect(url);
    ok((await call(c, 'join', { code: ca.code, nickname: 'Cici' })).error === 'started', 'socket: pemain ketiga ditolak');

    ok((await call(a, 'toggle', true)).ok === true, 'socket: Ana ON');
    await waitFor(function () { return last(b).phase === 'pick'; });
    ok(last(b).accuser === 1 && last(b).candidates.join() === '0', 'socket: Budi jadi penuding');
    ok((await call(a, 'pick', 0)).ok === false, 'socket: Ana tidak bisa menuding');
    ok((await call(b, 'pick', 0)).ok === true, 'socket: Budi menuding Ana');
    await waitFor(function () { return last(a).phase === 'prove'; });
    ok((await call(b, 'submit', [{ t: 'num', v: 1, card: 0 }])).error === 'phase', 'socket: Budi tidak bisa kirim rumus');
    ok((await call(a, 'submit', 'DROP TABLE')).error === 'syntax', 'socket: rumus sampah ditolak');
    var cards = last(a).cards;
    var bad = cards.map(function (cd, i) { return { t: 'num', v: G.Deck.values(cd)[0], card: i }; });
    var toks = [bad[0], { t: 'op', v: '+' }, bad[1], { t: 'op', v: '+' }, bad[2], { t: 'op', v: '+' }, bad[3]];
    var sr = await call(a, 'submit', toks);
    ok(sr.ok === true && typeof sr.is24 === 'boolean', 'socket: rumus sah diterima server');
    await waitFor(function () { return last(a).phase === 'result' && last(b).phase === 'result'; });
    ok(last(a).result && last(a).result.kind === 'proof', 'socket: hasil ronde terkirim');
    var all = a.states.concat(b.states).map(function (x) { return JSON.stringify(x); });
    ok(all.every(function (j) { return FORBID.every(function (f) { return j.indexOf(f) < 0; }); }), 'socket: tidak ada deck/plan yang bocor');

    b.disconnect();
    await waitFor(function () { return srv.mgr.rooms[ca.code].game.players[1].connected === false; });
    ok(srv.mgr.rooms[ca.code].game.phase !== 'idle', 'socket: Budi putus, game tetap jalan');

    // --- room kedua berjalan sendiri, private tidak tampil di daftar
    var d = await connect(url), e = await connect(url);
    var cd = await call(d, 'create', { nickname: 'Dina', listed: false });
    ok(cd.ok && cd.code !== ca.code, 'socket: room kedua punya kode lain');
    ok(JSON.parse((await get('/api/rooms')).body).rooms.length === 0, 'http: room private tidak tampil di daftar');
    ok((await call(e, 'join', { code: cd.code, nickname: 'Eko' })).pid === 1, 'socket: Eko masuk room private lewat kode');
    await waitFor(function () { return last(d) && last(d).phase === 'observe'; });
    ok(srv.mgr.rooms[ca.code].game.round === 1 && srv.mgr.rooms[cd.code].game.round === 1 && srv.mgr.rooms[ca.code] !== srv.mgr.rooms[cd.code], 'socket: dua room terpisah');
    var beforeOther = JSON.stringify(srv.mgr.rooms[ca.code].game.players.map(function (p) { return p.on; }));
    ok((await call(d, 'toggle', true)).ok === true && srv.mgr.rooms[cd.code].game.players[0].on === true &&
      JSON.stringify(srv.mgr.rooms[ca.code].game.players.map(function (p) { return p.on; })) === beforeOther, 'socket: aksi di room kedua tidak menyentuh room pertama');
    d.disconnect(); e.disconnect();
    await waitFor(function () { return srv.mgr.rooms[cd.code] === undefined; });
    ok(srv.mgr.rooms[cd.code] === undefined, 'socket: room yang semuanya putus ikut dihapus');
    a.disconnect();
    await waitFor(function () { return srv.mgr.rooms[ca.code] === undefined; });
    ok(srv.mgr.count() === 0, 'socket: tidak ada room tersisa');

    // --- room lobby dihapus saat pembuatnya pergi
    var f = await connect(url);
    var cf = await call(f, 'create', { nickname: 'Fira', listed: true });
    ok(JSON.parse((await get('/api/rooms')).body).rooms.length === 1, 'http: room public 1 menunggu');
    f.disconnect();
    await waitFor(function () { return srv.mgr.count() === 0; });
    ok(JSON.parse((await get('/api/rooms')).body).rooms.length === 0 && srv.mgr.count() === 0, 'socket: lobby ditinggal pembuat, room dihapus');
    var g2 = await connect(url);
    ok((await call(g2, 'join', { code: cf.code, nickname: 'Gani' })).error === 'notfound', 'socket: kode room yang sudah dihapus = tidak ada');
    g2.disconnect();
  } finally {
    [a, b, c].forEach(function (s) { if (s) s.disconnect(); });
    await new Promise(function (r) { srv.close(r); });
  }
}

socketTest().catch(function (e) { failN++; console.log('FAIL: socket test error', e && e.message); })
  .then(function () {
    console.log(pass + ' lulus, ' + failN + ' gagal');
    process.exit(failN ? 1 : 0);
  });
