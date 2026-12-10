/* Nomor versi game. Satu-satunya tempat di kode browser; harus sama dengan "version" di package.json (dicek oleh tes). */
(function (G) {
  'use strict';
  G.VERSION = '0.4.0';
  // Game server for online play. Empty = the address the page was opened from (the normal web build).
  // The itch.io build (scripts/build-itch.mjs) sets the public server here, because itch.io hosts the page elsewhere.
  G.SERVER = '';
  // Jeda (ms) di solo sebelum penudingan. Tes browser mengisi G24.DELAYS = { lock: 0 } lebih dulu.
  // Hitung mundur 3-2-1 sebelum game mulai hanya ada online, di lobby (diatur server, READY_MS).
  G.DELAYS = G.DELAYS || { lock: 3000 };
})(globalThis.G24 = globalThis.G24 || {});
