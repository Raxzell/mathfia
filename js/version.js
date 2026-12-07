/* Nomor versi game. Satu-satunya tempat di kode browser; harus sama dengan "version" di package.json (dicek oleh tes). */
(function (G) {
  'use strict';
  G.VERSION = '0.4.0';
  // Game server for online play. Empty = the address the page was opened from (the normal web build).
  // The itch.io build (scripts/build-itch.mjs) sets the public server here, because itch.io hosts the page elsewhere.
  G.SERVER = '';
})(globalThis.G24 = globalThis.G24 || {});
