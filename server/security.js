/*
 * Header keamanan untuk halaman dan API.
 *
 * Content-Security-Policy (CSP) hanya untuk index.html. Isinya mengizinkan:
 *   - skrip dari alamat sendiri, ditambah skrip kecil di dalam halaman (dicek lewat hash SHA-256, dihitung
 *     dari isi index.html yang sedang disajikan, jadi tidak perlu 'unsafe-inline' untuk skrip)
 *   - gaya dari alamat sendiri dan Google Fonts. 'unsafe-inline' untuk gaya dipertahankan karena kode
 *     menaruh atribut style="..." pada elemen yang dibuat saat game berjalan.
 *   - koneksi hanya ke alamat sendiri (HTTP dan WebSocket)
 * Tidak ada eval, tidak ada objek tertanam, tidak boleh dipasang di iframe situs lain.
 */
'use strict';
var crypto = require('crypto');

/** Hash base64 dari tiap <script> tanpa src. Isi harus persis sama dengan yang dijalankan browser. */
function inlineScriptHashes(html) {
  var out = [], re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi, m;
  while ((m = re.exec(html))) {
    if (m[1].trim()) out.push("'sha256-" + crypto.createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");
  }
  return out;
}

/** Nama host dari header Host, hanya karakter yang wajar. Selain itu dianggap tidak ada. */
function safeHost(host) {
  return typeof host === 'string' && /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host) ? host : '';
}

function cspFor(html, host) {
  var h = safeHost(host);
  var connect = ["'self'"].concat(h ? ['ws://' + h, 'wss://' + h] : []);
  return [
    "default-src 'self'",
    "script-src 'self' " + inlineScriptHashes(html).join(' '),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data:",
    'connect-src ' + connect.join(' '),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ');
}

/**
 * Header yang dipakai semua jawaban. https = true kalau permintaan datang lewat HTTPS
 * (dari proxy tepercaya): hanya lewat HTTPS header HSTS boleh dikirim.
 */
function baseHeaders(https) {
  var h = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin'
  };
  if (https) h['Strict-Transport-Security'] = 'max-age=15552000';
  return h;
}

/*
 * Other sites that may talk to this server (CORS, sockets). Only the itch.io game host by default:
 * itch.io serves the uploaded game from https://html-classic.itch.zone inside an iframe on the project page.
 * Env ALLOWED_ORIGINS adds more, comma separated, e.g. "https://example.com,http://localhost:5173".
 */
var DEFAULT_ORIGINS = ['https://html-classic.itch.zone'];

/** Allow list from a comma separated string. Only full http(s) origins without a path are kept. */
function parseOrigins(extra) {
  var list = DEFAULT_ORIGINS.slice();
  String(extra || '').split(',').forEach(function (s) {
    s = s.trim().replace(/\/+$/, '');
    if (/^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/.test(s) && list.indexOf(s) < 0) list.push(s);
  });
  return list;
}

/** Origin header names the same host as the Host header (the normal web page). */
function sameHost(origin, host) {
  return typeof origin === 'string' && typeof host === 'string' && host !== '' && origin.replace(/^https?:\/\//, '') === host;
}

/** A request may go on: no Origin (not a browser page), the same host, or a listed origin. */
function originAllowed(origin, host, list) {
  if (!origin) return true;
  return sameHost(origin, host) || list.indexOf(origin) >= 0;
}

/** CORS headers for a listed cross-site origin. Same host or unknown origins get none. */
function corsHeaders(origin, host, list) {
  if (!origin || sameHost(origin, host) || list.indexOf(origin) < 0) return {};
  return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
}

module.exports = {
  cspFor: cspFor, baseHeaders: baseHeaders, inlineScriptHashes: inlineScriptHashes, safeHost: safeHost,
  DEFAULT_ORIGINS: DEFAULT_ORIGINS, parseOrigins: parseOrigins, originAllowed: originAllowed, corsHeaders: corsHeaders
};
