/*
 * Mesin mode Blitz (adu cepat). Tidak menyentuh layar dan tidak tahu soal jaringan, seperti game.js.
 * Semua pemain mengerjakan 4 kartu yang sama. Yang benar dapat skor: makin cepat makin besar.
 * Tidak ada saklar, tuding, atau tombol Mustahil: kartu selalu bisa jadi 24.
 * Fase: idle -> (ready) -> play -> result -> play ... -> end   (ready hanya kalau readyMs lebih dari 0)
 */
(function (G) {
  'use strict';

  var T_ROUND = 45000;   // waktu satu ronde (bawaan)
  var T_FLOOR = 10000;   // tiap jawaban benar memotong sisa waktu, tapi tidak di bawah ini
  var TIME_OPTIONS = [30, 45, 60];       // pilihan waktu di solo (detik)
  var MIN_SEC = 20, MAX_SEC = 180;       // batas waktu sendiri (nanti untuk online)
  var T_RESULT = 5000;   // hasil ronde tampil sebelum ronde berikutnya
  var T_WRONG = 1500;    // jeda setelah kirim rumus yang bukan 24
  var MIN_SEATS = 2, MAX_SEATS = 8;
  var ROUND_OPTIONS = [10, 15, 20];      // pilihan siap pakai
  var MIN_ROUNDS = 5, MAX_ROUNDS = 30;   // panjang sendiri
  var MIN_POINTS = 10, MAX_POINTS = 100, FIRST_BONUS = 0.2;
  var T_READY = 3000;    // hitung mundur sebelum ronde 1. Mesin bawaannya 0; UI dan server memakai angka ini.

  // Bot per tingkat: peluang nemu dan rentang detik nemu (untuk ronde 45 detik, diskala kalau beda).
  var LEVELS = {
    easy: { find: 0.55, t: [16, 42] },
    normal: { find: 0.75, t: [10, 32] },
    hard: { find: 0.9, t: [6, 22] }
  };
  // Sedikit beda antar bot supaya tidak selalu sama cepat.
  var PERSONA_SPEED = { honest: 1, bluffer: 0.9, medium: 1.1 };

  function rand(rng, a, b) { return a + rng() * (b - a); }

  /** Skor untuk benar setelah ms dari awal ronde. Yang pertama dapat tambahan 20%. */
  function pointsFor(ms, roundMs, first) {
    var p = Math.max(MIN_POINTS, Math.round(MAX_POINTS * (1 - ms / roundMs)));
    return first ? Math.round(p * (1 + FIRST_BONUS)) : p;
  }

  function Blitz(opts) {
    opts = opts || {};
    this.rng = opts.rng || Math.random;
    this.clock = opts.clock || function () { return Date.now(); };
    this.listeners = [];
    this.phase = 'idle';
    this.readyMs = opts.readyMs > 0 ? opts.readyMs : 0; // 0 = ronde 1 langsung mulai
    this.paused = false; this.pausedAt = 0;
    this.players = [];
    this.totalRounds = ROUND_OPTIONS[0];
    this.roundMs = T_ROUND;
  }
  var P = Blitz.prototype;

  P.on = function (fn) { this.listeners.push(fn); };
  P.emit = function (type, data) {
    var self = this;
    this.listeners.forEach(function (f) { f(type, data || {}, self); });
  };

  P.setTimer = function (ms) {
    var now = this.clock();
    this.phaseStart = now;
    this.phaseTotal = ms;
    this.deadline = now + ms;
  };
  P.remaining = function () { return Math.max(0, this.deadline - (this.paused ? this.pausedAt : this.clock())); };

  /**
   * Mulai game baru.
   * cfg.seats    [{name, human, persona}] 2..8 kursi
   * cfg.rounds   10 | 15 | 20 (bawaan 10)
   * cfg.botLevel 'easy' | 'normal' | 'hard'
   * cfg.seconds  waktu per ronde dalam detik, 20 sampai 180 (bawaan 45)
   * cfg.roundMs  waktu per ronde dalam ms (untuk tes; menang atas seconds)
   */
  P.newGame = function (cfg) {
    cfg = cfg || {};
    var seats = cfg.seats;
    if (!Array.isArray(seats) || seats.length < MIN_SEATS || seats.length > MAX_SEATS) throw new Error('seats');
    var rounds = cfg.rounds === undefined ? ROUND_OPTIONS[0] : cfg.rounds;
    if (!Number.isInteger(rounds) || rounds < MIN_ROUNDS || rounds > MAX_ROUNDS) throw new Error('rounds');
    this.totalRounds = rounds;
    if (cfg.seconds !== undefined && (!Number.isInteger(cfg.seconds) || cfg.seconds < MIN_SEC || cfg.seconds > MAX_SEC)) throw new Error('seconds');
    this.roundMs = cfg.roundMs || (cfg.seconds ? cfg.seconds * 1000 : T_ROUND);
    this.botLevel = LEVELS[cfg.botLevel] ? cfg.botLevel : 'normal';
    this.players = seats.map(function (s, i) {
      var human = !!s.human;
      return {
        id: i, name: s.name === undefined ? null : s.name, human: human,
        persona: human ? null : (s.persona || 'medium'),
        score: 0, solves: 0, solved: false, solvedMs: 0, gained: 0, wrongUntil: 0, plan: null,
        out: false, connected: true
      };
    });
    this.round = 0;
    this.deck = [];
    this.result = null;
    this.paused = false; this.pausedAt = 0;
    this.emit('newgame');
    if (this.readyMs > 0) this.startReady(); else this.startRound();
  };

  /** Hitung mundur sebelum ronde 1, supaya semua pemain siap saat kartu muncul. Belum ada kartu. */
  P.startReady = function () {
    this.phase = 'ready';
    this.cards = []; this.solution = null;
    this.firstPid = null; this.cut = false; this.result = null;
    this.setTimer(this.readyMs);
    this.emit('ready');
    this.emit('change');
  };

  P.stop = function () {
    this.phase = 'idle';
    this.paused = false; this.pausedAt = 0;
    this.emit('change');
  };

  /** 4 kartu acak yang pasti bisa jadi 24. Dek dikocok ulang kalau habis, jadi ronde bisa sebanyak apa pun. */
  P.drawHand = function () {
    for (var tries = 0; tries < 400; tries++) {
      if (this.deck.length < 4) this.deck = G.Deck.shuffle(G.Deck.makeDeck(), this.rng === Math.random ? null : this.rng);
      var hand = this.deck.splice(0, 4), sol = G.Solver.solve(hand);
      if (sol) return { cards: hand, solution: sol };
    }
    // Hampir mustahil terjadi (sekitar 4 dari 5 tangan bisa). Cadangan yang pasti bisa: 6 x 2 + 6 x 2.
    var safe = [{ rank: '6', suit: 'H', id: '6H' }, { rank: '2', suit: 'S', id: '2S' }, { rank: '6', suit: 'D', id: '6D' }, { rank: '2', suit: 'C', id: '2C' }];
    return { cards: safe, solution: G.Solver.solve(safe) };
  };

  P.startRound = function () {
    var self = this;
    this.round++;
    var h = this.drawHand();
    this.cards = h.cards;
    this.solution = h.solution;
    this.phase = 'play';
    this.setTimer(this.roundMs);
    this.roundStart = this.phaseStart;
    this.firstPid = null;
    this.cut = false;
    this.result = null;
    var k = this.roundMs / T_ROUND, L = LEVELS[this.botLevel];
    this.players.forEach(function (p) {
      p.solved = false; p.solvedMs = 0; p.gained = 0; p.wrongUntil = 0;
      p.plan = null;
      if (p.human || p.out) return;
      var m = PERSONA_SPEED[p.persona] || 1;
      p.plan = self.rng() < L.find ? { at: rand(self.rng, L.t[0], L.t[1]) * 1000 * k * m } : null;
    });
    this.emit('round');
    this.emit('change');
  };

  P.active = function () { return this.players.filter(function (p) { return !p.out; }); };

  /**
   * Pemain pid benar. Hitung skor, potong sisa waktu sedikit (makin banyak pemain, makin kecil potongannya;
   * paling sedikit 10 detik), akhiri ronde kalau semua sudah benar.
   */
  P.solve = function (pid) {
    var p = this.players[pid], now = this.clock();
    var ms = Math.max(0, now - this.roundStart), first = this.firstPid === null;
    var pts = pointsFor(ms, this.roundMs, first);
    p.solved = true; p.solvedMs = ms; p.gained = pts; p.score += pts; p.solves++;
    if (first) this.firstPid = pid;
    // phaseTotal tetap waktu ronde penuh, jadi bilah waktu langsung memendek, tidak penuh lagi.
    // Potongan ikut jumlah pemain: sisa waktu dikurangi 1/(n+1). 2 pemain: sepertiga, 4: seperlima, 8: sepersembilan.
    var left = this.deadline - now, n = this.active().length;
    if (left > T_FLOOR) {
      this.deadline = now + Math.max(T_FLOOR, Math.round(left * n / (n + 1)));
      this.cut = true;
      this.emit('cut', { pid: pid, left: this.deadline - now });
    }
    this.emit('solve', { pid: pid, points: pts, first: first });
    if (this.active().every(function (q) { return q.solved; })) this.endRound();
    else this.emit('change');
    return pts;
  };

  /**
   * submit(pid, tokens): rumus pemain manusia. Benar = skor. Bukan 24 = tunggu 1,5 detik sebelum boleh kirim lagi.
   * Rumus yang belum lengkap ditolak tanpa jeda.
   */
  P.submit = function (pid, tokens) {
    var p = this.players[pid];
    if (this.phase !== 'play' || this.paused || !p || !p.human || p.out) return { ok: false, error: 'phase' };
    if (p.solved) return { ok: false, error: 'done' };
    var now = this.clock();
    if (now < p.wrongUntil) return { ok: false, error: 'wait' };
    var r = G.Parser.check(tokens, this.cards);
    if (!r.ok) return r;
    if (!r.is24) {
      p.wrongUntil = now + T_WRONG;
      this.emit('change');
      return { ok: true, is24: false, value: r.value, wait: T_WRONG };
    }
    var pts = this.solve(pid);
    return { ok: true, is24: true, value: r.value, points: pts };
  };

  P.endRound = function () {
    var self = this;
    var solvers = this.players.filter(function (p) { return p.solved; })
      .sort(function (a, b) { return a.solvedMs - b.solvedMs; })
      .map(function (p) { return { pid: p.id, points: p.gained, ms: p.solvedMs, first: p.id === self.firstPid }; });
    this.result = {
      kind: 'blitz', solvers: solvers,
      gains: solvers.map(function (s) { return { pid: s.pid, k: s.points }; }),
      solution: this.solution
    };
    this.phase = 'result';
    this.setTimer(T_RESULT);
    this.emit('result');
    this.emit('change');
  };

  // ---------- online: koneksi dan keluar ----------
  /** Tandai putus / tersambung. Pemain yang putus tetap bisa sambung lagi; jawabannya tetap dihitung. */
  P.setConnected = function (pid, val) {
    var p = this.players[pid];
    if (!p || !p.human) return false;
    p.connected = !!val;
    this.emit('connection', { pid: pid, connected: p.connected });
    return true;
  };
  /**
   * Pemain pergi (keluar sendiri, atau jendela sambung ulang habis). Di Blitz tidak ada kursi yang perlu diisi,
   * jadi dia langsung keluar dari hitungan. Skornya tetap di papan. Kalau semua yang tersisa sudah benar, ronde selesai.
   */
  P.leave = function (pid) {
    var p = this.players[pid];
    if (!p || !p.human || p.out) return false;
    p.out = true; p.connected = false; p.plan = null;
    this.emit('out', { pid: pid });
    if (this.phase === 'play' && this.active().length && this.active().every(function (q) { return q.solved; })) this.endRound();
    else this.emit('change');
    return true;
  };

  /**
   * Gabung saat main (online): pemain baru memesan kursi bot, lengkap dengan skornya.
   * Kursi jadi miliknya di batas ronde, jadi ronde yang sedang jalan tidak berubah.
   */
  P.reserveSeat = function (pid, name) {
    var p = this.players && this.players[pid];
    if (!p || p.human || p.out || p.joinAs) return false;
    p.joinAs = String(name);
    return true;
  };
  P.cancelSeat = function (pid) {
    var p = this.players && this.players[pid];
    if (!p || (!p.joinAs && !p.rejoin)) return false;
    p.joinAs = null; p.rejoin = false;
    return true;
  };
  /** Pemain yang pergi datang lagi ke kursinya sendiri, dengan skornya. Masuk lagi di ronde berikutnya. */
  P.rejoinSeat = function (pid) {
    var p = this.players && this.players[pid];
    if (!p || !p.human || !p.out || p.rejoin) return false;
    p.rejoin = true;
    return 'next';
  };
  P.freeBotSeat = function () {
    var ps = this.players || [];
    for (var i = 0; i < ps.length; i++) if (!ps[i].human && !ps[i].out && !ps[i].joinAs) return i;
    return -1;
  };
  P.applyJoins = function () {
    var self = this;
    (this.players || []).forEach(function (p) {
      if (p.rejoin) {
        p.rejoin = false; p.out = false; p.connected = true; p.plan = null;
        self.emit('joined', { pid: p.id });
        return;
      }
      if (!p.joinAs) return;
      p.human = true; p.name = p.joinAs; p.joinAs = null;
      p.persona = null; p.plan = null; p.connected = true;
      self.emit('joined', { pid: p.id });
    });
  };

  P.next = function () {
    if (this.phase !== 'result' || this.paused) return;
    // Tinggal satu pemain (atau kurang): game selesai.
    if (this.round < this.totalRounds) this.applyJoins(); // yang kembali ikut dihitung sebelum cek jumlah pemain
    if (this.round >= this.totalRounds || this.active().length < MIN_SEATS) {
      this.phase = 'end';
      this.emit('end');
      this.emit('change');
    } else {
      this.startRound();
    }
  };

  P.tick = function () {
    if (this.paused) return;
    var now = this.clock();
    if (this.phase === 'play') {
      var el = now - this.roundStart;
      for (var i = 0; i < this.players.length && this.phase === 'play'; i++) {
        var p = this.players[i];
        if (p.plan && !p.solved && !p.out && el >= p.plan.at) this.solve(p.id);
      }
      if (this.phase === 'play' && now >= this.deadline) this.endRound();
    } else if (this.phase === 'ready') {
      if (now >= this.deadline) this.startRound();
    } else if (this.phase === 'result') {
      if (now >= this.deadline) this.next();
    }
  };

  /** Jeda (hanya solo). Semua jam dan bot berhenti. Saat lanjut, semua waktu digeser sebesar lama jeda. */
  P.pause = function () {
    if (this.paused || this.phase === 'idle' || this.phase === 'end') return false;
    this.paused = true;
    this.pausedAt = this.clock();
    this.emit('pause');
    return true;
  };
  P.resume = function () {
    if (!this.paused) return false;
    var shift = this.clock() - this.pausedAt;
    this.paused = false; this.pausedAt = 0;
    this.deadline += shift; this.phaseStart += shift; this.roundStart += shift;
    this.players.forEach(function (p) { if (p.wrongUntil) p.wrongUntil += shift; });
    this.emit('resume');
    return true;
  };

  /** Urutan akhir: skor tertinggi di atas. Skor sama = peringkat sama. Yang keluar tetap tampil dengan skornya. */
  P.standings = function () {
    var list = this.players.slice().sort(function (a, b) { return b.score - a.score || b.solves - a.solves || a.id - b.id; });
    return list.map(function (p) {
      var rank = 1 + list.filter(function (q) { return q.score > p.score; }).length;
      return { id: p.id, score: p.score, solves: p.solves, rank: rank, tag: rank <= 3 ? 'r' + rank : '', out: p.out };
    });
  };

  function copyCard(c) { return { rank: c.rank, suit: c.suit, id: c.id }; }

  /**
   * Data yang boleh dilihat pemain pid. Tidak pernah memuat solusi ronde berjalan atau rencana bot.
   * Pemain lain hanya terlihat sudah benar atau belum, rumusnya tidak.
   */
  P.snapshotFor = function (pid) {
    var ph = this.phase, end = ph === 'end', inGame = ph !== 'idle' && this.players.length > 0;
    var showResult = ph === 'result' || end, now = this.clock();
    var r = this.result;
    return {
      mode: 'blitz', you: pid, phase: ph,
      round: this.round || 0, totalRounds: this.totalRounds,
      cards: inGame && this.cards ? this.cards.map(copyCard) : [],
      deckLeft: 0,
      deadline: this.deadline || 0, phaseTotal: this.phaseTotal || 0, serverNow: now,
      first: inGame ? this.firstPid : null, cut: !!this.cut,
      result: showResult && r ? {
        kind: 'blitz',
        solvers: r.solvers.map(function (s) { return { pid: s.pid, points: s.points, ms: s.ms, first: s.first }; }),
        gains: r.gains.map(function (g) { return { pid: g.pid, k: g.k }; }),
        solution: r.solution ? { expr: r.solution.expr } : null
      } : null,
      standings: end ? this.standings() : [],
      players: this.players.map(function (p) {
        var o = { id: p.id, name: p.name, human: p.human, score: p.score, solved: p.solved, gained: p.solved ? p.gained : 0, out: p.out, connected: p.connected, on: false, penalty: 0 };
        if (p.id === pid) o.wait = Math.max(0, p.wrongUntil - now);
        if (end) o.persona = p.persona;
        return o;
      })
    };
  };

  Blitz.READY_MS = T_READY;
  Blitz.ROUND_MS = T_ROUND;
  Blitz.FLOOR_MS = T_FLOOR;
  Blitz.TIME_OPTIONS = TIME_OPTIONS;
  Blitz.MIN_SEC = MIN_SEC;
  Blitz.MAX_SEC = MAX_SEC;
  Blitz.RESULT_MS = T_RESULT;
  Blitz.WRONG_MS = T_WRONG;
  Blitz.ROUND_OPTIONS = ROUND_OPTIONS;
  Blitz.MIN_ROUNDS = MIN_ROUNDS;
  Blitz.MAX_ROUNDS = MAX_ROUNDS;
  Blitz.MIN_SEATS = MIN_SEATS;
  Blitz.MAX_SEATS = MAX_SEATS;
  Blitz.LEVELS = LEVELS;
  Blitz.pointsFor = pointsFor;
  G.Blitz = Blitz;
})(globalThis.G24 = globalThis.G24 || {});
