/* Suara kecil buatan WebAudio. Tanpa file audio. */
(function (G) {
  'use strict';
  var ctx = null;
  var store = (function () { try { return globalThis.localStorage; } catch (e) { return null; } })();
  // Efek suara: g24_mute ('1' = mati, kunci lama tetap dipakai) dan g24_sfxvol (0 sampai 100).
  // Musik: g24_musicmute ('1' = mati) dan g24_musicvol (0 sampai 100). Musiknya belum ada,
  // tapi pengaturannya sudah jalan: pemutar musik nanti cukup memakai Sound.musicGain().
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
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      var t0 = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* tanpa suara */ }
  }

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
    onMusicChange: function (fn) { musicListeners.push(fn); },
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
