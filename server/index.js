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
 *   char(k)                      pilih tokoh 0..8 di lobby. Ditolak 'taken' kalau dipakai manusia lain.
 *   settings({...})  start()     hanya tuan rumah, hanya di lobby
 *   toggle(bool), pick(pid), submit(tokens), emote(id)
 * Server -> klien: state(snapshot), event({type, data}), fail({error}).
 * HTTP: GET /api/rooms (daftar room public), GET /r/<kode> (halaman undangan),
 *       POST /api/feedback (masukan pemain, lihat feedback.js; webhook dari env FEEDBACK_WEBHOOK_URL).
 *
 * Catatan hosting: IP pemain dibaca dari koneksi langsung. Di belakang proxy, IP itu milik proxy,
 * jadi pembatas per IP perlu header X-Forwarded-For yang dipercaya (Langkah 4).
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

var TICK_MS = 100;
var ROOT = path.join(__dirname, '..');
var TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
var INVITE_RE = /^\/r\/[A-Za-z0-9]{5}\/?$/;

// Daftar file yang boleh dikirim ke browser (mode dev). Hosting statis terpisah baru di Langkah 4.
var STATIC = { '/dev': path.join(__dirname, 'dev-client.html') };
['index.html', 'style.css'].forEach(function (f) { STATIC['/' + f] = path.join(ROOT, f); });
STATIC['/'] = STATIC['/index.html'];
['fraction', 'cards', 'deck', 'solver', 'parser', 'bot', 'game', 'i18n', 'sound', 'net', 'ui'].forEach(function (f) {
  STATIC['/js/' + f + '.js'] = path.join(ROOT, 'js', f + '.js');
});

function createServer(opts) {
  opts = opts || {};
  var mgr = new Manager({ G: G, observeMs: opts.observeMs, rng: opts.rng, clock: opts.clock });
  // Masukan: webhook dari opts (tes) atau env. Kosong = tulis ke file.
  var fbStore = new Feedback.Store({
    webhookUrl: opts.feedbackUrl !== undefined ? opts.feedbackUrl : (process.env.FEEDBACK_WEBHOOK_URL || ''),
    file: opts.feedbackFile, clock: opts.clock
  });
  var fbLimit = makeLimiter(Feedback.FB_MAX, Feedback.FB_WINDOW, opts.clock || function () { return Date.now(); });

  var httpServer = http.createServer(function (req, res) {
    var url = (req.url || '').split('?')[0];
    var ip = req.socket.remoteAddress || '?';

    if (url === '/api/feedback') {
      if (req.method !== 'POST') { res.writeHead(405, { 'Content-Type': 'text/plain', Allow: 'POST' }); res.end('POST only'); return; }
      Feedback.handle(req, res, ip, fbStore, fbLimit);
      return;
    }

    if (req.method === 'GET' && url === '/api/rooms') {
      if (!mgr.listLimit.hit(ip)) { res.writeHead(429, { 'Content-Type': 'application/json' }); res.end('{"error":"rate"}'); return; }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(JSON.stringify({ rooms: mgr.list() }));
      return;
    }

    // Hanya file di daftar putih STATIC. Tidak ada folder bebas, jadi tidak ada path traversal.
    // /r/<kode> menyajikan index.html. Halaman itu memuat file lain lewat <base href="/">.
    var isInvite = req.method === 'GET' && INVITE_RE.test(url);
    var file = isInvite ? STATIC['/'] : (req.method === 'GET' && STATIC.hasOwnProperty(url) ? STATIC[url] : null);
    if (file) {
      fs.readFile(file, function (err, buf) {
        if (err) { res.writeHead(500, { 'Content-Type': 'text/plain' }); res.end('file tidak ada'); return; }
        var h = {
          'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff'
        };
        if (path.extname(file) === '.html') h['Referrer-Policy'] = 'no-referrer'; // kode room di URL tidak ikut bocor
        res.writeHead(200, h);
        res.end(buf);
      });
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });

  var io = new SocketIO.Server(httpServer, { maxHttpBufferSize: 10000, serveClient: true });

  io.on('connection', function (socket) {
    var ip = (socket.handshake && socket.handshake.address) || '?';
    function send(ev, data) { socket.emit(ev, data); }
    function reply(ack, r) {
      if (typeof ack === 'function') ack(r);
      else if (r && !r.ok) socket.emit('fail', { error: r.error });
    }
    function obj(p) { return p && typeof p === 'object' ? p : {}; }

    socket.on('create', function (p, ack) {
      var o = obj(p);
      reply(ack, mgr.create(socket.id, ip, o.nickname, o.listed === true, send));
    });
    socket.on('join', function (p, ack) {
      var o = obj(p);
      reply(ack, mgr.join(socket.id, ip, o.code, o.nickname, send));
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
    ['toggle', 'pick', 'submit', 'emote'].forEach(function (type) {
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
    listen: function (port, host, cb) { httpServer.listen(port, host, cb); },
    close: function (cb) { clearInterval(timer); io.close(); httpServer.close(function () { if (cb) cb(); }); }
  };
}

if (require.main === module) {
  var HOST = process.env.HOST || '127.0.0.1';
  var PORT = parseInt(process.env.PORT, 10) || 3024;
  var srv = createServer();
  srv.listen(PORT, HOST, function () {
    console.log('Mathfia server jalan di http://' + HOST + ':' + PORT);
    if (HOST === '0.0.0.0') console.log('Peringatan: server terbuka untuk semua perangkat di jaringan ini.');
  });
}

module.exports = { createServer: createServer };
