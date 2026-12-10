/*
 * Server Mathfia, Langkah 3b: banyak room dengan kode, Socket.IO.
 *   node index.js                 -> http://127.0.0.1:3024
 *   HOST=0.0.0.0 node index.js    -> bisa dibuka dari HP di Wi-Fi yang sama (jalankan sendiri)
 *
 * Klien -> server (semua pakai ack):
 *   create({nickname, listed})   buat room baru, listed=true = tampil di daftar. Balasan memuat token.
 *   join({code, nickname})       masuk room lewat kode. Balasan memuat token.
 *   resume({code, token})        sambung ulang ke kursi lama
 *   leave()                      keluar sekarang (beda dengan koneksi putus)
 *   kick(pid)                    tuan rumah mengeluarkan pemain. Yang dikeluarkan diblokir di room itu.
 *   create/join menerima `cid`   ID acak browser (32 hex). Hanya untuk blokir di satu room, tidak disimpan.
 *   char(k)                      pilih tokoh 0..8 di lobby. Ditolak 'taken' kalau dipakai manusia lain.
 *   settings({...})  start()     hanya tuan rumah, hanya di lobby
 *   toggle(bool | 'answer' | 'impossible' | 'off'), pick(pid), submit(tokens), impossible(), emote(id)
 * Server -> klien: state(snapshot), event({type, data}), fail({error}).
 * HTTP: GET /api/rooms (daftar room public), GET /r/<kode> (halaman undangan),
 *       POST /api/feedback (masukan pemain, lihat feedback.js; webhook dari env FEEDBACK_WEBHOOK_URL),
 *       GET /healthz (pengecekan hidup untuk hosting). Semua jawaban membawa header keamanan (security.js).
 *
 * Hosting:
 *   PORT                  port (bawaan 3024)
 *   HOST                  alamat. Bawaan 127.0.0.1, atau 0.0.0.0 kalau env RENDER ada.
 *   TRUST_PROXY           jumlah proxy di depan server (lihat clientip.js). Bawaan 0 = tidak percaya X-Forwarded-For.
 *   FEEDBACK_WEBHOOK_URL  webhook Discord untuk masukan pemain.
 *   FEEDBACK_FILE         berkas cadangan masukan (bawaan server/data/feedback.jsonl).
 *   DEV_PAGE=1            ikut menyajikan halaman uji /dev. Jangan dinyalakan di server publik.
 *   READY_MS, LOCK_MS     jeda (ms) sebelum ronde 1 dan sebelum penudingan. Bawaan 3000. 0 = tanpa jeda.
 *   ALLOWED_ORIGINS       situs lain yang boleh memakai API dan socket, dipisah koma. https://html-classic.itch.zone
 *                         (build itch.io) selalu boleh.
 */
'use strict';
var http = require('http');
var fs = require('fs');
var path = require('path');
var SocketIO = require('socket.io');
var G = require('./engine');
var Manager = require('./rooms').Manager;
var makeLimiter = require('./rooms').makeLimiter;
var Feedback = require('./feedback');
var ClientIp = require('./clientip');
var Security = require('./security');

var TICK_MS = 100;
var ROOT = path.join(__dirname, '..');
var TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png' };
var INVITE_RE = /^\/r\/[A-Za-z0-9]{5}\/?$/;

// Daftar file yang boleh dikirim ke browser. Selain ini semuanya 404, jadi tidak ada path traversal.
var STATIC = {};
['index.html', 'style.css'].forEach(function (f) { STATIC['/' + f] = path.join(ROOT, f); });
STATIC['/'] = STATIC['/index.html'];
// Ikon situs: tab browser, layar utama HP.
['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png'].forEach(function (f) { STATIC['/' + f] = path.join(ROOT, f); });
['version', 'fraction', 'cards', 'deck', 'solver', 'parser', 'combine', 'bot', 'game', 'blitz', 'i18n', 'sound', 'net', 'ui'].forEach(function (f) {
  STATIC['/js/' + f + '.js'] = path.join(ROOT, 'js', f + '.js');
});
// Halaman uji polos. Hanya disajikan kalau DEV_PAGE=1 (atau opsi devPage), bukan di server publik.
var DEV_PAGE = path.join(__dirname, 'dev-client.html');

function createServer(opts) {
  opts = opts || {};
  var mgr = new Manager({ G: G, observeMs: opts.observeMs, readyMs: opts.readyMs, lockMs: opts.lockMs, rng: opts.rng, clock: opts.clock });
  // Masukan: webhook dari opts (tes) atau env. Kosong = tulis ke file.
  var fbStore = new Feedback.Store({
    webhookUrl: opts.feedbackUrl !== undefined ? opts.feedbackUrl : (process.env.FEEDBACK_WEBHOOK_URL || ''),
    file: opts.feedbackFile || process.env.FEEDBACK_FILE || undefined, clock: opts.clock
  });
  var files = Object.assign({}, STATIC);
  var devPage = opts.devPage !== undefined ? !!opts.devPage : process.env.DEV_PAGE === '1';
  if (devPage) files['/dev'] = DEV_PAGE;
  var fbLimit = makeLimiter(Feedback.FB_MAX, Feedback.FB_WINDOW, opts.clock || function () { return Date.now(); });
  // Jumlah proxy tepercaya di depan server (env TRUST_PROXY). 0 = header X-Forwarded-For diabaikan.
  var hops = opts.trustProxy !== undefined ? ClientIp.parseHops(opts.trustProxy) : ClientIp.parseHops(process.env.TRUST_PROXY);
  var warnedProxy = false;
  // Sites besides this one that may use the API and sockets (env ALLOWED_ORIGINS adds to the itch.io default).
  var origins = Security.parseOrigins(opts.allowedOrigins !== undefined ? opts.allowedOrigins : process.env.ALLOWED_ORIGINS);
  /** Satu peringatan di log kalau ada header proxy tapi TRUST_PROXY belum diatur (batas laju jadi per proxy, bukan per pemain). */
  function noteProxy(xff) {
    if (hops > 0 || warnedProxy || typeof xff !== 'string' || !xff) return;
    warnedProxy = true;
    console.warn('Peringatan: ada header X-Forwarded-For (' + xff.split(',').length + ' alamat) tapi TRUST_PROXY belum diatur. ' +
      'Batas laju memakai alamat proxy, jadi semua pemain berbagi jatah. Kalau server ini di belakang proxy, atur TRUST_PROXY ke jumlah proxy.');
  }

  var httpServer = http.createServer(function (req, res) {
    var url = (req.url || '').split('?')[0];
    noteProxy(req.headers['x-forwarded-for']);
    var ip = ClientIp.clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for'], hops);
    // HSTS hanya kalau ada proxy tepercaya yang bilang permintaan asli datang lewat HTTPS.
    var https = hops > 0 && /^https\b/i.test(String(req.headers['x-forwarded-proto'] || ''));
    var base = Security.baseHeaders(https);

    // Untuk pengecekan hidup dari hosting (Render dan sejenisnya). Tidak memuat data apa pun.
    if ((req.method === 'GET' || req.method === 'HEAD') && url === '/healthz') {
      res.writeHead(200, Object.assign({ 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }, base));
      res.end(req.method === 'HEAD' ? undefined : 'ok');
      return;
    }

    // CORS for the listed sites only (the itch.io build). The normal page is on the same host and needs none.
    var origin = req.headers.origin, host = req.headers.host || '';
    var cors = Security.corsHeaders(origin, host, origins);
    if (req.method === 'OPTIONS' && (url === '/api/feedback' || url === '/api/rooms')) {
      if (!cors['Access-Control-Allow-Origin']) { res.writeHead(403, Object.assign({ 'Content-Type': 'text/plain' }, base)); res.end('origin'); return; }
      res.writeHead(204, Object.assign({ 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }, cors, base));
      res.end();
      return;
    }

    if (url === '/api/feedback') {
      if (req.method !== 'POST') { res.writeHead(405, { 'Content-Type': 'text/plain', Allow: 'POST' }); res.end('POST only'); return; }
      Feedback.handle(req, res, ip, fbStore, fbLimit, { headers: cors, allowed: function (o, h) { return Security.originAllowed(o, h, origins); } });
      return;
    }

    if (req.method === 'GET' && url === '/api/rooms') {
      if (!mgr.listLimit.hit(ip)) { res.writeHead(429, Object.assign({ 'Content-Type': 'application/json' }, cors, base)); res.end('{"error":"rate"}'); return; }
      res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, cors, base));
      res.end(JSON.stringify({ rooms: mgr.list() }));
      return;
    }

    // Hanya file di daftar putih STATIC. Tidak ada folder bebas, jadi tidak ada path traversal.
    // /r/<kode> menyajikan index.html. Halaman itu memuat file lain lewat <base href="/">.
    var isInvite = req.method === 'GET' && INVITE_RE.test(url);
    var file = isInvite ? files['/'] : (req.method === 'GET' && Object.prototype.hasOwnProperty.call(files, url) ? files[url] : null);
    if (file) {
      fs.readFile(file, function (err, buf) {
        if (err) { res.writeHead(500, Object.assign({ 'Content-Type': 'text/plain' }, base)); res.end('file tidak ada'); return; }
        var h = Object.assign({
          'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
          'Cache-Control': 'no-store'
        }, base);
        // Halaman utama (dan undangan /r/KODE) mendapat CSP. Halaman uji /dev tidak, karena skripnya ada di dalam halaman.
        if (file === files['/']) h['Content-Security-Policy'] = Security.cspFor(buf.toString('utf8'), req.headers.host);
        res.writeHead(200, h);
        res.end(buf);
      });
      return;
    }
    res.writeHead(404, Object.assign({ 'Content-Type': 'text/plain' }, base));
    res.end('not found');
  });

  // Sockets: the same host, clients without an Origin (tests, tools) and the listed sites. Other web pages are refused,
  // so a random site cannot open a game connection in a visitor's browser.
  var io = new SocketIO.Server(httpServer, {
    maxHttpBufferSize: 10000, serveClient: true,
    cors: { origin: function (o, cb) { cb(null, !!o && origins.indexOf(o) >= 0); }, methods: ['GET', 'POST'] },
    allowRequest: function (req, cb) { cb(null, Security.originAllowed(req.headers.origin, req.headers.host, origins)); }
  });

  io.on('connection', function (socket) {
    var hs = socket.handshake || {};
    noteProxy(hs.headers && hs.headers['x-forwarded-for']);
    var ip = ClientIp.clientIp(hs.address, hs.headers && hs.headers['x-forwarded-for'], hops);
    function send(ev, data) { socket.emit(ev, data); }
    function reply(ack, r) {
      if (typeof ack === 'function') ack(r);
      else if (r && !r.ok) socket.emit('fail', { error: r.error });
    }
    function obj(p) { return p && typeof p === 'object' ? p : {}; }

    socket.on('create', function (p, ack) {
      var o = obj(p);
      reply(ack, mgr.create(socket.id, ip, o.nickname, o.listed === true, send, o.cid));
    });
    socket.on('join', function (p, ack) {
      var o = obj(p);
      reply(ack, mgr.join(socket.id, ip, o.code, o.nickname, send, o.cid));
    });
    socket.on('kick', function (pid, ack) {
      var r = mgr.kick(socket.id, pid);
      if (r.ok && r.connId) {
        var target = io.sockets.sockets.get(r.connId);
        if (target) { target.emit('fail', { error: 'kicked' }); target.disconnect(true); }
      }
      reply(ack, r.ok ? { ok: true } : r);
    });
    socket.on('resume', function (p, ack) {
      var o = obj(p);
      var r = mgr.resume(socket.id, ip, o.code, o.token, send);
      if (r.ok) {
        // Koneksi lama (tab lain atau koneksi setengah mati) diputus. Kursinya sudah pindah ke koneksi ini.
        if (r.kicked) {
          var old = io.sockets.sockets.get(r.kicked);
          if (old) { old.emit('fail', { error: 'replaced' }); old.disconnect(true); }
        }
        r = { ok: true, pid: r.pid, code: r.code }; // tanpa token: klien sudah punya
      }
      reply(ack, r);
    });
    socket.on('leave', function (p, ack) { mgr.leave(socket.id); reply(ack, { ok: true }); });
    ['toggle', 'pick', 'submit', 'impossible', 'emote'].forEach(function (type) {
      socket.on(type, function (payload, ack) {
        var room = mgr.roomOf(socket.id);
        reply(ack, room ? room.action(socket.id, type, payload) : { ok: false, error: 'notjoined' });
      });
    });
    socket.on('settings', function (payload, ack) {
      var room = mgr.roomOf(socket.id);
      reply(ack, room ? room.setSettings(socket.id, payload) : { ok: false, error: 'notjoined' });
    });
    socket.on('char', function (k, ack) {
      var room = mgr.roomOf(socket.id);
      reply(ack, room ? room.setChar(socket.id, k) : { ok: false, error: 'notjoined' });
    });
    socket.on('start', function (p, ack) {
      var room = mgr.roomOf(socket.id);
      reply(ack, room ? room.startBy(socket.id) : { ok: false, error: 'notjoined' });
    });
    socket.on('disconnect', function () { mgr.drop(socket.id); });
  });

  var timer = setInterval(function () { mgr.tick(); }, TICK_MS);

  return {
    httpServer: httpServer, io: io, mgr: mgr,
    info: { trustProxy: hops, feedback: fbStore.mode(), feedbackFile: fbStore.file },
    listen: function (port, host, cb) { httpServer.listen(port, host, cb); },
    close: function (cb) { clearInterval(timer); io.close(); httpServer.close(function () { if (cb) cb(); }); }
  };
}

/**
 * Alamat yang dibuka server. HOST kalau diatur. Di Render (env RENDER ada) layanan wajib membuka 0.0.0.0,
 * jadi itu bawaannya di sana. Di tempat lain bawaannya hanya komputer sendiri (127.0.0.1).
 */
function resolveHost(env) {
  return env.HOST || (env.RENDER ? '0.0.0.0' : '127.0.0.1');
}

/** Angka milidetik dari env: bilangan bulat 0 sampai 10000. Selain itu pakai bawaan. */
function delayMs(v, dflt) {
  var n = parseInt(v, 10);
  return String(n) === String(v).trim() && n >= 0 && n <= 10000 ? n : dflt;
}

if (require.main === module) {
  var HOST = resolveHost(process.env);
  var PORT = parseInt(process.env.PORT, 10) || 3024;
  // Jeda 3 detik sebelum ronde 1 dan sebelum penudingan. READY_MS / LOCK_MS mengubahnya (0 = mati; dipakai tes browser).
  var srv = createServer({ readyMs: delayMs(process.env.READY_MS, G.Game.READY_MS), lockMs: delayMs(process.env.LOCK_MS, G.Game.LOCK_MS) });
  srv.listen(PORT, HOST, function () {
    console.log('Mathfia server jalan di http://' + HOST + ':' + PORT);
    if (HOST !== '127.0.0.1' && HOST !== 'localhost') console.log('Peringatan: server terbuka untuk perangkat lain.');
    console.log('Proxy tepercaya (TRUST_PROXY): ' + srv.info.trustProxy + (srv.info.trustProxy ? '' : ' (header X-Forwarded-For diabaikan)'));
    if (srv.info.feedback === 'webhook') console.log('Masukan: diteruskan ke webhook Discord.');
    else console.log('Masukan: webhook belum diatur, disimpan ke ' + srv.info.feedbackFile + '. Di hosting gratis berkas ini hilang saat server mulai ulang.');
  });
}

module.exports = { createServer: createServer, resolveHost: resolveHost, delayMs: delayMs };
