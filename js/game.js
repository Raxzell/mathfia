/*
 * Mesin game. Tidak menyentuh layar dan tidak tahu soal host atau jaringan.
 * UI (solo) atau server (online) memanggil tick() berkala.
 * Fase: idle -> (ready) -> observe -> ((lock) -> pick -> prove) -> result -> observe ... -> end
 * ready = hitung mundur sebelum ronde 1. lock = hitung mundur setelah ronde terkunci, sebelum penudingan.
 * Keduanya hanya ada kalau readyMs / lockMs lebih dari 0.
 *
 * Kursi: 2 sampai 4, manusia atau bot. id pemain = indeks di this.players dan
 * tidak pernah berubah. Pemain yang keluar ditandai `out`, tidak dihapus.
 */
(function (G) {
  'use strict';

  var T_OBSERVE = 90000, T_PROVE = 30000, T_PICK_HUMAN = 15000, T_RESULT = 8000;
  // Jeda pendek yang dipakai UI dan server. Mesin sendiri bawaannya 0 (tanpa jeda), supaya tes tidak perlu menunggu.
  var T_READY = 3000; // sebelum ronde 1: pemain sempat melihat meja
  var T_LOCK = 3000;  // sebelum penudingan: penuding sudah dikunci, saklar tidak bisa diubah lagi
  var ROUNDS_PER_DECK = 13, MIN_SEATS = 2, MAX_SEATS = 4, MAX_DECKS = 3;
  var ROUNDS = ROUNDS_PER_DECK; // bawaan: 1 dek
  var HUMAN = 3;                // bawaan solo: manusia di kursi 3
  var REPLACE_PERSONA = 'medium';

  // Susunan bawaan solo: 3 bot + 1 manusia.
  function defaultSeats() {
    return [
      { name: 'Bot A', persona: 'honest', human: false },
      { name: 'Bot B', persona: 'bluffer', human: false },
      { name: 'Bot C', persona: 'medium', human: false },
      { name: null, persona: null, human: true }
    ];
  }

  function rand(rng, a, b) { return a + rng() * (b - a); }

  function Game(opts) {
    opts = opts || {};
    this.rng = opts.rng || Math.random;
    this.clock = opts.clock || function () { return Date.now(); };
    this.listeners = [];
    this.observeMs = opts.observeMs || T_OBSERVE; // fase membuktikan selalu 30 detik
    this.readyMs = opts.readyMs > 0 ? opts.readyMs : 0; // 0 = ronde 1 langsung mulai
    this.lockMs = opts.lockMs > 0 ? opts.lockMs : 0;    // 0 = tudingan langsung mulai
    this.totalRounds = ROUNDS;
    this.phase = 'idle';
    this.paused = false; this.pausedAt = 0;
  }
  var P = Game.prototype;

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
  // Saat dijeda, sisa waktu berhenti di nilai saat jeda mulai.
  P.remaining = function () { return Math.max(0, this.deadline - (this.paused ? this.pausedAt : this.clock())); };

  /**
   * Jeda (hanya solo; online tidak pernah memanggil ini). Semua jam berhenti: tick() tidak melakukan apa-apa,
   * dan aksi pemain ditolak. Saat lanjut, semua batas waktu digeser sebesar lama jeda, jadi sisa waktu tetap
   * dan bot (yang membaca jam yang sama) tidak melompat.
   */
  P.pause = function () {
    if (this.paused || !this.players || this.phase === 'idle' || this.phase === 'end' || this.phase === 'lobby') return false;
    this.paused = true;
    this.pausedAt = this.clock();
    this.emit('pause');
    return true;
  };
  P.resume = function () {
    if (!this.paused) return false;
    var shift = this.clock() - this.pausedAt;
    this.paused = false;
    this.pausedAt = 0;
    this.deadline += shift;
    this.phaseStart += shift;
    if (this.phase === 'lock') { this.obsStart += shift; this.obsDeadline += shift; } // jam mengamati di belakang ikut bergeser
    if (this.proveAt) this.proveAt += shift;
    this.emit('resume');
    return true;
  };

  /** Pemain yang masih ikut (belum out). */
  P.active = function () { return this.players.filter(function (p) { return !p.out; }); };

  P.freshDeck = function () {
    this.deck = G.Deck.shuffle(G.Deck.makeDeck(), this.rng === Math.random ? null : this.rng);
    this.deckNo++;
  };

  /**
   * Mulai game baru.
   * cfg.seats     [{name, human, persona}] 2..4 kursi (bawaan: 3 bot + 1 manusia)
   * cfg.decks     1..3 (bawaan 1). Total ronde = 13 x dek.
   * cfg.leaveMode 'bot' = kursi yang ditinggal diganti bot, 'continue' = lanjut tanpa dia
   * online: hanya dipanggil server.
   */
  P.newGame = function (cfg) {
    cfg = cfg || {};
    var seats = cfg.seats || defaultSeats();
    if (!Array.isArray(seats) || seats.length < MIN_SEATS || seats.length > MAX_SEATS) throw new Error('seats');
    var decks = cfg.decks === undefined ? 1 : cfg.decks;
    if (decks !== 1 && decks !== 2 && decks !== 3) throw new Error('decks');
    this.decks = decks;
    this.totalRounds = ROUNDS_PER_DECK * decks;
    this.leaveMode = cfg.leaveMode === 'continue' ? 'continue' : 'bot';
    // Tingkat bot (solo). Online tidak mengirim ini, jadi selalu normal.
    this.botLevel = cfg.botLevel === 'easy' || cfg.botLevel === 'hard' ? cfg.botLevel : 'normal';
    this.players = seats.map(function (s, i) {
      var human = !!s.human;
      return {
        id: i, name: s.name === undefined ? null : s.name, human: human,
        persona: human ? null : (s.persona || REPLACE_PERSONA),
        penalty: 0, on: false, claim: null, onOrder: 0, plan: null,
        out: false, connected: true, leaving: false
      };
    });
    this.deckNo = 0;
    this.freshDeck();
    this.round = 0;
    this.discard = 0;
    this.result = null;
    this.paused = false; this.pausedAt = 0;
    this.emit('newgame');
    if (this.readyMs > 0) this.startReady(); else this.startRound();
  };

  /** Hitung mundur sebelum ronde 1. Belum ada kartu. Waktu mengamati mulai setelah ini. */
  P.startReady = function () {
    this.phase = 'ready';
    this.cards = []; this.solution = null; this.candidates = [];
    this.accuser = null; this.accused = null; this.result = null;
    this.setTimer(this.readyMs);
    this.emit('ready');
    this.emit('change');
  };

  /** Kembali ke menu. Game berhenti. online: hanya dipanggil server. */
  P.stop = function () {
    this.phase = 'idle';
    this.paused = false; this.pausedAt = 0;
    this.emit('change');
  };

  P.startRound = function () {
    var self = this;
    if (this.deck.length < 4) this.freshDeck(); // dek baru tiap 13 ronde
    this.round++;
    this.cards = this.deck.splice(0, 4);
    this.solution = G.Solver.solve(this.cards);
    this.phase = 'observe';
    this.setTimer(this.observeMs);
    this.accuser = null; this.accused = null; this.candidates = [];
    this.result = null; this.pressured = false; this.onSeq = 0; this.botPick = null; this.proveAt = 0;
    this.players.forEach(function (p) {
      p.on = false; p.claim = null; p.onOrder = 0;
      p.plan = (p.human || p.out) ? null : G.Bot.planRound(p.persona, self.solution, self.rng, self.observeMs / 1000, self.botLevel);
    });
    this.emit('round');
    this.emit('change');
  };

  // ---------- koneksi dan keluar ----------

  /** Tandai putus / tersambung. Tidak mengubah aturan ronde. Jendela reconnect diatur server. */
  P.setConnected = function (pid, val) {
    var p = this.players && this.players[pid];
    if (!p || !p.human) return false;
    p.connected = !!val;
    this.emit('connection', { pid: pid, connected: p.connected });
    return true;
  };

  /**
   * Pemain manusia pergi (jendela reconnect habis, atau keluar sendiri).
   * Penggantian baru terjadi di batas ronde. Di tengah ronde dia tetap di kursinya,
   * dan aturan waktu habis berlaku seperti biasa.
   */
  P.leave = function (pid) {
    var p = this.players && this.players[pid];
    if (!p || !p.human || p.out) return false;
    p.leaving = true;
    p.connected = false;
    this.emit('leaving', { pid: pid });
    return true;
  };

  /** Dipanggil di batas ronde. Mengembalikan true kalau game masih bisa lanjut. */
  P.applyLeaves = function () {
    var self = this;
    this.players.forEach(function (p) {
      if (!p.leaving) return;
      p.leaving = false;
      if (self.leaveMode === 'bot') {
        p.human = false;
        p.persona = REPLACE_PERSONA;
        p.connected = true;
        self.emit('replaced', { pid: p.id });
      } else {
        p.out = true;
        p.on = false;
        self.emit('out', { pid: p.id });
      }
    });
    return this.active().length >= MIN_SEATS;
  };

  /**
   * Gabung saat main (online): pemain baru memesan kursi bot, lengkap dengan kartu penaltinya.
   * Kursi baru jadi miliknya di batas ronde (applyJoins), jadi ronde yang sedang jalan tidak berubah.
   */
  P.reserveSeat = function (pid, name) {
    var p = this.players && this.players[pid];
    if (!p || p.human || p.out || p.leaving || p.joinAs) return false;
    p.joinAs = String(name);
    return true;
  };
  P.cancelSeat = function (pid) {
    var p = this.players && this.players[pid];
    if (!p || (!p.joinAs && !p.rejoin)) return false;
    p.joinAs = null; p.rejoin = false;
    return true;
  };
  /**
   * Pemain yang pergi datang lagi ke kursinya sendiri (online).
   * 'now' = belum batas ronde, dia tetap di kursinya. 'next' = kembali di ronde berikutnya
   * (kursinya sudah keluar, atau sudah dipegang bot pengganti, lengkap dengan kartunya). false = tidak bisa.
   */
  P.rejoinSeat = function (pid, name) {
    var p = this.players && this.players[pid];
    if (!p || p.joinAs || p.rejoin) return false;
    if (p.human && p.leaving) { p.leaving = false; return 'now'; }
    if (p.human && p.out) { p.rejoin = true; return 'next'; }
    if (!p.human && !p.out) return this.reserveSeat(pid, name) ? 'next' : false;
    return false;
  };
  /** Kursi bot yang bisa dipesan, atau -1. */
  P.freeBotSeat = function () {
    var ps = this.players || [];
    for (var i = 0; i < ps.length; i++) if (!ps[i].human && !ps[i].out && !ps[i].leaving && !ps[i].joinAs) return i;
    return -1;
  };
  P.applyJoins = function () {
    var self = this;
    (this.players || []).forEach(function (p) {
      if (p.rejoin) {
        p.rejoin = false; p.out = false; p.on = false; p.plan = null; p.connected = true;
        self.emit('joined', { pid: p.id });
        return;
      }
      if (!p.joinAs) return;
      p.human = true; p.name = p.joinAs; p.joinAs = null;
      p.persona = null; p.plan = null; p.connected = true;
      self.emit('joined', { pid: p.id });
    });
  };

  // ---------- fase pengamatan ----------

  /**
   * Nyalakan / matikan saklar. Hanya saat fase pengamatan, dan hanya untuk pemain aktif.
   * val: true / 'answer' = bisa jawab, 'impossible' = bilang mustahil, false / 'off' = mati.
   * Bisa jawab dan Mustahil sama-sama menyalakan lampu. Pemain lain hanya melihat lampu menyala,
   * jadi `claim` tidak pernah dikirim ke pemain lain sebelum ronde selesai.
   * Pindah dari Bisa jawab ke Mustahil (atau sebaliknya) tidak mengubah urutan menyala.
   */
  P.setOn = function (pid, val) {
    var inLock = this.phase === 'lock';
    if ((this.phase !== 'observe' && !inLock) || this.paused) return false;
    var p = this.players[pid];
    if (!p || p.out) return false;
    var claim = val === 'impossible' ? 'impossible' : (val === true || val === 'answer') ? 'answer' : null;
    if (claim === null && val !== false && val !== 'off') return false;
    if (p.claim === claim) return false;
    // Selama hitung mundur penudingan hanya satu hal yang boleh: pemain yang lampunya menyala mematikannya (membatalkan).
    // Menyalakan lampu, atau pindah antara Bisa jawab dan Mustahil, ditolak, supaya penudingnya tidak bisa bergeser.
    if (inLock && (claim !== null || !p.on)) return false;
    var wasOn = p.on;
    p.claim = claim;
    p.on = claim !== null;
    if (p.on !== wasOn) p.onOrder = p.on ? ++this.onSeq : 0;
    if (p.on !== wasOn) this.emit('toggle', { pid: pid, on: p.on });
    else this.emit('claim', { pid: pid });
    if (inLock) this.cancelLock();
    else if (p.on !== wasOn) this.checkTrigger();
    this.emit('change');
    return true;
  };

  /** Kartu ronde ini memang mustahil jadi 24. */
  P.handImpossible = function () { return !this.solution; };

  P.checkTrigger = function () {
    var act = this.active();
    var on = act.filter(function (p) { return p.on; });
    var off = act.filter(function (p) { return !p.on; });
    // Tinggal tepat 2 pemain aktif yang OFF: bot yang belum nemu bisa ikut bluff.
    if (off.length === 2 && on.length > 0 && !this.pressured) {
      this.pressured = true;
      var el = (this.clock() - this.phaseStart) / 1000, rng = this.rng, level = this.botLevel;
      off.forEach(function (p) {
        if (!p.human) G.Bot.maybePressure(p.persona, p.plan, el, rng, level);
      });
    }
    // Ronde terkunci begitu paling banyak 1 pemain aktif yang OFF.
    if (act.length >= MIN_SEATS && off.length <= 1) {
      // Tepat 1 OFF: dia menuding. Semua ON: yang ON paling akhir menuding.
      var acc = off.length === 1 ? off[0] : on.reduce(function (a, b) { return b.onOrder > a.onOrder ? b : a; });
      this.startLock(acc);
    }
  };

  // ---------- penudingan dan pembuktian ----------

  /**
   * Ronde terkunci. Penuding ditentukan SEKARANG (dari urutan menyala saat ini) dan tidak berubah lagi.
   * Selama hitung mundur saklar tidak bisa diubah (setOn hanya jalan di fase observe) dan waktu mengamati berhenti,
   * jadi yang paling akhir menekan tidak bisa menggeser siapa penudingnya. Tanpa jeda (lockMs 0): langsung menuding.
   */
  P.startLock = function (acc) {
    if (this.lockMs <= 0) { this.startPick(acc); return; }
    // Waktu mengamati terus berjalan di belakang layar (tidak berhenti), supaya hitung mundur tidak bisa dipakai menahan ronde.
    this.obsStart = this.phaseStart; this.obsTotal = this.phaseTotal; this.obsDeadline = this.deadline;
    this.phase = 'lock';
    this.accuser = acc.id;
    this.accused = null;
    this.candidates = [];
    this.setTimer(this.lockMs);
    this.emit('lock');
  };

  /**
   * Seseorang mematikan lampunya saat hitung mundur: ronde tidak terkunci lagi (yang OFF kembali 2 atau lebih).
   * Kembali ke fase mengamati dengan jam yang tadi. Kalau jam itu sudah lewat, ronde berakhir di tick berikutnya.
   */
  P.cancelLock = function () {
    this.phase = 'observe';
    this.accuser = null;
    this.phaseStart = this.obsStart; this.phaseTotal = this.obsTotal; this.deadline = this.obsDeadline;
    this.emit('unlock');
  };

  P.startPick = function (acc) {
    this.phase = 'pick';
    this.accuser = acc.id;
    this.candidates = this.players
      .filter(function (p) { return !p.out && p.on && p.id !== acc.id; })
      .map(function (p) { return p.id; });
    if (acc.human) {
      this.setTimer(T_PICK_HUMAN);
    } else {
      // Bot "berpikir" sebentar. Kalau sudah ada hitung mundur penudingan (lockMs), jedanya sudah ada,
      // jadi bot cukup 0,4 sampai 0,9 detik. Tanpa itu pemain menunggu hitung mundur lalu menunggu bot lagi.
      this.setTimer(this.lockMs > 0 ? rand(this.rng, 400, 900) : rand(this.rng, 1600, 2800));
      var self = this;
      this.botPick = G.Bot.chooseTarget(this.candidates.map(function (id) { return self.players[id]; }), this.rng);
    }
    this.emit('pick');
  };

  /**
   * accuse(pid, tid): pid harus penuding.
   * accuse(tid) dengan satu argumen = cara lama untuk solo (pid dianggap penuding).
   * online: server WAJIB selalu mengirim dua argumen.
   */
  P.accuse = function (pid, tid) {
    if (arguments.length < 2) { tid = pid; pid = this.accuser; }
    if (this.phase !== 'pick' || this.paused || pid !== this.accuser) return false;
    if (this.candidates.indexOf(tid) < 0) return false;
    this.startProve(tid);
    this.emit('change');
    return true;
  };

  P.startProve = function (tid) {
    this.phase = 'prove';
    this.accused = tid;
    this.setTimer(T_PROVE);
    if (!this.players[tid].human) this.proveAt = this.clock() + rand(this.rng, 2500, 5000);
    this.emit('prove');
  };

  /**
   * submit(pid, tokens): pid harus yang dituding, dan dia manusia.
   * submit(tokens) dengan satu argumen = cara lama untuk solo.
   * Rumus yang belum sah ditolak tanpa mengakhiri ronde.
   * online: server WAJIB selalu mengirim dua argumen.
   */
  P.submit = function (pid, tokens) {
    if (arguments.length < 2) { tokens = pid; pid = this.accused; }
    if (this.phase !== 'prove' || this.paused || pid !== this.accused || !this.players[pid].human) return { ok: false, error: 'phase' };
    var r = G.Parser.check(tokens, this.cards);
    if (!r.ok) return r;
    this.finishProof(r.is24, {
      expr: G.Parser.toText(tokens),
      value: G.Frac.toString(r.value),
      reason: r.is24 ? null : 'wrong'
    });
    return r;
  };

  /**
   * declareImpossible(pid): yang dituding (manusia) bilang kartu ini mustahil, sebagai ganti rumus.
   * Benar mustahil: penuding ambil 4. Ternyata ada jawaban: yang dituding ambil 4.
   * online: server WAJIB mengirim pid.
   */
  P.declareImpossible = function (pid) {
    if (this.phase !== 'prove' || this.paused || pid !== this.accused || !this.players[pid].human) return { ok: false, error: 'phase' };
    this.resolveImpossible();
    return { ok: true };
  };

  P.resolveImpossible = function () {
    if (this.handImpossible()) this.finishProof(true, { reason: 'impossible' });
    else this.finishProof(false, { reason: 'notimpossible' });
  };

  P.give = function (pid, k) { this.players[pid].penalty += k; };

  /**
   * Akhir fase membuktikan. Kalau kartunya mustahil dan yang dituding gagal membuktikan rumus
   * (salah, waktu habis, atau bluff bot), tidak ada yang ambil kartu: dia hanya diejek "pura-pura tahu".
   * Lampu yang menyala tanpa ketahuan adalah inti game, jadi sistem tidak menghukumnya.
   */
  P.finishProof = function (success, info) {
    var reason = info.reason || null;
    if (!success && reason !== 'notimpossible' && this.handImpossible()) {
      this.discard += 4;
      this.endRound({
        kind: 'proof', success: false, accuser: this.accuser, accused: this.accused,
        expr: info.expr || null, value: info.value || null, reason: 'pretend', via: reason,
        gains: [], discarded: 4, taunts: [this.accused]
      });
      return;
    }
    var loser = success ? this.accuser : this.accused;
    this.give(loser, 4);
    this.endRound({
      kind: 'proof', success: success, accuser: this.accuser, accused: this.accused,
      expr: info.expr || null, value: info.value || null, reason: reason,
      gains: [{ pid: loser, k: 4 }], discarded: 0
    });
  };

  /**
   * Waktu mengamati habis tanpa ronde terkunci.
   * Kartu mustahil, ada yang bilang Mustahil: yang lampunya mati ambil 1 kartu masing-masing.
   *   Yang bilang Mustahil dan yang menyala Bisa jawab aman (Bisa jawab diejek).
   * Kartu mustahil, tidak ada yang bilang Mustahil: aturan lama (dibagi ke yang mati).
   * Kartu ada jawabannya: Mustahil yang salah dihitung seperti lampu mati.
   * Tidak ada yang menyala: 4 kartu dibuang.
   */
  P.observeTimeout = function () {
    var self = this;
    var act = this.active();
    var on = act.filter(function (p) { return p.on; });
    var off = act.filter(function (p) { return !p.on; });
    var says = act.filter(function (p) { return p.claim === 'impossible'; });
    var answers = act.filter(function (p) { return p.claim === 'answer'; });
    var gains, disc, kind = 'split', taunts = [];
    if (on.length === 0) {
      this.discard += 4;
      this.endRound({ kind: 'pass', gains: [], discarded: 4 });
      return;
    }
    if (this.handImpossible()) {
      taunts = answers.map(function (p) { return p.id; });
      if (says.length) {
        kind = 'impsplit';
        gains = off.map(function (p) { return { pid: p.id, k: 1 }; });
      }
    } else {
      // Mustahil yang salah ikut pembagian seperti lampu mati.
      off = act.filter(function (p) { return p.claim !== 'answer'; });
    }
    if (!gains) {
      // Kartu dibagi rata ke yang masih OFF. Sisa dibuang.
      var per = Math.floor(4 / off.length);
      gains = off.map(function (p) { return { pid: p.id, k: per }; });
    }
    gains.forEach(function (g) { self.give(g.pid, g.k); });
    disc = 4 - gains.reduce(function (s, g) { return s + g.k; }, 0);
    this.discard += disc;
    this.endRound({ kind: kind, gains: gains, discarded: disc, taunts: taunts });
  };

  P.endRound = function (result) {
    result.solution = this.solution;
    // Setelah ronde selesai, pilihan asli tiap lampu boleh dilihat semua.
    result.claims = this.players.filter(function (p) { return p.claim; }).map(function (p) { return { pid: p.id, claim: p.claim }; });
    result.taunts = result.taunts || [];
    this.result = result;
    this.phase = 'result';
    this.setTimer(T_RESULT);
    this.emit('result');
    this.emit('change');
  };

  /**
   * Batas ronde: ganti/keluarkan pemain yang pergi, lalu ronde berikutnya atau selesai.
   * Dipanggil tick() setelah 8 detik. online: jangan jadikan pesan yang bisa dikirim klien.
   */
  P.next = function () {
    if (this.phase !== 'result' || this.paused) return;
    var canGo = this.applyLeaves();
    // Yang kembali dihitung dulu, supaya game tidak selesai padahal pemainnya sudah datang lagi.
    if (this.round < this.totalRounds) { this.applyJoins(); canGo = this.active().length >= MIN_SEATS; }
    if (!canGo || this.round >= this.totalRounds) {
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
    if (this.phase === 'observe') {
      var el = (now - this.phaseStart) / 1000;
      for (var i = 0; i < this.players.length && this.phase === 'observe'; i++) {
        var p = this.players[i];
        if (!p.plan || p.out) continue;
        for (var k = 0; k < p.plan.actions.length && this.phase === 'observe'; k++) {
          var a = p.plan.actions[k];
          if (!a.done && a.at <= el) { a.done = true; this.setOn(p.id, a.on ? (a.claim || 'answer') : false); }
        }
      }
      if (this.phase === 'observe' && now >= this.deadline) this.observeTimeout();
    } else if (this.phase === 'ready') {
      if (now >= this.deadline) this.startRound();
    } else if (this.phase === 'lock') {
      if (now >= this.deadline) {
        this.startPick(this.players[this.accuser]);
        this.emit('change'); // dari tick tidak ada setOn yang mengirim 'change'; tanpa ini layar tetap di "Terkunci" dan pemain tidak bisa memilih
      }
    } else if (this.phase === 'pick') {
      if (now >= this.deadline) {
        var acc = this.players[this.accuser];
        var t = acc.human
          ? this.candidates[Math.floor(this.rng() * this.candidates.length)]
          : this.botPick;
        this.accuse(this.accuser, t);
      }
    } else if (this.phase === 'prove') {
      var ac = this.players[this.accused];
      if (!ac.human && now >= this.proveAt) {
        if (ac.claim === 'impossible') this.resolveImpossible();
        else if (ac.plan && ac.plan.knows) this.finishProof(true, { expr: G.Parser.pretty(ac.plan.expr) });
        else this.finishProof(false, { reason: 'bluff' });
      } else if (now >= this.deadline) {
        // Waktu habis: yang tadi bilang Mustahil dianggap tetap pada jawabannya.
        if (ac.claim === 'impossible') this.resolveImpossible();
        else this.finishProof(false, { reason: 'timeout' });
      }
    } else if (this.phase === 'result') {
      if (now >= this.deadline) this.next();
    }
  };

  /**
   * Urutan skor. Sedikit = menang, banyak = kalah, sama semua = seri.
   * Pemain `out` tetap tampil, selalu dihitung kalah, dan ditaruh paling bawah.
   */
  P.standings = function () {
    var act = this.players.filter(function (p) { return !p.out; })
      .sort(function (a, b) { return a.penalty - b.penalty; });
    var outs = this.players.filter(function (p) { return p.out; })
      .sort(function (a, b) { return a.penalty - b.penalty; });
    var anyOut = outs.length > 0;
    var min = act.length ? act[0].penalty : 0, max = act.length ? act[act.length - 1].penalty : 0;
    var rows = act.map(function (p) {
      var tag;
      if (anyOut) tag = p.penalty === min ? 'winner' : '';
      else tag = min === max ? 'draw' : p.penalty === min ? 'winner' : p.penalty === max ? 'loser' : '';
      return { id: p.id, penalty: p.penalty, tag: tag, out: false };
    });
    return rows.concat(outs.map(function (p) { return { id: p.id, penalty: p.penalty, tag: 'loser', out: true }; }));
  };

  // ---------- snapshot untuk klien ----------

  function copyCard(c) { return { rank: c.rank, suit: c.suit, id: c.id }; }

  function copyResult(r) {
    if (!r) return null;
    return {
      kind: r.kind, success: r.success === undefined ? null : r.success,
      accuser: r.accuser === undefined ? null : r.accuser,
      accused: r.accused === undefined ? null : r.accused,
      expr: r.expr || null, value: r.value || null, reason: r.reason || null,
      gains: (r.gains || []).map(function (g) { return { pid: g.pid, k: g.k }; }),
      discarded: r.discarded || 0,
      via: r.via || null,
      claims: (r.claims || []).map(function (c) { return { pid: c.pid, claim: c.claim }; }),
      taunts: (r.taunts || []).slice(),
      // Solusi baru boleh dilihat setelah ronde selesai.
      solution: r.solution ? { expr: r.solution.expr } : null
    };
  }

  /**
   * Data yang boleh dilihat pemain pid. Hanya field di whitelist ini yang dikirim.
   * Tidak pernah memuat: deck, solution ronde berjalan, plan bot, botPick, onOrder,
   * dan pilihan lampu (claim) pemain lain sebelum ronde selesai.
   */
  P.snapshotFor = function (pid) {
    var ph = this.phase, end = ph === 'end';
    var showResult = ph === 'result' || end;
    var inGame = ph !== 'idle' && !!this.players;
    return {
      you: pid,
      phase: ph,
      round: this.round || 0,
      totalRounds: this.totalRounds,
      cards: inGame && this.cards ? this.cards.map(copyCard) : [],
      deckLeft: inGame && this.deck ? this.deck.length : 0,
      accuser: inGame ? this.accuser : null,
      accused: inGame ? this.accused : null,
      candidates: inGame && this.candidates ? this.candidates.slice() : [],
      deadline: this.deadline || 0,
      phaseTotal: this.phaseTotal || 0,
      serverNow: this.clock(),
      result: showResult ? copyResult(this.result) : null,
      // Skor akhir hanya muncul di fase end.
      standings: end ? this.standings() : [],
      players: (this.players || []).map(function (p) {
        var o = { id: p.id, name: p.name, human: p.human, on: p.on, penalty: p.penalty, out: p.out, connected: p.connected };
        // Pilihan lampu (Bisa jawab atau Mustahil) hanya untuk pemiliknya sendiri.
        if (p.id === pid) o.claim = p.claim || null;
        if (end) o.persona = p.persona;
        return o;
      })
    };
  };

  Game.READY_MS = T_READY;
  Game.LOCK_MS = T_LOCK;
  Game.ROUNDS = ROUNDS;
  Game.ROUNDS_PER_DECK = ROUNDS_PER_DECK;
  Game.HUMAN = HUMAN;
  Game.MIN_SEATS = MIN_SEATS;
  Game.MAX_SEATS = MAX_SEATS;
  Game.MAX_DECKS = MAX_DECKS;
  G.Game = Game;
})(globalThis.G24 = globalThis.G24 || {});
