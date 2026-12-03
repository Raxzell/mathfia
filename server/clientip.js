/*
 * Alamat IP pemain untuk pembatas laju.
 *
 * Tanpa proxy, alamat koneksi langsung sudah milik pemain. Di balik proxy (Render, Nginx, dsb.)
 * alamat itu milik proxy, jadi semua pemain terlihat sama. Proxy menaruh alamat yang dilihatnya di
 * header X-Forwarded-For, tapi pemain juga bisa mengirim header itu sendiri. Karena itu:
 *   - Header hanya dipercaya kalau operator menyatakan jumlah proxy lewat TRUST_PROXY (angka).
 *   - Tiap proxy menambah alamat di ujung kanan daftar. Alamat pemain adalah entri ke-`hops` dari kanan.
 *     Entri di sebelah kirinya bisa dipalsukan pemain, jadi tidak dipakai.
 * Contoh dengan 1 proxy: pemain mengirim "1.1.1.1", proxy menambah alamat asli: "1.1.1.1, 9.9.9.9".
 * Entri ke-1 dari kanan = 9.9.9.9 = pemain yang sebenarnya.
 */
'use strict';

/** Ubah ::ffff:1.2.3.4 jadi 1.2.3.4, dan rapikan spasi. */
function normalize(addr) {
  return String(addr || '?').trim().replace(/^::ffff:/i, '').slice(0, 64) || '?';
}

/**
 * remote: alamat koneksi langsung. xff: isi header X-Forwarded-For (boleh kosong).
 * hops: jumlah proxy tepercaya (0 = jangan percaya header).
 */
function clientIp(remote, xff, hops) {
  var direct = normalize(remote);
  hops = hops | 0;
  if (hops < 1) return direct;
  var list = typeof xff === 'string' ? xff.split(',').map(normalize).filter(function (x) { return x !== '?'; }) : [];
  if (list.length < hops) return direct; // header hilang atau terlalu pendek: jangan menebak
  return list[list.length - hops];
}

/** Baca TRUST_PROXY dari env. Hanya angka 0..5 yang sah. Selain itu dianggap 0. */
function parseHops(v) {
  if (v === undefined || v === null || v === '') return 0;
  var n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
}

module.exports = { clientIp: clientIp, parseHops: parseHops, normalize: normalize };
