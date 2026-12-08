/*
 * Satu room: 2 sampai 4 kursi, manusia dan bot (3c).
 * Tidak tahu soal socket: tiap pemain punya fungsi send(event, data).
 * Server otoritatif: klien hanya mengirim aksi, room memanggil mesin game.
 *
 * Pemain manusia = objek `human` di this.humans (pid = indeks). Bot hanya ada di mesin game,
 * duduk setelah semua manusia. Koneksi (connId) boleh berganti lewat resume(token).
 */
'use strict';
var crypto = require('crypto');

var MAX_TOKENS = 24;
var NAME_MAX = 16;
var ROOM_NAME_MAX = 24;
var RATE_MAX = 10, RATE_WINDOW = 1000;   // paling banyak 10 pesan per detik per pemain
var GRACE_MS = 90000;                    // jendela reconnect (sinyal HP bisa hilang lebih dari 45 detik)
var CID_RE = /^[a-f0-9]{32}$/;           // ID acak per browser, dipakai untuk blokir di satu room
var EMOTE_COUNT = 4, EMOTE_COOLDOWN = 3000;
var CHAR_COUNT = 9;                      // jumlah tokoh di js/ui.js (CHARS)
var SPEEDS = { relax: 120000, normal: 90000, fast: 45000 };
var SEC_MIN = 20, SEC_MAX = 180;         // waktu mengamati yang boleh dipilih host (detik)
/** Kelompok kecepatan untuk daftar room dan saringan: dari detik ke 'relax' / 'normal' / 'fast'. */
function speedOf(sec) { return sec >= 105 ? 'relax' : sec <= 60 ? 'fast' : 'normal'; }
var LEAVE_MODES = ['bot', 'continue'];
// Classic: 2 sampai 4 kursi, paling banyak 3 bot. Blitz: 2 sampai 8 kursi, paling banyak 7 bot.
var MODES = { classic: { seats: 4, seconds: 90 }, blitz: { seats: 8, seconds: 45 } };
var BZ_ROUNDS = [10, 15, 20];           // pilihan siap pakai Blitz
var BZ_MIN_ROUNDS = 5, BZ_MAX_ROUNDS = 30; // panjang sendiri, sama dengan js/blitz.js
var BOTS = [
  { name: 'Bot A', persona: 'honest' },
  { name: 'Bot B', persona: 'bluffer' },
  { name: 'Bot C', persona: 'medium' },
  { name: 'Bot D', persona: 'honest' },
  { name: 'Bot E', persona: 'bluffer' },
  { name: 'Bot F', persona: 'medium' },
  { name: 'Bot G', persona: 'honest' }
];

/**
 * Nama room dari host. Kosong = nama bawaan, yang dibuat di browser dari nama host dan bahasa pemain.
 * null = ditolak (bukan teks, atau mirip tautan).
 */
function cleanRoomName(x) {
  if (typeof x !== 'string') return null;
  var s = x.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, ROOM_NAME_MAX).trim();
  if (/(https?:|:\/\/|www\.)/i.test(s)) return null;
  return s;
}

function cleanName(name, pid) {
  var s = typeof name === 'string' ? name : '';
  s = s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, NAME_MAX);
  return s || 'Pemain ' + (pid + 1);
}

/** Bangun ulang token dari jaringan. Hanya field yang dikenal yang disalin. */
function cleanTokens(x) {
  if (!Array.isArray(x) || x.length === 0 || x.length > MAX_TOKENS) return null;
  var out = [];
  for (var i = 0; i < x.length; i++) {
    var t = x[i];
    if (!t || typeof t !== 'object') return null;
    if (t.t === 'num') {
      if (!Number.isInteger(t.v) || !Number.isInteger(t.card)) return null;
      out.push({ t: 'num', v: t.v, card: t.card });
    } else if (t.t === 'op') {
      if (typeof t.v !== 'string') return null;
      out.push({ t: 'op', v: t.v });
    } else if (t.t === '(' || t.t === ')') {
      out.push({ t: t.t });
    } else {
      return null;
    }
  }
  return out;
}

function inRange(v, a, b) { return Number.isInteger(v) && v >= a && v <= b; }

function Room(opts) {
  opts = opts || {};
  this.G = opts.G;
  this.code = opts.code || '';
  this.listed = opts.listed === true; // true = public (tampil di daftar), false = private
  this.clock = opts.clock || function () { return Date.now(); };
  this.graceMs = opts.graceMs || GRACE_MS;
  this.forceObserveMs = opts.observeMs || 0; // dipakai tes. Kosong = ikut pengaturan host.
  this.humans = [];  // { name, token, connId, send, hits, graceUntil, gone, lastEmote }
  this.members = {}; // id koneksi -> human
  // mode = 'classic' atau 'blitz'. seconds = waktu mengamati (Classic) atau waktu satu ronde (Blitz).
  // speed = kelompok waktu, selalu dihitung dari seconds. decks = panjang Classic, rounds = panjang Blitz.
  this.settings = { mode: 'classic', seconds: 90, speed: 'normal', decks: 1, rounds: 10, seats: 2, bots: 0, leaveMode: 'continue', name: '', lateJoin: false };
  // Pemain yang dikeluarkan tuan rumah: { cid, ip, name }. Hanya di memori, hilang bersama room.
  this.blocked = [];
  this.forceRoundMs = opts.roundMs || 0; // dipakai tes untuk Blitz
  // Dua mesin, satu dipakai sesuai mode. this.game selalu menunjuk mesin mode yang sedang dipilih.
  // readyMs / lockMs: hitung mundur sebelum ronde 1 dan sebelum penudingan. Kosong = tanpa jeda (tes).
  this.classic = new this.G.Game({ rng: opts.rng, clock: this.clock, observeMs: this.forceObserveMs || undefined, readyMs: opts.readyMs, lockMs: opts.lockMs });
  this.blitz = new this.G.Blitz({ rng: opts.rng, clock: this.clock, readyMs: opts.readyMs });
  this.classic.on(this.onGame.bind(this));
  this.blitz.on(this.onGame.bind(this));
  this.game = this.classic;
  this.endHandled = false;
  this.finished = false;   // sudah pernah main sampai selesai
  this.idleSince = null;   // dipakai RoomManager untuk menyapu room kosong
}
var R = Room.prototype;

R.running = function () { var ph = this.game.phase; return ph !== 'idle' && ph !== 'end'; };
R.isEmpty = function () { return this.humans.length === 0; };
/** Kursi manusia yang tersedia: kursi total dikurangi bot. */
R.cap = function () { return this.settings.seats - this.settings.bots; };
/**
 * Nomor kursi di mesin. Di lobby = urutan masuk. Saat main, kursi tetap (h.seat), karena pemain yang
 * gabung saat main mengambil kursi bot dan tidak berada di akhir daftar.
 */
R.pidOf = function (h) { return h && h.seat >= 0 ? h.seat : this.humans.indexOf(h); };
R.byPid = function (pid) {
  // Satu kursi bisa punya dua catatan: pemain lama yang pergi, dan orang baru di kursi itu. Yang masih ada didahulukan.
  var old = null;
  for (var i = 0; i < this.humans.length; i++) {
    var h = this.humans[i];
    if (this.pidOf(h) !== pid) continue;
    if (!h.gone) return h;
    old = old || h;
  }
  return old;
};
/**
 * Pemain yang pernah duduk di room ini dan datang lagi lewat kode atau daftar (bukan token):
 * ID browser sama, atau IP sama dengan nama sama. Hanya kursi yang sudah ditinggal (pergi atau putus).
 */
R.findReturning = function (cid, ip, low) {
  var self = this, best = null;
  this.humans.forEach(function (h) {
    if (h.connId !== null || h.pending) return;
    if (!((cid && h.cid === cid) || (ip && h.ip === ip && low && h.reqName === low))) return;
    // Kursi yang sudah dipakai orang baru tidak bisa diambil lagi.
    var now = self.byPid(self.pidOf(h));
    if (now !== h && !now.gone) return;
    if (!best || (best.gone && !h.gone)) best = h;
  });
  return best;
};
/** Masih bisa gabung saat main: tuan rumah mengizinkan dan ada kursi bot. */
R.lateOpen = function () { return this.running() && this.settings.lateJoin && this.game.freeBotSeat() >= 0; };
R.isBlocked = function (meta, name) {
  var low = String(name || '').trim().toLowerCase();
  return this.blocked.some(function (b) {
    return (meta.cid && b.cid === meta.cid) || (meta.ip && b.ip === meta.ip && low && b.name === low);
  });
};
R.alive = function (h) { return !h.gone && (h.connId !== null || h.graceUntil !== null); };
/** Tuan rumah = manusia tersambung yang paling awal masuk. */
R.host = function () {
  for (var i = 0; i < this.humans.length; i++) if (this.humans[i].connId !== null && !this.humans[i].gone) return this.humans[i];
  return null;
};
/** Masih menunggu pemain dan belum penuh. */
R.joinable = function () { return !this.running() && this.humans.length > 0 && this.humans.length < this.cap(); };

/** Data ringkas untuk daftar room. Hanya yang boleh dilihat orang luar. */
R.info = function () {
  var h = this.host() || this.humans[0];
  var chars = this.running() && this.chars ? this.chars : this.seatChars();
  var hc = h ? chars[this.pidOf(h)] : -1; // tokoh tuan rumah, untuk kartu room di daftar
  var out = { code: this.code, name: this.settings.name, host: h ? h.name : '', hostChar: hc >= 0 ? hc : -1, count: this.humans.length, need: this.cap(), speed: this.settings.speed, seconds: this.settings.seconds, mode: this.settings.mode };
  if (this.running()) {
    // Room yang sedang main tetap tampil. late = tombol Gabung boleh menyala.
    out.playing = true; out.round = this.game.round; out.rounds = this.game.totalRounds;
    out.count = this.humans.filter(this.alive).length; out.need = this.game.players.length;
    out.late = this.lateOpen();
  }
  return out;
};

R.nameTaken = function (n) {
  var low = n.toLowerCase();
  return this.humans.some(function (h) { return h.name.toLowerCase() === low; }) ||
    BOTS.some(function (b) { return b.name.toLowerCase() === low; });
};

R.uniqueName = function (name, pid) {
  var base = cleanName(name, pid), n = base, k = 2;
  while (this.nameTaken(n)) { n = base.slice(0, NAME_MAX - 2) + ' ' + k; k++; }
  return n;
};

// ---------- masuk, keluar, sambung ulang ----------

/** meta: { cid, ip } dari koneksi. Dipakai hanya untuk blokir di room ini. */
R.join = function (id, name, send, meta) {
  meta = meta || {};
  var cid = typeof meta.cid === 'string' && CID_RE.test(meta.cid) ? meta.cid : '';
  var ip = typeof meta.ip === 'string' ? meta.ip : '';
  if (this.members[id]) return { ok: false, error: 'joined' };
  if (this.isBlocked({ cid: cid, ip: ip }, cleanName(name, 0))) return { ok: false, error: 'blocked' };
  // Datang lagi ke kursi sendiri: selalu boleh, juga kalau gabung saat main mati.
  var back = this.findReturning(cid, ip, cleanName(name, 0).toLowerCase());
  if (back) return this.rejoin(back, id, send);
  var seat = -1;
  if (this.running()) {
    // Gabung saat main: hanya kalau tuan rumah mengizinkan, dan hanya ke kursi bot.
    if (!this.settings.lateJoin) return { ok: false, error: 'started' };
    seat = this.game.freeBotSeat();
    if (seat < 0) return { ok: false, error: 'full' };
  } else if (this.humans.length >= this.cap()) return { ok: false, error: 'full' };
  var pid = seat >= 0 ? seat : this.humans.length;
  var h = {
    name: this.uniqueName(name, pid), token: crypto.randomBytes(16).toString('hex'),
    connId: id, send: send, hits: [], graceUntil: null, gone: false, lastEmote: -1e9, char: -1,
    cid: cid, ip: ip, reqName: cleanName(name, 0).toLowerCase(), seat: seat, pending: seat >= 0
  };
  if (seat >= 0 && !this.game.reserveSeat(seat, h.name)) return { ok: false, error: 'full' };
  this.humans.push(h);
  this.members[id] = h;
  this.idleSince = null;
  if (seat >= 0) this.broadcastState(); else this.broadcastLobby();
  return { ok: true, pid: pid, code: this.code, token: h.token, late: seat >= 0 };
};

/** Pasang koneksi baru ke kursi lama pemain yang datang lagi (lihat findReturning). Token baru. */
R.rejoin = function (h, id, send) {
  var pid = this.pidOf(h), late = false;
  if (this.running() && h.gone) {
    // Kursi ditinggal: Classic bisa langsung (belum batas ronde) atau di ronde berikutnya, Blitz di ronde berikutnya.
    var r = this.game.rejoinSeat(pid, h.name);
    if (!r) return { ok: false, error: 'full' };
    late = r === 'next';
  }
  h.gone = false; h.graceUntil = null; h.pending = late; h.back = true;
  h.connId = id; h.send = send; h.token = crypto.randomBytes(16).toString('hex');
  this.members[id] = h;
  this.idleSince = null;
  if (this.running()) { if (!late) this.game.setConnected(pid, true); this.broadcastState(); }
  else this.broadcastLobby();
  return { ok: true, pid: pid, code: this.code, token: h.token, late: late, back: true };
};

/**
 * Tuan rumah mengeluarkan pemain (di lobby atau saat main). Yang dikeluarkan tidak bisa masuk lagi ke room ini:
 * ID browser-nya, atau IP yang sama dengan nama yang sama, diblokir. Ini pagar, bukan larangan sungguhan (belum ada akun).
 * Mengembalikan connId supaya pemanggil bisa memutus koneksinya.
 */
R.kick = function (id, pid) {
  var me = this.members[id];
  if (!me) return { ok: false, error: 'notjoined' };
  if (this.limited(me)) return { ok: false, error: 'rate' };
  if (me !== this.host()) return { ok: false, error: 'notHost' };
  if (!Number.isInteger(pid)) return { ok: false, error: 'bad' };
  var h = this.byPid(pid);
  if (!h || h.gone) return { ok: false, error: 'bad' };
  if (h === me) return { ok: false, error: 'self' };
  this.blocked.push({ cid: h.cid, ip: h.ip, name: h.reqName });
  var conn = h.connId;
  if (conn !== null) {
    if (h.send) h.send('event', { type: 'kicked', data: {} });
    delete this.members[conn];
  }
  h.connId = null; h.send = null; h.graceUntil = null;
  // Kabar dulu, lalu state baru: klien menahan kejadian sampai state berikutnya tiba.
  this.sendAll('event', { type: 'kick', data: { name: h.name } });
  this.remove(h);
  return { ok: true, connId: conn };
};

R.findToken = function (token) {
  if (typeof token !== 'string') return null;
  var a = Buffer.from(token);
  if (a.length !== 32) return null;
  var found = null;
  this.humans.forEach(function (h) {
    if (crypto.timingSafeEqual(a, Buffer.from(h.token))) found = h;
  });
  return found;
};

/** Pasang koneksi baru ke kursi lama. Koneksi lama (kalau masih hidup) diputus oleh pemanggil. */
R.resume = function (id, token, send) {
  if (this.members[id]) return { ok: false, error: 'joined' };
  var h = this.findToken(token);
  if (!h || h.gone) return { ok: false, error: 'badtoken' };
  var kicked = null;
  if (h.connId !== null) { kicked = h.connId; delete this.members[kicked]; }
  h.connId = id; h.send = send; h.graceUntil = null;
  this.members[id] = h;
  var pid = this.pidOf(h);
  if (this.running()) { this.game.setConnected(pid, true); this.broadcastState(); }
  else this.broadcastLobby();
  return { ok: true, pid: pid, code: this.code, kicked: kicked };
};

/** Pemain menekan keluar. Pergi sekarang juga. */
R.leave = function (id) {
  var h = this.members[id];
  if (!h) return false;
  delete this.members[id];
  h.connId = null; h.send = null; h.graceUntil = null;
  this.remove(h);
  return true;
};

/** Koneksi putus. Kursi ditahan selama jendela reconnect. */
R.drop = function (id) {
  var h = this.members[id];
  if (!h) return;
  delete this.members[id];
  h.connId = null; h.send = null; h.graceUntil = this.clock() + this.graceMs;
  if (this.running()) { this.game.setConnected(this.pidOf(h), false); this.broadcastState(); }
  else this.broadcastLobby();
};

/** Pemain pergi untuk selamanya. Di lobby kursinya dihapus. Di tengah game dia diganti di batas ronde. */
R.remove = function (h) {
  if (this.running() && h.pending) {
    // Belum sempat duduk (gabung saat main): kursi dilepas lagi, tidak ada yang berubah di meja.
    // Pemain lama yang batal kembali tetap tercatat (pergi), supaya kursinya masih bisa diambil lagi nanti.
    this.game.cancelSeat(h.seat);
    h.pending = false;
    if (h.back) h.gone = true;
    else this.humans.splice(this.humans.indexOf(h), 1);
    if (!this.humans.some(this.alive)) this.reset();
    else this.broadcastState();
  } else if (this.running()) {
    h.gone = true;
    this.game.leave(this.pidOf(h));
    if (!this.humans.some(this.alive)) this.reset();
    else this.broadcastState();
  } else {
    var i = this.humans.indexOf(h);
    if (i >= 0) this.humans.splice(i, 1);
    this.broadcastLobby();
  }
};

R.reset = function () {
  this.humans = [];
  this.members = {};
  this.game.stop();
};

R.tick = function () {
  var now = this.clock(), self = this;
  var expired = this.humans.filter(function (h) { return h.graceUntil !== null && now >= h.graceUntil; });
  expired.forEach(function (h) { h.graceUntil = null; self.remove(h); });
  if (this.running()) this.game.tick();
};

// ---------- pengaturan dan mulai (hanya tuan rumah) ----------

R.limited = function (h) {
  var now = this.clock();
  h.hits = h.hits.filter(function (t) { return now - t < RATE_WINDOW; });
  if (h.hits.length >= RATE_MAX) return true;
  h.hits.push(now);
  return false;
};

R.hostCheck = function (id) {
  var h = this.members[id];
  if (!h) return { err: 'notjoined' };
  if (this.limited(h)) return { err: 'rate' };
  if (h !== this.host()) return { err: 'notHost' };
  if (this.running()) return { err: 'started' };
  return { h: h };
};

R.setSettings = function (id, p) {
  var c = this.hostCheck(id);
  if (c.err) return { ok: false, error: c.err };
  if (!p || typeof p !== 'object') return { ok: false, error: 'bad' };
  var s = Object.assign({}, this.settings), listed = this.listed;
  // Ganti mode: waktu kembali ke bawaan mode itu, dan kursi Classic dibatasi 4.
  if (p.mode !== undefined) {
    if (typeof p.mode !== 'string' || !MODES.hasOwnProperty(p.mode)) return { ok: false, error: 'bad' };
    if (p.mode !== s.mode) {
      s.mode = p.mode;
      s.seconds = MODES[s.mode].seconds;
      if (s.seats > MODES[s.mode].seats) s.seats = MODES[s.mode].seats;
      // Bot dikurangi dulu supaya manusia yang sudah di lobby tetap kebagian kursi.
      var keep = Math.max(1, this.humans.length);
      if (s.bots > s.seats - keep) s.bots = Math.max(0, s.seats - keep);
    }
  }
  var maxSeats = MODES[s.mode].seats;
  // `speed` (pilihan siap pakai) dan `seconds` (detik sendiri). Kalau keduanya dikirim, `seconds` yang dipakai.
  if (p.speed !== undefined) { if (typeof p.speed !== 'string' || !SPEEDS.hasOwnProperty(p.speed)) return { ok: false, error: 'bad' }; s.seconds = SPEEDS[p.speed] / 1000; }
  if (p.seconds !== undefined) { if (!inRange(p.seconds, SEC_MIN, SEC_MAX)) return { ok: false, error: 'bad' }; s.seconds = p.seconds; }
  s.speed = speedOf(s.seconds);
  if (p.decks !== undefined) { if (!inRange(p.decks, 1, 3)) return { ok: false, error: 'bad' }; s.decks = p.decks; }
  if (p.rounds !== undefined) { if (!inRange(p.rounds, BZ_MIN_ROUNDS, BZ_MAX_ROUNDS)) return { ok: false, error: 'bad' }; s.rounds = p.rounds; }
  if (p.seats !== undefined) { if (!inRange(p.seats, 2, maxSeats)) return { ok: false, error: 'bad' }; s.seats = p.seats; }
  if (p.bots !== undefined) { if (!inRange(p.bots, 0, maxSeats - 1)) return { ok: false, error: 'bad' }; s.bots = p.bots; }
  if (p.leaveMode !== undefined) { if (LEAVE_MODES.indexOf(p.leaveMode) < 0) return { ok: false, error: 'bad' }; s.leaveMode = p.leaveMode; }
  if (p.listed !== undefined) { if (typeof p.listed !== 'boolean') return { ok: false, error: 'bad' }; listed = p.listed; }
  if (p.lateJoin !== undefined) { if (typeof p.lateJoin !== 'boolean') return { ok: false, error: 'bad' }; s.lateJoin = p.lateJoin; }
  if (p.name !== undefined) { var rn = cleanRoomName(p.name); if (rn === null) return { ok: false, error: 'badname' }; s.name = rn; }
  if (s.bots > s.seats - 1) return { ok: false, error: 'bad' };
  if (s.bots === 0) s.leaveMode = 'continue'; // tanpa bot tidak ada yang bisa mengganti
  if (s.mode === 'blitz') s.leaveMode = 'continue'; // Blitz: yang keluar tidak diganti bot
  if (this.humans.length > s.seats - s.bots) return { ok: false, error: 'toomany' };
  this.settings = s;
  this.listed = listed;
  this.game = s.mode === 'blitz' ? this.blitz : this.classic;
  this.broadcastLobby();
  return { ok: true };
};

/** Pemain memilih tokoh di lobby. Tokoh yang sudah dipakai manusia lain ditolak. */
R.setChar = function (id, k) {
  var h = this.members[id];
  if (!h) return { ok: false, error: 'notjoined' };
  if (this.limited(h)) return { ok: false, error: 'rate' };
  if (this.running()) return { ok: false, error: 'started' };
  if (!inRange(k, 0, CHAR_COUNT - 1)) return { ok: false, error: 'bad' };
  if (this.humans.some(function (x) { return x !== h && x.char === k; })) return { ok: false, error: 'taken' };
  h.char = k;
  this.broadcastLobby();
  return { ok: true };
};

/**
 * Tokoh tiap kursi: manusia dulu (sesuai urutan pid), lalu bot.
 * Manusia yang belum memilih dan bot mendapat tokoh sisa. Tidak ada yang dobel.
 */
R.seatChars = function () {
  var used = {}, out = [], st = this.settings, n = this.humans.length + st.bots, i;
  this.humans.forEach(function (h) { if (h.char >= 0 && !used[h.char]) used[h.char] = true; });
  var seed = 0;
  for (i = 0; i < this.code.length; i++) seed += this.code.charCodeAt(i);
  var next = seed % CHAR_COUNT;
  function free() {
    for (var t = 0; t < CHAR_COUNT; t++) {
      var k = (next + t) % CHAR_COUNT;
      if (!used[k]) { used[k] = true; next = (k + 1) % CHAR_COUNT; return k; }
    }
    return 0;
  }
  var claimed = {};
  for (i = 0; i < n; i++) {
    var h = this.humans[i];
    if (h && h.char >= 0 && !claimed[h.char]) { claimed[h.char] = true; out.push(h.char); }
    else out.push(-1);
  }
  for (i = 0; i < n; i++) if (out[i] < 0) out[i] = free();
  return out;
};

R.startBy = function (id) {
  var c = this.hostCheck(id);
  if (c.err) return { ok: false, error: c.err };
  if (this.humans.length < 1 || this.humans.length + this.settings.bots < 2) return { ok: false, error: 'needplayers' };
  this.start();
  return { ok: true };
};

R.start = function () {
  var self = this, st = this.settings;
  var seats = this.humans.map(function (h, i) { h.seat = i; h.pending = false; return { human: true, name: h.name }; });
  for (var i = 0; i < st.bots; i++) seats.push({ human: false, name: BOTS[i].name, persona: BOTS[i].persona });
  this.endHandled = false;
  this.chars = this.seatChars(); // tetap selama game, bot pengganti memakai tokoh kursinya
  this.game = st.mode === 'blitz' ? this.blitz : this.classic;
  if (st.mode === 'blitz') {
    // Bot online selalu tingkat Normal, sama seperti Classic.
    this.game.newGame({ seats: seats, rounds: st.rounds, seconds: st.seconds, roundMs: this.forceRoundMs || undefined, botLevel: 'normal' });
  } else {
    this.game.observeMs = this.forceObserveMs || st.seconds * 1000;
    this.game.newGame({ seats: seats, decks: st.decks, leaveMode: st.leaveMode });
  }
  this.humans.forEach(function (h, pid) { if (h.connId === null) self.game.setConnected(pid, false); });
  this.broadcastState();
};

// ---------- aksi dalam game ----------

/** Aksi dari klien. Selalu mengembalikan objek kecil, tidak pernah melempar error. */
R.action = function (id, type, payload) {
  var h = this.members[id];
  if (!h) return { ok: false, error: 'notjoined' };
  if (this.limited(h)) return { ok: false, error: 'rate' };
  if (!this.running()) return { ok: false, error: 'phase' };
  var g = this.game, pid = this.pidOf(h);
  // Gabung saat main: kursinya masih dipakai bot sampai batas ronde. Hanya emote yang boleh.
  if (h.pending && type !== 'emote') return { ok: false, error: 'wait' };
  try {
    // Blitz tidak punya saklar, tudingan, atau Mustahil.
    if (g === this.blitz && (type === 'toggle' || type === 'pick' || type === 'impossible')) return { ok: false, error: 'phase' };
    if (type === 'toggle') {
      // true / false (cara lama), atau 'answer' | 'impossible' | 'off'.
      if (typeof payload !== 'boolean' && payload !== 'answer' && payload !== 'impossible' && payload !== 'off') return { ok: false, error: 'bad' };
      return { ok: g.setOn(pid, payload) };
    }
    if (type === 'impossible') {
      // Yang dituding bilang kartu ini mustahil.
      return g.declareImpossible(pid);
    }
    if (type === 'pick') {
      if (!Number.isInteger(payload)) return { ok: false, error: 'bad' };
      return { ok: g.accuse(pid, payload) };
    }
    if (type === 'submit') {
      var toks = cleanTokens(payload);
      if (!toks) return { ok: false, error: 'syntax' };
      var r = g.submit(pid, toks);
      if (!r.ok) return { ok: false, error: r.error };
      var out = { ok: true, is24: !!r.is24, value: this.G.Frac.toString(r.value) };
      if (r.wait) out.wait = r.wait;        // Blitz: bukan 24, tunggu sebelum kirim lagi
      if (r.points) out.points = r.points;  // Blitz: skor yang didapat
      return out;
    }

    if (type === 'emote') return this.emote(h, pid, payload);
    return { ok: false, error: 'bad' };
  } catch (e) {
    return { ok: false, error: 'server' };
  }
};

R.emote = function (h, pid, id) {
  if (!inRange(id, 0, EMOTE_COUNT - 1)) return { ok: false, error: 'bad' };
  var now = this.clock();
  if (now - h.lastEmote < EMOTE_COOLDOWN) return { ok: false, error: 'cooldown' };
  h.lastEmote = now;
  this.sendAll('event', { type: 'emote', data: { pid: pid, id: id } });
  return { ok: true };
};

// ---------- kirim ke pemain ----------

R.sendAll = function (ev, data) {
  this.humans.forEach(function (h) { if (h.connId !== null && h.send) h.send(ev, data); });
};

R.lobbyState = function (h) {
  var st = this.settings, host = this.host(), chars = this.seatChars(), nh = this.humans.length;
  return {
    phase: 'lobby', you: this.pidOf(h), host: host ? this.pidOf(host) : -1, need: this.cap(), bots: st.bots,
    players: this.humans.map(function (x, i) { return { name: x.name, connected: x.connId !== null, char: chars[i] }; }),
    botChars: chars.slice(nh),
    taken: this.humans.filter(function (x) { return x !== h && x.char >= 0; }).map(function (x) { return x.char; }),
    settings: { mode: st.mode, speed: st.speed, seconds: st.seconds, decks: st.decks, rounds: st.rounds, seats: st.seats, bots: st.bots, leaveMode: st.leaveMode, listed: this.listed, name: st.name, lateJoin: st.lateJoin },
    canStart: this.humans.length >= 1 && this.humans.length + st.bots >= 2,
    serverNow: this.clock(), code: this.code, listed: this.listed
  };
};

R.broadcastLobby = function () {
  var self = this;
  this.humans.forEach(function (h) { if (h.connId !== null && h.send) h.send('state', self.lobbyState(h)); });
};

R.broadcastState = function () {
  var self = this;
  var chars = (this.chars || []).slice(), host = this.host();
  this.humans.forEach(function (h) {
    if (h.connId === null || !h.send) return;
    var pid = self.pidOf(h), snap = self.game.snapshotFor(pid);
    snap.chars = chars;
    snap.host = host ? self.pidOf(host) : -1; // tuan rumah bisa mengeluarkan pemain saat main
    if (h.pending) {
      // Masih menunggu batas ronde. Kursinya masih dipakai bot, dan pilihan lampu bot itu rahasia.
      snap.lateWait = true;
      if (snap.players && snap.players[pid]) delete snap.players[pid].claim;
    }
    h.send('state', snap);
  });
  if (this.game.phase === 'end' && !this.endHandled) {
    // Game selesai: kursi dikosongkan, tapi kode room hidup sebentar supaya "Main lagi" bisa masuk lagi.
    this.endHandled = true;
    this.finished = true;
    this.humans = [];
    this.members = {};
  }
};

/** Kejadian mesin -> pesan 'event' kecil. Hanya data yang boleh dilihat semua. */
R.onGame = function (type, d, g) {
  if (type === 'change') { this.broadcastState(); return; }
  if (type === 'joined') {
    // Pemain yang gabung saat main sekarang duduk di kursinya.
    var jh = this.byPid(d.pid);
    if (jh) jh.pending = false;
  }
  var data = null;
  if (type === 'round') data = { round: g.round };
  else if (type === 'toggle') data = { pid: d.pid, on: d.on };
  else if (type === 'lock') data = { accuser: g.accuser };
  else if (type === 'unlock') data = {};
  else if (type === 'pick') data = { accuser: g.accuser };
  else if (type === 'prove') data = { accuser: g.accuser, accused: g.accused };
  else if (type === 'result' || type === 'end') data = {};
  else if (type === 'connection') data = { pid: d.pid, connected: d.connected };
  else if (type === 'replaced' || type === 'out' || type === 'joined') data = { pid: d.pid };
  else if (type === 'solve') data = { pid: d.pid, points: d.points, first: !!d.first }; // Blitz: rumusnya tidak dikirim
  else if (type === 'cut') data = { pid: d.pid, left: d.left };
  if (data) this.sendAll('event', { type: type, data: data });
};

module.exports = {
  Room: Room, cleanTokens: cleanTokens, cleanName: cleanName,
  SEC_MIN: SEC_MIN, SEC_MAX: SEC_MAX, speedOf: speedOf,
  SPEEDS: SPEEDS, BOTS: BOTS, MODES: MODES, BZ_ROUNDS: BZ_ROUNDS, BZ_MIN_ROUNDS: BZ_MIN_ROUNDS, BZ_MAX_ROUNDS: BZ_MAX_ROUNDS, GRACE_MS: GRACE_MS, EMOTE_COOLDOWN: EMOTE_COOLDOWN, CHAR_COUNT: CHAR_COUNT
};
