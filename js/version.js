/* Nomor versi game. Satu-satunya tempat di kode browser; harus sama dengan "version" di package.json (dicek oleh tes). */
(function (G) {
  'use strict';
  G.VERSION = '0.4.0';
  // Game server for online play. Empty = the address the page was opened from (the normal web build).
  // The itch.io build (scripts/build-itch.mjs) sets the public server here, because itch.io hosts the page elsewhere.
  G.SERVER = '';
  // Jeda (ms) di solo: sebelum ronde 1 dan sebelum penudingan. Tes browser mengisi G24.DELAYS = 0 lebih dulu.
  G.DELAYS = G.DELAYS || { ready: 3000, lock: 3000 };
})(globalThis.G24 = globalThis.G24 || {});
