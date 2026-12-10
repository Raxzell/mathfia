/*
 * RoomManager: banyak room, tiap room punya kode 5 karakter.
 * Tidak tahu soal socket. Pemanggil (index.js) mengirim id koneksi, IP, dan fungsi send.
 */
'use strict';
var crypto = require('crypto');
var Room = require('./room').Room;

// Tanpa 0/O, 1/I, dan L supaya tidak tertukar saat dibaca atau diketik.
var ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var CODE_LEN = 5;
var CODE_RE = new RegExp('^[' + ALPHABET + ']{' + CODE_LEN + '}$');
var MAX_ROOMS = 200;
var FINISHED_TTL = 60000;                         // room yang sudah selesai main hidup 60 detik tanpa orang
var FAIL_MAX = 10, FAIL_WINDOW = 60000;           // tebakan kode gagal per IP
var CREATE_MAX = 10, CREATE_WINDOW = 60000;       // buat room per IP
var LIST_MAX = 60, LIST_WINDOW = 60000;           // lihat daftar per IP

/** Pembatas sederhana: paling banyak `max` kejadian dalam `windowMs` per kunci. */
function makeLimiter(max, windowMs, clock) {
  var hits = {};
  function recent(key) {
    var now = clock();
    var a = (hits[key] || []).filter(function (t) { return now - t < windowMs; });
    if (a.length) hits[key] = a; else delete hits[key];
    return a;
  }
  return {
    count: function (key) { return recent(key).length; },
    add: function (key) { var a = recent(key); a.push(clock()); hits[key] = a; },
    hit: function (key) { var a = recent(key); if (a.length >= max) return false; a.push(clock()); hits[key] = a; return true; },
    blocked: function (key) { return recent(key).length >= max; },
    prune: function () { Object.keys(hits).forEach(recent); }
  };
}

function Manager(opts) {
  opts = opts || {};
  this.G = opts.G;
  this.clock = opts.clock || function () { return Date.now(); };
  this.rng = opts.rng;
  this.observeMs = opts.observeMs;
  this.readyMs = opts.readyMs;
  this.lockMs = opts.lockMs;
  this.graceMs = opts.graceMs;
  this.rooms = {};  // kode -> Room
  this.byConn = {}; // id koneksi -> kode
  this.failLimit = makeLimiter(FAIL_MAX, FAIL_WINDOW, this.clock);
  this.createLimit = makeLimiter(CREATE_MAX, CREATE_WINDOW, this.clock);
  this.listLimit = makeLimiter(LIST_MAX, LIST_WINDOW, this.clock);
}
var M = Manager.prototype;

M.count = function () { return Object.keys(this.rooms).length; };

M.newCode = function () {
  for (var tries = 0; tries < 50; tries++) {
    var c = '';
    for (var i = 0; i < CODE_LEN; i++) c += ALPHABET.charAt(crypto.randomInt(ALPHABET.length));
    if (!this.rooms[c]) return c;
  }
  return null;
};

/** Ubah masukan pemain jadi kode baku, atau null kalau bentuknya salah. */
M.normalize = function (code) {
  if (typeof code !== 'string') return null;
  var c = code.trim().toUpperCase();
  return CODE_RE.test(c) ? c : null;
};

M.roomOf = function (connId) {
  var code = this.byConn[connId];
  var room = code ? this.rooms[code] : null;
  return room && room.members[connId] ? room : null;
};

M.create = function (connId, ip, nickname, listed, send, cid) {
  if (this.roomOf(connId)) return { ok: false, error: 'joined' };
  if (!this.createLimit.hit(ip)) return { ok: false, error: 'rate' };
  if (this.count() >= MAX_ROOMS) return { ok: false, error: 'busy' };
  var code = this.newCode();
  if (!code) return { ok: false, error: 'busy' };
  var room = new Room({ G: this.G, code: code, listed: listed === true, clock: this.clock, rng: this.rng,
    observeMs: this.observeMs, readyMs: this.readyMs, lockMs: this.lockMs, graceMs: this.graceMs });
  this.rooms[code] = room;
  var r = room.join(connId, nickname, send, { cid: cid, ip: ip });
  if (!r.ok) { delete this.rooms[code]; return r; }
  this.byConn[connId] = code;
  return r;
};

/**
 * Kode yang bentuknya 5 huruf atau angka tapi memuat 0, O, 1, I, atau L tidak mungkin ada.
 * Pemain tidak perlu tahu aturan alfabet itu, jadi jawabannya sama dengan kode yang tidak ditemukan.
 * 'badcode' hanya untuk isian yang jelas bukan kode (terlalu pendek, panjang, atau berisi simbol).
 */
M.badCodeError = function (code) {
  return typeof code === 'string' && /^[A-Za-z0-9]{5}$/.test(code.trim()) ? 'notfound' : 'badcode';
};

M.join = function (connId, ip, code, nickname, send, cid) {
  if (this.roomOf(connId)) return { ok: false, error: 'joined' };
  if (this.failLimit.blocked(ip)) return { ok: false, error: 'rate' };
  var c = this.normalize(code);
  if (!c) { this.failLimit.add(ip); return { ok: false, error: this.badCodeError(code) }; }
  var room = this.rooms[c];
  if (!room) { this.failLimit.add(ip); return { ok: false, error: 'notfound' }; }
  var r = room.join(connId, nickname, send, { cid: cid, ip: ip });
  if (r.ok) this.byConn[connId] = c;
  return r;
};

/** Tuan rumah mengeluarkan pemain. Hasilnya memuat connId yang harus diputus pemanggil. */
M.kick = function (connId, pid) {
  var room = this.roomOf(connId);
  if (!room) return { ok: false, error: 'notjoined' };
  var r = room.kick(connId, pid);
  if (r.ok && r.connId) delete this.byConn[r.connId];
  return r;
};

/** Sambung ulang ke kursi lama lewat token. Hasilnya memuat `kicked` kalau ada koneksi lama yang harus diputus. */
M.resume = function (connId, ip, code, token, send) {
  if (this.roomOf(connId)) return { ok: false, error: 'joined' };
  if (this.failLimit.blocked(ip)) return { ok: false, error: 'rate' };
  var c = this.normalize(code);
  if (!c) { this.failLimit.add(ip); return { ok: false, error: this.badCodeError(code) }; }
  var room = this.rooms[c];
  if (!room) { this.failLimit.add(ip); return { ok: false, error: 'notfound' }; }
  var r = room.resume(connId, token, send);
  if (!r.ok) { if (r.error === 'badtoken') this.failLimit.add(ip); return r; }
  this.byConn[connId] = c;
  if (r.kicked) delete this.byConn[r.kicked];
  return r;
};

/** Pemain menekan keluar: pergi sekarang. */
M.leave = function (connId) {
  var room = this.roomOf(connId);
  if (room) room.leave(connId);
  delete this.byConn[connId];
};

/** Koneksi putus: kursi ditahan selama jendela reconnect. */
M.drop = function (connId) {
  var room = this.roomOf(connId);
  if (room) room.drop(connId);
  delete this.byConn[connId];
};

/**
 * Daftar room public: yang menunggu pemain dulu, lalu yang sedang main (supaya terlihat ramai).
 * Room yang sedang main hanya bisa dimasuki kalau tuan rumah mengizinkan gabung saat main (info.late).
 */
M.list = function () {
  var self = this;
  var rooms = Object.keys(this.rooms).map(function (c) { return self.rooms[c]; }).filter(function (r) { return r.listed; });
  var open = rooms.filter(function (r) { return r.joinable(); });
  var playing = rooms.filter(function (r) { return r.running() && r.humans.some(r.alive); });
  playing.sort(function (a, b) { return (b.lateOpen() ? 1 : 0) - (a.lateOpen() ? 1 : 0); });
  return open.concat(playing).map(function (r) { return r.info(); });
};

/** Jalankan timer semua room, lalu sapu room kosong. */
M.tick = function () {
  var now = this.clock(), self = this;
  Object.keys(this.rooms).forEach(function (c) {
    var room = self.rooms[c];
    room.tick();
    if (!room.isEmpty()) { room.idleSince = null; return; }
    if (room.idleSince === null) room.idleSince = now;
    // Room yang belum pernah selesai main langsung dihapus. Yang sudah selesai hidup 60 detik.
    if (now - room.idleSince >= (room.finished ? FINISHED_TTL : 0)) delete self.rooms[c];
  });
  Object.keys(this.byConn).forEach(function (id) { if (!self.rooms[self.byConn[id]]) delete self.byConn[id]; });
  this.failLimit.prune(); this.createLimit.prune(); this.listLimit.prune();
};

module.exports = {
  Manager: Manager, makeLimiter: makeLimiter, ALPHABET: ALPHABET, CODE_LEN: CODE_LEN,
  MAX_ROOMS: MAX_ROOMS, FINISHED_TTL: FINISHED_TTL, FAIL_MAX: FAIL_MAX, CREATE_MAX: CREATE_MAX
};
