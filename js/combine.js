/*
 * Cara hitung "Gabung": pilih dua angka dan satu tanda, keduanya jadi satu angka baru. Ulangi sampai tinggal satu.
 * Pemain tidak pernah mengetik kurung, jadi urutan hitung tidak bisa salah.
 * Hasil akhirnya tetap daftar token biasa (dengan kurung), jadi parser dan server tidak perlu berubah.
 * Tidak menyentuh layar.
 */
(function (G) {
  'use strict';
  var Fr = G.Frac;

  function leaf(card, i, v) {
    return { leaf: true, card: i, ace: card.rank === 'A', v: Fr.F(v), toks: [{ t: 'num', v: v, card: i }] };
  }

  /** Keadaan awal: satu ubin per kartu. As bernilai 1 sampai diganti. */
  function init(cards) {
    return { tiles: cards.map(function (c, i) { return leaf(c, i, G.Cards.values(c)[0]); }), hist: [] };
  }

  function clone(tiles) { return tiles.slice(); }

  /** Ganti nilai As (1 atau 11) pada ubin i. Hanya ubin kartu asli yang belum digabung. */
  function setAce(st, i, v) {
    var t = st.tiles[i];
    if (!t || !t.leaf || !t.ace || (v !== 1 && v !== 11)) return false;
    if (Fr.isInt(t.v, v)) return true;
    st.tiles = clone(st.tiles);
    st.tiles[i] = { leaf: true, card: t.card, ace: true, v: Fr.F(v), toks: [{ t: 'num', v: v, card: t.card }] };
    return true;
  }

  function wrap(t) { return t.leaf ? t.toks : [{ t: '(' }].concat(t.toks, [{ t: ')' }]); }
  var OPS = { '+': Fr.add, '-': Fr.sub, '*': Fr.mul, '/': Fr.div };

  /** Gabung ubin i dan j dengan tanda op. Ubin baru menggantikan i, ubin j hilang. */
  function combine(st, i, op, j) {
    var a = st.tiles[i], b = st.tiles[j];
    if (!a || !b || i === j || !OPS[op]) return { ok: false, error: 'syntax' };
    if (op === '/' && b.v.n === 0) return { ok: false, error: 'div0' };
    var v = OPS[op](a.v, b.v);
    var t = { leaf: false, card: null, ace: false, v: v, toks: wrap(a).concat([{ t: 'op', v: op }], wrap(b)) };
    st.hist.push(st.tiles);
    var next = clone(st.tiles);
    next[i] = t;
    next.splice(j, 1);
    st.tiles = next;
    return { ok: true, index: j < i ? i - 1 : i };
  }

  function undo(st) { if (!st.hist.length) return false; st.tiles = st.hist.pop(); return true; }

  /** Sudah tinggal satu ubin: keempat kartu terpakai. */
  function done(st) { return st.tiles.length === 1; }
  function is24(st) { return done(st) && Fr.isInt(st.tiles[0].v, 24); }
  /** Token akhir untuk dikirim (null kalau belum tinggal satu). Ubin terakhir tidak perlu kurung luar. */
  function tokens(st) { return done(st) ? st.tiles[0].toks.slice() : null; }

  G.Combine = { init: init, setAce: setAce, combine: combine, undo: undo, done: done, is24: is24, tokens: tokens };
})(globalThis.G24 = globalThis.G24 || {});
