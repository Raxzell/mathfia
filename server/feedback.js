/*
 * Masukan pemain (feedback).
 *   POST /api/feedback  body JSON, paling besar 16 KB
 * Isi dari klien tidak dipercaya: hanya field yang dikenal yang disalin, pilihan dicek ke daftar,
 * teks dipotong dan dibersihkan. Hasilnya diteruskan ke webhook Discord (env FEEDBACK_WEBHOOK_URL)
 * atau, kalau env kosong, ditulis satu baris JSON per masukan ke server/data/feedback.jsonl.
 * Alamat webhook tidak pernah dikirim ke klien dan tidak pernah dicatat di log.
 */
'use strict';
var fs = require('fs');
var path = require('path');

var MAX_BODY = 16 * 1024;
var FB_MAX = 3, FB_WINDOW = 10 * 60000;   // 3 masukan per IP per 10 menit
var DEFAULT_FILE = path.join(__dirname, 'data', 'feedback.jsonl');

// Pilihan yang sah per pertanyaan. Kunci sama dengan yang dipakai klien (js/ui.js).
var ONE = {
  conn: ['smooth', 'lag', 'drop'],
  observe: ['fast', 'ok', 'slow'],
  prove: ['fast', 'ok', 'slow'],
  bots: ['hard', 'ok', 'easy'],
  ui: ['easy', 'awkward', 'ace'],
  dev: ['no', 'yes']
};
var MANY = {
  balance: ['impossible', 'rounds_ok', 'rounds_long'],
  wish: ['emotes', 'chat', 'ranked', 'account', 'chars', 'other'],
  sync: ['race', 'reconnect', 'drift', 'none']
};
var TEXT = { bug: 1000, wishOther: 200, security: 1000, notes: 1500 };
var META_STR = { mode: ['solo', 'online'], device: ['mobile', 'desktop'], conn: ['connected', 'reconnecting', 'none'], lang: ['id', 'en'] };
var META_FREE = { phase: 20, room: 8, speed: 10, ua: 300, version: 40, ts: 40 };
var META_NUM = { round: [0, 999], totalRounds: [0, 999], players: [0, 8], bots: [0, 8], vw: [0, 20000], vh: [0, 20000], dpr: [0, 10] };

/** Teks bebas: hapus karakter kendali, rapikan spasi, potong. */
function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n').trim().slice(0, max);
}

/** Bangun ulang masukan dari body. Kembalikan { ok, fb } atau { ok:false, error }. */
function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'bad' };
  var fb = {};
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) return { ok: false, error: 'rating' };
  fb.rating = body.rating;
  Object.keys(ONE).forEach(function (k) { if (ONE[k].indexOf(body[k]) >= 0) fb[k] = body[k]; });
  if (!fb.dev) return { ok: false, error: 'dev' };
  Object.keys(MANY).forEach(function (k) {
    if (!Array.isArray(body[k])) return;
    var seen = {};
    var a = body[k].filter(function (x) { var good = MANY[k].indexOf(x) >= 0 && !seen[x]; seen[x] = true; return good; });
    if (a.length) fb[k] = a;
  });
  Object.keys(TEXT).forEach(function (k) { var t = cleanText(body[k], TEXT[k]); if (t) fb[k] = t; });
  // Pertanyaan teknis hanya disimpan kalau pemain menjawab "developer".
  if (fb.dev !== 'yes') { delete fb.sync; delete fb.security; delete fb.notes; }
  if (!fb.wish || fb.wish.indexOf('other') < 0) delete fb.wishOther;

  var m = body.meta && typeof body.meta === 'object' ? body.meta : {}, meta = {};
  Object.keys(META_STR).forEach(function (k) { if (META_STR[k].indexOf(m[k]) >= 0) meta[k] = m[k]; });
  Object.keys(META_FREE).forEach(function (k) { var t = cleanText(m[k], META_FREE[k]).replace(/\n/g, ' '); if (t) meta[k] = t; });
  Object.keys(META_NUM).forEach(function (k) {
    var v = m[k], r = META_NUM[k];
    if (typeof v === 'number' && isFinite(v) && v >= r[0] && v <= r[1]) meta[k] = Math.round(v * 100) / 100;
  });
  if (meta.room && !/^[A-Z0-9]{5}$/.test(meta.room)) delete meta.room;
  fb.meta = meta;
  return { ok: true, fb: fb };
}

// ---------- Discord ----------
var LABEL = {
  conn: { smooth: 'Mulus', lag: 'Ada delay', drop: 'Putus / nyangkut' },
  observe: { fast: 'Terlalu cepat', ok: 'Pas', slow: 'Terlalu lama' },
  prove: { fast: 'Terlalu cepat', ok: 'Pas', slow: 'Terlalu lama' },
  bots: { hard: 'Terlalu jago', ok: 'Pas', easy: 'Gampang ditebak' },
  ui: { easy: 'Mudah', awkward: 'Kagok kurung / kartu', ace: 'Bingung As 1/11' },
  balance: { impossible: 'Sering kartu mustahil', rounds_ok: 'Ronde & penalti pas', rounds_long: 'Game terlalu panjang' },
  wish: { emotes: 'Emote lebih banyak', chat: 'Chat teks singkat', ranked: 'Ranked / leaderboard', account: 'Akun & riwayat', chars: 'Tokoh / tema baru', other: 'Lainnya' },
  sync: { race: 'Race condition saklar', reconnect: 'Reconnect / keluar room', drift: 'Timer geser', none: 'Tidak ada masalah' }
};
function lab(k, v) { return Array.isArray(v) ? v.map(function (x) { return LABEL[k][x]; }).join(', ') : LABEL[k][v]; }
/** Teks pemain di dalam blok kode: tanda ``` dimatikan supaya tidak bisa keluar dari blok. */
function block(t) { return '```\n' + t.replace(/`/g, 'ˋ') + '\n```'; }

function toDiscord(fb, receivedAt) {
  var f = [];
  function add(name, value, inline) { if (value) f.push({ name: name, value: String(value).slice(0, 1024), inline: !!inline }); }
  ['conn', 'observe', 'prove', 'bots', 'ui'].forEach(function (k) { if (fb[k]) add(k, lab(k, fb[k]), true); });
  if (fb.balance) add('balance', lab('balance', fb.balance));
  if (fb.wish) add('wish', lab('wish', fb.wish) + (fb.wishOther ? ': ' + fb.wishOther.replace(/`/g, 'ˋ') : ''));
  if (fb.bug) add('bug', block(fb.bug.slice(0, 1000)));
  add('developer', fb.dev === 'yes' ? 'Ya' : 'Tidak', true);
  if (fb.sync) add('sync', lab('sync', fb.sync));
  if (fb.security) add('security', block(fb.security.slice(0, 1000)));
  if (fb.notes) add('notes', block(fb.notes.slice(0, 1000)));
  var m = fb.meta, meta = [
    m.mode, m.phase, m.round != null ? 'ronde ' + m.round + '/' + (m.totalRounds || '?') : '',
    m.players != null ? m.players + ' pemain' : '', m.bots ? m.bots + ' bot' : '', m.room ? 'room ' + m.room : '',
    m.speed, m.conn, m.device, m.vw ? m.vw + 'x' + m.vh : '', m.lang, m.version
  ].filter(Boolean).join(' · ');
  add('meta', meta.slice(0, 1024));
  if (m.ua) add('userAgent', m.ua.slice(0, 300));
  var stars = new Array(fb.rating + 1).join('★') + new Array(6 - fb.rating).join('☆');
  return {
    username: 'Mathfia Feedback',
    allowed_mentions: { parse: [] },   // isi pemain tidak bisa memanggil @everyone atau @role
    embeds: [{ title: 'Masukan baru ' + stars, color: fb.dev === 'yes' ? 0x3f6ff0 : 0xffd23f, fields: f, timestamp: receivedAt }]
  };
}

/** Kirim ke webhook. cb(err). Batas waktu 8 detik. */
function postWebhook(url, payload, cb) {
  var ctrl = new AbortController();
  var t = setTimeout(function () { ctrl.abort(); }, 8000);
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctrl.signal })
    .then(function (r) { clearTimeout(t); cb(r.ok ? null : new Error('webhook ' + r.status)); })
    .catch(function (e) { clearTimeout(t); cb(e); });
}

function appendFile(file, record, cb) {
  fs.mkdir(path.dirname(file), { recursive: true }, function (err) {
    if (err) return cb(err);
    fs.appendFile(file, JSON.stringify(record) + '\n', cb);
  });
}

/**
 * Pengurus satu jenis penyimpanan. opts: { webhookUrl, file, clock, limiter }.
 * save(fb, cb) -> cb(err, where) dengan where = 'webhook' | 'file'.
 * Kalau webhook gagal, masukan tetap ditulis ke file supaya tidak hilang.
 */
function Store(opts) {
  this.webhookUrl = opts.webhookUrl || '';
  this.file = opts.file || DEFAULT_FILE;
  this.clock = opts.clock || function () { return Date.now(); };
}
/** 'webhook' kalau diteruskan ke Discord, 'file' kalau ditulis ke berkas. */
Store.prototype.mode = function () { return this.webhookUrl ? 'webhook' : 'file'; };
Store.prototype.save = function (fb, cb) {
  var self = this, at = new Date(this.clock()).toISOString();
  var record = Object.assign({ receivedAt: at }, fb);
  if (!this.webhookUrl) return appendFile(this.file, record, function (e) { cb(e, 'file'); });
  postWebhook(this.webhookUrl, toDiscord(fb, at), function (err) {
    if (!err) return cb(null, 'webhook');
    console.error('feedback: webhook gagal (' + err.message + '), simpan ke file');
    appendFile(self.file, record, function (e) { cb(e, 'file'); });
  });
};

/** Baca body JSON dengan batas ukuran. cb(err, obj). */
function readJson(req, cb) {
  var size = 0, chunks = [], done = false;
  function finish(e, v) { if (!done) { done = true; cb(e, v); } }
  req.on('data', function (c) {
    if (done) return;
    size += c.length;
    if (size > MAX_BODY) { chunks = []; finish(new Error('big')); return; } // sisa body dibuang, tidak disimpan
    chunks.push(c);
  });
  req.on('end', function () {
    try { finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { finish(new Error('json')); }
  });
  req.on('error', function () { finish(new Error('read')); });
}

/**
 * Tangani POST /api/feedback. limiter: pembatas per IP (makeLimiter).
 * Permintaan dari situs lain ditolak: header Origin, kalau ada, harus sama dengan Host.
 */
function handle(req, res, ip, store, limiter, cors) {
  // cors (optional): { allowed: function (origin, host), headers: {...} } for listed sites such as the itch.io build.
  var extra = (cors && cors.headers) || {};
  function send(code, obj) {
    res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, extra));
    res.end(JSON.stringify(obj));
  }
  var origin = req.headers.origin;
  if (origin) {
    var host = req.headers.host || '';
    var ok = cors && cors.allowed ? cors.allowed(origin, host) : origin.replace(/^https?:\/\//, '') === host;
    if (!ok) return send(403, { ok: false, error: 'origin' });
  }
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(415, { ok: false, error: 'type' });
  if (limiter.blocked(ip)) return send(429, { ok: false, error: 'rate' });
  if (+req.headers['content-length'] > MAX_BODY) { res.setHeader('Connection', 'close'); return send(413, { ok: false, error: 'big' }); }
  readJson(req, function (err, body) {
    if (err) return send(err.message === 'big' ? 413 : 400, { ok: false, error: err.message === 'big' ? 'big' : 'bad' });
    var v = validate(body);
    if (!v.ok) return send(400, v);
    limiter.add(ip);
    store.save(v.fb, function (e) {
      if (e) { console.error('feedback: gagal menyimpan'); return send(500, { ok: false, error: 'server' }); }
      send(200, { ok: true });
    });
  });
}

module.exports = {
  validate: validate, toDiscord: toDiscord, postWebhook: postWebhook, Store: Store, handle: handle,
  FB_MAX: FB_MAX, FB_WINDOW: FB_WINDOW, MAX_BODY: MAX_BODY, DEFAULT_FILE: DEFAULT_FILE
};
