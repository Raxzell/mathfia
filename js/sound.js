/* Suara kecil buatan WebAudio. Tanpa file audio. */
(function (G) {
  'use strict';
  var ctx = null;
  var store = (function () { try { return globalThis.localStorage; } catch (e) { return null; } })();
  // Efek suara: g24_mute ('1' = mati, kunci lama tetap dipakai) dan g24_sfxvol (0 sampai 100).
  // Musik: g24_musicmute ('1' = mati) dan g24_musicvol (0 sampai 100). Pemutarnya ada di bawah.
  var muted = store ? store.getItem('g24_mute') === '1' : false;
  var musicMuted = store ? store.getItem('g24_musicmute') === '1' : false;

  function readVol(key, dflt) {
    var n = store ? parseInt(store.getItem(key), 10) : NaN;
    return isFinite(n) ? Math.max(0, Math.min(100, n)) : dflt;
  }
  var sfxVol = readVol('g24_sfxvol', 100);
  var musicVol = readVol('g24_musicvol', 60);
  function save(key, val) { if (store) store.setItem(key, String(val)); }
  function clampVol(v) { v = Math.round(Number(v)); return isFinite(v) ? Math.max(0, Math.min(100, v)) : 0; }
  var musicListeners = [];
  function musicChanged() { musicListeners.forEach(function (fn) { try { fn(); } catch (e) { /* abaikan */ } }); }

  function beep(freq, dur, type, vol, slide, delay) {
    if (muted || sfxVol === 0) return;
    vol = (vol || 0.06) * (sfxVol / 100);
    try {
      if (!audio()) return;
      var t0 = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master.sfx);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* tanpa suara */ }
  }

  // ---------- jalur suara bersama ----------
  // Efek dan musik lewat satu kompresor sebelum ke speaker. Kompresor menahan puncak, jadi suara bisa dikeraskan
  // tanpa pecah (kresek) saat efek dan musik berbunyi bersamaan.
  var SFX_BOOST = 6, MUSIC_BOOST = 4.5;
  var master = null;
  function buildMaster() {
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.25;
    var sfx = ctx.createGain(); sfx.gain.value = SFX_BOOST; sfx.connect(comp);
    var out = ctx.createGain(); out.gain.value = 1;
    comp.connect(out); out.connect(ctx.destination);
    var an = ctx.createAnalyser(); an.fftSize = 1024; out.connect(an);
    master = { comp: comp, sfx: sfx, out: out, an: an };
  }

  // ---------- musik latar: dibuat dari nada, tanpa file ----------
  // Dua nuansa: 'calm' (santai antariksa: menu, lobi, mengamati) dan 'tense' (tegang detektif: menuding
  // dan membuktikan). Nada dijadwalkan sedikit di depan waktu (lookahead) supaya ketukannya rapi.
  // Browser baru mengizinkan suara setelah pemain menyentuh layar, jadi musik menunggu sentuhan pertama.
  var NOTE = function (n) { return 440 * Math.pow(2, (n - 69) / 12); }; // nomor MIDI -> Hz
  var MOODS = {
    calm: {
      step: 0.42, len: 32, level: 0.5,
      // Am, F, C, G. Tiap akor 8 langkah.
      chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
      play: function (i, t, out) {
        var ch = this.chords[Math.floor(i / 8) % 4], k = i % 8;
        if (k === 0) {
          ch.forEach(function (n) { voice(NOTE(n), t, 3.3, 'sine', 0.035, out, 0.6); });
          voice(NOTE(ch[0] - 12), t, 3.3, 'triangle', 0.06, out, 0.3);
          voice(NOTE(ch[0]), t, 3.3, 'triangle', 0.03, out, 0.3); // bas satu oktaf lebih tinggi, terdengar di speaker HP
        }
        var arp = [0, 1, 2, 1, 2, 0, 1, 2];
        if (k % 2 === 0 || k === 5) voice(NOTE(ch[arp[k]] + 12), t, 1.4, 'sine', 0.034, out, 0.02);
        if (k === 7 && Math.floor(i / 8) % 2 === 1) voice(NOTE(ch[2] + 24), t, 1.8, 'sine', 0.012, out, 0.02);
      }
    },
    tense: {
      step: 0.15, len: 32, level: 0.55,
      play: function (i, t, out) {
        var k = i % 16, bar = Math.floor(i / 16) % 2;
        var root = bar ? 41 : 40; // E lalu F: naik setengah nada, terasa menekan
        // Speaker HP hampir tidak bisa memutar di bawah sekitar 150 Hz, jadi detak bas dimainkan satu oktaf lebih tinggi
        // (82 Hz) dan diperkuat oleh salinan 165 Hz. Bunyi detik 2400 Hz yang tajam diganti nada lembut.
        if (k === 0 || k === 3 || k === 6 || k === 10) {
          voice(NOTE(root), t, 0.26, 'triangle', 0.13, out, 0.01);
          voice(NOTE(root + 12), t, 0.2, 'triangle', 0.06, out, 0.01);
        }
        if (k === 8) { voice(NOTE(root + 7), t, 0.3, 'triangle', 0.09, out, 0.01); voice(NOTE(root + 19), t, 0.22, 'triangle', 0.04, out, 0.01); }
        if (k % 4 === 2) voice(NOTE(root + 36), t, 0.05, 'triangle', 0.012, out, 0.004);
        if (k === 12) voice(NOTE(root + 24), t, 0.16, 'triangle', 0.03, out, 0.008);
        if (k === 14) voice(NOTE(root + 23), t, 0.16, 'triangle', 0.026, out, 0.008);
        if (k === 0) voice(NOTE(root + 12), t, 2.3, 'triangle', 0.012, out, 0.4);
      }
    }
  };
  var music = { want: null, cur: null, bus: null, out: null, n: 0, next: 0, timer: null, unlocked: false };

  function audio() {
    try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; }
    if (ctx && !master) buildMaster();
    return ctx;
  }
  function voice(freq, t, dur, type, vol, out, attack) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + (attack || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function busLevel() { return musicGain() * MUSIC_BOOST; }
  function musicGain() { return musicMuted ? 0 : musicVol / 100; }
  function stopTimer() { if (music.timer) { clearInterval(music.timer); music.timer = null; } }
  function fadeOut(node) {
    if (!node) return;
    var t = ctx.currentTime;
    node.gain.cancelScheduledValues(t); node.gain.setValueAtTime(node.gain.value, t);
    node.gain.linearRampToValueAtTime(0.0001, t + 0.8);
    setTimeout(function () { try { node.disconnect(); } catch (e) { /* sudah lepas */ } }, 1000);
  }
  function schedule() {
    var m = MOODS[music.cur];
    if (!m || !ctx) return;
    // Kalau timer telat (HP sibuk menggambar), jangan menjadwalkan nada di masa lalu: semuanya akan berbunyi
    // bersamaan dan terdengar kresek. Lompati langkah yang terlewat.
    if (music.next < ctx.currentTime - 0.03) music.next = ctx.currentTime + 0.05;
    while (music.next < ctx.currentTime + 0.5) {
      m.play(music.n, music.next, music.out);
      music.n = (music.n + 1) % m.len;
      music.next += m.step;
    }
  }
  /** Samakan yang diputar dengan nuansa yang diminta, volume, mute, dan tab terlihat atau tidak. */
  function syncMusic() {
    var hidden = typeof document !== 'undefined' && document.hidden;
    var target = music.unlocked && !hidden && musicGain() > 0 ? music.want : null;
    if (!ctx) return;
    if (!hidden && ctx.state !== 'running' && ctx.state !== 'closed') { try { ctx.resume(); } catch (e) { /* abaikan */ } } // HP kadang menghentikan suara saat pindah aplikasi
    if (music.bus) music.bus.gain.setTargetAtTime(busLevel(), ctx.currentTime, 0.1);
    if (target === music.cur) return;
    fadeOut(music.out); music.out = null; stopTimer();
    music.cur = target;
    if (!target) return;
    if (!music.bus) { music.bus = ctx.createGain(); music.bus.gain.value = busLevel(); music.bus.connect(master.comp); }
    var m = MOODS[target], g = ctx.createGain(), t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(m.level, t + 1.2);
    g.connect(music.bus);
    music.out = g; music.n = 0; music.next = t + 0.1;
    schedule();
    music.timer = setInterval(schedule, 80);
  }
  function unlock() {
    if (music.unlocked || !audio()) return;
    music.unlocked = true;
    if (ctx.state === 'suspended') ctx.resume();
    syncMusic();
  }
  if (typeof document !== 'undefined') {
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, unlock, { capture: true, passive: true }); });
    document.addEventListener('visibilitychange', syncMusic);
  }
  musicListeners.push(syncMusic);

  G.Sound = {
    get muted() { return muted; },
    toggle: function () { muted = !muted; save('g24_mute', muted ? '1' : '0'); return muted; },
    get sfxVolume() { return sfxVol; },
    setSfxVolume: function (v) { sfxVol = clampVol(v); save('g24_sfxvol', sfxVol); return sfxVol; },
    // Musik latar. Belum ada lagunya; ini hanya status dan volume yang disimpan.
    get musicMuted() { return musicMuted; },
    toggleMusic: function () { musicMuted = !musicMuted; save('g24_musicmute', musicMuted ? '1' : '0'); musicChanged(); return musicMuted; },
    get musicVolume() { return musicVol; },
    setMusicVolume: function (v) { musicVol = clampVol(v); save('g24_musicvol', musicVol); musicChanged(); return musicVol; },
    // Volume musik yang berlaku, 0 sampai 1 (0 kalau dimatikan). Pemutar musik membaca ini.
    musicGain: function () { return musicMuted ? 0 : musicVol / 100; },
    // Puncak suara yang keluar sekarang, 0 sampai 1 (0 kalau belum ada suara). Dipakai tes untuk memastikan
    // suaranya terdengar dan tidak pecah.
    get audioState() { return ctx ? ctx.state + ' ' + ctx.currentTime.toFixed(2) : 'none'; },
    level: function () {
      if (!master) return 0;
      var buf = new Float32Array(master.an.fftSize), peak = 0;
      master.an.getFloatTimeDomainData(buf);
      for (var i = 0; i < buf.length; i++) { var a = Math.abs(buf[i]); if (a > peak) peak = a; }
      return peak;
    },
    onMusicChange: function (fn) { musicListeners.push(fn); },
    // Pilih nuansa: 'calm', 'tense', atau null (diam). Aman dipanggil sering; hanya berubah kalau beda.
    setMood: function (mood) { mood = MOODS[mood] ? mood : null; if (mood === music.want) return; music.want = mood; syncMusic(); },
    get mood() { return music.want; },
    get playing() { return music.cur; },
    click: function () { beep(700, 0.05, 'square', 0.03); },
    on: function () { beep(420, 0.14, 'triangle', 0.07, 880); },
    off: function () { beep(520, 0.14, 'triangle', 0.05, 200); },
    tick: function () { beep(1200, 0.04, 'square', 0.025); },
    deal: function () { for (var i = 0; i < 4; i++) beep(260, 0.07, 'sawtooth', 0.025, 120, i * 0.14); },
    alarm: function () { beep(330, 0.18, 'sawtooth', 0.05, 220); beep(330, 0.18, 'sawtooth', 0.05, 220, 0.22); },
    stamp: function () { beep(110, 0.3, 'sawtooth', 0.12, 40); },
    good: function () { beep(523, 0.12, 'triangle', 0.06, 0, 0); beep(784, 0.2, 'triangle', 0.06, 0, 0.12); },
    win: function () { [523, 659, 784, 1046].forEach(function (f, i) { beep(f, 0.22, 'triangle', 0.06, 0, i * 0.13); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { beep(f, 0.3, 'sawtooth', 0.05, 0, i * 0.2); }); },
    // Tudingan: sirene naik-turun tiga kali.
    meeting: function () { for (var i = 0; i < 3; i++) { beep(520, 0.13, 'square', 0.045, 760, i * 0.28); beep(760, 0.13, 'square', 0.045, 520, i * 0.28 + 0.14); } },
    // Tokoh terlempar: desis turun lalu bunyi jatuh pelan.
    whoosh: function () { beep(1100, 0.9, 'sawtooth', 0.03, 70); beep(1600, 0.7, 'triangle', 0.02, 120, 0.05); beep(95, 0.3, 'sine', 0.09, 45, 0.95); },
    // Emote muncul.
    pop: function () { beep(880, 0.08, 'triangle', 0.05, 1320); }
  };
})(globalThis.G24 = globalThis.G24 || {});
