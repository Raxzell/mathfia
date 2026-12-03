/* Layar: menggambar state game dan menerima klik. Sumber game: solo (lokal) atau online (server). */
(function (G) {
  'use strict';
  var I = G.I18n, T = I.t, S = G.Sound, Cards = G.Cards, Parser = G.Parser;
  var soloNet = G.Session.solo();
  var net = soloNet;      // sesi yang sedang dipakai
  var game = net.view;    // data layar dari sesi itu
  var $ = function (id) { return document.getElementById(id); };
  var ui = { calc: [], err: null, lastRound: -1, lastSec: null, bubbleT: {}, log: '', prevPen: [0, 0, 0, 0], seatKey: '', menuMsg: '', emoteUntil: 0, reconnecting: false };
  var store = (function () { try { return localStorage; } catch (e) { return null; } })();
  // Sesi online disimpan per tab (sessionStorage): tahan muat ulang, tidak bentrok antar tab.
  var ss = (function () { try { return sessionStorage; } catch (e) { return null; } })();
  var SESSION_KEY = 'g24_session', SESSION_MAX_AGE = 10 * 60 * 1000, EMOTE_COOLDOWN = 3000;
  function saveSession(o) { try { if (ss && o && o.token) ss.setItem(SESSION_KEY, JSON.stringify(o.session())); } catch (e) { /* abaikan */ } }
  function clearSession() { try { if (ss) ss.removeItem(SESSION_KEY); } catch (e) { /* abaikan */ } }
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
    '<rect x="2.5" y="5.5" width="23" height="17" rx="5"/><text x="14" y="18.5" text-anchor="middle" font-family="Bebas Neue, Impact, sans-serif" font-size="12" fill="currentColor" stroke="none">GG</text>'
  ];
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

  // ---------- wajah noir (topi fedora) ----------
  var HAT = ['#2b2b31', '#3d1517', '#1c2a34', '#0e0e11'];
  var BAND = ['#c9a14a', '#e3342f', '#7fa6bd', '#f2b84b'];
  var SKIN = ['#d9cdb5', '#e2c9b0', '#c8b79c', '#d6c6a8'];
  function avatar(i) {
    i = i % 4;
    return '<svg viewBox="0 0 64 64" aria-hidden="true">' +
      '<path d="M12 64c2-12 9-17 20-17s18 5 20 17z" fill="#24242a"/>' +
      '<path d="M26 47l6 7 6-7z" fill="' + BAND[i] + '" opacity=".8"/>' +
      '<circle cx="32" cy="35" r="13" fill="' + SKIN[i] + '"/>' +
      '<rect x="22" y="31" width="20" height="3" rx="1.5" fill="#000" opacity=".18"/>' +
      '<ellipse class="eye" cx="27" cy="36" rx="2" ry="2.3" fill="#111"/>' +
      '<ellipse class="eye" cx="37" cy="36" rx="2" ry="2.3" fill="#111"/>' +
      '<path d="M28 42.5q4 1.6 8 0" stroke="#111" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
      '<rect x="7" y="25" width="50" height="4.5" rx="2.2" fill="' + HAT[i] + '"/>' +
      '<path d="M18 26c0-10 5-15 14-15s14 5 14 15z" fill="' + HAT[i] + '"/>' +
      '<path d="M28 13q4 3 8 0" stroke="#000" stroke-width="1.5" fill="none" opacity=".35"/>' +
      '<rect x="18" y="21" width="28" height="3.6" fill="' + BAND[i] + '"/>' +
      '</svg>';
  }

  // ---------- teks tetap ----------
  function applyStatic() {
    document.documentElement.lang = I.lang;
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = T(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-ph]').forEach(function (el) { el.setAttribute('placeholder', T(el.getAttribute('data-i18n-ph'))); });
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === I.lang)); });
    $('sound').textContent = T(S.muted ? 'soundOff' : 'soundOn');
    document.querySelectorAll('.howtoHtml').forEach(function (el) { el.innerHTML = T('howtoHtml'); });
    renderLineup();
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
        '<button class="btn danger accuse hidden" id="acc' + i + '" data-pick="' + i + '"></button>' +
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
      if ((ph === 'pick' || ph === 'prove') && game.accuser === i) cls += ' accuser';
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
      var btn = $('acc' + i);
      var showBtn = isCand && game.accuser === game.you;
      btn.classList.toggle('hidden', !showBtn);
      if (showBtn) btn.textContent = T('accuseBtn', { n: p.name });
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
    var val = c.rank === 'A' ? '1 / 11' : (c.rank === 'J' || c.rank === 'Q' || c.rank === 'K') ? '= 10' : '';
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

  function renderCards() {
    if (game.round !== ui.lastRound) {
      ui.lastRound = game.round;
      $('cards').innerHTML = game.cards.map(function (c, i) {
        return '<div class="card" id="card' + i + '" data-tap="' + i + '" style="--i:' + i + '" aria-label="' + c.rank + ' ' + c.suit + '">' +
          '<div class="inner"><div class="face back"></div>' + cardFace(c) + '</div></div>';
      }).join('');
      S.deal();
    }
    var u = usedCards(), proving = humanProving();
    game.cards.forEach(function (c, i) {
      var el = $('card' + i);
      if (!el) return;
      el.classList.toggle('used', proving && !!u[i]);
      el.classList.toggle('tap', proving && !u[i] && c.rank !== 'A');
    });
    $('deckInfo').textContent = T('deckLeft', { k: game.deckLeft });
  }

  // ---------- panel kamu ----------
  function tokLabel(t) {
    if (t.t === 'num') return String(t.v);
    if (t.t === 'op') return { '+': '+', '-': '−', '*': '×', '/': '÷' }[t.v];
    return t.t;
  }

  function renderCalc() {
    var u = usedCards(), full = Object.keys(u).length === 4;
    var pv = Parser.evaluate(ui.calc), h = '';
    var res = '';
    if (ui.calc.length && pv.ok) {
      var is24 = G.Frac.isInt(pv.value, 24);
      res = '<span class="res' + (full ? (is24 ? ' ok' : ' no') : '') + '">= ' + G.Frac.toString(pv.value) + '</span>';
    }
    h += '<div class="expr" aria-live="polite">' +
      (ui.calc.length ? '<span>' + ui.calc.map(tokLabel).join(' ') + '</span>' : '<span class="ph">' + T('placeholder') + '</span>') +
      res + '</div><div class="keys">';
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
    h += '</div><div class="act">' +
      '<button class="btn" id="undo">' + T('undo') + '</button>' +
      '<button class="btn" id="clr">' + T('clear') + '</button>' +
      '<button class="btn pri" id="sub"' + (full && pv.ok ? '' : ' disabled') + '>' + T('submit') + '</button></div>' +
      '<div class="err">' + (ui.err ? esc(T('err_' + ui.err)) : '') + '</div>';
    return h;
  }

  function renderMe() {
    var me = game.players[game.you], ph = game.phase, h = '';
    var canToggle = ph === 'observe';
    h += '<div class="me-row"><div class="me-id"><div class="ava">' + avatar(game.you) + '</div><div>' +
      '<div class="name">' + T('you') + '</div>' +
      '<div class="pen" id="penwMe"><b>' + me.penalty + '</b><em>' + T('penalty') + '</em></div></div></div>' +
      '<button class="sw' + (me.on ? ' is-on' : '') + '" role="switch" aria-checked="' + me.on + '" id="sw"' + (canToggle ? '' : ' disabled') + '>' +
      '<span class="track"><span class="knob"></span></span>' +
      '<span class="sw-txt"><b>' + T(me.on ? 'meOn' : 'meOff') + '</b><small>' + T(canToggle ? 'meHint' : 'meLocked') + '</small></span></button></div>';
    if (ph === 'pick' && game.accuser === game.you) {
      h += '<div class="sub"><b>' + T('pickTitle') + '</b><p>' + T('pickHint') + '</p><div class="pick">' +
        game.candidates.map(function (id) { return '<button class="btn danger" data-pick="' + id + '">' + T('accuseBtn', { n: esc(nm(id)) }) + '</button>'; }).join('') +
        '</div></div>';
    }
    if (humanProving()) h += '<div class="sub">' + renderCalc() + '</div>';
    if (net.mode === 'online') {
      var cool = Date.now() < ui.emoteUntil;
      h += '<div class="emotes" role="group" aria-label="' + T('emotes') + '">';
      for (var k = 0; k < EMOTE_SVG.length; k++) {
        h += '<button class="emote" data-emote="' + k + '" aria-label="' + T('emote' + k) + '" title="' + T('emote' + k) + '"' + (cool ? ' disabled' : '') + '>' + emoteSvg(k) + '</button>';
      }
      h += '</div>';
    }
    var el = $('me');
    el.innerHTML = h;
    el.className = 'panel' + (me.on ? ' on' : '') + (humanProving() ? ' hot' : '');
    bumpPen($('penwMe'), game.you);
  }

  // ---------- pengumuman ----------
  function renderBanner() {
    var b = $('banner'), ph = game.phase, h = '', info = false;
    if (ph === 'pick') {
      if (game.accuser === game.you) h = '<b>' + T('pickTitle') + '</b>';
      else { h = '<b>' + T('botPicking', { n: esc(nm(game.accuser)) }) + '</b>'; info = true; }
    } else if (ph === 'prove') {
      if (game.accused === game.you) h = '<b>' + T('accusedYou', { a: esc(nm(game.accuser)) }) + '</b><span>' + T('accusedYouHint') + '</span>';
      else h = '<b>' + T('botAccused', { a: esc(nm(game.accuser)), t: esc(nm(game.accused)) }) + '</b><span>' + T('botProving', { t: esc(nm(game.accused)) }) + '</span>';
    }
    b.className = 'banner' + (info ? ' info' : '') + (h ? '' : ' hidden');
    b.innerHTML = h;
  }

  // ---------- hasil ronde ----------
  function renderResult() {
    var box = $('result'), r = game.result;
    if (game.phase !== 'result' || !r) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    var stamp, scls = '', text, big = '';
    if (r.kind === 'proof') {
      var a = esc(nm(r.accuser)), t = esc(nm(r.accused));
      if (r.success) { stamp = 'st_proven'; scls = ' proven'; text = T('resProven', { t: t, a: a }); big = esc(r.expr) + ' = 24'; }
      else if (r.reason === 'wrong') { stamp = 'st_wrong'; text = T('resWrong', { t: t, v: esc(r.value) }); big = esc(r.expr) + ' = ' + esc(r.value); }
      else if (r.reason === 'timeout') { stamp = 'st_timeout'; text = T('resTimeout', { t: t }); }
      else { stamp = 'st_bluff'; text = T('resBluff', { t: t }); }
    } else if (r.kind === 'pass') { stamp = 'st_pass'; scls = ' neutral'; text = T('resPass'); }
    else { stamp = 'st_split'; text = T('resSplit'); }

    var gains = r.gains.map(function (g) { return '<span>' + esc(nm(g.pid)) + ' +' + g.k + '</span>'; });
    if (r.kind === 'split' && r.discarded) gains.push('<span>' + T('discarded', { k: r.discarded }) + '</span>');
    var sol = '';
    if (!(r.kind === 'proof' && r.success)) {
      sol = '<div class="sol">' + (r.solution ? esc(T('solution', { e: Parser.pretty(r.solution.expr) })) : T('impossible')) + '</div>';
    }
    var last = game.round >= game.totalRounds;
    // Online: ronde lanjut sendiri dari server, jadi tidak ada tombol.
    var nextBtn = net.mode === 'solo' ? '<button class="btn" id="next">' + T(last ? 'finish' : 'next') + '</button>' : '';
    box.innerHTML = '<div class="file"><div class="stamp' + scls + '">' + T(stamp) + '</div>' +
      (big ? '<div class="expr-big">' + big + '</div>' : '') +
      '<p>' + text + '</p>' + (gains.length ? '<div class="gains">' + gains.join('') + '</div>' : '') + sol +
      '<div class="row">' + nextBtn + '<small id="autoNext"></small></div></div>';
    box.classList.remove('hidden');
  }

  // ---------- akhir ----------
  function renderEnd() {
    var h = '<tr><th>' + T('player') + '</th><th>' + T('status') + '</th><th style="text-align:right">' + T('pens') + '</th></tr>';
    game.standings.forEach(function (s, i) {
      var p = game.players[s.id];
      h += '<tr class="' + s.tag + '" style="animation-delay:' + (i * 0.12) + 's"><td><span class="who">' + esc(nm(s.id)) + '</span>' +
        (p && p.persona ? '<small>' + T('persona_' + p.persona) + '</small>' : '') + '</td>' +
        '<td>' + (s.tag ? T(s.tag) : '') + '</td><td class="n">' + s.penalty + '</td></tr>';
    });
    $('board').innerHTML = h;
  }

  // ---------- lobby online ----------
  function inviteUrl() { return location.origin + '/r/' + game.code; }

  function renderLobby() {
    var names = game.lobbyNames || [];
    $('lobbyInfo').textContent = T('lobbyWait', { k: names.length, n: game.need });
    $('lobbyCode').textContent = game.code;
    $('lobbyKind').textContent = T(game.listed ? 'kindPublic' : 'kindPrivate');
    $('lobbyMsg').textContent = ui.lobbyMsg ? T(ui.lobbyMsg) : '';
    var pl = game.lobbyPlayers || [], h = '', i;
    for (i = 0; i < pl.length; i++) {
      h += '<div class="suspect' + (i === game.you ? ' you' : '') + (pl[i].connected ? '' : ' offline') + '"><div class="ava">' + avatar(i) + '</div>' +
        '<div class="name">' + esc(pl[i].name) + '</div>' +
        '<small class="tag-line">' + (i === game.host ? T('hostTag') : pl[i].connected ? '&nbsp;' : T('offline')) + '</small></div>';
    }
    for (i = pl.length; i < game.need; i++) h += '<div class="suspect empty"><div class="ava slot"></div><div class="name">—</div><small class="tag-line">&nbsp;</small></div>';
    for (i = 0; i < game.bots; i++) h += '<div class="suspect bot"><div class="ava">' + avatar(pl.length + i) + '</div><div class="name">' + BOT_NAMES[i] + '</div><small class="tag-line">BOT</small></div>';
    $('lobbyNames').innerHTML = h;
    renderSettings();
    var isHost = game.host === game.you;
    $('startRoom').classList.toggle('hidden', !isHost);
    $('startRoom').disabled = !game.canStart;
  }

  var BOT_NAMES = ['Bot A', 'Bot B', 'Bot C'];

  /** Pengaturan room: tuan rumah bisa mengubah, pemain lain hanya melihat. */
  function renderSettings() {
    var st = game.settings, el = $('lobbySettings');
    if (!st) { el.innerHTML = ''; return; }
    var isHost = game.host === game.you, h = '';
    function group(key, label, opts, cur) {
      var s = '<div class="opt-group"><span class="opt-l">' + label + '</span><div class="opt-row">';
      opts.forEach(function (o) {
        s += '<button class="opt" data-set="' + key + '" data-val="' + o[0] + '" aria-pressed="' + (String(cur) === String(o[0])) + '"' + (isHost ? '' : ' disabled') + '>' + o[1] + '</button>';
      });
      return s + '</div></div>';
    }
    var maxBots = Math.min(3, 3); // 0..3, dibatasi server: bot paling banyak kursi - 1
    var botOpts = []; for (var b = 0; b <= maxBots; b++) botOpts.push([b, String(b)]);
    h += group('speed', T('setSpeed'), [['relax', T('speed_relax') + ' 120'], ['normal', T('speed_normal') + ' 90'], ['fast', T('speed_fast') + ' 45']], st.speed);
    h += group('decks', T('setDecks'), [[1, '1 · 13'], [2, '2 · 26'], [3, '3 · 39']], st.decks);
    h += group('seats', T('setSeats'), [[2, '2'], [3, '3'], [4, '4']], st.seats);
    h += group('bots', T('setBots'), botOpts, st.bots);
    h += group('leaveMode', T('setLeave'), st.bots > 0 ? [['bot', T('leave_bot')], ['continue', T('leave_continue')]] : [['continue', T('leave_continue')]], st.leaveMode);
    h += group('listed', T('setVisible'), [['true', T('kindPublic')], ['false', T('kindPrivate')]], st.listed);
    if (!isHost) h += '<div class="opt-note">' + T('hostOnly') + '</div>';
    el.innerHTML = h;
  }

  function sendSetting(key, raw) {
    if (game.host !== game.you || !net.settings) return;
    var st = game.settings, patch = {}, v;
    if (key === 'speed' || key === 'leaveMode') v = raw;
    else if (key === 'listed') v = raw === 'true';
    else v = parseInt(raw, 10);
    patch[key] = v;
    if (key === 'seats' && st.bots > v - 1) patch.bots = v - 1;
    if (key === 'bots' && v > st.seats - 1) patch.seats = v + 1;
    net.settings(patch, function (r) { if (!r.ok) flash($('lobbyMsg'), T('set_' + r.error) !== 'set_' + r.error ? 'set_' + r.error : 'set_bad'); });
  }

  // ---------- jam ----------
  function renderTimer() {
    var ph = game.phase, rem = game.remaining(), total = game.phaseTotal || 1;
    var sec = Math.ceil(rem / 1000);
    var accP = game.players[game.accuser];
    var botPicking = ph === 'pick' && !(accP && accP.human);
    var timed = ph === 'observe' || ph === 'prove' || (ph === 'pick' && !botPicking);
    $('bar').firstElementChild.style.width = (timed ? (rem / total) * 100 : 0) + '%';
    var warn = (ph === 'observe' || ph === 'prove') && sec <= 10;
    $('bar').className = 'bar' + (warn ? ' warn' : '');
    $('clock').className = 'clock' + (warn ? ' warn' : '');
    $('sec').textContent = timed ? sec : '—';
    var an = $('autoNext');
    if (an) an.textContent = T('auto', { s: sec });
    if (warn && sec <= 5 && sec > 0 && sec !== ui.lastSec) S.tick();
    ui.lastSec = sec;
  }

  function renderMeta() {
    $('rn').textContent = game.round;
    $('rnTotal').textContent = '/' + game.totalRounds;
    var pl = $('phaseLabel');
    pl.textContent = T('phase_' + game.phase);
    pl.className = 'phase' + (game.phase === 'pick' || game.phase === 'prove' ? ' hot' : '');
    $('log').textContent = ui.log;
  }

  // ---------- menu ----------
  var LINEUP = [['Bot A', 'honest'], ['Bot B', 'bluffer'], ['Bot C', 'medium']];

  // ---------- pilihan waktu mengamati (solo) ----------
  var SPEEDS = { relax: 120000, normal: 90000, fast: 45000 };
  var speed = (store && store.getItem('g24_speed')) || 'normal';
  if (!SPEEDS[speed]) speed = 'normal';
  function renderSpeed() {
    var el = $('speed');
    if (!el) return;
    el.innerHTML = '<span class="speed-l">' + T('speedLabel') + '</span>' + Object.keys(SPEEDS).map(function (k) {
      return '<button data-speed="' + k + '" aria-pressed="' + (k === speed) + '">' + T('speed_' + k) +
        '<small>' + (SPEEDS[k] / 1000) + ' ' + T('sec') + '</small></button>';
    }).join('');
    $('factObs').textContent = SPEEDS[speed] / 1000;
  }

  // ---------- logo: topi fedora di atas cap 24 ----------
  var LOGO = '<svg viewBox="0 0 120 132" role="img" aria-label="Mathfia 24">' +
    '<circle cx="60" cy="80" r="44" fill="none" stroke="#e3342f" stroke-width="5"/>' +
    '<circle cx="60" cy="80" r="36.5" fill="none" stroke="#e3342f" stroke-width="1.6"/>' +
    '<text x="60" y="98" text-anchor="middle" font-family="Bebas Neue, Impact, sans-serif" font-size="50" fill="#e3342f">24</text>' +
    '<g transform="rotate(-9 60 40)">' +
    '<ellipse cx="60" cy="42" rx="46" ry="8" fill="#141418" stroke="#f2b84b" stroke-opacity=".6" stroke-width="1.2"/>' +
    '<path d="M34 41C33 22 40 10 50 9C55 8.5 57 13 60 13C63 13 65 8.5 70 9C80 10 87 22 86 41Z" fill="#1d1d23" stroke="#f2b84b" stroke-opacity=".6" stroke-width="1.2"/>' +
    '<path d="M34.6 31H85.4L85.9 38H34.1Z" fill="#f2b84b"/>' +
    '<path d="M44 15C47 12 51 12 54 15" stroke="#fff" stroke-opacity=".25" stroke-width="2" fill="none" stroke-linecap="round"/>' +
    '</g></svg>';
  function renderLineup() {
    var el = $('lineup');
    if (!el) return;
    el.innerHTML = LINEUP.map(function (b, i) {
      return '<div class="suspect" style="--i:' + i + '"><div class="ava">' + avatar(i) + '</div>' +
        '<div class="name">' + b[0] + '</div><small>???</small></div>';
    }).join('') +
      '<div class="suspect you" style="--i:3"><div class="ava">' + avatar(3) + '</div>' +
      '<div class="name">' + T('you') + '</div><small>&nbsp;</small></div>';
  }
  function renderMenuMsg() {
    var el = $('onlineMsg');
    if (!el) return;
    el.textContent = ui.menuMsg ? T(ui.menuMsg, ui.menuVars) : '';
    el.classList.toggle('ok', ui.menuMsg === 'inviteMsg' || ui.menuMsg === 'onlineConnecting');
  }

  // ---------- daftar room terbuka (hanya saat dibuka lewat server) ----------
  var served = /^https?:$/.test(location.protocol);
  var roomList = null; // null = belum dimuat
  function renderRooms() {
    var el = $('rooms');
    if (!el) return;
    if (!served) { el.innerHTML = ''; return; }
    var h = '<div class="rooms-title">' + T('roomsTitle') + '</div>';
    if (!roomList || !roomList.length) h += '<div class="rooms-empty">' + T('roomsEmpty') + '</div>';
    else roomList.forEach(function (r) {
      h += '<div class="room-row"><span class="room-code">' + esc(r.code) + '</span>' +
        '<span class="room-host">' + esc(T('roomsHost', { n: r.host })) + '</span>' +
        '<span class="room-count">' + (+r.count) + '/' + (+r.need) + '</span>' +
        '<button class="btn" data-room="' + esc(r.code) + '">' + T('joinRoom') + '</button></div>';
    });
    el.innerHTML = h;
  }
  function pollRooms() {
    if (!served || game.phase !== 'idle' || document.hidden) return;
    fetch('/api/rooms', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (j && Array.isArray(j.rooms)) { roomList = j.rooms.slice(0, 20); renderRooms(); }
    }).catch(function () {});
  }

  function showScreen(name) {
    ['menu', 'lobby', 'game', 'final'].forEach(function (s) { $(s).classList.toggle('hidden', s !== name); });
    $('toMenu').classList.toggle('hidden', name === 'menu');
    $('restart').classList.toggle('hidden', name === 'menu' || name === 'lobby' || net.mode !== 'solo');
  }

  function renderAll() {
    var ph = game.phase;
    renderNet();
    if (ph === 'idle') { showScreen('menu'); renderMenuMsg(); return; }
    if (ph === 'lobby') { showScreen('lobby'); renderLobby(); return; }
    if (ph === 'end') { showScreen('final'); renderEnd(); }
    else {
      showScreen('game');
      renderMeta(); renderSeats(); renderCards(); renderMe(); renderBanner(); renderResult(); renderTimer();
      renderPop();
    }
    ui.prevPen = game.players.map(function (p) { return p.penalty; });
  }

  // ---------- kejadian dari sesi ----------
  function onNet(type, d) {
    if (type === 'newgame') { ui.lastRound = -1; ui.prevPen = [0, 0, 0, 0]; ui.seatKey = ''; ui.menuMsg = ''; }
    if (type === 'round') { ui.calc = []; ui.err = null; ui.log = T('log_start', { r: game.round }); }
    if (type === 'toggle') {
      ui.log = T(d.on ? 'log_on' : 'log_off', { n: nm(d.pid) });
      if (d.pid !== game.you) { bubble(d.pid, I.pick(d.on ? 'quip_on' : 'quip_off')); S[d.on ? 'on' : 'off'](); }
    }
    if (type === 'pick') { S.alarm(); if (game.accuser !== game.you) bubble(game.accuser, I.pick('quip_think')); }
    if (type === 'prove') {
      ui.calc = []; ui.err = null;
      ui.log = T('botAccused', { a: nm(game.accuser), t: nm(game.accused) });
      bubble(game.accuser, I.pick('quip_accuse'));
      setTimeout(function () { bubble(game.accused, I.pick('quip_accused')); }, 500);
      S.alarm();
    }
    if (type === 'result') {
      var r = game.result;
      S.stamp();
      if (r && r.kind === 'proof') {
        bubble(r.accused, I.pick(r.success ? 'quip_ok' : 'quip_fail'));
        var humanLost = r.gains.some(function (g) { return g.pid === game.you; });
        if (!humanLost && (r.accuser === game.you || r.accused === game.you)) setTimeout(S.good, 350);
      }
    }
    if (type === 'end') {
      clearSession(); // kursi dikosongkan server, token lama tidak berlaku lagi
      var st = game.standings.filter(function (s) { return s.id === game.you; })[0];
      setTimeout(st && st.tag === 'loser' ? S.lose : S.win, 300);
    }
    if (type === 'connection') {
      if (d.pid !== game.you) ui.log = T(d.connected ? 'log_back' : 'log_offline', { n: nm(d.pid) });
    }
    if (type === 'replaced') ui.log = T('log_replaced', { n: nm(d.pid) });
    if (type === 'out') ui.log = T('log_out', { n: nm(d.pid) });
    if (type === 'emote') showEmote(d.pid, d.id);
    if (type === 'reconnecting') { ui.reconnecting = true; renderNet(); }
    if (type === 'reconnected') { ui.reconnecting = false; renderNet(); }
    if (type === 'disconnected') {
      ui.reconnecting = false; clearSession(); setRoomUrl('');
      ui.menuMsg = d && d.key ? d.key : 'lostServer'; ui.menuVars = null;
    }
    if (type === 'change') renderAll();
  }

  // ---------- banner sambung ulang ----------
  function renderNet() {
    var el = $('netBanner');
    if (!el) return;
    el.classList.toggle('hidden', !ui.reconnecting);
    el.textContent = ui.reconnecting ? T('reconnecting') : '';
  }

  // ---------- emote ----------
  /** Elemen #myPop ada di luar panel yang digambar ulang, jadi emote sendiri tidak hilang. Hanya tampil saat online. */
  function renderPop() { var el = $('myPop'); if (el && net.mode !== 'online') { el.classList.remove('show', 'emo-pop'); el.innerHTML = ''; } }

  function sendEmote(id) {
    if (net.mode !== 'online' || Date.now() < ui.emoteUntil) return;
    S.click();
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

  // ---------- mulai solo / online ----------
  function startSolo() {
    useSession(soloNet);
    ui.menuMsg = '';
    soloNet.start(SPEEDS[speed]);
    window.scrollTo(0, 0);
  }

  var ONLINE_BTNS = ['create', 'joinCode'];
  function lockOnline(on) {
    ONLINE_BTNS.forEach(function (id) { $(id).disabled = on; });
    document.querySelectorAll('[data-room]').forEach(function (b) { b.disabled = on; });
  }

  function setRoomUrl(code) {
    try { if (served) history.replaceState(null, '', code ? '/r/' + code : '/'); } catch (e) { /* abaikan */ }
  }

  /** mode: 'create' atau 'join'. code dipakai untuk join. */
  function startOnline(mode, code) {
    var nick = ($('nick').value || '').trim();
    if (store) store.setItem('g24_nick', nick);
    if (!nick) { ui.menuMsg = 'needNick'; ui.menuVars = null; renderMenuMsg(); $('nick').focus(); return; }
    var o = G.Session.online();
    o.on(onNet);
    ui.menuMsg = 'onlineConnecting'; ui.menuVars = null; ui.lobbyMsg = '';
    renderMenuMsg();
    lockOnline(true);
    o.connect(nick, { mode: mode, code: code, listed: $('listed').checked }, function (err) {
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
  function tryResume(invCode) {
    var s = readSession();
    if (!s) { clearSession(); return; }
    var o = G.Session.online();
    o.on(onNet);
    ui.menuMsg = 'onlineResuming'; ui.menuVars = null;
    renderMenuMsg();
    lockOnline(true);
    o.resume(s, function (err) {
      lockOnline(false);
      if (err) {
        clearSession();
        ui.menuMsg = invCode ? 'inviteMsg' : ''; ui.menuVars = invCode ? { c: invCode } : null;
        renderMenuMsg();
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

  // ---------- klik ----------
  function pushCard(i, v) {
    if (usedCards()[i]) return;
    ui.calc.push({ t: 'num', v: v, card: i });
    ui.err = null; S.click(); renderAll();
  }

  document.addEventListener('click', function (e) {
    var tap = e.target.closest('[data-tap]');
    if (tap && humanProving()) {
      var ci = +tap.getAttribute('data-tap'), c = game.cards[ci];
      if (c.rank !== 'A') pushCard(ci, Cards.values(c)[0]);
      return;
    }
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.hasAttribute('data-lang')) { I.setLang(b.getAttribute('data-lang')); applyStatic(); renderAll(); return; }
    if (b.id === 'sound') { S.toggle(); applyStatic(); return; }
    if (b.hasAttribute('data-speed')) {
      speed = b.getAttribute('data-speed');
      if (store) store.setItem('g24_speed', speed);
      S.click(); renderSpeed(); return;
    }
    if (b.id === 'start') { S.click(); startSolo(); return; }
    if (b.hasAttribute('data-set')) { S.click(); sendSetting(b.getAttribute('data-set'), b.getAttribute('data-val')); return; }
    if (b.id === 'startRoom') {
      S.click();
      net.startRoom(function (r) { if (!r.ok) flash($('lobbyMsg'), T('start_' + r.error) !== 'start_' + r.error ? 'start_' + r.error : 'set_bad'); });
      return;
    }
    if (b.hasAttribute('data-emote')) { sendEmote(+b.getAttribute('data-emote')); return; }
    if (b.id === 'create') { S.click(); startOnline('create'); return; }
    if (b.id === 'joinCode') { S.click(); startOnline('join', $('code').value); return; }
    if (b.hasAttribute('data-room')) { S.click(); startOnline('join', b.getAttribute('data-room')); return; }
    if (b.id === 'share') { S.click(); shareRoom(); return; }
    if (b.id === 'copyCode') { S.click(); copyText(game.code, 'copiedCode'); return; }
    if (b.id === 'restart') { S.click(); if (net.mode === 'solo') startSolo(); return; }
    if (b.id === 'again') {
      S.click();
      if (net.mode === 'solo') startSolo();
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
    if (b.id === 'toMenu' || b.id === 'backMenu' || b.id === 'lobbyLeave') {
      S.click(); ui.menuMsg = ''; ui.lobbyMsg = ''; ui.reconnecting = false; clearSession(); net.leave(); setRoomUrl(''); renderNet(); pollRooms(); window.scrollTo(0, 0); return;
    }
    if (b.id === 'sw') { var me = game.players[game.you]; S[me.on ? 'off' : 'on'](); net.toggle(!me.on); return; }
    if (b.id === 'next') { S.click(); net.next(); return; }
    if (b.hasAttribute('data-pick')) { S.click(); net.pick(+b.getAttribute('data-pick')); return; }
    if (!humanProving()) return;
    if (b.hasAttribute('data-card')) { pushCard(+b.getAttribute('data-card'), +b.getAttribute('data-v')); return; }
    if (b.hasAttribute('data-op')) {
      var o = b.getAttribute('data-op');
      ui.calc.push(o === '(' || o === ')' ? { t: o } : { t: 'op', v: o });
      ui.err = null; S.click(); renderAll(); return;
    }
    if (b.id === 'undo') { ui.calc.pop(); ui.err = null; renderAll(); return; }
    if (b.id === 'clr') { ui.calc = []; ui.err = null; renderAll(); return; }
    if (b.id === 'sub') {
      net.submit(ui.calc, function (r) {
        if (!r.ok) { ui.err = r.error; renderAll(); }
      });
    }
  });

  // Keyboard: angka/operator saat pembuktian, spasi = saklar
  document.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (humanProving()) {
      var k = e.key;
      var map = { '+': '+', '-': '-', '*': '*', 'x': '*', '/': '/', '(': '(', ')': ')' };
      if (map[k]) { e.preventDefault(); var o = map[k]; ui.calc.push(o === '(' || o === ')' ? { t: o } : { t: 'op', v: o }); ui.err = null; renderAll(); }
      else if (k === 'Backspace') { e.preventDefault(); ui.calc.pop(); renderAll(); }
      else if (k === 'Enter') { e.preventDefault(); var s = $('sub'); if (s && !s.disabled) s.click(); }
    } else if (e.key === ' ' && game.phase === 'observe' && document.activeElement === document.body) {
      e.preventDefault(); $('sw') && $('sw').click();
    }
  });

  // ---------- mulai ----------
  document.querySelectorAll('.logo').forEach(function (el) { el.innerHTML = LOGO; });
  if (store && store.getItem('g24_nick')) $('nick').value = store.getItem('g24_nick');
  // Dibuka lewat link undangan /r/KODE: isi kolom kode dan tunggu pemain mengisi nama.
  var inv = served ? location.pathname.match(/^\/r\/([A-Za-z0-9]{5})\/?$/) : null;
  if (inv) {
    $('code').value = inv[1].toUpperCase();
    ui.menuMsg = 'inviteMsg'; ui.menuVars = { c: inv[1].toUpperCase() };
  }
  applyStatic();
  renderAll();
  pollRooms();
  setInterval(pollRooms, 4000);
  if (inv) $('nick').focus();
  if (served) tryResume(inv ? inv[1].toUpperCase() : '');
  setInterval(function () {
    net.tick();
    var ph = game.phase;
    if (ph !== 'idle' && ph !== 'lobby' && ph !== 'end') renderTimer();
  }, 100);

  // untuk uji di konsol: mesin solo, dan sesi yang sedang dipakai
  window.__g24 = soloNet.game;
  window.__session = function () { return net; };
})(globalThis.G24 = globalThis.G24 || {});
