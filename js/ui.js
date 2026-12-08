/* Layar: menggambar state game dan menerima klik. Sumber game: solo (lokal) atau online (server). */
(function (G) {
  'use strict';
  var I = G.I18n, T = I.t, S = G.Sound, Cards = G.Cards, Parser = G.Parser;
  var soloNet = G.Session.solo();
  var blitzNet = G.Session.blitz(); // mode Blitz (adu cepat) melawan bot
  var net = soloNet;      // sesi yang sedang dipakai
  var game = net.view;    // data layar dari sesi itu
  var $ = function (id) { return document.getElementById(id); };
  var ui = { calc: [], err: null, lastRound: -1, lastSec: null, bubbleT: {}, log: '', prevPen: [0, 0, 0, 0], seatKey: '', menuMsg: '', emoteUntil: 0, reconnecting: false };
  var store = (function () { try { return localStorage; } catch (e) { return null; } })();
  // Sesi online disimpan per tab (sessionStorage): tahan muat ulang, tidak bentrok antar tab.
  var ss = (function () { try { return sessionStorage; } catch (e) { return null; } })();
  var SESSION_KEY = 'g24_session', SESSION_MAX_AGE = 10 * 60 * 1000, EMOTE_COOLDOWN = 3000;
  // Salinan di localStorage (SEAT_KEY): kalau tab ditutup, tab baru masih bisa kembali ke kursi itu
  // lewat tombol "Lanjut ke room" selama server menahan kursi (90 detik). Tidak tersambung sendiri, supaya dua tab tidak berebut.
  var SEAT_KEY = 'g24_seat', SEAT_MAX_AGE = 95 * 1000;
  /** touch = hanya menyegarkan waktu. Kursi tab lain yang lebih baru di localStorage tidak ditimpa. */
  function saveSession(o, touch) {
    try {
      if (!o || !o.token) return;
      var v = JSON.stringify(o.session());
      if (ss) ss.setItem(SESSION_KEY, v);
      var other = touch ? readSeat() : null;
      if (store && !(other && other.token !== o.token)) store.setItem(SEAT_KEY, v);
    } catch (e) { /* abaikan */ }
  }
  function clearSession() { try { if (ss) ss.removeItem(SESSION_KEY); if (store) store.removeItem(SEAT_KEY); } catch (e) { /* abaikan */ } }
  /** Kursi dari tab lain (atau tab yang sudah ditutup) yang mungkin masih ditahan server. */
  function readSeat() {
    try {
      var s = JSON.parse(store && store.getItem(SEAT_KEY));
      if (!s || typeof s.code !== 'string' || typeof s.token !== 'string' || Date.now() - s.t > SEAT_MAX_AGE) return null;
      return s;
    } catch (e) { return null; }
  }
  function readSession() {
    try {
      var s = JSON.parse(ss && ss.getItem(SESSION_KEY));
      if (!s || typeof s.code !== 'string' || typeof s.token !== 'string' || Date.now() - s.t > SESSION_MAX_AGE) return null;
      return s;
    } catch (e) { return null; }
  }

  // ---------- emote: ikon garis, bukan emoji ----------
  var EMOTE_SVG = [
    // 0 yakin: senyum miring
    '<circle cx="14" cy="14" r="11"/><circle cx="10" cy="11.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="18" cy="11.5" r="1.2" fill="currentColor" stroke="none"/><path d="M9 17.5q5 3.5 10-1.5"/>',
    // 1 curiga: satu alis naik
    '<circle cx="14" cy="14" r="11"/><circle cx="10" cy="12.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="18" cy="12.5" r="1.2" fill="currentColor" stroke="none"/><path d="M7.5 9.5h5M15.5 7.5l5 1.5M10 19h8"/>',
    // 2 ngetawain: mata tertutup, mulut terbuka
    '<circle cx="14" cy="14" r="11"/><path d="M7.5 12q2.5-3 5 0M15.5 12q2.5-3 5 0"/><path d="M8.5 16.5h11q-1 5.5-5.5 5.5t-5.5-5.5z"/>',
    // 3 GG
    '<rect x="2.5" y="5.5" width="23" height="17" rx="5"/><text x="14" y="18.5" text-anchor="middle" font-family="Fredoka, Arial Rounded MT Bold, sans-serif" font-weight="600" font-size="10.5" fill="currentColor" stroke="none">GG</text>'
  ];
  // Ikon garis untuk tombol kecil. Warna ikut teks tombol.
  function icon(p) {
    return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }
  var ICON = {
    close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
    gear: icon('<circle cx="12" cy="12" r="2.8"/><circle cx="12" cy="12" r="6.6"/><path stroke-width="3.4" d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.5 1.5M17.1 17.1l1.5 1.5M5.4 18.6l1.5-1.5M17.1 6.9l1.5-1.5"/>'),
    menu: icon('<path d="M4 7h16M4 12h16M4 17h16"/>'),
    user: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'),
    search: icon('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    bulb: icon('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>'),
    noentry: icon('<circle cx="12" cy="12" r="9"/><path d="M5.6 18.4L18.4 5.6"/>'),
    check: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    smile: icon('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5q3.5 3 7 0"/><path d="M9 9.5v.5M15 9.5v.5"/>'),
    share: icon('<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>'),
    copy: icon('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    back: icon('<path d="M15 5l-7 7 7 7"/>'),
    book: icon('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M9 8h7"/>'),
    chat: icon('<path d="M4 5h16v11H9l-5 4z"/><path d="M8.5 9.5h7M8.5 12.5h4"/>'),
    pencil: icon('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>')
  };
  function emoteSvg(id) {
    return '<svg class="emo" viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + EMOTE_SVG[id] + '</svg>';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function nm(pid) {
    if (pid === game.you) return T('you');
    var p = game.players[pid];
    return p && p.name ? p.name : '';
  }
  function isBot(pid) { var p = game.players[pid]; return !!p && !p.human; }

  // ---------- tokoh: makhluk penyamar dari cerita rakyat + 3 tokoh Mathfia, semua bertopi kecil ----------
  var E = '#04050c';
  var W = ' stroke="' + E + '" stroke-width="3" stroke-linejoin="round"';
  function st(w) { return ' stroke="' + E + '" stroke-width="' + w + '"'; }
  function hat(y, r) {
    return '<g transform="translate(0 ' + (y || 0) + ') rotate(' + (r || 0) + ' 32 12)">' +
      '<path d="M23 15.5Q23 6 32 6Q41 6 41 15.5Z" fill="#1d2140"' + st(2.5) + '/>' +
      '<rect x="17" y="13.5" width="30" height="4.5" rx="2.2" fill="#1d2140"' + st(2.5) + '/>' +
      '<rect x="23.5" y="11" width="17" height="2.6" fill="#ffd23f"/></g>';
  }
  function eye(x, y, r, dx) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#fff"' + st(1.8) + '/>' +
      '<circle cx="' + (x + dx) + '" cy="' + y + '" r="' + (r * 0.48) + '" fill="' + E + '"/>';
  }
  function slit(x, y, c) {
    return '<path d="M' + x + ' ' + y + 'q5-5 10 0q-5 4-10 0Z" fill="' + c + '"' + st(2) + '/>' +
      '<rect x="' + (x + 4) + '" y="' + (y - 3.5) + '" width="2" height="7" rx="1" fill="' + E + '"/>';
  }
  function nostrils(y) {
    return '<ellipse cx="28.5" cy="' + y + '" rx="1.6" ry="2.4" fill="' + E + '"/><ellipse cx="35.5" cy="' + y + '" rx="1.6" ry="2.4" fill="' + E + '"/>';
  }
  var CHARS = [
    function kitsune() {
      var o = '#f28a2e';
      return '<path d="M12 10L27 24L13 31Z" fill="' + o + '"' + W + '/><path d="M52 10L37 24L51 31Z" fill="' + o + '"' + W + '/>' +
        '<path d="M12 31Q12 21 32 21Q52 21 52 31Q52 46 32 59Q12 46 12 31Z" fill="' + o + '"' + W + '/>' +
        '<path d="M14 35Q25 36 32 49Q39 36 50 35Q47 48 32 59Q17 48 14 35Z" fill="#fff"' + st(2) + '/>' +
        '<path d="M20 32q4-3 8 0M36 32q4-3 8 0" stroke="' + E + '" stroke-width="2.8" fill="none" stroke-linecap="round"/>' +
        '<path d="M22 27l3-3M42 27l-3-3" stroke="#e5483f" stroke-width="2.4" stroke-linecap="round"/>' +
        '<ellipse cx="32" cy="55" rx="3" ry="2.2" fill="' + E + '"/>' + hat(7);
    },
    function tanuki() {
      var b = '#9a6a45';
      return '<circle cx="18" cy="23" r="6" fill="' + b + '"' + W + '/><circle cx="46" cy="23" r="6" fill="' + b + '"' + W + '/>' +
        '<ellipse cx="32" cy="38" rx="21" ry="19" fill="' + b + '"' + W + '/>' +
        '<ellipse cx="23" cy="36" rx="7.5" ry="5.5" fill="#3a2618" transform="rotate(20 23 36)"/>' +
        '<ellipse cx="41" cy="36" rx="7.5" ry="5.5" fill="#3a2618" transform="rotate(-20 41 36)"/>' +
        eye(24, 35, 3, 0.8) + eye(40, 35, 3, -0.8) +
        '<ellipse cx="32" cy="47" rx="9" ry="6.5" fill="#efdcc2"' + st(2) + '/><ellipse cx="32" cy="44.5" rx="3" ry="2" fill="' + E + '"/>' +
        '<path d="M29 50q3 2 6 0" stroke="' + E + '" stroke-width="1.8" fill="none" stroke-linecap="round"/>' + hat(6, -6) +
        '<path d="M33 2Q44 4 39 14Q28 12 33 2Z" fill="#33b85c"' + st(2) + '/><path d="M34 4L38 12" stroke="' + E + '" stroke-width="1.2"/>';
    },
    function ngepet() {
      var p = '#5b4a6e';
      return '<path d="M12 28L14 12L26 22Z" fill="' + p + '"' + W + '/><path d="M52 28L50 12L38 22Z" fill="' + p + '"' + W + '/>' +
        '<path d="M11 36Q11 19 32 19Q53 19 53 36Q53 56 32 58Q11 56 11 36Z" fill="' + p + '"' + W + '/>' +
        '<path d="M20 31l8 2M44 31l-8 2" stroke="' + E + '" stroke-width="2.6" stroke-linecap="round"/>' + eye(24, 36, 3, 1) + eye(40, 36, 3, 1) +
        '<path d="M22 50L19 42L26 47Z" fill="#fff"' + st(1.5) + '/><path d="M42 50L45 42L38 47Z" fill="#fff"' + st(1.5) + '/>' +
        '<ellipse cx="32" cy="47" rx="9" ry="6.5" fill="#f2a1b5"' + st(2.5) + '/>' + nostrils(47) +
        '<circle cx="52" cy="54" r="6" fill="#ffd23f"' + st(2.2) + '/><path d="M52 51v6" stroke="' + E + '" stroke-width="1.6"/>' + hat(5);
    },
    function kelpie() {
      var k = '#2fa3a0';
      return '<path d="M23 22L21 9L30 18Z" fill="' + k + '"' + W + '/><path d="M41 22L43 9L34 18Z" fill="' + k + '"' + W + '/>' +
        '<path d="M20 22Q32 14 44 22L47 46Q47 60 32 60Q17 60 17 46Z" fill="' + k + '"' + W + '/>' +
        '<path d="M21 21q-9 6-4 12q-7 6-2 12q-6 5 0 10" stroke="#33b85c" stroke-width="4.5" fill="none" stroke-linecap="round"/>' +
        eye(26, 33, 3.2, 1) + eye(39, 33, 3.2, 1) +
        '<ellipse cx="32" cy="50" rx="11" ry="7.5" fill="#8fdbd2"' + st(2.5) + '/>' + nostrils(50) + hat(6, 8);
    },
    function selkie() {
      var s = '#8ea0c4';
      return '<ellipse cx="14" cy="54" rx="8" ry="4" fill="#6c7fa6"' + W + ' transform="rotate(-25 14 54)"/>' +
        '<ellipse cx="50" cy="54" rx="8" ry="4" fill="#6c7fa6"' + W + ' transform="rotate(25 50 54)"/>' +
        '<ellipse cx="32" cy="39" rx="21" ry="19" fill="' + s + '"' + W + '/>' +
        '<circle cx="24" cy="35" r="5" fill="' + E + '"/><circle cx="40" cy="35" r="5" fill="' + E + '"/>' +
        '<circle cx="25.5" cy="33.5" r="1.6" fill="#fff"/><circle cx="41.5" cy="33.5" r="1.6" fill="#fff"/>' +
        '<circle cx="28" cy="46" r="5" fill="#dde3f2"/><circle cx="36" cy="46" r="5" fill="#dde3f2"/><path d="M30 41h4l-2 2.5Z" fill="' + E + '"/>' +
        '<path d="M10 44l10 1M10 49l10-2M54 44l-10 1M54 49l-10-2" stroke="' + E + '" stroke-width="1.5" stroke-linecap="round"/>' + hat(6, -5);
    },
    function nagual() {
      var j = '#f2b33a', d = '#7a4a12';
      return '<circle cx="17" cy="23" r="6" fill="' + j + '"' + W + '/><circle cx="47" cy="23" r="6" fill="' + j + '"' + W + '/>' +
        '<ellipse cx="32" cy="38" rx="21" ry="19" fill="' + j + '"' + W + '/>' +
        '<circle cx="17" cy="33" r="2.4" fill="' + d + '"/><circle cx="47" cy="33" r="2.4" fill="' + d + '"/><circle cx="15" cy="42" r="2" fill="' + d + '"/>' +
        '<circle cx="49" cy="42" r="2" fill="' + d + '"/><circle cx="22" cy="27" r="1.8" fill="' + d + '"/><circle cx="42" cy="27" r="1.8" fill="' + d + '"/>' +
        slit(19, 35, '#9be36b') + slit(35, 35, '#9be36b') +
        '<ellipse cx="32" cy="47" rx="9" ry="6.5" fill="#fff4dc"' + st(2) + '/><path d="M29.5 43h5l-2.5 3Z" fill="#c2566b"/>' +
        '<path d="M32 46v2.5q-2 2-4 1M32 48.5q2 2 4 1" stroke="' + E + '" stroke-width="1.6" fill="none" stroke-linecap="round"/>' + hat(5, -8);
    },
    function kartu() {
      var c = '#e5483f', s = '#a52a25';
      return '<rect x="22" y="54" width="7" height="8" rx="3" fill="' + s + '"' + st(2.5) + '/><rect x="35" y="54" width="7" height="8" rx="3" fill="' + s + '"' + st(2.5) + '/>' +
        '<rect x="14" y="17" width="36" height="40" rx="8" fill="' + c + '"' + W + '/>' +
        '<rect x="18" y="21" width="28" height="32" rx="5" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.6"/>' +
        eye(26, 33, 5.2, 1.6) + eye(38, 33, 5.2, 1.6) +
        '<path d="M21 26l9 2.5M43 26l-9 2.5" stroke="' + E + '" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M28 45q4 2 8 0" stroke="' + E + '" stroke-width="2.4" fill="none" stroke-linecap="round"/>' + hat(4);
    },
    function mochi() {
      var c = '#3f6ff0', s = '#2a4bb0';
      return '<ellipse cx="23" cy="59" rx="6" ry="3.5" fill="' + s + '"' + st(2.5) + '/><ellipse cx="41" cy="59" rx="6" ry="3.5" fill="' + s + '"' + st(2.5) + '/>' +
        '<path d="M9 48Q9 19 32 19Q55 19 55 48Q55 58 45 58H19Q9 58 9 48Z" fill="' + c + '"' + W + '/>' +
        '<path d="M14 46Q15 54 22 55" stroke="' + s + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
        eye(25, 37, 5.2, -1.8) + eye(39, 37, 5.2, -1.8) +
        '<ellipse cx="19" cy="45" rx="3" ry="1.8" fill="#fff" opacity=".35"/><ellipse cx="45" cy="45" rx="3" ry="1.8" fill="#fff" opacity=".35"/>' +
        '<path d="M29 47h6" stroke="' + E + '" stroke-width="2.4" stroke-linecap="round"/>' + hat(5);
    },
    function topeng() {
      var c = '#33b85c', s = '#22803f';
      return '<circle cx="32" cy="39" r="20" fill="' + c + '"' + W + '/>' +
        '<path d="M16 47Q19 56 28 58" stroke="' + s + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
        '<path d="M12 35Q12 29 20 29H44Q52 29 52 35Q52 42 44 42Q38 42 35 38H29Q26 42 20 42Q12 42 12 35Z" fill="' + E + '"/>' +
        '<ellipse cx="22" cy="35.5" rx="4" ry="3.2" fill="#fff"/><ellipse cx="42" cy="35.5" rx="4" ry="3.2" fill="#fff"/>' +
        '<circle cx="23" cy="36" r="1.7" fill="' + E + '"/><circle cx="43" cy="36" r="1.7" fill="' + E + '"/>' +
        '<path d="M27 49q5 3 10 0" stroke="' + E + '" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
        '<circle cx="12" cy="48" r="4" fill="' + s + '"' + st(2.5) + '/><circle cx="52" cy="48" r="4" fill="' + s + '"' + st(2.5) + '/>' + hat(7);
    }
  ];
  function charSvg(k) {
    return '<svg viewBox="0 0 64 64" aria-hidden="true"><g class="bean">' + CHARS[k % CHARS.length]() + '</g></svg>';
  }
  /** Nama tokoh sesuai bahasa. Nama makhluk cerita rakyat tetap, tokoh Mathfia diterjemahkan. */
  function charName(k) { return T('char_' + k); }
  // Asal ceritanya (kunci i18n untuk asal). Nama tampil lewat charName().
  var CHAR_INFO = [
    ['Kitsune', 'org_jp'], ['Tanuki', 'org_jp'], ['Babi Ngepet', 'org_id'], ['Kelpie', 'org_sc'], ['Selkie', 'org_ie'],
    ['Nagual', 'org_mx'], ['Kartu', 'org_mf'], ['Mochi', 'org_mf'], ['Topeng', 'org_mf']
  ];
  /** Tokoh pilihan pemain, disimpan di browser. -1 = belum memilih. */
  function myChar() {
    var v = store ? parseInt(store.getItem('g24_char'), 10) : NaN;
    return v >= 0 && v < CHARS.length ? v : -1;
  }
  // Solo: kamu memakai tokoh pilihanmu, bot dapat tokoh sisa secara acak (diacak sekali per muat halaman).
  var soloOrder = (function () {
    var a = [], i, j, t;
    for (i = 0; i < CHARS.length; i++) a.push(i);
    for (i = a.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  })();
  function soloChars(n, you) {
    var mine = myChar(), out = [], pool, i;
    if (mine < 0) mine = soloOrder[0];
    pool = soloOrder.filter(function (k) { return k !== mine; });
    for (i = 0; i < n; i++) out.push(i === you ? mine : pool.shift());
    return out;
  }
  /**
   * Tokoh untuk kursi pid. Online: dari server (lobby: list[pid].char, game: game.chars).
   * Solo: dari soloChars. list = daftar lobby kalau ada.
   */
  function charOf(pid, list) {
    if (list && list[pid] && typeof list[pid].char === 'number') return list[pid].char;
    if (game.chars && game.chars.length > pid) return game.chars[pid];
    var n = list ? list.length : (game.players.length || 4);
    var you = list ? 3 : game.you;
    return soloChars(n, you)[pid];
  }
  function avatar(pid, list) { return charSvg(charOf(pid, list)); }

  // ---------- teks tetap ----------
  function applyStatic() {
    document.documentElement.lang = I.lang;
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = T(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-ph]').forEach(function (el) { el.setAttribute('placeholder', T(el.getAttribute('data-i18n-ph'))); });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) { el.setAttribute('aria-label', T(el.getAttribute('data-i18n-aria'))); });
    document.querySelectorAll('[data-icon]').forEach(function (el) { el.innerHTML = ICON[el.getAttribute('data-icon')] || ''; });
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === I.lang)); });
    $('sound').textContent = T(S.muted ? 'sndOff' : 'sndOn');
    $('sound').setAttribute('aria-pressed', String(!S.muted));
    $('musicBtn').textContent = T(S.musicMuted ? 'sndOff' : 'sndOn');
    $('musicBtn').setAttribute('aria-pressed', String(!S.musicMuted));
    $('sfxVol').value = S.sfxVolume; $('sfxVolOut').textContent = S.sfxVolume + '%';
    $('musicVol').value = S.musicVolume; $('musicVolOut').textContent = S.musicVolume + '%';
    $('sfxVol').disabled = S.muted; $('musicVol').disabled = S.musicMuted;
    document.querySelectorAll('.howtoHtml').forEach(function (el) { el.innerHTML = T('howtoHtml'); });
    // Masukan dikirim ke server. Dibuka langsung dari file (tanpa server), tombolnya disembunyikan.
    ['fbMenu', 'fbFinal'].forEach(function (id) { var el = $(id); if (el) el.classList.toggle('hidden', !served); });
    $('appVer').textContent = T('versionLabel', { v: G.VERSION });
    renderLineup();
    renderProfile();
    renderTutBadge();
    renderModeTabs();
    renderSpeed();
    renderMenuMsg();
    renderRooms();
  }

  // ---------- kursi lawan ----------
  function opponents() {
    return game.players.filter(function (p) { return p.id !== game.you; });
  }

  function buildSeats() {
    var opp = opponents();
    var h = '';
    opp.forEach(function (p) {
      var i = p.id;
      h += '<div class="seat" id="seat' + i + '">' +
        '<div class="bubble" id="bub' + i + '"></div>' +
        '<div class="off-tag hidden" id="off' + i + '">' + T('offline') + '</div>' +
        '<div class="ava">' + avatar(i) + '</div>' +
        '<div><div class="name">' + esc(p.name || '') + '</div>' +
        '<span class="lamp" id="lamp' + i + '"><i></i><span></span></span></div>' +
        '<div class="pen" id="penw' + i + '"><b id="pen' + i + '">0</b><em>' + T('penalty') + '</em></div>' +
        '<span class="acc-chip hidden" id="chip' + i + '"></span>' +
        '</div>';
    });
    var box = $('bots');
    box.innerHTML = h;
    box.style.setProperty('--n', opp.length);
    box.className = 'bots' + (opp.length === 1 ? ' n1' : '');
  }

  function bumpPen(el, pid) {
    var p = game.players[pid];
    if (el && p && p.penalty > ui.prevPen[pid]) {
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    }
  }

  function renderSeats() {
    var key = game.players.map(function (p) { return p.id + ':' + p.name; }).join('|') + '/' + game.you;
    if (key !== ui.seatKey) { ui.seatKey = key; buildSeats(); }
    var ph = game.phase;
    opponents().forEach(function (p) {
      var i = p.id, cls = 'seat';
      if (p.on) cls += ' on';
      var isCand = ph === 'pick' && game.candidates.indexOf(i) >= 0;
      if (ph === 'pick' && !isCand && game.accuser !== i) cls += ' dim';
      if (isCand && game.accuser === game.you) cls += ' cand';
      if ((ph === 'lock' || ph === 'pick' || ph === 'prove') && game.accuser === i) cls += ' accuser';
      if (ph === 'prove' && game.accused === i) cls += ' target';
      var offline = p.human && p.connected === false && !p.out;
      if (offline) cls += ' offline';
      $('off' + i).classList.toggle('hidden', !offline);
      $('off' + i).textContent = T('offline');
      var el = $('seat' + i);
      if (el.className !== cls) el.className = cls;
      var lamp = $('lamp' + i);
      lamp.className = 'lamp' + (p.on ? ' on' : '');
      lamp.lastChild.textContent = T(p.on ? 'on' : 'off');
      $('pen' + i).textContent = p.penalty;
      bumpPen($('penw' + i), i);
      // Kamu yang menuding: kartu pemain yang boleh dituding jadi tombol (ketuk, atau Enter/Spasi).
      var canPick = isCand && game.accuser === game.you;
      if (canPick) {
        el.setAttribute('data-pick', i); el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0');
        el.setAttribute('aria-label', T('accuseBtn', { n: p.name }));
      } else {
        el.removeAttribute('data-pick'); el.removeAttribute('role'); el.removeAttribute('tabindex'); el.removeAttribute('aria-label');
      }
      var chip = $('chip' + i);
      chip.classList.toggle('hidden', !canPick);
      // Dua teks: panjang untuk layar lebar, pendek untuk HP (CSS memilih).
      if (canPick) chip.innerHTML = '<span class="cl">' + T('accuseChip') + '</span><span class="cs">' + T('accuseShort') + '</span>';
    });
  }

  function bubble(pid, text) {
    if (pid === game.you || !isBot(pid) || !text) return;
    var el = $('bub' + pid);
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(ui.bubbleT[pid]);
    ui.bubbleT[pid] = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  // ---------- kartu ----------
  function cardFace(c) {
    var s = Cards.SYMBOL[c.suit];
    var val = c.rank === 'A' ? '= ' + T('aceVal') : (c.rank === 'J' || c.rank === 'Q' || c.rank === 'K') ? '= 10' : '';
    return '<div class="face front' + (Cards.isRed(c) ? ' red' : '') + '">' +
      '<div class="corner"><b>' + c.rank + '</b><span>' + s + '</span></div>' +
      '<div class="pip">' + s + '</div>' +
      '<div class="corner br"><b>' + c.rank + '</b><span>' + s + '</span></div>' +
      (val ? '<div class="val">' + val + '</div>' : '') + '</div>';
  }

  function usedCards() {
    var u = {};
    ui.calc.forEach(function (t) { if (t.t === 'num') u[t.card] = true; });
    return u;
  }
  function humanProving() { return game.phase === 'prove' && game.accused === game.you; }
  /** Mode Blitz: solo (sesi blitzNet) atau online (server mengirim mode 'blitz'). */
  function isBlitz() { return net === blitzNet || game.mode === 'blitz'; }
  function blitzPlaying() { return isBlitz() && game.phase === 'play'; }
  function meP() { return game.players[game.you] || {}; }
  /** Kalkulator boleh dipakai: kamu yang dituding (Classic), atau ronde Blitz yang belum kamu jawab. */
  function calcActive() { return humanProving() || (blitzPlaying() && !meP().solved); }
  /** Jeda setelah kirim rumus yang bukan 24 (Blitz, mode Rumus). */
  function waiting() { return isBlitz() && Date.now() < (ui.bzWaitUntil || 0); }

  function renderCards() {
    // Hitung mundur sebelum ronde 1: meja masih kosong. Kartu dibagi saat ronde 1 mulai.
    if (game.phase === 'ready' || !game.cards.length) {
      $('cards').innerHTML = '';
      ui.lastRound = -1;
      $('deckInfo').textContent = '';
      return;
    }
    if (game.round !== ui.lastRound) {
      ui.lastRound = game.round;
      $('cards').innerHTML = game.cards.map(function (c, i) {
        return '<div class="card" id="card' + i + '" data-tap="' + i + '" style="--i:' + i + '" aria-label="' + c.rank + ' ' + c.suit + '">' +
          '<div class="inner"><div class="face back"></div>' + cardFace(c) + '</div></div>';
      }).join('');
      if (ui.quietDeal) ui.quietDeal = false; else S.deal();
    }
    var u = usedCards(), proving = calcActive() && ui.calcMode === 'expr';
    game.cards.forEach(function (c, i) {
      var el = $('card' + i);
      if (!el) return;
      el.classList.toggle('used', proving && !!u[i]);
      el.classList.toggle('tap', proving && !u[i] && c.rank !== 'A');
    });
    $('deckInfo').textContent = isBlitz() ? '' : T('deckLeft', { k: game.deckLeft });
  }

  // ---------- panel kamu ----------
  function tokLabel(t) {
    if (t.t === 'num') return String(t.v);
    if (t.t === 'op') return { '+': '+', '-': '−', '*': '×', '/': '÷' }[t.v];
    return t.t;
  }

  // Tombol kecil di kolom rumus untuk pindah cara hitung: Gabung (ketuk dua angka) atau Rumus (ketik dengan kurung).
  function calcModeBtn() {
    return '<button class="calc-mode" id="calcMode">' + T(ui.calcMode === 'combine' ? 'calcToExpr' : 'calcToCombine') + '</button>';
  }
  /** Kalkulator: Gabung atau Rumus, sesuai pilihan pemain. withImp = tombol Mustahil (hanya Classic). */
  function renderCalcAny(withImp) { return ui.calcMode === 'combine' ? renderCombine(withImp) : renderCalc(withImp); }

  function renderCalc(withImp) {
    var u = usedCards(), full = Object.keys(u).length === 4;
    var pv = Parser.evaluate(ui.calc), h = '';
    var res = '';
    if (ui.calc.length && pv.ok) {
      var is24 = G.Frac.isInt(pv.value, 24);
      res = '<span class="res' + (full ? (is24 ? ' ok' : ' no') : '') + '">= ' + G.Frac.toString(pv.value) + '</span>';
    }
    h += '<div class="expr" aria-live="polite">' +
      (ui.calc.length ? '<span>' + ui.calc.map(tokLabel).join(' ') + '</span>' : '<span class="ph">' + T('placeholder') + '</span>') +
      res + calcModeBtn() + '</div><div class="keys">';
    game.cards.forEach(function (c, i) {
      var s = Cards.SYMBOL[c.suit], red = Cards.isRed(c) ? ' red' : '', dis = u[i] ? ' disabled' : '';
      if (c.rank === 'A') {
        h += '<button class="key c' + red + '" data-card="' + i + '" data-v="1"' + dis + '>1<small>A' + s + '</small></button>';
        h += '<button class="key c' + red + '" data-card="' + i + '" data-v="11"' + dis + '>11<small>A' + s + '</small></button>';
      } else {
        var v = Cards.values(c)[0];
        h += '<button class="key c' + red + '" data-card="' + i + '" data-v="' + v + '"' + dis + '>' + v + '<small>' + c.rank + s + '</small></button>';
      }
    });
    [['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷'], ['(', '('], [')', ')']].forEach(function (o) {
      h += '<button class="key op" data-op="' + o[0] + '" aria-label="' + o[1] + '">' + o[1] + '</button>';
    });
    h += '</div><div class="act' + (withImp ? '' : ' n3') + '">' +
      '<button class="btn" id="undo">' + T('undo') + '</button>' +
      '<button class="btn" id="clr">' + T('clear') + '</button>' +
      (withImp ? '<button class="btn imp' + (game.players[game.you].claim === 'impossible' ? ' hot' : '') + '" id="declImp">' + T('declImp') + '</button>' : '') +
      '<button class="btn pri" id="sub"' + (full && pv.ok && !waiting() ? '' : ' disabled') + '>' + T('submit') + '</button></div>' +
      '<div class="err">' + (ui.err ? esc(T('err_' + ui.err)) : '') + '</div>';
    return h;
  }

  // ---------- cara hitung Gabung: ketuk angka, tanda, lalu angka lain ----------
  var Comb = G.Combine, Fr = G.Frac;
  var OP_SHOW = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  ui.calcMode = (store && store.getItem('g24_calc')) === 'expr' ? 'expr' : 'combine';
  /** Keadaan Gabung untuk kartu yang sedang tampil. Dibuat ulang tiap kartu baru. */
  function cbState() {
    var key = game.round + '|' + game.cards.map(function (c) { return c.id || c.rank + c.suit; }).join(',');
    if (!ui.cb || ui.cbKey !== key) { ui.cb = Comb.init(game.cards); ui.cbKey = key; ui.cbSel = null; ui.cbOp = null; }
    return ui.cb;
  }
  function cbReset() { ui.cb = null; ui.cbSel = null; ui.cbOp = null; }

  function renderCombine(withImp) {
    var st = cbState(), tiles = st.tiles, sel = ui.cbSel, op = ui.cbOp, done = Comb.done(st), ok24 = Comb.is24(st);
    var line;
    if (done) line = ok24 ? '<span class="res ok">= 24</span>' : '<span class="res no">' + esc(T('cbNot24', { v: Fr.toString(tiles[0].v) })) + '</span>';
    else if (sel === null || !tiles[sel]) line = '<span class="ph">' + T('cbHint') + '</span>';
    else line = '<span>' + Fr.toString(tiles[sel].v) + (op ? ' ' + OP_SHOW[op] : '') + ' <span class="ph">' + T(op ? 'cbPickB' : 'cbPickOp') + '</span></span>';
    var h = '<div class="expr cb-line" aria-live="polite">' + line + calcModeBtn() + '</div><div class="keys cb-keys">';
    tiles.forEach(function (t, i) {
      var on = sel === i ? ' sel' : '';
      if (t.leaf) {
        var c = game.cards[t.card], red = Cards.isRed(c) ? ' red' : '', s = Cards.SYMBOL[c.suit];
        if (t.ace) {
          // As: dua tombol kecil, 1 dan 11. Menekan salah satunya juga memilih ubin ini.
          h += '<div class="key c tile ace' + red + on + '" role="group" aria-label="' + T('aceTip') + '">' +
            [1, 11].map(function (v) { return '<button data-ct="' + i + '" data-av="' + v + '" class="' + (Fr.isInt(t.v, v) ? 'on' : '') + '" aria-pressed="' + Fr.isInt(t.v, v) + '">' + v + '</button>'; }).join('') +
            '<small>A' + s + '</small></div>';
        } else {
          h += '<button class="key c tile' + red + on + '" data-ct="' + i + '" aria-pressed="' + (sel === i) + '">' + Fr.toString(t.v) + '<small>' + c.rank + s + '</small></button>';
        }
      } else {
        h += '<button class="key tile mix' + on + '" data-ct="' + i + '" aria-pressed="' + (sel === i) + '">' + Fr.toString(t.v) + '<small>' + esc(Parser.toText(t.toks)) + '</small></button>';
      }
    });
    [['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷']].forEach(function (o) {
      h += '<button class="key op' + (op === o[0] ? ' sel' : '') + '" data-cop="' + o[0] + '" aria-label="' + o[1] + '" aria-pressed="' + (op === o[0]) + '"' + (sel === null || done ? ' disabled' : '') + '>' + o[1] + '</button>';
    });
    h += '</div><div class="act' + (withImp ? '' : ' n3') + '">' +
      '<button class="btn" id="undo"' + (st.hist.length ? '' : ' disabled') + '>' + T('undo') + '</button>' +
      '<button class="btn" id="clr"' + (st.hist.length || sel !== null ? '' : ' disabled') + '>' + T('clear') + '</button>' +
      (withImp ? '<button class="btn imp' + (game.players[game.you].claim === 'impossible' ? ' hot' : '') + '" id="declImp">' + T('declImp') + '</button>' : '') +
      '<button class="btn pri" id="sub"' + (ok24 && !waiting() ? '' : ' disabled') + '>' + T('submit') + '</button></div>' +
      '<div class="err">' + (ui.err ? esc(T('err_' + ui.err)) : '') + '</div>';
    return h;
  }

  /** Ketuk ubin i (av = nilai As yang dipilih). Ubin, tanda, ubin: keduanya digabung jadi satu. */
  function cbTap(i, av) {
    var st = cbState();
    if (!st.tiles[i]) return;
    if (av) Comb.setAce(st, i, av);
    if (ui.cbSel !== null && ui.cbOp && ui.cbSel !== i) {
      var r = Comb.combine(st, ui.cbSel, ui.cbOp, i);
      if (!r.ok) { ui.err = r.error; S.off(); renderAll(); return; }
      ui.err = null; S.click();
      ui.cbOp = null;
      ui.cbSel = Comb.done(st) ? null : r.index; // hasil gabungan langsung terpilih, supaya bisa lanjut
      cbAfter();
      return;
    }
    ui.cbSel = (ui.cbSel === i && !av) ? null : i;
    if (ui.cbSel === null) ui.cbOp = null;
    ui.err = null; S.click(); renderAll();
  }
  function cbOpTap(op) {
    if (ui.cbSel === null) return;
    ui.cbOp = ui.cbOp === op ? null : op;
    ui.err = null; S.click(); renderAll();
  }
  /** Setelah gabung: di Blitz, hasil 24 langsung dikirim. Di Classic, tombol Kirim menyala. */
  function cbAfter() {
    var st = cbState();
    if (isBlitz() && Comb.is24(st)) { sendCalc(); return; }
    if (Comb.done(st) && !Comb.is24(st)) S.off();
    renderAll();
  }
  function cbUndo() { if (Comb.undo(cbState())) { ui.cbSel = null; ui.cbOp = null; ui.err = null; S.click(); } renderAll(); }
  function cbClear() { cbReset(); ui.err = null; S.click(); renderAll(); }

  /** Kirim jawaban dari cara hitung yang sedang dipakai. */
  function sendCalc() {
    var toks = ui.calcMode === 'combine' ? Comb.tokens(cbState()) : ui.calc;
    if (!toks || waiting()) return;
    net.submit(toks, function (r) {
      if (!r.ok) { ui.err = r.error; renderAll(); return; }
      if (isBlitz() && r.is24 === false) {
        // Blitz: bukan 24, coba lagi setelah jeda singkat.
        ui.err = 'wait'; ui.bzWaitUntil = Date.now() + (r.wait || 1500);
        renderAll();
        setTimeout(function () { if (ui.err === 'wait') ui.err = null; renderAll(); }, (r.wait || 1500) + 30);
      }
    });
  }

  function renderMe() {
    var me = game.players[game.you], ph = game.phase, h = '';
    var imp = me.claim === 'impossible';
    // Saat hitung mundur penudingan, lampu yang menyala masih bisa dimatikan (membatalkan). Selain itu terkunci.
    var inLock = ph === 'lock', canToggle = ph === 'observe' || (inLock && !!me.on);
    var swOff = !(ph === 'observe' || (inLock && me.on && !imp)), impOff = !(ph === 'observe' || (inLock && imp));
    // Solo: mesin menyimpan claim. Online lama tanpa claim: lampu menyala dianggap Bisa jawab.
    var ans = me.on && !imp;
    // Tombol emote ada di baris nama (hanya online). Empat pilihannya muncul melayang di atas panel saat tombol ditekan,
    // jadi tidak menambah tinggi panel.
    var emoteHtml = '';
    if (net.mode === 'online') {
      var cool = Date.now() < ui.emoteUntil;
      emoteHtml = '<div class="emote-wrap"><button class="icon-btn emote-btn" id="emoteBtn" aria-expanded="' + !!ui.emoteOpen + '" aria-label="' + T('emotes') + '"' + (cool ? ' disabled' : '') + '>' + ICON.smile + '</button>' +
        '<div class="emotes' + (ui.emoteOpen ? '' : ' hidden') + '" role="group" aria-label="' + T('emotes') + '">';
      for (var k = 0; k < EMOTE_SVG.length; k++) {
        emoteHtml += '<button class="emote" data-emote="' + k + '" aria-label="' + T('emote' + k) + '" title="' + T('emote' + k) + '"' + (cool ? ' disabled' : '') + '>' + emoteSvg(k) + '</button>';
      }
      emoteHtml += '</div></div>';
    }
    h += '<div class="me-row"><div class="me-id"><div class="ava">' + avatar(game.you) + '</div><div>' +
      '<div class="name">' + T('you') + '</div>' +
      '<div class="pen" id="penwMe"><b>' + me.penalty + '</b><em>' + T('penalty') + '</em></div></div>' + emoteHtml + '</div>' +
      // Dua tombol sama besar: Bisa jawab dan Mustahil. Keduanya menyalakan lampu, dan lawan hanya melihat lampu.
      // Tekan tombol yang sedang menyala untuk mematikan lampu.
      '<div class="me-ctrl">' +
      '<button class="claim-btn' + (ans ? ' is-on' : '') + '" role="switch" aria-checked="' + ans + '" id="sw"' + (swOff ? ' disabled' : '') + '>' +
      ICON.bulb + '<span>' + T('btnAnswer') + '</span></button>' +
      '<button class="claim-btn' + (imp ? ' is-on' : '') + '" id="impBtn" aria-pressed="' + imp + '" title="' + T('impBtnTip') + '"' + (impOff ? ' disabled' : '') + '>' +
      ICON.noentry + '<span>' + T('impBtn') + '</span></button></div></div>' +
      '<div class="me-hint">' + T(inLock ? (me.on ? 'meLockOff' : 'meLocked') : !canToggle ? 'meLocked' : me.on ? 'meImpHint' : 'meHint') + '</div>';
    if (humanProving()) h += '<div class="sub">' + renderCalcAny(true) + '</div>';
    var el = $('me');
    el.innerHTML = h;
    el.className = 'panel' + (me.on ? ' on' : '') + (humanProving() ? ' hot' : '');
    bumpPen($('penwMe'), game.you);
  }

  // ---------- pengumuman ----------
  function renderBanner() {
    var b = $('banner'), ph = game.phase, h = '', info = false;
    if (ph === 'lock') {
      h = '<b>' + (game.accuser === game.you ? T('lockYou') : T('lockTitle', { n: esc(nm(game.accuser)) })) + '</b><span>' + T('lockHint', { s: '<i id="cdn">' + Math.ceil(game.remaining() / 1000) + '</i>' }) + '</span>';
    } else if (ph === 'pick') {
      if (game.accuser === game.you) h = '<b>' + T('pickTitle') + '</b><span>' + T('pickHint') + '</span>';
      else { h = '<b>' + T('botPicking', { n: esc(nm(game.accuser)) }) + '</b>'; info = true; }
    } else if (ph === 'prove') {
      if (game.accused === game.you) h = '<b>' + T('accusedYou', { a: esc(nm(game.accuser)) }) + '</b><span>' + T(game.players[game.you].claim === 'impossible' ? 'accusedImpHint' : 'accusedYouHint') + '</span>';
      else h = '<b>' + T('botAccused', { a: esc(nm(game.accuser)), t: esc(nm(game.accused)), v: T(game.accuser === game.you ? 'verbAccuse' : 'verbAccuses') }) + '</b><span>' + T('botProving', { t: esc(nm(game.accused)) }) + '</span>';
    }
    b.className = 'banner' + (info ? ' info' : '') + (h ? '' : ' hidden');
    b.innerHTML = h;
    // Pengumuman dan baris status bicara hal yang sama. Saat pengumuman tampil, baris status disembunyikan supaya hemat tinggi.
    $('log').classList.toggle('hidden', !!h);
  }

  // ---------- hasil ronde ----------
  function renderResult() {
    var box = $('result'), r = game.result;
    if (game.phase !== 'result' || !r) { box.classList.add('hidden'); box.innerHTML = ''; ui.resultKey = ''; return; }
    // Gambar sekali per hasil, supaya animasi terlempar tidak mulai ulang saat layar digambar lagi.
    var rkey = game.round + '|' + r.kind + '|' + I.lang;
    if (rkey === ui.resultKey && !box.classList.contains('hidden')) return;
    ui.resultKey = rkey;
    var stamp, scls = '', text, big = '';
    if (r.kind === 'proof') {
      var a = esc(nm(r.accuser)), t = esc(nm(r.accused));
      // Kata kerja ikut orangnya: Inggris "You take" tapi "Bot A takes".
      var verbA = T(r.accuser === game.you ? 'verbTake' : 'verbTakes'), verbT = T(r.accused === game.you ? 'verbTake' : 'verbTakes');
      if (r.reason === 'impossible') { stamp = 'st_impossible'; scls = ' proven'; text = T('resImpossible', { t: t, a: a, k: verbA, w: T(r.accused === game.you ? 'verbWere' : 'verbWas') }); }
      else if (r.reason === 'notimpossible') { stamp = 'st_notimp'; text = T('resNotImp', { t: t, k: verbT }); }
      else if (r.reason === 'pretend') { stamp = 'st_pretend'; scls = ' neutral'; text = T('resPretend', { t: t }); }
      else if (r.success) { stamp = 'st_proven'; scls = ' proven'; text = T('resProven', { t: t, a: a, k: verbA }); big = esc(r.expr) + ' = 24'; }
      else if (r.reason === 'wrong') { stamp = 'st_wrong'; text = T('resWrong', { t: t, v: esc(r.value), k: verbT }); big = esc(r.expr) + ' = ' + esc(r.value); }
      else if (r.reason === 'timeout') { stamp = 'st_timeout'; text = T('resTimeout', { t: t, k: verbT }); }
      else { stamp = 'st_bluff'; text = T('resBluff', { t: t, k: verbT }); }
    } else if (r.kind === 'pass') { stamp = 'st_pass'; scls = ' neutral'; text = T('resPass'); }
    else if (r.kind === 'impsplit') { stamp = 'st_impsplit'; text = T('resImpSplit'); }
    else { stamp = 'st_split'; text = T('resSplit'); }

    var gains = r.gains.map(function (g) { return '<span>' + esc(nm(g.pid)) + ' +' + g.k + '</span>'; });
    if ((r.kind === 'split' || r.kind === 'impsplit') && r.discarded) gains.push('<span>' + T('discarded', { k: r.discarded }) + '</span>');
    // Setelah ronde, pilihan asli terbuka: siapa yang bilang mustahil, dan siapa yang pura-pura tahu.
    var said = (r.claims || []).filter(function (c) { return c.claim === 'impossible'; }).map(function (c) { return esc(nm(c.pid)); });
    var taunts = (r.taunts || []).filter(function (p) { return r.reason !== 'pretend' || p !== r.accused; }).map(function (p) { return esc(nm(p)); });
    if (said.length) text += '<span class="claims">' + T('claimsLine', { n: said.join(', ') }) + '</span>';
    if (taunts.length) text += '<span class="taunt">' + T('tauntLine', { n: taunts.join(', ') }) + '</span>';
    var sol = '';
    if (!(r.kind === 'proof' && r.success)) {
      sol = '<div class="sol">' + (r.solution ? esc(T('solution', { e: Parser.pretty(r.solution.expr) })) : T('impossible')) + '</div>';
    }
    var last = game.round >= game.totalRounds;
    // Online: ronde lanjut sendiri dari server, jadi tidak ada tombol.
    var nextBtn = net.mode === 'solo' ? '<button class="btn" id="next">' + T(last ? 'finish' : 'next') + '</button>' : '';
    // Panggung kecil: yang dapat kartu terlempar berputar ke luar, yang menang di tudingan melompat senang.
    var losers = r.gains.map(function (g) { return g.pid; }), stage = '';
    if (losers.length) {
      var winner = null;
      if (r.kind === 'proof') winner = losers.indexOf(r.accuser) >= 0 ? r.accused : r.accuser;
      stage = '<div class="stage" aria-hidden="true">' +
        (winner != null ? '<div class="st-win">' + avatar(winner) + '</div>' : '') +
        losers.map(function (p, i) {
          return '<div class="st-out' + (winner != null ? '' : ' solo') + '" style="--d:' + (0.45 + i * 0.18) + 's;--y:' + (i * 14 - (losers.length - 1) * 7) + 'px">' + avatar(p) + '</div>';
        }).join('') + '</div>';
    }
    box.innerHTML = '<div class="file">' + stage + '<div class="stamp' + scls + '">' + T(stamp) + '</div>' +
      (big ? '<div class="expr-big">' + big + '</div>' : '') +
      '<p>' + text + '</p>' + (gains.length ? '<div class="gains">' + gains.join('') + '</div>' : '') + sol +
      '<div class="row">' + nextBtn + '<small id="autoNext"></small></div></div>';
    box.classList.remove('hidden');
  }

  // ---------- Blitz: papan skor, panel kamu, pengumuman, hasil ronde ----------
  function renderStrip() {
    var el = $('bzStrip');
    el.classList.toggle('many', game.players.length > 4); // 5 sampai 8 pemain: dua baris
    el.innerHTML = game.players.map(function (p) {
      var me = p.id === game.you;
      return '<div class="bz-chip' + (p.solved ? ' ok' : '') + (me ? ' me' : '') + (p.out || (p.human && p.connected === false) ? ' gone' : '') + '"' + (p.solved ? ' aria-label="' + esc(T('log_bzSolve', { n: nm(p.id) })) + '"' : '') + '>' +
        '<span class="ava">' + avatar(p.id) + '</span><span class="bz-nm">' + esc(nm(p.id)) + '</span>' +
        '<b class="bz-sc">' + p.score + '</b>' + (p.solved ? '<span class="bz-tick">' + ICON.check + '</span>' : '') + '</div>';
    }).join('');
  }

  function renderMeBlitz() {
    var me = meP(), h;
    var status = me.solved
      ? '<div class="bz-done"><b>' + T('bzDone', { p: me.gained }) + '</b><small>' + T('bzDoneSub') + '</small></div>' : '';
    h = '<div class="me-row"><div class="me-id"><div class="ava">' + avatar(game.you) + '</div><div>' +
      '<div class="name">' + T('you') + '</div>' +
      '<div class="pen"><b>' + (me.score || 0) + '</b><em>' + T('pts') + '</em></div></div></div>' + status + '</div>';
    if (calcActive()) h += '<div class="sub">' + renderCalcAny(false) + '</div>';
    var el = $('me');
    el.innerHTML = h;
    el.className = 'panel' + (me.solved ? ' on' : '') + (calcActive() ? ' bz-on' : '');
  }

  function renderBannerBlitz() {
    var b = $('banner'), h = '';
    if (game.phase === 'play' && game.first !== null && game.first !== undefined) {
      h = '<b>' + (game.first === game.you ? T('bzFirstYou') : T('bzFirst', { n: esc(nm(game.first)) })) + '</b>';
    }
    b.className = 'banner info' + (h ? '' : ' hidden');
    b.innerHTML = h;
    $('log').classList.toggle('hidden', !!h);
  }

  function renderResultBlitz() {
    var box = $('result'), r = game.result;
    if (game.phase !== 'result' || !r) { box.classList.add('hidden'); box.innerHTML = ''; ui.resultKey = ''; return; }
    var rkey = 'bz|' + game.round + '|' + I.lang;
    if (rkey === ui.resultKey && !box.classList.contains('hidden')) return;
    ui.resultKey = rkey;
    var mine = r.solvers.filter(function (s) { return s.pid === game.you; })[0];
    var stamp = mine ? 'st_bzYou' : r.solvers.length ? 'st_bzOther' : 'st_bzNone';
    var scls = mine ? ' proven' : ' neutral';
    var rows = r.solvers.map(function (s, i) {
      return '<div class="bz-row' + (s.pid === game.you ? ' me' : '') + '"><span class="bz-pos">' + (i + 1) + '</span>' +
        '<span class="ava">' + avatar(s.pid) + '</span><b>' + esc(nm(s.pid)) + '</b>' +
        '<small>' + (s.ms / 1000).toFixed(1) + ' ' + T('sec') + '</small><span class="bz-pts">+' + s.points + '</span></div>';
    }).join('');
    var sol = !mine && r.solution ? '<div class="sol">' + esc(T('solution', { e: Parser.pretty(r.solution.expr) })) + '</div>' : '';
    var last = game.round >= game.totalRounds;
    var nextBtn = net.mode === 'solo' ? '<button class="btn" id="next">' + T(last ? 'finish' : 'next') + '</button>' : '';
    box.innerHTML = '<div class="file bz-file"><div class="stamp' + scls + '">' + T(stamp) + '</div>' +
      '<p>' + T(r.solvers.length ? 'resBz' : 'resBzNone') + '</p>' +
      (rows ? '<div class="bz-rows">' + rows + '</div>' : '') + sol +
      '<div class="row">' + nextBtn + '<small id="autoNext"></small></div></div>';
    box.classList.remove('hidden');
  }

  // ---------- akhir ----------
  function renderEndBlitz() {
    var h = '<tr><th>' + T('player') + '</th><th>' + T('rank') + '</th><th style="text-align:right">' + T('score') + '</th></tr>';
    game.standings.forEach(function (s, i) {
      var p = game.players[s.id];
      h += '<tr class="' + (s.rank === 1 ? 'winner' : '') + (s.id === game.you ? ' me' : '') + '" style="animation-delay:' + (i * 0.12) + 's"><td><span class="who">' + esc(nm(s.id)) + '</span>' +
        (p && p.persona ? '<small>' + T('persona_' + p.persona) + '</small>' : '') + '</td>' +
        '<td>' + (s.rank <= 3 ? T('rank_' + s.rank) : s.rank) + '</td><td class="n">' + s.score + '</td></tr>';
    });
    $('board').innerHTML = h;
    renderPodium();
  }

  function renderEnd() {
    var sub = document.querySelector('#final [data-i18n="endSub"]');
    if (sub) sub.textContent = T(isBlitz() ? 'endSubBlitz' : 'endSub');
    if (isBlitz()) { renderEndBlitz(); return; }
    var h = '<tr><th>' + T('player') + '</th><th>' + T('status') + '</th><th style="text-align:right">' + T('pens') + '</th></tr>';
    game.standings.forEach(function (s, i) {
      var p = game.players[s.id];
      h += '<tr class="' + s.tag + '" style="animation-delay:' + (i * 0.12) + 's"><td><span class="who">' + esc(nm(s.id)) + '</span>' +
        (p && p.persona ? '<small>' + T('persona_' + p.persona) + '</small>' : '') + '</td>' +
        '<td>' + (s.tag ? T(s.tag) : '') + '</td><td class="n">' + s.penalty + '</td></tr>';
    });
    $('board').innerHTML = h;
    renderPodium();
  }

  // Pemenang berdiri di atas, konfeti jatuh sekali. Digambar sekali per akhir game.
  var CONFETTI = ['#ffd23f', '#ff4d4d', '#3f6ff0', '#33b85c', '#f28a2e', '#9fe3f5'];
  function renderPodium() {
    var el = $('podium'), bz = isBlitz();
    // Blitz: tiga teratas (juara 2, 1, 3 dari kiri). Classic: semua yang menang.
    var wins = bz
      ? game.standings.filter(function (s) { return s.rank <= 3 && s.score > 0; }).slice(0, 3)
      : game.standings.filter(function (s) { return s.tag === 'winner'; });
    if (bz && wins.length >= 2) wins = [wins[1], wins[0]].concat(wins.slice(2));
    var key = (bz ? 'bz:' : '') + wins.map(function (s) { return s.id; }).join(',') + '|' + game.standings.length + '|' + I.lang;
    if (key === ui.podiumKey) return;
    ui.podiumKey = key;
    if (!wins.length) { el.innerHTML = ''; return; }
    var h = '<div class="confetti">';
    for (var i = 0; i < 22; i++) {
      h += '<i style="left:' + ((i * 37) % 100) + '%;--d:' + ((i % 7) * 0.18).toFixed(2) + 's;--r:' + ((i % 2) ? 1 : -1) * (300 + i * 20) + 'deg;background:' + CONFETTI[i % CONFETTI.length] + '"></i>';
    }
    h += '</div>' + wins.map(function (s) {
      var rk = bz ? ' rk' + s.rank : '';
      return '<div class="champ' + rk + '"><div class="ava">' + avatar(s.id) + '</div><b>' + esc(nm(s.id)) + '</b>' +
        (bz ? '<small class="champ-rk">' + T('rank_' + s.rank) + '</small>' : '') + '</div>';
    }).join('');
    el.innerHTML = h;
  }

  // ---------- lobby online ----------
  function inviteUrl() { return (G.SERVER || location.origin) + '/r/' + game.code; }

  function renderLobby() {
    var names = game.lobbyNames || [];
    // Bot ikut dihitung: kursi total = kursi manusia + bot, dan bot sudah "datang" sejak awal.
    // Nama room ikut di baris info (tidak menambah tinggi layar). Nama panjang dipotong "...".
    var hostP = (game.lobbyPlayers || [])[game.host];
    var rname = roomTitle({ name: game.settings && game.settings.name, host: hostP ? hostP.name : '' });
    $('lobbyInfo').innerHTML = '<b class="lobby-name">' + esc(rname) + '</b><span class="lobby-sep" aria-hidden="true">·</span><span>' +
      esc(T('lobbyWait', { k: names.length + (game.bots || 0), n: game.need + (game.bots || 0) })) + '</span>';
    $('lobbyCode').textContent = game.code;
    $('lobbyKind').textContent = T(game.listed ? 'kindPublic' : 'kindPrivate');
    $('lobbyMsg').textContent = ui.lobbyMsg ? T(ui.lobbyMsg, ui.lobbyVars) : '';
    renderBoard();
    var isHost = game.host === game.you;
    renderRoomSummary();
    $('openRoomSet').textContent = T(isHost ? 'settings' : 'viewSettings');
    $('startRoom').classList.toggle('hidden', !isHost);
    $('startRoom').disabled = !game.canStart;
    $('waitHost').classList.toggle('hidden', isHost);
    refreshRoomSheet();
  }

  // ---------- tuan rumah mengeluarkan pemain ----------
  // Ketuk sekali = tombol berubah jadi "Keluarkan?". Ketuk lagi dalam 3 detik = keluarkan. Supaya tidak salah pencet.
  ui.kickArm = null;
  function kickBtn(pid, name) {
    var armed = ui.kickArm === pid;
    return '<button class="kick-btn' + (armed ? ' armed' : '') + '" data-kick="' + pid + '" aria-label="' + esc(T('kickWho', { n: name })) + '">' +
      (armed ? T('kickSure') : ICON.close) + '</button>';
  }
  function askKick(pid) {
    if (net.mode !== 'online' || !net.kick || game.host !== game.you) return;
    clearTimeout(ui.kickT);
    if (ui.kickArm !== pid) {
      ui.kickArm = pid;
      ui.kickT = setTimeout(function () { ui.kickArm = null; rerenderKick(); }, 3000);
      rerenderKick();
      return;
    }
    ui.kickArm = null;
    net.kick(pid, function (r) {
      if (!r.ok) { var k = 'kick_' + r.error; flash($('lobbyMsg'), T(k) !== k ? k : 'kick_bad'); }
      rerenderKick();
    });
    rerenderKick();
  }
  function rerenderKick() { if (game.phase === 'lobby') renderBoard(); renderKickList(); }
  /** Daftar pemain di lembar pengaturan, saat main online dan kamu tuan rumah. */
  function renderKickList() {
    var el = $('kickOpts');
    if (!el) return;
    var ph = game.phase, show = net.mode === 'online' && game.host === game.you && ph !== 'idle' && ph !== 'lobby' && ph !== 'end';
    var list = show ? (game.players || []).filter(function (p) { return p.human && !p.out && p.id !== game.you; }) : [];
    el.classList.toggle('hidden', !list.length);
    if (!list.length) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="opts-l">' + T('kickTitle') + '</div>' + list.map(function (p) {
      return '<div class="kick-row"><span class="ava">' + charSvg(game.chars && game.chars[p.id] >= 0 ? game.chars[p.id] : 0) + '</span><b>' + esc(p.name) + '</b>' +
        '<button class="btn ghost kick-row-btn' + (ui.kickArm === p.id ? ' armed' : '') + '" data-kick="' + p.id + '">' + T(ui.kickArm === p.id ? 'kickSure' : 'kick') + '</button></div>';
    }).join('') + '<p class="rs-hint">' + T('kickHint') + '</p>';
  }

  var BOT_NAMES = ['Bot A', 'Bot B', 'Bot C', 'Bot D', 'Bot E', 'Bot F', 'Bot G']; // sama dengan server/room.js

  // ---------- lobby: papan kasus ----------
  // Tiap kursi = foto tersangka yang ditempel di papan, disambung benang merah ke catatan "SIAPA?" di tengah.
  // Urutan: manusia (sesuai pid), kursi kosong, lalu bot. Posisi tetap per jumlah kursi (persen dari papan).
  // 5 sampai 8 kursi (Blitz): dua baris foto yang lebih kecil, catatan di tengah.
  var BOARD_POS = {
    1: [[50, 24]],
    2: [[24, 40], [76, 40]],
    3: [[19, 28], [81, 28], [50, 76]],
    4: [[20, 28], [80, 28], [23, 75], [77, 75]],
    5: [[16, 26], [50, 22], [84, 26], [30, 76], [70, 76]],
    6: [[16, 26], [50, 22], [84, 26], [16, 76], [50, 80], [84, 76]],
    7: [[13, 26], [38, 22], [62, 22], [87, 26], [22, 77], [50, 80], [78, 77]],
    8: [[13, 26], [38, 22], [62, 22], [87, 26], [13, 76], [38, 80], [62, 80], [87, 76]]
  };
  var BOARD_TILT = [-6, 5, 4, -4, 3, -5, 6, -3];
  var NOTE_POS = { 1: [50, 72], 2: [50, 74], 3: [50, 44], 4: [50, 52], 5: [50, 51], 6: [50, 51], 7: [50, 51], 8: [50, 51] };
  ui.pinned = {}; // nama yang sudah pernah ditempel: hanya foto baru yang dianimasikan
  function renderBoard() {
    var pl = game.lobbyPlayers || [], slots = [], i;
    for (i = 0; i < pl.length; i++) {
      slots.push({ kind: 'human', pid: i, name: pl[i].name, char: charOf(i, pl), mine: i === game.you, host: i === game.host, off: !pl[i].connected });
    }
    for (i = pl.length; i < game.need; i++) slots.push({ kind: 'empty' });
    for (i = 0; i < game.bots; i++) slots.push({ kind: 'bot', name: BOT_NAMES[i], char: game.botChars[i] != null ? game.botChars[i] : i });
    var n = Math.max(1, Math.min(8, slots.length)), pos = BOARD_POS[n], note = NOTE_POS[n];
    var lines = '', photos = '', seen = {};
    slots.slice(0, 8).forEach(function (s, k) {
      var p = pos[k], key = s.kind === 'empty' ? '' : s.kind + ':' + s.name;
      var fresh = key && !ui.pinned[key];
      if (key) seen[key] = true;
      // Benang: dari foto ke catatan tengah. Kursi kosong memakai benang putus-putus.
      lines += '<line x1="' + p[0] + '" y1="' + p[1] + '" x2="' + note[0] + '" y2="' + note[1] + '"' + (s.kind === 'empty' ? ' class="loose"' : '') + '/>';
      var cls = 'photo' + (s.kind === 'bot' ? ' bot' : '') + (s.kind === 'empty' ? ' empty' : '') + (s.mine ? ' you pickable' : '') + (s.off ? ' offline' : '') + (fresh ? ' fresh' : '');
      var tag = s.mine ? 'button' : 'div';
      var label = s.kind === 'empty' ? '?' : esc(s.name);
      var sub = s.kind === 'bot' ? 'BOT' : s.kind === 'empty' ? T('boardWaiting') : s.host ? T('hostTag') : s.off ? T('offline') : '&nbsp;';
      photos += '<' + tag + ' class="' + cls + '" style="left:' + p[0] + '%;top:' + p[1] + '%;--r:' + BOARD_TILT[k] + 'deg;--d:' + (k * 0.08) + 's"' +
        (s.mine ? ' data-open="profile" aria-label="' + T('pickChar') + '"' : '') + '>' +
        '<span class="pin" aria-hidden="true"></span>' +
        (s.mine ? '<span class="chg">' + T('changeChar') + '</span>' : '') +
        (s.kind === 'human' && !s.mine && game.host === game.you ? kickBtn(s.pid, s.name) : '') +
        (s.kind === 'empty' ? '<div class="ava slot"><b>?</b></div>' : '<div class="ava">' + charSvg(s.char) + '</div>') +
        '<div class="name">' + label + '</div><small class="tag-line">' + sub + '</small></' + tag + '>';
    });
    ui.pinned = seen;
    var full = slots.every(function (s) { return s.kind !== 'empty'; });
    $('lobbyNames').innerHTML =
      '<svg class="strings" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + lines + '</svg>' + photos +
      '<div class="case-note' + (full ? ' ready' : '') + '" style="left:' + note[0] + '%;top:' + note[1] + '%" aria-hidden="true">' + T(full ? 'boardReady' : 'boardWho') + '</div>';
    $('lobbyNames').className = 'case-board n' + n + (n > 4 ? ' many' : '');
  }

  // ---------- pengaturan room: lembar berisi kartu pilihan ----------
  // Tuan rumah mengubah, pemain lain hanya melihat (kartu mati). Perubahan langsung dikirim ke server
  // dan dikembalikan lewat state lobby, jadi semua pemain melihat nilai yang sama.
  var PRESET_SEC = [120, 90, 45];       // sama dengan tingkat solo: Santai, Normal, Cepat
  var BZ_PRESET_SEC = G.Blitz.TIME_OPTIONS; // Blitz: 30, 45, 60
  var SEC_MIN = 20, SEC_MAX = 180;      // harus sama dengan server/room.js
  ui.customTime = false;

  /** "1 bot" / "2 bots" (Inggris membedakan satu dan banyak). */
  function botsText(n) { return n === 1 ? T('rs_oneBot') : T('rs_nBots', { n: n }); }

  /** Ringkasan satu baris di lobby: waktu, pemain, bot, ronde, siapa yang bisa lihat. */
  function renderRoomSummary() {
    var st = game.settings, el = $('roomSum');
    if (!el) return;
    if (!st) { el.innerHTML = ''; return; }
    var bz = st.mode === 'blitz';
    var chips = [
      bz ? T('modeBlitz') : '',
      st.seconds + ' ' + T('sec'),
      T(st.seats === 2 ? 'rs_1v1' : 'rs_nPlayers', { n: st.seats }),
      st.bots ? botsText(st.bots) : '',
      T('rs_rounds', { n: bz ? st.rounds : st.decks * 13 }),
      T(game.listed ? 'kindPublic' : 'kindPrivate'),
      st.lateJoin && st.bots ? T('late_chip') : ''
    ].filter(Boolean);
    el.innerHTML = chips.map(function (c) { return '<span class="rs-chip">' + esc(c) + '</span>'; }).join('');
  }

  /**
   * Penggeser yang berhenti di tiap angka (step 1), dengan tanda di bawahnya, dan kotak angka di kanan.
   * min..max = ujung penggeser. lo..hi = yang boleh dipilih sekarang (sisanya diredupkan). label = tanda tiap berapa angka.
   */
  function slideRow(key, min, max, val, lo, hi, label, off) {
    var ticks = '';
    for (var n = min; n <= max; n++) {
      var cls = (n === val ? ' on' : '') + (n < lo || n > hi ? ' no' : '') + ((n - min) % label === 0 || n === max ? ' lb' : '');
      ticks += '<i class="' + cls.trim() + '"><b>' + n + '</b></i>';
    }
    return '<div class="rs-slide" data-lo="' + lo + '" data-hi="' + hi + '">' +
      '<div class="rs-track"><input type="range" class="rs-range" data-range="' + key + '" min="' + min + '" max="' + max + '" step="1" value="' + val + '"' +
      ' style="--p:' + ((val - min) / (max - min) * 100).toFixed(2) + '%" aria-label="' + esc(T(key === 'rounds' ? 'bzRounds' : key === 'bots' ? 'setBots' : 'rs_players')) + '"' + (off ? ' disabled' : '') + '>' +
      '<div class="rs-ticks" aria-hidden="true">' + ticks + '</div></div>' +
      '<input type="number" class="rs-numbox" data-num="' + key + '" inputmode="numeric" min="' + lo + '" max="' + hi + '" value="' + val + '"' + (off ? ' disabled' : '') +
      ' aria-label="' + esc(T(key === 'rounds' ? 'bzRounds' : key === 'bots' ? 'setBots' : 'rs_players')) + '"></div>';
  }
  /** Saat penggeser digeser: tahan di batas lo..hi, ganti angka di kotak, bunyi "tik" tiap pindah angka. */
  function slideMove(el) {
    var row = el.closest('.rs-slide'), lo = +row.getAttribute('data-lo'), hi = +row.getAttribute('data-hi');
    var v = Math.max(lo, Math.min(hi, +el.value));
    if (+el.value !== v) el.value = v;
    var min = +el.min, max = +el.max;
    el.style.setProperty('--p', ((v - min) / (max - min) * 100).toFixed(2) + '%');
    var box = row.querySelector('[data-num]');
    if (box && +box.value !== v) { box.value = v; S.tick(); }
    row.querySelectorAll('.rs-ticks i').forEach(function (t, i) { t.classList.toggle('on', i + min === v); });
    return v;
  }
  /** Kirim angka dari penggeser atau kotak angka. */
  function slideSend(el) {
    var row = el.closest('.rs-slide'), lo = +row.getAttribute('data-lo'), hi = +row.getAttribute('data-hi');
    var v = parseInt(el.value, 10);
    if (!isFinite(v)) { refreshRoomSheet(); return; }
    v = Math.max(lo, Math.min(hi, v));
    var key = el.getAttribute('data-range') || el.getAttribute('data-num');
    if (game.settings && game.settings[key] === v) { refreshRoomSheet(); return; }
    sendSetting(key, v, key === 'rounds');
  }

  function roomSetHtml() {
    var st = game.settings;
    if (!st) return '';
    var isHost = game.host === game.you, dis = isHost ? '' : ' disabled';
    var humans = (game.lobbyPlayers || []).length;
    var custom;
    function card(key, val, big, small, on, off) {
      return '<button class="rs-card" data-set="' + key + '" data-val="' + val + '" role="radio" aria-checked="' + !!on + '"' + (isHost && !off ? '' : ' disabled') + '>' +
        '<b>' + big + '</b><small>' + small + '</small></button>';
    }
    function group(label, cards, extra) {
      return '<div class="rs-group"><div class="rs-label">' + label + '</div><div class="rs-cards" role="radiogroup" aria-label="' + esc(label) + '">' + cards + '</div>' + (extra || '') + '</div>';
    }
    var h = '', bz = st.mode === 'blitz';
    // Nama room. Kosong = nama bawaan dari nama tuan rumah, dibuat di browser tiap pemain dalam bahasanya.
    var hostP = (game.lobbyPlayers || [])[game.host], defName = T('roomDefault', { host: hostP ? hostP.name : '?' });
    h += '<div class="rs-group"><label class="rs-label" for="roomNameInput">' + T('setRoomName') + '</label>' +
      '<label class="room-name-field"><span class="ico" aria-hidden="true">' + ICON.pencil + '</span><input id="roomNameInput" class="field" type="text" maxlength="24" autocomplete="off" enterkeyhint="done" value="' + esc(st.name || '') + '" placeholder="' + esc(defName) + '"' + dis + '></label>' +
      '<div class="rs-hint">' + T('roomNameHint', { d: esc(defName) }) + '</div></div>';
    // Mode: Classic (bluff dan tuding) atau Blitz (adu cepat). Ganti mode = waktu kembali ke bawaan mode itu.
    h += group(T('pickMode'), card('mode', 'classic', T('modeClassic'), T('rs_classicDesc'), !bz) + card('mode', 'blitz', T('modeBlitz'), T('rs_blitzDesc'), bz));
    // Waktu: tiga pilihan siap pakai + waktu sendiri. Classic: waktu mengamati. Blitz: waktu satu ronde.
    var t = ['speed_relax', 'speed_normal', 'speed_fast'], presets = bz ? BZ_PRESET_SEC : PRESET_SEC;
    custom = ui.customTime || presets.indexOf(st.seconds) < 0;
    var tc = presets.map(function (s, i) { return card('seconds', s, s + '<i>' + T('sec') + '</i>', bz ? '' : T(t[i]), !custom && st.seconds === s); }).join('');
    tc += card('customTime', 1, ICON.pencil, T('rs_custom'), custom);
    var step = custom ? '<div class="rs-step"><button class="icon-btn" data-step="-5" aria-label="-5"' + dis + '>&minus;</button>' +
      '<label class="rs-num"><input id="secInput" type="number" inputmode="numeric" min="' + SEC_MIN + '" max="' + SEC_MAX + '" value="' + st.seconds + '"' + dis + ' aria-label="' + T('rs_time') + '"><span>' + T('sec') + '</span></label>' +
      '<button class="icon-btn" data-step="5" aria-label="+5"' + dis + '>+</button></div><div class="rs-hint">' + T('rs_range', { a: SEC_MIN, b: SEC_MAX }) + '</div>' : '';
    h += group(T(bz ? 'bzTimeLabel' : 'rs_time'), tc, step);
    // Jumlah pemain (total, manusia + bot). 2 = satu lawan satu. Classic sampai 4, Blitz sampai 8.
    // Kartu yang bikin manusia di lobby tidak muat dimatikan dulu (bot ikut turun kalau kursi dikurangi).
    var maxSeats = bz ? 8 : 4, seatList = [], botList = [], i;
    for (i = 2; i <= maxSeats; i++) seatList.push(i);
    for (i = 0; i < maxSeats; i++) botList.push(i);
    var hum = Math.max(1, humans);
    if (bz) {
      // Blitz: banyak pilihan, jadi pemain dan bot memakai penggeser yang berhenti di tiap angka, plus kotak angka.
      h += '<div class="rs-group"><div class="rs-label">' + T('rs_players') + '</div>' + slideRow('seats', 2, 8, st.seats, Math.max(2, hum), 8, 1, !isHost) + '</div>';
      h += '<div class="rs-group"><div class="rs-label">' + T('setBots') + '</div>' + slideRow('bots', 0, 7, st.bots, 0, 8 - hum, 1, !isHost) +
        '<div class="rs-hint">' + T('rs_split', { h: st.seats - st.bots, b: st.bots }) + '</div></div>';
      var customR = ui.customRounds || G.Blitz.ROUND_OPTIONS.indexOf(st.rounds) < 0;
      var rc = G.Blitz.ROUND_OPTIONS.map(function (r) { return card('rounds', r, r, T('bzRoundsN', { n: r }), !customR && st.rounds === r); }).join('') +
        card('customRounds', 1, ICON.pencil, T('rs_custom'), customR);
      h += group(T('bzRounds'), rc, (customR ? slideRow('rounds', G.Blitz.MIN_ROUNDS, G.Blitz.MAX_ROUNDS, st.rounds, G.Blitz.MIN_ROUNDS, G.Blitz.MAX_ROUNDS, 5, !isHost) : '') +
        '<div class="rs-hint">' + (customR ? T('rs_roundsRange', { a: G.Blitz.MIN_ROUNDS, b: G.Blitz.MAX_ROUNDS }) + ' ' : '') + T('rs_bzHint') + '</div>');
    } else {
      var pc = seatList.map(function (n) {
        var cap = n - Math.min(st.bots, n - 1);
        return card('seats', n, n, n === 2 ? T('rs_1v1') : T('rs_nPlayers', { n: n }), st.seats === n, cap < humans);
      }).join('');
      h += group(T('rs_players'), pc);
      var bc = botList.map(function (b) {
        var seats = Math.max(st.seats, b + 1), cap = seats - b;
        return card('bots', b, b, b === 0 ? T('rs_noBots') : botsText(b), st.bots === b, cap < humans);
      }).join('');
      h += group(T('setBots'), bc, '<div class="rs-hint">' + T('rs_split', { h: st.seats - st.bots, b: st.bots }) + '</div>');
      var dc = [1, 2, 3].map(function (d) { return card('decks', d, d * 13, (d === 1 ? T('rs_oneDeck') : T('rs_decks', { n: d })), st.decks === d); }).join('');
      h += group(T('rs_length'), dc, '<div class="rs-hint">' + T('rs_lengthHint') + '</div>');
      // "Diganti bot" hanya masuk akal kalau ada bot. Tanpa bot server memaksa "lanjut tanpa dia".
      // Blitz tidak punya pilihan ini: yang keluar tidak diganti, skornya tetap di papan.
      h += group(T('setLeave'), card('leaveMode', 'bot', T('leave_bot'), st.bots === 0 ? T('rs_needBot') : '', st.leaveMode === 'bot', st.bots === 0) +
        card('leaveMode', 'continue', T('leave_continue'), '', st.leaveMode === 'continue'));
    }
    // Gabung saat main: pemain baru mengambil kursi bot (dengan kartu penalti atau skornya) di ronde berikutnya.
    h += group(T('setLate'), card('lateJoin', 'false', T('late_off'), T('late_offDesc'), !st.lateJoin) +
      card('lateJoin', 'true', T('late_on'), st.bots === 0 ? T('rs_needBot') : T('late_onDesc'), !!st.lateJoin, st.bots === 0));
    h += group(T('setVisible'), card('listed', 'false', T('kindPrivate'), T('rs_privateDesc'), !st.listed) + card('listed', 'true', T('kindPublic'), T('rs_publicDesc'), !!st.listed));
    h += '<p class="fb-err" id="roomSetMsg" role="alert">' + (ui.roomMsg ? T(ui.roomMsg) : '') + '</p>';
    if (!isHost) h += '<p class="rs-hint center">' + T('hostOnly') + '</p>';
    return '<div class="rs">' + h + '</div>';
  }

  /** Gambar ulang lembar tanpa kehilangan posisi gulir dan fokus. Dipakai saat state lobby berubah. */
  function refreshRoomSheet() {
    if (ui.sheet !== 'roomset') return;
    var el = $('sheet'), a = document.activeElement, top = el.scrollTop, sel = '';
    if (a && el.contains(a)) {
      if (a.id === 'secInput' || a.id === 'roomNameInput' || a.hasAttribute('data-num')) return; // tuan rumah sedang mengetik. Jangan timpa isinya.
      if (a.hasAttribute('data-range')) sel = '[data-range="' + a.getAttribute('data-range') + '"]';
      else if (a.hasAttribute('data-set')) sel = '[data-set="' + a.getAttribute('data-set') + '"][data-val="' + a.getAttribute('data-val') + '"]';
      else if (a.hasAttribute('data-step')) sel = '[data-step="' + a.getAttribute('data-step') + '"]';
    }
    renderSheet();
    el.scrollTop = top;
    var f = sel && el.querySelector(sel + ':not(:disabled)');
    if (f) f.focus();
  }

  function roomMsg(key) {
    ui.roomMsg = key;
    var m = $('roomSetMsg');
    if (m) m.textContent = key ? T(key) : '';
    clearTimeout(ui.roomMsgT);
    if (key) ui.roomMsgT = setTimeout(function () { ui.roomMsg = ''; var m2 = $('roomSetMsg'); if (m2) m2.textContent = ''; }, 3500);
  }

  function sendRoomName(v) {
    if (game.host !== game.you || !net.settings) return;
    v = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (v === ((game.settings && game.settings.name) || '')) return;
    net.settings({ name: v }, function (r) {
      if (r.ok) { roomMsg(''); return; }
      var k = 'set_' + r.error;
      roomMsg(T(k) !== k ? k : 'set_bad');
      var inp = $('roomNameInput'); // kembalikan nama yang tersimpan
      if (inp) inp.value = (game.settings && game.settings.name) || '';
    });
  }

  function sendSeconds(n) {
    n = Math.round(n);
    if (!isFinite(n)) { refreshRoomSheet(); return; }
    n = Math.max(SEC_MIN, Math.min(SEC_MAX, n));
    sendSetting('seconds', n, true);
  }

  /** keepCustom: pilihan waktu sendiri tetap terbuka walau angkanya kebetulan sama dengan pilihan siap pakai. */
  function sendSetting(key, raw, keepCustom) {
    if (game.host !== game.you || !net.settings) return;
    var st = game.settings, patch = {}, v;
    if (key === 'customTime') { ui.customTime = true; refreshRoomSheet(); return; }
    if (key === 'customRounds') { ui.customRounds = true; refreshRoomSheet(); return; }
    if (key === 'seconds') ui.customTime = !!keepCustom;
    if (key === 'rounds') ui.customRounds = !!keepCustom;
    if (key === 'mode') ui.customRounds = false;
    if (key === 'mode') ui.customTime = false; // waktu kembali ke bawaan mode baru
    if (key === 'leaveMode' || key === 'mode') v = raw;
    else if (key === 'listed' || key === 'lateJoin') v = raw === 'true';
    else v = parseInt(raw, 10);
    patch[key] = v;
    // Manusia di lobby harus tetap kebagian kursi: kursi dikurangi = bot ikut turun, bot ditambah = kursi ikut naik.
    var hum = Math.max(1, (game.lobbyPlayers || []).length), maxSeats = st.mode === 'blitz' ? 8 : 4;
    if (key === 'seats' && st.bots > v - hum) patch.bots = Math.max(0, v - hum);
    if (key === 'bots' && v + hum > st.seats) patch.seats = Math.min(maxSeats, v + hum);
    net.settings(patch, function (r) {
      if (r.ok) { roomMsg(''); return; }
      var k = 'set_' + r.error;
      roomMsg(T(k) !== k ? k : 'set_bad');
    });
  }

  // ---------- jam ----------
  function renderTimer() {
    var ph = game.phase, rem = game.remaining(), total = game.phaseTotal || 1;
    var sec = Math.ceil(rem / 1000);
    var accP = game.players[game.accuser];
    var botPicking = ph === 'pick' && !(accP && accP.human);
    var timed = ph === 'observe' || ph === 'prove' || ph === 'play' || (ph === 'pick' && !botPicking);
    var cd = $('cdn');
    if (cd && ph === 'lock') cd.textContent = sec; // hitung mundur di pengumuman
    if (ph === 'ready') updateCountdown();
    $('bar').firstElementChild.style.width = (timed || ph === 'lock' ? (rem / total) * 100 : 0) + '%';
    var warn = (ph === 'observe' || ph === 'prove' || ph === 'play') && sec <= 10;
    $('bar').className = 'bar' + (warn ? ' warn' : '');
    $('clock').className = 'clock' + (warn ? ' warn' : '');
    $('sec').textContent = timed ? sec : '—';
    var an = $('autoNext');
    if (an) an.textContent = T('auto', { s: sec });
    if (warn && sec <= 5 && sec > 0 && sec !== ui.lastSec) S.tick();
    ui.lastSec = sec;
  }

  /** Musik: santai di menu, lobi, dan saat mengamati. Tegang saat menuding dan membuktikan. */
  function syncMood() {
    if (!S.setMood) return;
    var inGame = !$('game').classList.contains('hidden');
    S.setMood(inGame && (game.phase === 'lock' || game.phase === 'pick' || game.phase === 'prove' || game.phase === 'play') ? 'tense' : 'calm');
  }

  /**
   * Jeda (hanya solo). Game berhenti selama lembar atau pengaturan terbuka, dan selama tab tidak dilihat.
   * Online tidak bisa dijeda karena pemain lain terus main. Kartu ditutup saat jeda (kelas body.paused),
   * supaya tidak bisa menjeda lalu berpikir tanpa batas waktu.
   */
  function syncPause() {
    if (net.mode !== 'solo') { if (document.body.classList.contains('paused')) document.body.classList.remove('paused'); return; }
    var want = game.players.length > 0 && !$('game').classList.contains('hidden') &&
      (document.hidden || ui.sheet || !$('optsOverlay').classList.contains('hidden') || !$('overlay').classList.contains('hidden'));
    var now = !!net.game.paused;
    if (now === want) { if (document.body.classList.contains('paused') !== now) document.body.classList.toggle('paused', now); return; }
    if (want) net.pause(); else net.resume();
    document.body.classList.toggle('paused', !!net.game.paused);
    renderMeta();
    renderTimer();
  }
  document.addEventListener('visibilitychange', syncPause);

  function renderMeta() {
    syncMood();
    $('rn').textContent = game.round || 1;
    $('rnTotal').textContent = '/' + game.totalRounds;
    var pl = $('phaseLabel');
    pl.textContent = net.mode === 'solo' && net.game.paused ? T('paused') : T('phase_' + game.phase);
    pl.className = 'phase' + (game.phase === 'pick' || game.phase === 'prove' ? ' hot' : '');
    $('log').textContent = ui.log;
  }

  // ---------- menu ----------
  var LINEUP = [['Bot A', 'honest'], ['Bot B', 'bluffer'], ['Bot C', 'medium']];

  // ---------- tingkat solo: waktu mengamati + kepintaran bot ----------
  var SPEEDS = { relax: 120000, normal: 90000, fast: 45000 };
  var LEVELS = { easy: 'relax', normal: 'normal', hard: 'fast' }; // tingkat -> kecepatan
  var LEVEL_KEYS = ['easy', 'normal', 'hard'];
  // Pilihan lama (g24_speed) dipetakan ke tingkat, supaya pemain lama tidak kehilangan pilihannya.
  var level = (store && store.getItem('g24_level')) || ({ relax: 'easy', normal: 'normal', fast: 'hard' })[store && store.getItem('g24_speed')] || 'normal';
  if (!LEVELS[level]) level = 'normal';
  var speed = LEVELS[level];
  function renderSpeed() {
    var el = $('levels'), bz = ui.smode === 'blitz';
    if (el) {
      el.innerHTML = LEVEL_KEYS.map(function (k) {
        return '<button class="level lv-' + k + '" data-level="' + k + '" role="radio" aria-checked="' + (k === level) + '">' +
          '<span class="lv-dots" aria-hidden="true">' + [0, 1, 2].map(function (i) { return '<i' + (i <= LEVEL_KEYS.indexOf(k) ? ' class="on"' : '') + '></i>'; }).join('') + '</span>' +
          '<span class="lv-txt"><b>' + T('lvl_' + k) + '</b><small>' + T((bz ? 'bzLvlDesc_' : 'lvlDesc_') + k) + '</small></span>' +
          // Blitz: waktu ronde selalu 45 detik, jadi angka waktu tidak ditampilkan.
          (bz ? '' : '<span class="lv-time">' + (SPEEDS[LEVELS[k]] / 1000) + '<small>' + T('sec') + '</small></span>') + '</button>';
      }).join('');
    }
  }

  // ---------- mode solo: Classic atau Blitz ----------
  ui.smode = (store && store.getItem('g24_smode')) === 'blitz' ? 'blitz' : 'classic';
  ui.bzRounds = (function () { var n = store ? parseInt(store.getItem('g24_bzrounds'), 10) : NaN; return G.Blitz.ROUND_OPTIONS.indexOf(n) >= 0 ? n : 10; })();
  ui.bzTime = (function () { var n = store ? parseInt(store.getItem('g24_bztime'), 10) : NaN; return n >= G.Blitz.MIN_SEC && n <= G.Blitz.MAX_SEC ? n : 45; })();
  ui.bzEdit = false;
  function renderModeTabs() {
    var tabs = $('modeTabs');
    if (!tabs) return;
    tabs.innerHTML = ['classic', 'blitz'].map(function (k) {
      return '<button class="mode-tab" data-smode="' + k + '" role="radio" aria-checked="' + (ui.smode === k) + '">' + T(k === 'classic' ? 'modeClassic' : 'modeBlitz') + '</button>';
    }).join('');
    // Blitz: tautan kecil ke tutorialnya, langsung dari layar Main solo.
    $('modeDesc').innerHTML = esc(T('modeDesc_' + ui.smode)) + (ui.smode === 'blitz' ? ' <button class="link-btn inline" id="bzHow">' + T('bzHowLink') + '</button>' : '');
    $('bzLen').classList.toggle('hidden', ui.smode !== 'blitz');
    $('soloBox').classList.toggle('bz', ui.smode === 'blitz'); // Blitz: tingkat jadi satu baris supaya pilihan waktu muat
    $('bzRounds').innerHTML = G.Blitz.ROUND_OPTIONS.map(function (n) {
      return '<button class="on-chip" data-bzr="' + n + '" aria-pressed="' + (ui.bzRounds === n) + '">' + T('bzRoundsN', { n: n }) + '</button>';
    }).join('');
    // Waktu: 30 / 45 / 60 atau waktu sendiri. Waktu sendiri diubah lewat tombol - dan + (5 detik, 20 sampai 180),
    // di baris yang sama supaya layar tidak bertambah tinggi.
    var custom = G.Blitz.TIME_OPTIONS.indexOf(ui.bzTime) < 0;
    $('bzTime').innerHTML = ui.bzEdit
      ? '<button class="on-chip step" data-bzstep="-5" aria-label="-5"' + (ui.bzTime <= G.Blitz.MIN_SEC ? ' disabled' : '') + '>&minus;</button>' +
        '<span class="bz-tval" aria-live="polite">' + ui.bzTime + ' ' + T('sec') + '</span>' +
        '<button class="on-chip step" data-bzstep="5" aria-label="+5"' + (ui.bzTime >= G.Blitz.MAX_SEC ? ' disabled' : '') + '>+</button>' +
        '<button class="on-chip" id="bzTimeOk" aria-pressed="true">' + T('ok') + '</button>'
      : G.Blitz.TIME_OPTIONS.map(function (n) {
        return '<button class="on-chip" data-bzt="' + n + '" aria-pressed="' + (ui.bzTime === n) + '">' + n + ' ' + T('sec') + '</button>';
      }).join('') +
        '<button class="on-chip" id="bzTimeEdit" aria-pressed="' + custom + '" aria-label="' + T('rs_custom') + '">' + (custom ? ui.bzTime + ' ' + T('sec') : ICON.pencil) + '</button>';
  }
  function setSoloMode(k) {
    if (k !== 'classic' && k !== 'blitz') return;
    ui.smode = k;
    if (store) store.setItem('g24_smode', k);
    renderModeTabs(); renderSpeed();
    var b = $('modeTabs').querySelector('[data-smode="' + k + '"]');
    if (b) b.focus();
  }
  function setLevel(k) {
    if (!LEVELS[k]) return;
    level = k; speed = LEVELS[k];
    if (store) store.setItem('g24_level', k);
    renderSpeed();
    var b = $('levels').querySelector('[data-level="' + k + '"]');
    if (b) b.focus();
  }

  // ---------- logo: kepala kitsune bertopi dengan lencana 24 ----------
  var LOGO = '<svg viewBox="0 0 64 70" role="img" aria-label="Mathfia 24"><g transform="translate(0 4)">' + CHARS[0]() +
    '<circle cx="51" cy="54" r="10" fill="#ffd23f"' + st(2.5) + '/>' +
    '<text x="51" y="58" text-anchor="middle" font-family="Fredoka, Arial Rounded MT Bold, sans-serif" font-weight="600" font-size="11" fill="' + E + '">24</text>' +
    '</g></svg>';
  // Menu memakai susunan solo yang sama, jadi tokoh di menu = tokoh saat main solo.
  var SOLO_LIST = [{ name: 'Bot A' }, { name: 'Bot B' }, { name: 'Bot C' }, {}];
  function renderLineup() {
    var el = $('lineup');
    if (!el) return;
    el.innerHTML = LINEUP.map(function (b, i) {
      return '<div class="suspect" style="--i:' + i + '"><div class="ava">' + avatar(i, SOLO_LIST) + '</div>' +
        '<div class="name">' + b[0] + '</div><small>???</small></div>';
    }).join('') +
      '<button class="suspect you pickable" data-open="profile" style="--i:3" aria-label="' + T('pickChar') + '"><span class="chg">' + T('changeChar') + '</span><div class="ava">' + avatar(3, SOLO_LIST) + '</div>' +
      '<div class="name">' + T('you') + '</div><small>&nbsp;</small></button>';
  }
  function renderMenuMsg() {
    var el = $('onlineMsg');
    if (!el) return;
    el.textContent = ui.menuMsg ? T(ui.menuMsg, ui.menuVars) : '';
    el.classList.toggle('ok', ui.menuMsg === 'inviteMsg' || ui.menuMsg === 'onlineConnecting');
  }

  // ---------- daftar room terbuka (hanya saat dibuka lewat server) ----------
  // SERVER: fixed game server (itch.io build). Empty = this page's own address.
  // served: online features work. sameOrigin: the page itself comes from the game server, so /r/CODE addresses work.
  var SERVER = G.SERVER || '';
  var sameOrigin = !SERVER && /^https?:$/.test(location.protocol);
  var served = !!SERVER || sameOrigin;
  var roomList = null; // null = belum dimuat
  /** Nama room yang dilihat pemain. Kosong = nama bawaan dari nama host, dalam bahasa pemain ini. */
  function roomTitle(r) { return r && r.name ? r.name : T('roomDefault', { host: (r && r.host) || '?' }); }
  function renderRooms() {
    var el = $('rooms');
    if (!el) return;
    if (!served) { el.innerHTML = ''; return; }
    // Daftar dibangun ulang tiap 4 detik. Simpan fokus pada tombol Gabung supaya pengguna keyboard tidak kehilangan tempat.
    var fc = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-room');
    var q = ($('roomSearch') ? $('roomSearch').value : '').trim().toLowerCase();
    var list = (roomList || []).filter(function (r) {
      return (ui.roomMode === 'all' || (r.mode || 'classic') === ui.roomMode) && (ui.roomSpeed === 'all' || r.speed === ui.roomSpeed) &&
        (!q || roomTitle(r).toLowerCase().indexOf(q) >= 0 || String(r.code || '').toLowerCase() === q);
    });
    var h = '';
    if (!roomList) h = '<div class="rooms-empty">' + T('roomsLoading') + '</div>';
    else if (!list.length) h = '<div class="rooms-empty">' + (q && roomList.length ? T('roomsNoName', { q: esc(q) }) : T(roomList.length ? 'roomsNoMatch' : 'roomsEmpty')) + '</div>';
    else list.forEach(function (r) {
      var hc = r.hostChar >= 0 && r.hostChar < CHARS.length ? r.hostChar : 0, need = Math.max(1, Math.min(8, +r.need || 1));
      var title = roomTitle(r);
      // Label dipakai dua kali: di bawah nama (laptop) dan di baris bawah kartu (HP). CSS hanya menampilkan satu.
      var tags = '<span class="room-tags"><span class="room-tag' + (r.mode === 'blitz' ? ' bz' : '') + '">' + T(r.mode === 'blitz' ? 'modeBlitz' : 'modeClassic') + '</span>' +
        (r.seconds ? '<span class="room-tag">' + (+r.seconds) + ' ' + T('sec') + '</span>' : '') +
        (r.playing ? '<span class="room-tag play">' + T('roomPlaying', { r: +r.round || 1, n: +r.rounds || 1 }) + '</span>' : '') + '</span>';
      // Room yang sedang main: tombol Gabung hanya menyala kalau tuan rumah mengizinkan dan ada kursi bot.
      var canJoin = !r.playing || r.late;
      // Kartu A: nama room besar, "oleh host · KODE" kecil, lalu label mode, waktu, dan jumlah pemain.
      h += '<div class="room-row"><span class="ava room-ava">' + charSvg(hc) + '</span>' +
        '<span class="room-txt"><b class="room-name">' + esc(title) + '</b>' +
        '<small class="room-by">' + T('roomBy', { host: esc(r.host) }) + ' · <span class="room-code">' + esc(r.code) + '</span></small>' +
        tags + '</span>' +
        '<span class="room-side">' + tags + '<span class="room-count">' + ICON.user + (+r.count) + '/' + need + '</span>' +
        '<button class="btn ' + (canJoin ? 'pri' : 'ghost') + '" data-room="' + esc(r.code) + '"' + (canJoin ? '' : ' disabled') +
        ' aria-label="' + esc(T(canJoin ? 'joinRoom' : 'roomClosed') + ' ' + title + ' ' + r.code) + '">' + T(canJoin ? 'joinRoom' : 'roomClosed') + '</button></span></div>';
    });
    el.innerHTML = h;
    if (fc) { var again = el.querySelector('[data-room="' + fc + '"]'); if (again) again.focus(); }
    if (ui.onlineOpen && $('findCount')) {
      $('findCount').textContent = roomList ? roomList.length : 0;
      $('findSub').textContent = T(roomList ? 'roomsCount' : 'roomsLoading', { n: roomList ? roomList.length : 0 });
    }
  }
  function pollRooms() {
    // Hanya saat layar Main online terbuka. Di menu utama, solo, dan game, tidak ada yang meminta daftar.
    if (!served || game.phase !== 'idle' || document.hidden || !ui.onlineOpen) return;
    fetch(SERVER + '/api/rooms', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (j && Array.isArray(j.rooms)) { roomList = j.rooms.slice(0, 20); renderRooms(); }
    }).catch(function () {});
  }

  function showScreen(name) {
    ['menu', 'lobby', 'game', 'final'].forEach(function (s) { $(s).classList.toggle('hidden', s !== name); });
    document.body.classList.toggle('in-game', name === 'game'); // latar simbol diredupkan saat main
    syncMood();
    // Lembar pengaturan menyesuaikan layar: di menu ada pilihan waktu, di game ada ulang dan keluar.
    $('toMenu').classList.toggle('hidden', name === 'menu' || name === 'lobby');
    $('restart').classList.toggle('hidden', name !== 'game' || net.mode !== 'solo');
    // Di menu, Cara main dan Kasih masukan sudah ada di baris bawah. Di layar lain, lewat lembar ini.
    $('howtoOpts').classList.toggle('hidden', name === 'menu');
    $('fbOpts').classList.toggle('hidden', name === 'menu' || !served);
    var ob = $('openOpts'), ic = name === 'game' ? 'menu' : 'gear';
    if (ob.getAttribute('data-icon') !== ic) { ob.setAttribute('data-icon', ic); ob.innerHTML = ICON[ic]; }
    if (name === 'menu') {
      // Tiga tampilan menu: utama, solo (lawan + tingkat), online. Hanya satu yang terlihat.
      var view = ui.onlineOpen ? 'online' : ui.soloOpen ? 'solo' : 'main';
      $('menuMain').classList.toggle('hidden', view !== 'main');
      $('soloBox').classList.toggle('hidden', view !== 'solo');
      $('onlineBox').classList.toggle('hidden', view !== 'online');
      // Online memakai layar penuh: judul menu dan adegan meja disembunyikan.
      $('menu').classList.toggle('online-mode', view === 'online');
      $('menu').classList.toggle('solo-mode', view === 'solo');
      if (view === 'online') renderOnline();
    }
  }
  ui.onlineOpen = false; ui.soloOpen = false;
  function setSoloOpen(on) {
    ui.soloOpen = on; ui.onlineOpen = false;
    showScreen('menu');
    if (on) { renderModeTabs(); renderLineup(); renderSpeed(); var b = $('levels').querySelector('[aria-checked="true"]'); if (b) b.focus(); }
    else $('start').focus();
  }
  function setOnlineOpen(on, view) {
    ui.onlineOpen = on; ui.soloOpen = false;
    ui.onlineView = view || 'hub';
    showScreen('menu');
    if (on) { pollRooms(); focusOnline(); }
    else $('goOnline').focus();
  }

  // ---------- main online: layar awal (3 pilihan), Cari room, Pakai kode ----------
  ui.onlineView = 'hub'; ui.roomSpeed = 'all'; ui.roomMode = 'all';
  var ONLINE_TITLE = { hub: 'playOnline', find: 'findRoom', code: 'useCode' };
  function renderOnline() {
    var v = ui.onlineView;
    $('onHub').classList.toggle('hidden', v !== 'hub');
    $('onFind').classList.toggle('hidden', v !== 'find');
    $('onCode').classList.toggle('hidden', v !== 'code');
    $('onlineTitle').textContent = T(ONLINE_TITLE[v]);
    var ks = soloChars(4, 3);
    setArt('artCreate', '<span class="ch">' + charSvg(curChar()) + '</span>');
    setArt('artFind', '<span class="ch sm">' + charSvg(ks[0]) + '</span><span class="ch">' + charSvg(ks[1]) + '</span><span class="ch sm">' + charSvg(ks[2]) + '</span>');
    setArt('artCode', '<span class="ch sm">' + charSvg(ks[2]) + '</span>');
    var n = roomList ? roomList.length : 0;
    $('findCount').textContent = n;
    $('findSub').textContent = T(roomList ? 'roomsCount' : 'roomsLoading', { n: n });
    renderRoomFilter();
    renderCodeCells();
    // Kursi yang mungkin masih ditahan server (tab lain ditutup, atau HP pindah aplikasi terlalu lama).
    var seat = net.mode === 'online' && net.joined ? null : readSeat(), rs = $('resumeSeat');
    if (rs) {
      rs.classList.toggle('hidden', !seat);
      if (seat) $('resumeSeatTitle').textContent = T('resumeSeat', { c: seat.code });
    }
  }
  /** Ganti gambar tokoh di kotak, tanpa menghapus lencana atau kotak kode yang ada di dalamnya. */
  function setArt(id, html) {
    var el = $(id);
    if (!el) return;
    var old = el.querySelectorAll('.ch');
    for (var i = 0; i < old.length; i++) el.removeChild(old[i]);
    el.insertAdjacentHTML('beforeend', html);
  }
  function focusOnline() {
    var v = ui.onlineView;
    var el = v === 'code' ? $('code') : v === 'find' ? ($('rooms').querySelector('[data-room]') || $('onlineBack')) : $('create');
    if (el) el.focus();
  }
  function goOnlineView(v) { ui.onlineView = v; renderOnline(); if (v === 'find') pollRooms(); focusOnline(); }
  function renderRoomFilter() {
    var el = $('roomFilter');
    if (!el) return;
    // Dua saringan: mode (Semua, Classic, Blitz) lalu kecepatan.
    el.innerHTML = ['all', 'classic', 'blitz'].map(function (k) {
      return '<button class="on-chip" data-rmode="' + k + '" aria-pressed="' + (ui.roomMode === k) + '">' + T(k === 'all' ? 'roomsAll' : k === 'classic' ? 'modeClassic' : 'modeBlitz') + '</button>';
    }).join('') + '<span class="on-sep" aria-hidden="true"></span>' + ['all', 'relax', 'normal', 'fast'].map(function (k) {
      return '<button class="on-chip" data-rspeed="' + k + '" aria-pressed="' + (ui.roomSpeed === k) + '">' + T(k === 'all' ? 'roomsAnySpeed' : 'speed_' + k) + '</button>';
    }).join('');
  }
  // Kotak cari nama room: menyaring daftar yang sudah dimuat, tanpa meminta ke server.
  if ($('roomSearch')) $('roomSearch').addEventListener('input', renderRooms);
  /** Kolom kode tampil sebagai 5 kotak. Isinya diambil dari input asli. */
  function renderCodeCells() {
    var inp = $('code');
    if (!inp) return;
    var v = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    if (inp.value !== v) inp.value = v;
    var cells = $('codeCells').querySelectorAll('.cells i'), focused = document.activeElement === inp;
    for (var i = 0; i < cells.length; i++) {
      cells[i].textContent = v.charAt(i);
      cells[i].className = (focused && i === Math.min(v.length, 4) ? 'cur' : '') + (v.charAt(i) ? ' full' : '');
    }
  }

  // ---------- lembar pengaturan (statis di halaman) ----------
  function openOpts(howto) {
    ui.optsFrom = document.activeElement;
    $('optsOverlay').classList.remove('hidden');
    var d = $('opts').querySelector('details');
    if (d) d.open = !!howto;
    $('opts').querySelector('[data-close-opts]').focus();
  }
  function closeOpts() {
    var ov = $('optsOverlay');
    if (ov.classList.contains('hidden')) return false;
    ov.classList.add('hidden');
    if (ui.optsFrom && document.contains(ui.optsFrom) && ui.optsFrom.offsetParent) ui.optsFrom.focus();
    return true;
  }
  $('optsOverlay').addEventListener('click', function (e) { if (e.target === this) closeOpts(); });
  // Penggeser volume: nilai tersimpan saat digeser. Efek suara berbunyi sekali saat dilepas supaya terdengar hasilnya.
  $('sfxVol').addEventListener('input', function () { S.setSfxVolume(this.value); $('sfxVolOut').textContent = S.sfxVolume + '%'; });
  $('sfxVol').addEventListener('change', function () { S.click(); });
  $('musicVol').addEventListener('input', function () { S.setMusicVolume(this.value); $('musicVolOut').textContent = S.musicVolume + '%'; });

  /** Angka besar 3-2-1 di atas lobby, hanya selama fase ready. Angkanya diperbarui renderTimer tiap tick. */
  function renderCountdown() {
    var el = $('countdown');
    if (!el) return;
    var on = game.phase === 'ready';
    el.classList.toggle('hidden', !on);
    if (!on) { ui.cdLast = null; return; }
    $('cdTxt').textContent = T('readyTitle');
    updateCountdown();
  }
  function updateCountdown() {
    var sec = Math.max(1, Math.ceil(game.remaining() / 1000)), big = $('cdBig');
    if (!big || ui.cdLast === sec) return;
    ui.cdLast = sec;
    big.textContent = sec;
    big.classList.remove('pop'); void big.offsetWidth; big.classList.add('pop');
    S.tick();
  }

  function renderAll() {
    var ph = game.phase;
    renderNet();
    renderKickList();
    if (ui.sheet === 'roomset' && ph !== 'lobby') closeSheet(); // game mulai atau keluar dari room: pengaturan ditutup
    renderCountdown();
    if (ph === 'idle') { showScreen('menu'); renderMenuMsg(); return; }
    if (ph === 'lobby') { showScreen('lobby'); renderLobby(); syncCharSheet(); return; }
    // Hitung mundur 3-2-1 sebelum game mulai (online): layar tetap di lobby, angka besar di atasnya.
    if (ph === 'ready') { showScreen('lobby'); return; }
    if (ui.sheet === 'profile' && net.mode === 'online' && ph !== 'idle') closeSheet(); // game mulai: tokoh tidak bisa diganti lagi
    if (ph === 'end') { showScreen('final'); renderEnd(); }
    else if (isBlitz()) {
      showScreen('game');
      // Blitz memakai layar game yang sama: kursi diganti papan skor satu baris, kalkulator selalu terbuka.
      $('game').classList.add('blitz');
      $('game').classList.toggle('proving', ph === 'play');
      $('bzStrip').classList.remove('hidden');
      renderMeta(); renderStrip(); renderCards(); renderMeBlitz(); renderBannerBlitz(); renderResultBlitz(); renderTimer();
      renderPop();
    } else {
      showScreen('game');
      $('game').classList.remove('blitz');
      $('bzStrip').classList.add('hidden');
      $('game').classList.toggle('proving', humanProving()); // layar pendek: kalkulator butuh ruang, bagian lain mengecil
      renderMeta(); renderSeats(); renderCards(); renderMe(); renderBanner(); renderResult(); renderTimer();
      renderPop();
    }
    ui.prevPen = game.players.map(function (p) { return p.penalty; });
  }

  /** Layar kilat "Tudingan!": penuding masuk dari kiri, yang dituding dari kanan lalu bergetar. Tidak menghalangi klik. */
  function splashAccuse() {
    var el = $('splash'), a = game.accuser, t = game.accused;
    if (!el || a == null || t == null) return;
    el.innerHTML = '<div class="splash-band"><div class="sp-char sp-a">' + avatar(a) + '</div><b>' + T('splashAccuse') + '</b>' +
      '<div class="sp-char sp-t">' + avatar(t) + '</div></div>' +
      '<div class="splash-sub">' + esc(T('botAccused', { a: nm(a), t: nm(t), v: T(a === game.you ? 'verbAccuse' : 'verbAccuses') })) + '</div>';
    el.classList.remove('hidden', 'play'); void el.offsetWidth; el.classList.add('play');
    clearTimeout(ui.splashT);
    ui.splashT = setTimeout(function () { el.classList.add('hidden'); el.classList.remove('play'); el.innerHTML = ''; }, 1900);
  }

  /** Giliran kamu (menuding atau membuktikan): geser layar supaya panelmu terlihat, penting di HP. */
  function showMe() {
    setTimeout(function () {
      var el = $('me');
      if (!el || !el.getBoundingClientRect) return;
      var r = el.getBoundingClientRect();
      if (r.bottom > window.innerHeight || r.top < 0) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 80);
  }

  // ---------- kejadian dari sesi ----------
  function onNet(type, d) {
    if (type === 'newgame') { ui.lastMode = net.mode; ui.podiumKey = ''; ui.resultKey = ''; ui.lastRound = -1; ui.prevPen = [0, 0, 0, 0]; ui.seatKey = ''; ui.menuMsg = ''; }
    if (type === 'round') { ui.calc = []; ui.err = null; ui.bzWaitUntil = 0; cbReset(); ui.log = T(isBlitz() ? 'log_bzStart' : 'log_start', { r: game.round }); }
    if (type === 'solve') {
      ui.log = T('log_bzSolve', { n: nm(d.pid) });
      if (d.pid === game.you) S.good(); else S.on();
    }
    if (type === 'cut' && d.pid !== game.you) S.alarm();
    if (type === 'toggle') {
      ui.log = T(d.on ? 'log_on' : 'log_off', { n: nm(d.pid) });
      if (d.pid !== game.you) { bubble(d.pid, I.pick(d.on ? 'quip_on' : 'quip_off')); S[d.on ? 'on' : 'off'](); }
    }
    if (type === 'unlock') { ui.wasLock = false; ui.log = T('log_unlock'); S.off(); }
    if (type === 'lock') { ui.wasLock = true; S.alarm(); if (game.accuser === game.you) showMe(); }
    if (type === 'pick') { if (ui.wasLock) ui.wasLock = false; else S.alarm(); if (game.accuser !== game.you) bubble(game.accuser, I.pick('quip_think')); else showMe(); }
    if (type === 'prove' && game.accused === game.you) showMe();
    if (type === 'prove') {
      ui.calc = []; ui.err = null; cbReset();
      ui.log = T('botAccused', { a: nm(game.accuser), t: nm(game.accused), v: T(game.accuser === game.you ? 'verbAccuse' : 'verbAccuses') });
      bubble(game.accuser, I.pick('quip_accuse'));
      setTimeout(function () { bubble(game.accused, I.pick('quip_accused')); }, 500);
      splashAccuse();
      S.meeting();
    }
    if (type === 'result') {
      var r = game.result;
      S.stamp();
      if (r && r.kind !== 'pass' && r.kind !== 'blitz' && r.gains.length) setTimeout(S.whoosh, 450);
      if (r && r.kind === 'proof') {
        bubble(r.accused, I.pick(r.success ? 'quip_ok' : 'quip_fail'));
        var humanLost = r.gains.some(function (g) { return g.pid === game.you; });
        if (!humanLost && (r.accuser === game.you || r.accused === game.you)) setTimeout(S.good, 350);
      }
    }
    if (type === 'end') {
      clearSession(); // kursi dikosongkan server, token lama tidak berlaku lagi
      var st = game.standings.filter(function (s) { return s.id === game.you; })[0];
      var lost = isBlitz() ? !(st && st.rank <= 3 && st.score > 0) : (st && st.tag === 'loser');
      setTimeout(lost ? S.lose : S.win, 300);
    }
    if (type === 'connection') {
      if (d.pid !== game.you) ui.log = T(d.connected ? 'log_back' : 'log_offline', { n: nm(d.pid) });
    }
    if (type === 'replaced') ui.log = T('log_replaced', { n: nm(d.pid) });
    if (type === 'out') ui.log = T('log_out', { n: nm(d.pid) });
    if (type === 'joined') ui.log = T(d.pid === game.you ? 'log_youJoined' : 'log_joined', { n: nm(d.pid) });
    if (type === 'kick' && d.name) {
      ui.log = T('log_kick', { n: d.name });
      if (game.phase === 'lobby') {
        ui.lobbyMsg = 'log_kick'; ui.lobbyVars = { n: d.name };
        clearTimeout(ui.lobbyMsgT);
        ui.lobbyMsgT = setTimeout(function () { ui.lobbyMsg = ''; ui.lobbyVars = null; var e2 = $('lobbyMsg'); if (e2) e2.textContent = ''; }, 3000);
      }
    }
    if (type === 'emote') { showEmote(d.pid, d.id); S.pop(); }
    if (type === 'reconnecting') { ui.reconnecting = true; renderNet(); }
    if (type === 'reconnected') { ui.reconnecting = false; renderNet(); }
    if (type === 'disconnected') {
      ui.reconnecting = false; clearSession(); setRoomUrl(''); ui.onlineOpen = true;
      ui.menuMsg = d && d.key ? d.key : 'lostServer'; ui.menuVars = null;
    }
    if (type === 'change') renderAll();
  }

  // ---------- banner sambung ulang ----------
  function renderNet() {
    var el = $('netBanner');
    if (!el) return;
    // Gabung saat main: kursi bot baru jadi milikmu di ronde berikutnya. Sampai itu kamu menonton.
    var wait = !ui.reconnecting && net.mode === 'online' && !!game.lateWait && game.phase !== 'end' && game.phase !== 'idle';
    el.classList.toggle('hidden', !ui.reconnecting && !wait);
    el.classList.toggle('info', wait);
    el.textContent = ui.reconnecting ? T('reconnecting') : wait ? T('lateWait') : '';
  }

  // ---------- emote ----------
  /** Elemen #myPop ada di luar panel yang digambar ulang, jadi emote sendiri tidak hilang. Hanya tampil saat online. */
  function renderPop() { var el = $('myPop'); if (el && net.mode !== 'online') { el.classList.remove('show', 'emo-pop'); el.innerHTML = ''; } }

  function sendEmote(id) {
    if (net.mode !== 'online' || Date.now() < ui.emoteUntil) return;
    S.click();
    ui.emoteOpen = false;
    net.emote(id, function (r) {
      if (!r.ok) return;
      ui.emoteUntil = Date.now() + EMOTE_COOLDOWN;
      renderAll();
      setTimeout(renderAll, EMOTE_COOLDOWN + 50);
    });
  }

  function showEmote(pid, id) {
    if (!(id >= 0 && id < EMOTE_SVG.length)) return;
    var mine = pid === game.you;
    var el = mine ? $('myPop') : $('bub' + pid);
    if (!el) return;
    el.innerHTML = emoteSvg(id);
    el.classList.add('show', 'emo-pop');
    var key = mine ? 'me' : pid;
    clearTimeout(ui.bubbleT[key]);
    ui.bubbleT[key] = setTimeout(function () { el.classList.remove('show', 'emo-pop'); }, 2600);
  }

  function useSession(s) {
    if (net === s) return;
    net = s; game = s.view;
    ui.seatKey = ''; ui.lastRound = -1;
  }
  soloNet.on(onNet);
  blitzNet.on(onNet);

  // ---------- mulai solo / online ----------
  function startSolo() {
    useSession(soloNet);
    ui.menuMsg = '';
    soloNet.start(SPEEDS[speed], level);
    window.scrollTo(0, 0);
  }
  /** Blitz melawan 3 bot, dengan tingkat dan panjang game dari layar Main solo. */
  function startBlitz() {
    useSession(blitzNet);
    ui.menuMsg = ''; ui.bzWaitUntil = 0; cbReset();
    blitzNet.start(ui.bzRounds, level, ui.bzTime);
    window.scrollTo(0, 0);
  }
  /** Main lagi atau Mulai ulang dengan mode yang sedang dipakai. */
  function restartSolo() { if (isBlitz()) startBlitz(); else startSolo(); }

  var ONLINE_BTNS = ['create', 'joinCode'];
  function lockOnline(on) {
    ONLINE_BTNS.forEach(function (id) { $(id).disabled = on; });
    if (on) document.querySelectorAll('[data-room]').forEach(function (b) { b.disabled = true; });
    else renderRooms(); // room yang sedang main dan tertutup tetap mati
    if ($('resumeSeat')) $('resumeSeat').disabled = on;
  }

  function setRoomUrl(code) {
    try { if (sameOrigin) history.replaceState(null, '', code ? '/r/' + code : '/'); } catch (e) { /* abaikan */ }
  }

  /** mode: 'create' atau 'join'. code dipakai untuk join. */
  function startOnline(mode, code) {
    var nick = myName();
    // Belum punya nama: buka lembar profil, lalu lanjutkan aksi yang sama setelah disimpan.
    if (!nick) { ui.afterProfile = function () { startOnline(mode, code); }; ui.profileMsg = 'needNick'; openSheet('profile'); return; }
    var o = G.Session.online();
    o.on(onNet);
    ui.menuMsg = 'onlineConnecting'; ui.menuVars = null; ui.lobbyMsg = '';
    renderMenuMsg();
    lockOnline(true);
    // Room baru selalu pribadi. Tuan rumah bisa membukanya untuk umum di pengaturan room (lobby).
    o.connect(nick, { mode: mode, code: code, listed: false, char: curChar() }, function (err) {
      lockOnline(false);
      if (err) {
        var key = err === 'file' ? 'onlineFile' : err === 'noserver' ? 'onlineNoServer' : 'join_' + err;
        ui.menuMsg = T(key) !== key ? key : 'join_failed'; ui.menuVars = null;
        renderMenuMsg();
        return;
      }
      ui.menuMsg = ''; ui.menuVars = null;
      useSession(o);
      saveSession(o);
      setRoomUrl(o.code);
      window.scrollTo(0, 0);
      renderAll();
    });
  }

  /** Halaman dimuat ulang di tab yang masih punya kursi: sambung ke kursi itu. */
  function tryResume(invCode, seat) {
    var s = seat || readSession();
    if (!s) {
      try { if (ss) ss.removeItem(SESSION_KEY); } catch (e) { /* abaikan */ }
      // Tab baru setelah tab lama ditutup: buka Main online supaya tombol "Lanjut ke room" terlihat.
      if (!invCode && readSeat()) { ui.onlineOpen = true; ui.onlineView = 'hub'; showScreen('menu'); renderOnline(); }
      return;
    }
    var o = G.Session.online();
    o.on(onNet);
    ui.menuMsg = 'onlineResuming'; ui.menuVars = null; ui.onlineOpen = true;
    renderMenuMsg(); showScreen('menu');
    lockOnline(true);
    o.resume(s, function (err) {
      lockOnline(false);
      if (err) {
        clearSession();
        ui.menuMsg = invCode ? 'inviteMsg' : seat ? 'sessionLost' : ''; ui.menuVars = invCode ? { c: invCode } : null;
        renderMenuMsg(); renderOnline();
        return;
      }
      ui.menuMsg = ''; ui.menuVars = null;
      useSession(o);
      saveSession(o);
      setRoomUrl(o.code);
      renderAll();
    });
  }

  function flash(el, key) {
    ui.lobbyMsg = key; if (el) el.textContent = T(key);
    clearTimeout(ui.lobbyMsgT);
    ui.lobbyMsgT = setTimeout(function () { ui.lobbyMsg = ''; var e2 = $('lobbyMsg'); if (e2) e2.textContent = ''; }, 3000);
  }

  function copyText(text, okKey) {
    var el = $('lobbyMsg');
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var done = document.execCommand('copy');
        document.body.removeChild(ta);
        flash(el, done ? okKey : 'copyFail');
      } catch (e) { flash(el, 'copyFail'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { flash(el, okKey); }, fallback);
    } else fallback();
  }

  /** Bagikan: lembar bagikan di HP, salin link di desktop. */
  function shareRoom() {
    var url = inviteUrl(), text = T('shareText', { c: game.code });
    if (navigator.share) {
      navigator.share({ title: 'Mathfia', text: text, url: url }).catch(function (e) {
        if (e && e.name === 'AbortError') return; // pemain menutup lembar bagikan
        copyText(url, 'copiedLink');
      });
    } else copyText(url, 'copiedLink');
  }

  // ---------- lembar (sheet): pilih tokoh ----------
  ui.sheet = '';
  function sheetHead(key) {
    return '<div class="sheet-head"><h3 id="sheetTitle">' + T(key) + '</h3>' +
      '<button class="icon-btn" data-close aria-label="' + T('close') + '">' + ICON.close + '</button></div>';
  }
  function renderSheet() {
    var ov = $('overlay'), el = $('sheet');
    if (!ui.sheet) { ov.classList.add('hidden'); el.innerHTML = ''; return; }
    var h = '';
    if (ui.sheet === 'howto') {
      h = sheetHead('howto') +
        '<button class="tut-start" id="tutStart"><span class="ava">' + charSvg(curChar()) + '</span><span class="prof-txt"><b>' + T('tutStart') + '</b><small>' + T('tutStartSub') + '</small></span>' +
        '<span class="prof-edit">' + ICON.book + '<span>' + T('tutGo') + '</span></span></button>' +
        '<button class="tut-start alt" id="tutStartBz"><span class="ava">' + ICON.check + '</span><span class="prof-txt"><b>' + T('tutStartBz') + '</b><small>' + T('tutStartBzSub') + '</small></span>' +
        '<span class="prof-edit">' + ICON.book + '<span>' + T('tutGo') + '</span></span></button>' +
        '<div class="box-label">' + T('rulesShort') + '</div>' +
        '<div class="howto howto-sheet">' + T('howtoHtml') + '</div>';
    } else if (ui.sheet === 'tutorial') {
      h = sheetHead('tutTitle') + tutorialSlide();
    } else if (ui.sheet === 'profile') {
      // Di lobby nama sudah tercatat di server, jadi hanya tokoh yang bisa diganti (langsung terkirim).
      // Di menu: nama dan tokoh, disimpan lewat tombol Simpan.
      var inLobby = net.mode === 'online' && game.phase === 'lobby';
      var cur = inLobby ? charOf(game.you, game.lobbyPlayers) : (ui.pendingChar != null ? ui.pendingChar : curChar());
      var taken = inLobby ? game.taken || [] : [];
      h = sheetHead(inLobby ? 'pickChar' : 'profileTitle');
      if (!inLobby) {
        h += '<label class="prof-name"><span>' + T('nameLabel') + '</span>' +
          '<input id="profName" class="field" type="text" maxlength="16" autocomplete="off" value="' + esc(myName()) + '" placeholder="' + esc(T('nickPh')) + '"></label>' +
          '<p class="fb-err" id="profMsg" role="alert">' + (ui.profileMsg ? T(ui.profileMsg) : '') + '</p>' +
          '<div class="prof-sub">' + T('pickChar') + '</div>';
      }
      h += '<div class="char-grid">';
      CHARS.forEach(function (f, k) {
        var dis = taken.indexOf(k) >= 0;
        h += '<button class="char-opt" data-char="' + k + '" aria-pressed="' + (k === cur) + '"' + (dis ? ' disabled' : '') + '>' +
          '<div class="ava">' + charSvg(k) + '</div><b>' + charName(k) + '</b><small>' + T(CHAR_INFO[k][1]) + '</small></button>';
      });
      h += '</div>';
      if (!inLobby) h += '<div class="fb-act prof-act"><button class="btn pri big-btn" id="profSave">' + T('save') + '</button></div>';
    } else if (ui.sheet === 'roomset') {
      h = sheetHead('roomSettings') + roomSetHtml();
    } else if (ui.sheet === 'feedback') {
      h = sheetHead('fb_title') + feedbackForm();
    } else if (ui.sheet === 'feedbackDone') {
      h = sheetHead('fb_title') + '<div class="fb-done"><div class="ava">' + charSvg(myChar() >= 0 ? myChar() : 0) + '</div>' +
        '<b>' + T('fb_thanks') + '</b><p class="muted">' + T('fb_thanksSub') + '</p>' +
        '<button class="btn pri" data-close>' + T('close') + '</button></div>';
    }
    el.innerHTML = h;
    ov.classList.remove('hidden');
  }

  // ---------- tutorial: 6 slide bergambar ----------
  // Gambar memakai bagian asli game (kartu, tokoh, saklar, cap), jadi yang dilihat sama dengan saat main.
  var TUT_STEPS = 6;
  ui.tutStep = 0;
  function tutCard(rank, suit) {
    var c = { rank: rank, suit: suit };
    return '<span class="sc-card' + (Cards.isRed(c) ? ' red' : '') + '" style="--i:0"><b>' + rank + '</b><i>' + Cards.SYMBOL[suit] + '</i></span>';
  }
  function tutChar(k, extra) { return '<span class="tut-ch' + (extra || '') + '">' + charSvg(k) + '</span>'; }
  function tutVisual(i) {
    var me = curChar(), o = soloChars(4, 3);
    if (i === 0) {
      return '<div class="tut-cards">' + tutCard('6', 'H') + tutCard('6', 'S') + tutCard('2', 'D') + tutCard('2', 'C') + '</div>' +
        '<div class="tut-eq">6 × 2 + 6 × 2 = <b>24</b></div><div class="tut-note">A = ' + T('aceVal') + ' · J Q K = 10</div>';
    }
    if (i === 1) {
      return '<div class="tut-row">' + tutChar(me, ' hop') +
        '<span class="sw is-on tut-sw" aria-hidden="true"><span class="track"><span class="knob"></span></span></span></div>' +
        '<div class="tut-note">' + T('tut_1_note') + '</div>';
    }
    if (i === 2) {
      return '<div class="tut-row">' + [o[0], o[1], o[2]].map(function (k) {
        return '<span class="tut-seat on">' + tutChar(k) + '<i class="tut-lamp"></i></span>';
      }).join('') + '<span class="tut-seat off">' + tutChar(me) + '<i class="tut-lamp"></i></span></div>' +
        '<div class="tut-note">' + T('tut_2_note') + '</div>';
    }
    if (i === 3) {
      return '<div class="tut-band"><span class="sp-char">' + charSvg(me) + '</span><b>' + T('splashAccuse') + '</b><span class="sp-char tut-shake">' + charSvg(o[1]) + '</span></div>' +
        '<div class="tut-row"><span class="clock tut-clock"><b>30</b></span><span class="tut-note">' + T('tut_3_note') + '</span></div>';
    }
    if (i === 4) {
      return '<div class="tut-two">' +
        '<div class="tut-case"><span class="stamp proven">' + T('st_proven') + '</span><div class="tut-row">' + tutChar(o[1]) + '<span class="tut-arrow">vs</span>' + tutChar(me, ' sad') + '<span class="tut-plus">+4</span>' + '</div><small>' + T('tut_4_a') + '</small></div>' +
        '<div class="tut-case"><span class="stamp">' + T('st_bluff') + '</span><div class="tut-row">' + '<span class="tut-plus">+4</span>' + tutChar(o[1], ' sad') + '<span class="tut-arrow">vs</span>' + tutChar(me) + '</div><small>' + T('tut_4_x') + '</small></div></div>';
    }
    return '<div class="tut-row"><span class="champ"><span class="ava">' + charSvg(me) + '</span></span></div><div class="tut-note">' + T('tut_5_note') + '</div>';
  }
  // ---------- tutorial Blitz: 5 slide ----------
  var TUT_BZ_STEPS = 5;
  function tutTile(v, small, cls) { return '<span class="key tile tut-tile' + (cls || '') + '">' + v + (small ? '<small>' + small + '</small>' : '') + '</span>'; }
  function tutVisualBz(i) {
    var me = curChar(), o = soloChars(4, 3);
    if (i === 0) {
      return '<div class="tut-cards">' + tutCard('8', 'H') + tutCard('3', 'S') + tutCard('8', 'D') + tutCard('3', 'C') + '</div>' +
        '<div class="tut-row">' + [o[0], o[1], o[2], me].map(function (k) { return tutChar(k); }).join('') + '</div>' +
        '<div class="tut-note">' + T('tutb_0_note') + '</div>';
    }
    if (i === 1) {
      // Gabung: 6 x 2 = 12, lalu 12 + 12 = 24
      return '<div class="tut-row tut-cb">' + tutTile('6', '6♥', ' c red') + '<b class="tut-op">×</b>' + tutTile('2', '2♠', ' c') + '<b class="tut-op">=</b>' + tutTile('12', '6 × 2', ' mix') + '</div>' +
        '<div class="tut-row tut-cb">' + tutTile('12', '', ' mix') + '<b class="tut-op">+</b>' + tutTile('12', '', ' mix') + '<b class="tut-op">=</b>' + tutTile('24', '', ' sel') + '</div>' +
        '<div class="tut-note">' + T('tutb_1_note') + '</div>';
    }
    if (i === 2) {
      var rows = [[me, 120, true], [o[1], 74], [o[0], 31]];
      return '<div class="bz-rows tut-bz-rows">' + rows.map(function (r, k) {
        return '<div class="bz-row' + (k === 0 ? ' me' : '') + '"><span class="bz-pos">' + (k + 1) + '</span><span class="ava">' + charSvg(r[0]) + '</span>' +
          (r[2] ? '<span class="tut-plus tut-first">+20%</span>' : '') + '<span class="bz-pts">+' + r[1] + '</span></div>';
      }).join('') + '</div><div class="tut-note">' + T('tutb_2_note') + '</div>';
    }
    if (i === 3) {
      return '<div class="tut-row"><span class="clock tut-clock"><b>45</b></span><span class="tut-arrow">→</span>' +
        '<span class="clock tut-clock"><b>36</b></span><span class="tut-arrow">→</span><span class="clock tut-clock warn"><b>10</b></span></div>' +
        '<div class="tut-note">' + T('tutb_3_note') + '</div>';
    }
    return '<div class="tut-row tut-pod"><span class="champ rk2"><span class="ava">' + charSvg(o[1]) + '</span></span>' +
      '<span class="champ rk1"><span class="ava">' + charSvg(me) + '</span></span><span class="champ rk3"><span class="ava">' + charSvg(o[0]) + '</span></span></div>' +
      '<div class="tut-note">' + T('tutb_4_note') + '</div>';
  }
  function tutCount() { return ui.tutKind === 'blitz' ? TUT_BZ_STEPS : TUT_STEPS; }

  function tutorialSlide() {
    var bz = ui.tutKind === 'blitz', n = tutCount(), pre = bz ? 'tutb_' : 'tut_';
    var i = ui.tutStep, last = i === n - 1;
    var dots = '';
    for (var d = 0; d < n; d++) dots += '<button class="tut-dot' + (d === i ? ' on' : '') + '" data-tut="' + d + '" aria-label="' + T('tutStep', { n: d + 1, t: n }) + '"' + (d === i ? ' aria-current="step"' : '') + '></button>';
    return '<div class="tut' + (bz ? ' tut-bz' : '') + '" aria-live="polite">' +
      '<div class="tut-vis" aria-hidden="true">' + (bz ? tutVisualBz(i) : tutVisual(i)) + '</div>' +
      '<div class="tut-count">' + T('tutStep', { n: i + 1, t: n }) + '</div>' +
      '<h4 class="tut-title">' + T(pre + i + '_t') + '</h4>' +
      '<p class="tut-body">' + T(pre + i + '_b') + '</p>' +
      '<div class="tut-dots">' + dots + '</div>' +
      '<div class="tut-nav">' +
      '<button class="btn" data-tut="prev"' + (i === 0 ? ' disabled' : '') + '>' + T('back') + '</button>' +
      (last ? '<button class="btn pri" id="tutPlay">' + T(bz ? 'tutPlayBz' : 'tutPlay') + '</button>' : '<button class="btn pri" data-tut="next">' + T('tutNext') + '</button>') +
      '</div></div>';
  }
  function tutGo(n) {
    ui.tutStep = Math.max(0, Math.min(tutCount() - 1, n));
    renderSheet();
    var b = $('tutPlay') || $('sheet').querySelector('[data-tut="next"]');
    if (b) b.focus();
  }
  /** kind: 'classic' (bawaan) atau 'blitz'. */
  function startTutorial(kind) {
    if (store) store.setItem('g24_seenTut', '1');
    ui.tutKind = kind === 'blitz' ? 'blitz' : 'classic';
    ui.tutStep = 0;
    ui.sheet = 'tutorial';
    renderSheet();
    renderTutBadge();
    var b = $('sheet').querySelector('[data-tut="next"]');
    if (b) b.focus();
  }
  /** Tanda "Baru" di tombol Cara main sampai tutorial pernah dibuka. */
  function renderTutBadge() {
    var b = $('openHowto');
    if (b) b.classList.toggle('new', !(store && store.getItem('g24_seenTut') === '1'));
  }

  // ---------- form masukan ----------
  // Kunci jawaban sama dengan daftar di server/feedback.js. Pertanyaan bersyarat:
  // koneksi hanya untuk yang main online, bot hanya untuk yang main solo, bagian teknis hanya untuk developer.
  var FB = {
    conn: ['smooth', 'lag', 'drop'], observe: ['fast', 'ok', 'slow'], prove: ['fast', 'ok', 'slow'],
    bots: ['hard', 'ok', 'easy'], ui: ['easy', 'awkward', 'ace'], dev: ['no', 'yes'],
    balance: ['impossible', 'rounds_ok', 'rounds_long'], wish: ['emotes', 'chat', 'ranked', 'account', 'chars', 'other'],
    sync: ['race', 'reconnect', 'drift', 'none']
  };
  var APP_VERSION = G.VERSION; // satu sumber: js/version.js
  var STAR = '<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  function fbQ(key, inner, extra) {
    return '<fieldset class="fb-q' + (extra || '') + '"><legend>' + T('fbq_' + key) + '</legend>' + inner + '</fieldset>';
  }
  function fbOpts(name, type) {
    return '<div class="fb-opts">' + FB[name].map(function (v) {
      return '<label class="fb-opt"><input type="' + type + '" name="' + name + '" value="' + v + '"><span>' + T('fbo_' + name + '_' + v) + '</span></label>';
    }).join('') + '</div>';
  }
  function feedbackForm() {
    var mode = net.mode === 'online' ? 'online' : (ui.lastMode || '');
    var running = net.mode === 'online' && game.phase !== 'idle' && game.phase !== 'end' && game.phase !== 'lobby';
    var stars = '<div class="fb-stars" id="fbStars">';
    for (var s = 1; s <= 5; s++) stars += '<label class="fb-star"><input type="radio" name="rating" value="' + s + '" aria-label="' + s + '/5">' + STAR + '</label>';
    stars += '</div>';
    var h = '<form id="fbForm" class="fb-form" novalidate>' +
      (running ? '<p class="fb-note">' + T('fb_running') + '</p>' : '') +
      '<p class="muted fb-intro">' + T('fb_intro') + '</p>' +
      fbQ('rating', stars, ' req') +
      (mode !== 'solo' ? fbQ('conn', fbOpts('conn', 'radio')) : '') +
      fbQ('observe', fbOpts('observe', 'radio')) +
      fbQ('prove', fbOpts('prove', 'radio')) +
      fbQ('balance', fbOpts('balance', 'checkbox')) +
      (mode !== 'online' ? fbQ('bots', fbOpts('bots', 'radio')) : '') +
      fbQ('ui', fbOpts('ui', 'radio')) +
      fbQ('bug', '<textarea class="field fb-text" name="bug" maxlength="1000" rows="3" placeholder="' + esc(T('fb_bugPh')) + '"></textarea>') +
      fbQ('wish', fbOpts('wish', 'checkbox') + '<input class="field fb-other hidden" name="wishOther" maxlength="200" placeholder="' + esc(T('fb_otherPh')) + '">') +
      fbQ('dev', fbOpts('dev', 'radio'), ' req') +
      '<div class="fb-tech hidden" id="fbTech">' +
      fbQ('sync', fbOpts('sync', 'checkbox')) +
      fbQ('security', '<textarea class="field fb-text" name="security" maxlength="1000" rows="3" placeholder="' + esc(T('fb_secPh')) + '"></textarea>') +
      fbQ('notes', '<textarea class="field fb-text" name="notes" maxlength="1500" rows="4" placeholder="' + esc(T('fb_notesPh')) + '"></textarea>') +
      '</div>' +
      '<p class="fb-err" id="fbErr" role="alert"></p>' +
      '<div class="fb-act"><button type="submit" class="btn pri big-btn" id="fbSend">' + T('fb_send') + '</button></div>' +
      '<p class="muted fb-privacy">' + T('fb_privacy') + '</p>' +
      '</form>';
    return h;
  }

  /** Data latar yang ikut terkirim. Tanpa nama, token, kartu, atau rumus. */
  function feedbackMeta() {
    var online = net.mode === 'online';
    var pl = game.players && game.players.length ? game.players : (game.lobbyPlayers || []);
    var bots = game.players && game.players.length ? game.players.filter(function (p) { return !p.human; }).length : (game.bots || 0);
    var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return {
      mode: online ? 'online' : (ui.lastMode || 'solo'), phase: game.phase, round: game.round || 0, totalRounds: game.totalRounds || 0,
      players: pl.length, bots: bots, room: online ? (net.code || game.code || '') : '',
      speed: online ? (game.settings ? game.settings.speed : '') : (isBlitz() ? 'blitz' : speed),
      conn: online ? (net.reconnecting ? 'reconnecting' : net.joined ? 'connected' : 'none') : 'none',
      device: coarse || window.innerWidth <= 680 ? 'mobile' : 'desktop',
      vw: window.innerWidth, vh: window.innerHeight, dpr: window.devicePixelRatio || 1,
      ua: navigator.userAgent, lang: I.lang, ts: new Date().toISOString(), version: APP_VERSION
    };
  }

  function readFeedback(form) {
    function one(n) { var el = form.querySelector('input[name="' + n + '"]:checked'); return el ? el.value : undefined; }
    function many(n) { return Array.prototype.map.call(form.querySelectorAll('input[name="' + n + '"]:checked'), function (el) { return el.value; }); }
    function text(n) { var el = form.elements[n]; return el ? el.value.trim() : ''; }
    var r = one('rating'), body = { rating: r ? +r : 0 };
    ['conn', 'observe', 'prove', 'bots', 'ui', 'dev'].forEach(function (k) { var v = one(k); if (v) body[k] = v; });
    ['balance', 'wish'].forEach(function (k) { var a = many(k); if (a.length) body[k] = a; });
    ['bug', 'wishOther'].forEach(function (k) { var t = text(k); if (t) body[k] = t; });
    if (body.dev === 'yes') {
      var s = many('sync'); if (s.length) body.sync = s;
      ['security', 'notes'].forEach(function (k) { var t = text(k); if (t) body[k] = t; });
    }
    body.meta = feedbackMeta();
    return body;
  }

  function sendFeedback(form) {
    var err = $('fbErr'), btn = $('fbSend'), body = readFeedback(form);
    if (!body.rating) { err.textContent = T('fb_needRating'); form.querySelector('input[name="rating"]').focus(); return; }
    if (!body.dev) { err.textContent = T('fb_needDev'); form.querySelector('input[name="dev"]').focus(); return; }
    err.textContent = '';
    btn.disabled = true; btn.textContent = T('fb_sending');
    // Pesan galat dibedakan: server lama (404/405), situs lain (403), terlalu sering (429), terlalu besar (413), tanpa jaringan.
    var BY_STATUS = { 404: 'noserver', 405: 'noserver', 403: 'origin', 413: 'big', 429: 'rate' };
    fetch(SERVER + '/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, j: j }; });
      })
      .then(function (x) {
        if (x.j && x.j.ok) { S.good(); ui.sheet = 'feedbackDone'; renderSheet(); var c = $('sheet').querySelector('.fb-done [data-close]'); if (c) c.focus(); return; }
        throw new Error(BY_STATUS[x.status] || (x.j && x.j.error) || 'server');
      })
      .catch(function (e) {
        var key = e instanceof TypeError ? 'fb_err_offline' : 'fb_err_' + (e && e.message);
        err.textContent = T(key) !== key ? T(key) : T('fb_err_server');
        btn.disabled = false; btn.textContent = T('fb_send');
      });
  }

  // Satu pendengar untuk lembar: bintang, cabang developer, isian "lainnya", kirim.
  // Penggeser pengaturan room: geser = angka ikut berubah, lepas = dikirim ke server.
  $('sheet').addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.hasAttribute && t.hasAttribute('data-range') && ui.sheet === 'roomset') slideMove(t);
  });
  $('sheet').addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.id === 'secInput' && ui.sheet === 'roomset') { sendSeconds(parseInt(t.value, 10)); return; }
    if (t && t.id === 'roomNameInput' && ui.sheet === 'roomset') { sendRoomName(t.value); return; }
    if (t && t.hasAttribute && (t.hasAttribute('data-range') || t.hasAttribute('data-num')) && ui.sheet === 'roomset') { slideSend(t); return; }
    if (!t || ui.sheet !== 'feedback') return;
    if (t.name === 'rating') {
      var v = +t.value;
      document.querySelectorAll('#fbStars .fb-star').forEach(function (l, i) { l.classList.toggle('on', i < v); });
    }
    if (t.name === 'dev') $('fbTech').classList.toggle('hidden', t.value !== 'yes');
    if (t.name === 'wish' && t.value === 'other') {
      var o = $('sheet').querySelector('.fb-other');
      o.classList.toggle('hidden', !t.checked);
      if (t.checked) o.focus();
    }
    if ($('fbErr')) $('fbErr').textContent = '';
  });
  $('sheet').addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'fbForm') { e.preventDefault(); sendFeedback(e.target); }
  });
  /** Lobby berubah saat lembar tokoh terbuka: perbarui tokoh yang terpakai tanpa menggambar ulang (fokus tetap). */
  function syncCharSheet() {
    if (ui.sheet !== 'profile') return;
    var taken = game.taken || [], cur = charOf(game.you, game.lobbyPlayers);
    document.querySelectorAll('#sheet [data-char]').forEach(function (b) {
      var k = +b.getAttribute('data-char');
      b.disabled = taken.indexOf(k) >= 0;
      b.setAttribute('aria-pressed', String(k === cur));
    });
  }
  function openSheet(kind) {
    ui.sheetFrom = document.activeElement; ui.sheet = kind; ui.pendingChar = null;
    if (kind === 'profile') { if (store) store.setItem('g24_seenProfile', '1'); renderProfile(); }
    renderSheet();
    var f = $('profName') || $('sheet').querySelector('[aria-pressed="true"], [aria-checked="true"], button');
    if (f) f.focus();
  }
  function closeSheet() {
    if (!ui.sheet) return;
    ui.sheet = ''; ui.profileMsg = ''; ui.afterProfile = null; renderSheet();
    if (ui.sheetFrom && document.contains(ui.sheetFrom)) ui.sheetFrom.focus();
  }

  // ---------- profil: nama dan tokoh ----------
  function myName() { return store ? cleanNick(store.getItem('g24_nick') || '') : ''; }
  function cleanNick(s) { return String(s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16); }
  /** Tokoh yang sekarang kamu pakai: pilihanmu, atau tokoh acak solo kalau belum memilih. */
  function curChar() { var k = myChar(); return k >= 0 ? k : soloChars(4, 3)[3]; }
  function renderProfile() {
    var k = curChar(), n = myName(), seen = store && store.getItem('g24_seenProfile') === '1';
    var inner = '<span class="ava">' + charSvg(k) + '</span>' +
      '<span class="prof-txt"><small>' + T('yourProfile') + '</small><b>' + (n ? esc(n) : T('noName')) + '</b>' +
      '<small>' + charName(k) + ' · ' + T(CHAR_INFO[k][1]) + '</small></span>' +
      '<span class="prof-edit">' + ICON.pencil + '<span>' + T('editProfile') + '</span></span>';
    // Di layar online profil jadi tombol kecil (pil) di pojok kanan atas.
    var pill = '<span class="ava">' + charSvg(k) + '</span><b>' + (n ? esc(n) : T('noName')) + '</b>' + ICON.pencil;
    ['profile', 'profileMini'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.innerHTML = id === 'profileMini' ? pill : inner;
      el.setAttribute('aria-label', T('profileTitle') + ': ' + (n || T('noName')) + ', ' + charName(k));
      el.classList.toggle('fresh', !seen); // belum pernah dibuka: tombol Ubah berdenyut pelan
      el.classList.toggle('noname', !n);
    });
    renderScene(); // tokoh di depan meja ikut profil
  }
  // ---------- adegan menu: meja di bawah lampu ----------
  // Tiga tokoh di belakang = lawan solo kamu (sama dengan layar Main solo). Kamu di depan, kena lampu.
  var SCENE_HANDS = [
    [['8', 'H'], ['3', 'S'], ['8', 'C'], ['3', 'D']], [['6', 'D'], ['6', 'S'], ['2', 'H'], ['2', 'C']],
    [['A', 'S'], ['5', 'H'], ['5', 'D'], ['5', 'C']], [['4', 'C'], ['7', 'H'], ['8', 'S'], ['8', 'D']],
    [['Q', 'H'], ['2', 'S'], ['3', 'C'], ['9', 'D']], [['K', 'S'], ['K', 'H'], ['4', 'D'], ['A', 'C']]
  ];
  ui.sceneHand = 0;
  function renderScene() {
    var back = $('scBack'), me = $('scMe');
    if (!back) return;
    var ks = soloChars(4, 3);
    back.innerHTML = [0, 1, 2].map(function (i) {
      return '<div class="sc-who sc-w' + i + '" style="--d:' + (i * 0.7) + 's"><div class="bubble sc-bub" id="scBub' + i + '"></div>' + charSvg(ks[i]) + '</div>';
    }).join('');
    me.innerHTML = charSvg(curChar());
    renderSceneCards();
  }
  function renderSceneCards() {
    var el = $('scCards');
    if (!el) return;
    el.innerHTML = SCENE_HANDS[ui.sceneHand].map(function (c, i) {
      var card = { rank: c[0], suit: c[1] }, red = Cards.isRed(card) ? ' red' : '';
      return '<span class="sc-card' + red + '" style="--i:' + i + '"><b>' + c[0] + '</b><i>' + Cards.SYMBOL[c[1]] + '</i></span>';
    }).join('');
  }
  /** Tiap beberapa detik: satu tokoh berbisik, dan sesekali kartu di meja diganti. Hanya saat menu utama terlihat. */
  function sceneTick() {
    if (document.hidden || game.phase !== 'idle' || ui.onlineOpen || ui.soloOpen || ui.sheet) return;
    ui.sceneN = (ui.sceneN || 0) + 1;
    if (ui.sceneN % 3 === 0) { ui.sceneHand = (ui.sceneHand + 1) % SCENE_HANDS.length; renderSceneCards(); }
    var i = Math.floor(Math.random() * 3), el = $('scBub' + i);
    if (!el) return;
    el.textContent = Math.random() < 0.3 ? 'SUS?' : I.pick(Math.random() < 0.5 ? 'quip_think' : 'quip_on');
    el.classList.add('show');
    clearTimeout(ui.sceneBubT);
    ui.sceneBubT = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  // ---------- latar: simbol hitung naik pelan ----------
  function buildBgSyms() {
    var el = $('bgSyms'), sym = ['+', '−', '×', '÷', '24', '(', ')', '?', '=', '24'], h = '';
    if (!el) return;
    for (var i = 0; i < 18; i++) {
      // Posisi dan waktu tetap (bukan acak), jadi susunan sama tiap dibuka.
      h += '<span class="' + (i % 4 === 0 ? 'hot' : '') + '" style="left:' + ((i * 37 + 7) % 96) + '%;font-size:' + (14 + (i % 4) * 7) + 'px;' +
        'animation-duration:' + (22 + (i % 6) * 4) + 's;animation-delay:-' + ((i * 3.3) % 30).toFixed(1) + 's">' + sym[i % sym.length] + '</span>';
    }
    el.innerHTML = h;
  }

  function saveProfile() {
    var n = cleanNick($('profName').value);
    if (!n) { $('profMsg').textContent = T('needNick'); $('profName').focus(); return; }
    if (store) {
      store.setItem('g24_nick', n);
      if (ui.pendingChar != null) store.setItem('g24_char', String(ui.pendingChar));
    }
    var next = ui.afterProfile;
    ui.afterProfile = null;
    closeSheet();
    renderProfile(); renderLineup(); renderAll();
    if (next) next();
  }
  /** Pilih tokoh di lembar profil (belum disimpan). Tanpa menggambar ulang, supaya nama yang diketik tetap. */
  function pickPending(k) {
    ui.pendingChar = k;
    document.querySelectorAll('#sheet [data-char]').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-char') === k)); });
  }
  function chooseChar(k) {
    if (store) store.setItem('g24_char', String(k));
    if (net.mode === 'online' && game.phase === 'lobby' && net.setChar) {
      net.setChar(k, function (r) { if (!r.ok) flash($('lobbyMsg'), r.error === 'taken' ? 'char_taken' : 'set_bad'); });
    }
    closeSheet();
    renderLineup();
    renderAll();
  }
  // Klik di luar lembar menutupnya, kecuali form masukan (jawaban yang sudah diisi tidak hilang karena salah sentuh).
  $('overlay').addEventListener('click', function (e) { if (e.target === this && ui.sheet !== 'feedback') closeSheet(); });

  // ---------- klik ----------
  function pushCard(i, v) {
    if (usedCards()[i]) return;
    ui.calc.push({ t: 'num', v: v, card: i });
    ui.err = null; S.click(); renderAll();
  }

  document.addEventListener('click', function (e) {
    // Tuding: ketuk kartu pemain yang boleh dituding (hanya ada saat kamu yang terakhir belum menyala).
    var pk = e.target.closest('[data-pick]');
    if (pk) { S.click(); net.pick(+pk.getAttribute('data-pick')); return; }
    var tap = e.target.closest('[data-tap]');
    if (tap && calcActive()) {
      var ci = +tap.getAttribute('data-tap'), c = game.cards[ci];
      if (ui.calcMode === 'combine') {
        // Gabung: kartu di meja yang belum digabung sama dengan ubinnya.
        var ti = cbState().tiles.findIndex(function (t) { return t.leaf && t.card === ci; });
        if (ti >= 0) cbTap(ti, 0);
      } else if (c.rank !== 'A') pushCard(ci, Cards.values(c)[0]);
      return;
    }
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.hasAttribute('data-close')) { S.click(); closeSheet(); return; }
    if (b.hasAttribute('data-close-opts')) { S.click(); closeOpts(); return; }
    if (b.id === 'openOpts') { S.click(); openOpts(false); return; }
    if (b.id === 'goOnline') { S.click(); setOnlineOpen(true); return; }
    if (b.id === 'onlineBack') {
      S.click(); ui.menuMsg = ''; renderMenuMsg();
      if (ui.onlineView !== 'hub') goOnlineView('hub'); else setOnlineOpen(false);
      return;
    }
    if (b.id === 'goFind') { S.click(); goOnlineView('find'); return; }
    if (b.id === 'goCode') { S.click(); ui.menuMsg = ''; renderMenuMsg(); goOnlineView('code'); return; }
    if (b.hasAttribute('data-rmode')) { S.click(); ui.roomMode = b.getAttribute('data-rmode'); renderRoomFilter(); renderRooms(); return; }
    if (b.hasAttribute('data-rspeed')) { S.click(); ui.roomSpeed = b.getAttribute('data-rspeed'); renderRoomFilter(); renderRooms(); return; }
    if (b.id === 'emoteBtn') { S.click(); ui.emoteOpen = !ui.emoteOpen; renderMe(); var f = ui.emoteOpen && $('me').querySelector('.emote:not(:disabled)'); if (f) f.focus(); return; }
    if (b.id === 'fbOpts') { S.click(); closeOpts(); openSheet('feedback'); return; }
    if (b.hasAttribute('data-open')) { S.click(); openSheet(b.getAttribute('data-open')); return; }
    if (b.hasAttribute('data-char')) {
      S.click();
      if (net.mode === 'online' && game.phase === 'lobby') chooseChar(+b.getAttribute('data-char'));
      else pickPending(+b.getAttribute('data-char'));
      return;
    }
    if (b.id === 'profSave') { S.click(); saveProfile(); return; }
    if (b.id === 'tutStart') { S.click(); startTutorial('classic'); return; }
    if (b.id === 'tutStartBz' || b.id === 'bzHow') { S.click(); if (b.id === 'bzHow') openSheet('howto'); startTutorial('blitz'); return; }
    if (b.hasAttribute('data-tut')) {
      S.click();
      var tv = b.getAttribute('data-tut');
      tutGo(tv === 'next' ? ui.tutStep + 1 : tv === 'prev' ? ui.tutStep - 1 : +tv);
      return;
    }
    if (b.id === 'tutPlay') {
      // Dari menu: langsung ke layar solo dengan tingkat Mudah. Dari tengah game: cukup tutup.
      S.click(); closeSheet();
      if (game.phase === 'idle') { setLevel('easy'); setSoloMode(ui.tutKind === 'blitz' ? 'blitz' : 'classic'); setSoloOpen(true); }
      return;
    }
    if (b.id === 'howtoOpts') { S.click(); closeOpts(); openSheet('howto'); return; }
    if (b.hasAttribute('data-lang')) {
      I.setLang(b.getAttribute('data-lang')); applyStatic();
      // Teks yang digambar sekali per ronde (kartu As, kursi, baris status) ikut diganti bahasanya, tanpa suara bagi kartu.
      ui.seatKey = ''; ui.lastRound = -1; ui.quietDeal = true;
      if (game.phase === 'observe') ui.log = T('log_start', { r: game.round });
      renderAll(); return;
    }
    if (b.id === 'sound') { S.toggle(); applyStatic(); return; }
    if (b.id === 'musicBtn') { S.toggleMusic(); S.click(); applyStatic(); return; }
    if (b.hasAttribute('data-level')) {
      S.click(); setLevel(b.getAttribute('data-level')); return;
    }
    if (b.id === 'start') { S.click(); setSoloOpen(true); return; }
    if (b.id === 'soloGo') { S.click(); ui.soloOpen = false; if (ui.smode === 'blitz') startBlitz(); else startSolo(); return; }
    if (b.hasAttribute('data-smode')) { S.click(); setSoloMode(b.getAttribute('data-smode')); return; }
    if (b.hasAttribute('data-bzr')) {
      S.click(); ui.bzRounds = +b.getAttribute('data-bzr');
      if (store) store.setItem('g24_bzrounds', String(ui.bzRounds));
      renderModeTabs(); return;
    }
    if (b.hasAttribute('data-bzt')) {
      S.click(); ui.bzTime = +b.getAttribute('data-bzt');
      if (store) store.setItem('g24_bztime', String(ui.bzTime));
      renderModeTabs(); return;
    }
    if (b.id === 'bzTimeEdit') { S.click(); ui.bzEdit = true; renderModeTabs(); var sp = $('bzTime').querySelector('[data-bzstep="5"]'); if (sp) sp.focus(); return; }
    if (b.id === 'bzTimeOk') { S.click(); ui.bzEdit = false; renderModeTabs(); var ed = $('bzTimeEdit'); if (ed) ed.focus(); return; }
    if (b.hasAttribute('data-bzstep')) {
      S.click();
      ui.bzTime = Math.max(G.Blitz.MIN_SEC, Math.min(G.Blitz.MAX_SEC, ui.bzTime + parseInt(b.getAttribute('data-bzstep'), 10)));
      if (store) store.setItem('g24_bztime', String(ui.bzTime));
      var stepKey = b.getAttribute('data-bzstep');
      renderModeTabs();
      var again = $('bzTime').querySelector('[data-bzstep="' + stepKey + '"]:not(:disabled)') || $('bzTimeOk');
      if (again) again.focus();
      return;
    }
    if (b.id === 'calcMode') {
      // Pindah cara hitung. Pilihan disimpan, dan yang sudah diketik dimulai dari awal.
      S.click(); ui.calcMode = ui.calcMode === 'combine' ? 'expr' : 'combine';
      if (store) store.setItem('g24_calc', ui.calcMode);
      ui.calc = []; ui.err = null; cbReset(); renderAll(); return;
    }
    if (b.id === 'soloBack') { S.click(); setSoloOpen(false); return; }
    if (b.hasAttribute('data-set')) { S.click(); sendSetting(b.getAttribute('data-set'), b.getAttribute('data-val')); return; }
    if (b.hasAttribute('data-step')) { S.click(); sendSeconds((game.settings ? game.settings.seconds : 90) + parseInt(b.getAttribute('data-step'), 10)); return; }
    if (b.id === 'openRoomSet') { S.click(); ui.roomMsg = ''; openSheet('roomset'); return; }
    if (b.id === 'startRoom') {
      S.click();
      net.startRoom(function (r) { if (!r.ok) flash($('lobbyMsg'), T('start_' + r.error) !== 'start_' + r.error ? 'start_' + r.error : 'set_bad'); });
      return;
    }
    if (b.hasAttribute('data-emote')) { sendEmote(+b.getAttribute('data-emote')); return; }
    if (b.id === 'create') { S.click(); startOnline('create'); return; }
    if (b.id === 'joinCode') { S.click(); startOnline('join', $('code').value); return; }
    if (b.hasAttribute('data-room')) { S.click(); startOnline('join', b.getAttribute('data-room')); return; }
    if (b.hasAttribute('data-kick')) { S.click(); askKick(parseInt(b.getAttribute('data-kick'), 10)); return; }
    if (b.id === 'share') { S.click(); shareRoom(); return; }
    if (b.id === 'copyCode') { S.click(); copyText(game.code, 'copiedCode'); return; }
    if (b.id === 'restart') { S.click(); closeOpts(); if (net.mode === 'solo') restartSolo(); return; }
    if (b.id === 'again') {
      S.click();
      if (net.mode === 'solo') restartSolo();
      else net.again(function (err) {
        if (err) {
          clearSession(); setRoomUrl('');
          var k = 'join_' + err;
          ui.menuMsg = T(k) !== k ? k : 'join_failed'; ui.menuVars = null;
          renderAll();
        } else saveSession(net);
        window.scrollTo(0, 0);
      });
      return;
    }
    if (b.id === 'resumeSeat') { S.click(); var seat = readSeat(); if (seat) tryResume('', seat); else renderOnline(); return; }
    if (b.id === 'toMenu' || b.id === 'backMenu' || b.id === 'lobbyLeave') {
      S.click(); closeOpts(); ui.onlineOpen = net.mode === 'online'; ui.onlineView = 'hub';
      ui.menuMsg = ''; ui.lobbyMsg = ''; ui.reconnecting = false; clearSession(); net.leave(); setRoomUrl(''); renderNet(); pollRooms(); window.scrollTo(0, 0); return;
    }
    // Saklar: mati -> bisa jawab, menyala (bisa jawab atau mustahil) -> mati.
    // Bisa jawab: mati atau mustahil -> bisa jawab, bisa jawab -> mati.
    if (b.id === 'sw') { var me = game.players[game.you], wasAns = me.on && me.claim !== 'impossible'; S[wasAns ? 'off' : 'on'](); net.toggle(wasAns ? 'off' : 'answer'); return; }
    // Mustahil: mati atau bisa jawab -> mustahil, mustahil -> mati.
    if (b.id === 'impBtn') { var mi = game.players[game.you], wasImp = mi.claim === 'impossible'; S[wasImp ? 'off' : 'on'](); net.toggle(wasImp ? 'off' : 'impossible'); return; }
    if (b.id === 'next') { S.click(); net.next(); return; }
    if (b.hasAttribute('data-pick')) { S.click(); net.pick(+b.getAttribute('data-pick')); return; }
    if (!calcActive()) return;
    if (b.hasAttribute('data-ct')) { cbTap(+b.getAttribute('data-ct'), b.hasAttribute('data-av') ? +b.getAttribute('data-av') : 0); return; }
    if (b.hasAttribute('data-cop')) { cbOpTap(b.getAttribute('data-cop')); return; }
    if (b.hasAttribute('data-card')) { pushCard(+b.getAttribute('data-card'), +b.getAttribute('data-v')); return; }
    if (b.hasAttribute('data-op')) {
      var o = b.getAttribute('data-op');
      ui.calc.push(o === '(' || o === ')' ? { t: o } : { t: 'op', v: o });
      ui.err = null; S.click(); renderAll(); return;
    }
    if (b.id === 'undo') { if (ui.calcMode === 'combine') cbUndo(); else { ui.calc.pop(); ui.err = null; renderAll(); } return; }
    if (b.id === 'clr') { if (ui.calcMode === 'combine') cbClear(); else { ui.calc = []; ui.err = null; renderAll(); } return; }
    if (b.id === 'declImp') {
      S.click();
      net.impossible(function (r) { if (r && !r.ok) { ui.err = r.error === 'phase' ? null : 'server'; renderAll(); } });
      return;
    }
    if (b.id === 'sub') { sendCalc(); }
  });

  // Keyboard: angka/operator saat pembuktian, spasi = saklar
  document.addEventListener('keydown', function (e) {
    if (ui.sheet) {
      if (e.key === 'Enter' && e.target.id === 'secInput') { e.preventDefault(); sendSeconds(parseInt(e.target.value, 10)); return; }
      if (e.key === 'Enter' && e.target.id === 'roomNameInput') { e.preventDefault(); e.target.blur(); return; } // blur memicu change
      if (e.key === 'Enter' && e.target.hasAttribute && e.target.hasAttribute('data-num')) { e.preventDefault(); e.target.blur(); return; } // blur memicu change
      if (e.key === 'Escape') { e.preventDefault(); closeSheet(); }
      else if (e.key === 'Enter' && e.target.id === 'profName') { e.preventDefault(); saveProfile(); }
      else if (ui.sheet === 'tutorial' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); tutGo(ui.tutStep + (e.key === 'ArrowRight' ? 1 : -1)); }
      return;
    }
    // Panah kiri/kanan/atas/bawah memindah pilihan tingkat (pola radiogroup).
    if (e.target.hasAttribute && e.target.hasAttribute('data-level') && /^Arrow/.test(e.key)) {
      e.preventDefault();
      var li = LEVEL_KEYS.indexOf(level) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1);
      setLevel(LEVEL_KEYS[(li + LEVEL_KEYS.length) % LEVEL_KEYS.length]);
      return;
    }
    if (!$('optsOverlay').classList.contains('hidden')) { if (e.key === 'Escape') { e.preventDefault(); closeOpts(); } return; }
    if (e.key === 'Escape' && ui.emoteOpen) { ui.emoteOpen = false; renderMe(); return; }
    // Kartu pemain yang bisa dituding bisa dipilih lewat keyboard
    if ((e.key === 'Enter' || e.key === ' ') && e.target.hasAttribute && e.target.hasAttribute('data-pick')) { e.preventDefault(); e.target.click(); return; }
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (calcActive() && ui.calcMode === 'combine') {
      // Gabung: 1 sampai 4 memilih ubin dari kiri, tanda memilih operasi, Backspace = Hapus, Esc = batal pilih.
      var ck = e.key, cmap = { '+': '+', '-': '-', '*': '*', 'x': '*', '/': '/' };
      if (/^[1-4]$/.test(ck)) { e.preventDefault(); cbTap(+ck - 1, 0); }
      else if (cmap[ck]) { e.preventDefault(); cbOpTap(cmap[ck]); }
      else if (ck === 'Backspace') { e.preventDefault(); cbUndo(); }
      else if (ck === 'Escape') { e.preventDefault(); ui.cbSel = null; ui.cbOp = null; renderAll(); }
      else if (ck === 'Enter') { e.preventDefault(); var cs = $('sub'); if (cs && !cs.disabled) cs.click(); }
    } else if (calcActive()) {
      var k = e.key;
      var map = { '+': '+', '-': '-', '*': '*', 'x': '*', '/': '/', '(': '(', ')': ')' };
      if (map[k]) { e.preventDefault(); var o = map[k]; ui.calc.push(o === '(' || o === ')' ? { t: o } : { t: 'op', v: o }); ui.err = null; renderAll(); }
      else if (k === 'Backspace') { e.preventDefault(); ui.calc.pop(); renderAll(); }
      else if (k === 'Enter') { e.preventDefault(); var s = $('sub'); if (s && !s.disabled) s.click(); }
    } else if (e.key === ' ' && (game.phase === 'observe' || game.phase === 'lock') && document.activeElement === document.body) {
      e.preventDefault(); $('sw') && $('sw').click();
    } else if ((e.key === 'm' || e.key === 'M') && game.phase === 'observe' && document.activeElement === document.body) {
      e.preventDefault(); $('impBtn') && $('impBtn').click();
    }
  });

  // ---------- mulai ----------
  document.querySelectorAll('.logo').forEach(function (el) { el.innerHTML = LOGO; });
  // Dibuka lewat link undangan /r/KODE: isi kolom kode dan tunggu pemain mengisi nama.
  var inv = served ? location.pathname.match(/^\/r\/([A-Za-z0-9]{5})\/?$/) : null;
  if (inv) {
    $('code').value = inv[1].toUpperCase();
    ui.menuMsg = 'inviteMsg'; ui.menuVars = { c: inv[1].toUpperCase() };
    ui.onlineOpen = true; ui.onlineView = 'code'; // undangan langsung membuka layar Pakai kode, kodenya sudah terisi
  }
  buildBgSyms();
  ['input', 'focus', 'blur'].forEach(function (ev) { $('code').addEventListener(ev, renderCodeCells); });
  $('code').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('joinCode').click(); } });
  applyStatic();
  renderAll();
  setInterval(sceneTick, 3800);
  pollRooms();
  setInterval(pollRooms, 4000);
  if (inv) $('joinCode').focus();
  if (served) tryResume(inv ? inv[1].toUpperCase() : '');
  // Waktu terakhir kursi dipakai, untuk tombol "Lanjut ke room" di tab lain.
  function touchSeat() { if (net.mode === 'online' && net.joined && net.token) saveSession(net, true); }
  setInterval(touchSeat, 5000);
  window.addEventListener('pagehide', touchSeat);
  document.addEventListener('visibilitychange', function () { if (document.hidden) touchSeat(); });
  setInterval(function () {
    syncPause();
    net.tick();
    var ph = game.phase;
    if (ph !== 'idle' && ph !== 'lobby' && ph !== 'end') renderTimer();
  }, 100);

  // untuk uji di konsol: mesin solo, dan sesi yang sedang dipakai
  window.__g24 = soloNet.game;
  window.__blitz = blitzNet.game;
  window.__session = function () { return net; };
})(globalThis.G24 = globalThis.G24 || {});
