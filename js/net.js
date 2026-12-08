/*
 * Penghubung antara layar (ui.js) dan sumber game.
 * Dua jenis sesi dengan antarmuka yang sama:
 *   Session.solo()    -> mesin game lokal di browser
 *   Session.online()  -> server lewat Socket.IO
 *
 * Antarmuka:
 *   s.view                  data layar (bentuknya sama dengan snapshotFor, plus remaining())
 *   s.on(fn)                fn(type, data). 'change' = view sudah diperbarui, gambar ulang.
 *   s.toggle(bool | 'answer' | 'impossible' | 'off')  s.pick(tid)  s.submit(tokens, cb)  s.impossible(cb)  s.tick()
 * Kejadian (toggle, round, pick, ...) ditahan sampai state berikutnya tiba,
 * supaya saat handler jalan, view sudah yang terbaru.
 */
(function (G) {
  'use strict';

  var EMPTY = {
    you: 0, phase: 'idle', round: 0, totalRounds: 13, cards: [], deckLeft: 0, accuser: null, accused: null,
    candidates: [], deadline: 0, phaseTotal: 0, serverNow: 0, result: null, standings: [], players: [],
    lobbyNames: [], lobbyPlayers: [], need: 2, code: '', listed: false, host: -1, bots: 0, settings: null, canStart: false,
    chars: [], botChars: [], taken: []
  };

  function Base() {
    this.listeners = [];
    this.queue = [];
    this.offset = 0;
    var self = this;
    this.view = {
      remaining: function () { return Math.max(0, this.deadline - (Date.now() + self.offset)); }
    };
    this.apply(EMPTY);
  }
  var B = Base.prototype;

  B.on = function (fn) { this.listeners.push(fn); };
  B.fire = function (type, data) { this.listeners.forEach(function (f) { f(type, data || {}); }); };

  /** Ganti isi view di tempat, supaya referensi lama tetap benar. */
  B.apply = function (snap) {
    var v = this.view;
    Object.keys(v).forEach(function (k) { if (typeof v[k] !== 'function') delete v[k]; });
    Object.keys(EMPTY).forEach(function (k) { v[k] = EMPTY[k]; });
    Object.keys(snap).forEach(function (k) { v[k] = snap[k]; });
    this.offset = snap.serverNow ? snap.serverNow - Date.now() : 0;
  };

  /** State baru tiba: perbarui view, jalankan kejadian yang menunggu, lalu gambar ulang. */
  B.push = function (snap) {
    var prev = this.view.phase;
    // Game baru dari sisi online: hitung mundur 'ready' (kalau ada), atau langsung ronde 1.
    var fresh = ((snap.phase === 'ready' && prev !== 'ready') ||
      (snap.phase === 'observe' && snap.round === 1 && prev !== 'observe' && prev !== 'ready')) &&
      !this.queue.some(function (q) { return q.type === 'newgame'; });
    this.apply(snap);
    var q = this.queue; this.queue = [];
    if (fresh) q.unshift({ type: 'newgame', data: {} });
    for (var i = 0; i < q.length; i++) this.fire(q[i].type, q[i].data);
    this.fire('change');
  };

  // ================= solo =================
  function Solo() {
    Base.call(this);
    var self = this;
    this.mode = 'solo';
    this.observeMs = 90000;
    this.game = new G.Game({ observeMs: this.observeMs, lockMs: G.DELAYS.lock }); // solo: tanpa hitung mundur awal, hanya sebelum menuding
    this.game.on(function (type, d) {
      if (type === 'change') self.push(self.game.snapshotFor(G.Game.HUMAN));
      else self.queue.push({ type: type, data: d });
    });
    // Saat dijeda, sisa waktu berhenti di nilai mesin.
    this.view.remaining = function () {
      return self.game.paused ? self.game.remaining() : Math.max(0, this.deadline - (Date.now() + self.offset));
    };
  }
  Solo.prototype = Object.create(B);
  var S = Solo.prototype;
  /** Jeda dan lanjut (hanya solo). view.paused dipakai layar; hilang sendiri saat state baru tiba. */
  S.pause = function () { if (this.game.pause()) { this.view.paused = true; return true; } return false; };
  S.resume = function () { if (this.game.resume()) { this.push(this.game.snapshotFor(G.Game.HUMAN)); return true; } return false; };
  /** botLevel: 'easy' | 'normal' | 'hard'. Disimpan supaya "Main lagi" memakai tingkat yang sama. */
  S.start = function (observeMs, botLevel) {
    this.game.observeMs = observeMs || 90000;
    this.botLevel = botLevel || 'normal';
    this.game.newGame({ botLevel: this.botLevel });
  };
  S.toggle = function (val) { this.game.setOn(G.Game.HUMAN, val); };
  S.impossible = function (cb) { var r = this.game.declareImpossible(G.Game.HUMAN); if (cb) cb(r); };
  S.pick = function (tid) { this.game.accuse(G.Game.HUMAN, tid); };
  S.submit = function (tokens, cb) {
    var r = this.game.submit(G.Game.HUMAN, tokens);
    if (cb) cb(r);
  };
  S.next = function () { this.game.next(); };
  S.again = function () { this.game.newGame({ botLevel: this.botLevel || 'normal' }); };
  S.stop = function () { this.game.stop(); };
  S.tick = function () { if (this.game.phase !== 'idle') this.game.tick(); };
  S.leave = function () { this.game.stop(); };

  // ================= Blitz solo =================
  // Mode adu cepat melawan bot di browser. Antarmukanya sama dengan Solo, plus kind = 'blitz'.
  var BZ_YOU = 3;
  var BZ_SEATS = [
    { name: 'Bot A', persona: 'honest', human: false },
    { name: 'Bot B', persona: 'bluffer', human: false },
    { name: 'Bot C', persona: 'medium', human: false },
    { name: null, human: true }
  ];
  function BlitzSolo() {
    Base.call(this);
    var self = this;
    this.mode = 'solo';
    this.kind = 'blitz';
    this.game = new G.Blitz();
    this.game.on(function (type, d) {
      if (type === 'change') self.push(self.game.snapshotFor(BZ_YOU));
      else self.queue.push({ type: type, data: d });
    });
    this.view.remaining = function () {
      return self.game.paused ? self.game.remaining() : Math.max(0, this.deadline - (Date.now() + self.offset));
    };
  }
  BlitzSolo.prototype = Object.create(B);
  var Z = BlitzSolo.prototype;
  /** rounds: 10 | 15 | 20, botLevel: 'easy' | 'normal' | 'hard'. Disimpan untuk "Main lagi". */
  Z.start = function (rounds, botLevel, seconds) {
    this.rounds = rounds || 10;
    this.botLevel = botLevel || 'normal';
    this.seconds = seconds || 45;
    this.game.newGame({ seats: BZ_SEATS, rounds: this.rounds, botLevel: this.botLevel, seconds: this.seconds });
  };
  Z.again = function () { this.start(this.rounds, this.botLevel, this.seconds); };
  Z.pause = S.pause;
  Z.resume = function () { if (this.game.resume()) { this.push(this.game.snapshotFor(BZ_YOU)); return true; } return false; };
  Z.submit = function (tokens, cb) { var r = this.game.submit(BZ_YOU, tokens); if (cb) cb(r); };
  Z.next = function () { this.game.next(); };
  Z.stop = function () { this.game.stop(); };
  Z.leave = function () { this.game.stop(); };
  Z.tick = function () { if (this.game.phase !== 'idle') this.game.tick(); };
  Z.toggle = function () {};
  Z.pick = function () {};
  Z.impossible = function (cb) { if (cb) cb({ ok: false, error: 'phase' }); };

  // ================= online =================
  var RECONNECT_TRIES = 15;

  /**
   * ID acak per browser (32 hex), disimpan di localStorage. Server memakainya hanya untuk blokir
   * pemain yang dikeluarkan dari satu room. Hapus data situs = ID baru.
   */
  function browserId() {
    try {
      var v = localStorage.getItem('g24_cid');
      if (/^[a-f0-9]{32}$/.test(v || '')) return v;
      var a = new Uint8Array(16);
      (window.crypto || window.msCrypto).getRandomValues(a);
      v = Array.prototype.map.call(a, function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
      localStorage.setItem('g24_cid', v);
      return v;
    } catch (e) { return ''; }
  }

  function Online() {
    Base.call(this);
    this.mode = 'online';
    this.socket = null;
    this.nick = ''; this.code = ''; this.token = '';
    this.joined = false;       // sudah punya kursi di server
    this.leaving = false;      // pemain sendiri yang keluar
    this.replaced = false;     // kursi diambil koneksi lain
    this.reconnecting = false;
  }
  Online.prototype = Object.create(B);
  var O = Online.prototype;

  function loadSocketScript(cb) {
    if (typeof window.io === 'function') return cb(null);
    if (!G.SERVER && location.protocol !== 'http:' && location.protocol !== 'https:') return cb('file');
    var s = document.createElement('script');
    s.src = (G.SERVER || '') + '/socket.io/socket.io.js';
    s.onload = function () { cb(typeof window.io === 'function' ? null : 'noserver'); };
    s.onerror = function () { cb('noserver'); };
    document.head.appendChild(s);
  }

  /** Buka koneksi. Socket.IO menyambung ulang sendiri kalau putus. cb(err, sock). */
  O.open = function (cb) {
    var self = this;
    loadSocketScript(function (err) {
      if (err) return cb(err);
      var sock = window.io(G.SERVER || undefined, { reconnection: true, reconnectionAttempts: RECONNECT_TRIES, reconnectionDelay: 1000, reconnectionDelayMax: 3000, timeout: 5000 });
      self.socket = sock; self.leaving = false; self.replaced = false; self.reconnecting = false;
      sock.on('state', function (st) { if (self.socket === sock) self.onState(st); });
      sock.on('event', function (e) {
        if (self.socket !== sock || !e || !e.type) return;
        // Emote tidak menunggu state berikutnya. Kejadian lain ditahan sampai state tiba.
        if (e.type === 'emote') self.fire('emote', e.data || {});
        else self.queue.push({ type: e.type, data: e.data || {} });
      });
      sock.on('fail', function (e) { if (e && e.error === 'replaced') self.replaced = true; if (e && e.error === 'kicked') self.kicked = true; });
      sock.on('disconnect', function (reason) { self.onDisconnect(sock, reason); });
      sock.on('connect', function () { if (self.joined && self.socket === sock) self.onReconnect(sock); });
      sock.io.on('reconnect_failed', function () { if (self.socket === sock && self.joined) self.final('lostServer'); });
      cb(null, sock);
    });
  };

  O.dispose = function (sock) { if (this.socket === sock) this.socket = null; sock.disconnect(); };

  /**
   * opts: { mode: 'create' | 'join', code, listed }
   * cb(err): err null = sudah masuk lobby/game. Setelah itu this.code dan this.token terisi.
   */
  O.connect = function (nick, opts, cb) {
    var self = this;
    this.nick = nick; this.code = ''; this.token = ''; this.joined = false;
    this.char = typeof opts.char === 'number' ? opts.char : -1;
    this.open(function (err, sock) {
      if (err) return cb(err);
      var done = false;
      function finish(e) { if (done) return; done = true; if (e) self.dispose(sock); cb(e); }
      sock.on('connect_error', function () { if (!self.joined) finish('noserver'); });
      sock.on('connect', function () {
        if (self.joined || done) return;
        var ev = opts.mode === 'create' ? 'create' : 'join';
        var payload = opts.mode === 'create' ? { nickname: nick, listed: !!opts.listed, cid: browserId() } : { code: opts.code, nickname: nick, cid: browserId() };
        sock.emit(ev, payload, function (r) {
          if (r && r.ok) {
            self.joined = true; self.code = r.code || opts.code || ''; self.token = r.token || ''; self.late = !!r.late;
            if (!r.late) self.sendChar(); // gabung saat main memakai tokoh kursi bot
            finish(null);
          }
          else finish((r && r.error) || 'failed');
        });
      });
    });
  };

  /** Sambung ke kursi lama setelah halaman dimuat ulang. sess: { code, token, nick }. */
  O.resume = function (sess, cb) {
    var self = this;
    this.nick = sess.nick || ''; this.code = sess.code; this.token = sess.token; this.joined = false;
    this.open(function (err, sock) {
      if (err) return cb(err);
      var done = false;
      function finish(e) { if (done) return; done = true; if (e) self.dispose(sock); cb(e); }
      sock.on('connect_error', function () { if (!self.joined) finish('noserver'); });
      sock.on('connect', function () {
        if (self.joined || done) return;
        sock.emit('resume', { code: sess.code, token: sess.token }, function (r) {
          if (r && r.ok) { self.joined = true; self.code = r.code || sess.code; finish(null); }
          else finish((r && r.error) || 'failed');
        });
      });
    });
  };

  O.session = function () { return { code: this.code, token: this.token, nick: this.nick, t: Date.now() }; };

  O.onDisconnect = function (sock, reason) {
    if (this.socket !== sock || this.leaving || !this.joined) return;
    if (reason === 'io client disconnect') return;
    // Server memutus kita (kursi diambil koneksi lain, atau ditolak): tidak ada sambung ulang.
    if (reason === 'io server disconnect') return this.final(this.kicked ? 'kickedMsg' : this.replaced ? 'replacedMsg' : 'lostServer');
    this.reconnecting = true;
    this.fire('reconnecting');
  };

  O.onReconnect = function (sock) {
    var self = this;
    sock.emit('resume', { code: this.code, token: this.token }, function (r) {
      if (self.socket !== sock) return;
      if (r && r.ok) { self.reconnecting = false; self.fire('reconnected'); }
      else self.final('sessionLost');
    });
  };

  /** Sambungan benar-benar hilang. Kembali ke menu dengan pesan. */
  O.final = function (key) {
    var sock = this.socket;
    this.socket = null; this.joined = false; this.reconnecting = false; this.queue = [];
    if (sock) sock.disconnect();
    this.apply({ phase: 'idle', serverNow: 0 });
    this.fire('disconnected', { key: key });
    this.fire('change');
  };

  O.onState = function (st) {
    if (st.phase === 'lobby') {
      this.code = st.code || this.code;
      this.push({
        phase: 'lobby', you: st.you, host: st.host, need: st.need, bots: st.bots, canStart: !!st.canStart,
        lobbyPlayers: st.players.slice(), lobbyNames: st.players.map(function (p) { return p.name; }),
        settings: st.settings, serverNow: st.serverNow, code: st.code || '', listed: !!st.listed,
        botChars: (st.botChars || []).slice(), taken: (st.taken || []).slice()
      });
    } else {
      this.push(st);
    }
  };

  function ackOr(cb) { return function (r) { if (cb) cb(r || { ok: false, error: 'server' }); }; }
  // val: true / false, atau 'answer' | 'impossible' | 'off'.
  O.toggle = function (val) { if (this.socket) this.socket.emit('toggle', typeof val === 'string' ? val : !!val, function () {}); };
  O.impossible = function (cb) {
    if (!this.socket) return cb && cb({ ok: false, error: 'server' });
    this.socket.emit('impossible', null, ackOr(cb));
  };
  O.pick = function (tid) { if (this.socket) this.socket.emit('pick', tid, function () {}); };
  O.submit = function (tokens, cb) {
    if (!this.socket) return cb && cb({ ok: false, error: 'server' });
    this.socket.emit('submit', tokens, ackOr(cb));
  };
  O.settings = function (patch, cb) {
    if (!this.socket) return cb && cb({ ok: false, error: 'server' });
    this.socket.emit('settings', patch, ackOr(cb));
  };
  /** Tuan rumah mengeluarkan pemain pid. Yang dikeluarkan tidak bisa masuk lagi ke room ini. */
  O.kick = function (pid, cb) {
    if (!this.socket) return cb && cb({ ok: false, error: 'server' });
    this.socket.emit('kick', pid, ackOr(cb));
  };
  O.startRoom = function (cb) {
    if (!this.socket) return cb && cb({ ok: false, error: 'server' });
    this.socket.emit('start', null, ackOr(cb));
  };
  /** Pilih tokoh di lobby. Ditolak 'taken' kalau sudah dipakai pemain lain. */
  O.setChar = function (k, cb) {
    this.char = k;
    if (!this.socket) return cb && cb({ ok: false, error: 'server' });
    this.socket.emit('char', k, ackOr(cb));
  };
  /** Kirim pilihan tokoh yang dibawa dari menu. Kalau sudah dipakai orang lain, server memberi tokoh sisa. */
  O.sendChar = function () {
    if (this.socket && this.char >= 0) this.socket.emit('char', this.char, function () {});
  };
  O.emote = function (id, cb) {
    if (!this.socket) return cb && cb({ ok: false, error: 'server' });
    this.socket.emit('emote', id, ackOr(cb));
  };
  /** Setelah game selesai server mengosongkan kursi tapi menyimpan kode 60 detik, jadi join lagi ke kode yang sama. */
  O.again = function (cb) {
    var self = this;
    if (!this.socket) return cb && cb('noserver');
    this.socket.emit('join', { code: this.code, nickname: this.nick, cid: browserId() }, function (r) {
      if (r && r.ok) { self.token = r.token || ''; self.joined = true; self.sendChar(); if (cb) cb(null); }
      else { if (cb) cb((r && r.error) || 'failed'); self.leave(); }
    });
  };
  O.tick = function () {};
  O.next = function () {};
  /** Keluar sekarang. Server langsung melepas kursi (bukan jendela sambung ulang). */
  O.leave = function () {
    var sock = this.socket;
    this.leaving = true; this.joined = false; this.reconnecting = false;
    this.socket = null; this.queue = [];
    if (sock) {
      try { sock.emit('leave', null, function () { sock.disconnect(); }); } catch (e) { /* abaikan */ }
      setTimeout(function () { sock.disconnect(); }, 400);
    }
    this.apply({ phase: 'idle', serverNow: 0 });
    this.fire('change');
  };

  G.Session = {
    solo: function () { return new Solo(); },
    blitz: function () { return new BlitzSolo(); },
    online: function () { return new Online(); }
  };
})(globalThis.G24 = globalThis.G24 || {});
