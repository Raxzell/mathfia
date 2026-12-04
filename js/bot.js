/* Otak bot: kapan menyala, kapan bluff, siapa yang dituding. */
(function (G) {
  'use strict';

  // find: peluang benar-benar nemu (kalau ada solusi)
  // bluff: peluang pura-pura nemu
  // retract: peluang mematikan lagi setelah bluff
  // pressure: peluang ikut bluff saat 2 pemain sudah ON
  // speed: rentang detik untuk nemu solusi
  var PERSONAS = {
    honest:  { find: 0.85, bluff: 0.05, retract: 0.00, pressure: 0.10, speed: [10, 32] },
    bluffer: { find: 0.60, bluff: 0.50, retract: 0.35, pressure: 0.60, speed: [6, 28] },
    medium:  { find: 0.70, bluff: 0.20, retract: 0.15, pressure: 0.30, speed: [12, 38] }
  };

  // Tingkat kesulitan solo. Mengubah sifat dasar persona:
  // find: dikali lalu dibatasi 0.97, speed: pengali waktu nemu (kecil = lebih cepat),
  // bluff dan pressure: dikali. 'normal' = persona apa adanya (dipakai online).
  var LEVELS = {
    easy:   { find: 0.65, speed: 1.35, bluff: 0.6, pressure: 0.5, wrongImp: 0.12 },
    normal: { find: 1, speed: 1, bluff: 1, pressure: 1, wrongImp: 0.04 },
    hard:   { find: 1.18, speed: 0.7, bluff: 1.25, pressure: 1.35, wrongImp: 0.01 }
  };
  // Kartu mustahil butuh waktu lebih lama untuk diyakini daripada menemukan rumus.
  var IMPOSSIBLE_SLOWER = 1.3;

  /** Sifat bot setelah disesuaikan dengan tingkat. Persona asli tidak diubah. */
  function traits(persona, level) {
    var P = PERSONAS[persona], L = LEVELS[level] || LEVELS.normal;
    return {
      find: Math.min(0.97, P.find * L.find), bluff: Math.min(0.9, P.bluff * L.bluff), retract: P.retract,
      pressure: Math.min(0.9, P.pressure * L.pressure), speed: [P.speed[0] * L.speed, P.speed[1] * L.speed],
      wrongImp: L.wrongImp
    };
  }

  function rand(rng, a, b) { return a + rng() * (b - a); }

  /**
   * Rencana satu ronde. actions: [{at: detik, on: bool, claim?: 'impossible'}]
   * Kartu mustahil: bot yang "nemu" artinya yakin mustahil, lalu menekan Mustahil.
   * Kartu bisa: bot yang gagal nemu kadang salah menekan Mustahil (paling sering di tingkat Mudah).
   */
  // Angka waktu di PERSONAS untuk fase 45 detik. obsSec lain = waktu ikut diskala.
  // level: 'easy' | 'normal' | 'hard' (kosong = normal).
  function planRound(persona, solution, rng, obsSec, level) {
    var P = traits(persona, level);
    var T = obsSec || 45, k = T / 45;
    var plan = { knows: false, expr: null, actions: [] };
    if (!solution && rng() < P.find) {
      plan.sureImpossible = true;
      plan.actions.push({ at: rand(rng, P.speed[0] * k, P.speed[1] * k) * IMPOSSIBLE_SLOWER, on: true, claim: 'impossible' });
    } else if (solution && rng() < P.find) {
      plan.knows = true;
      plan.expr = solution.expr;
      // Bot mudah kadang terlalu lambat: nemu setelah waktu habis, jadi tidak sempat menyala.
      plan.actions.push({ at: rand(rng, P.speed[0] * k, P.speed[1] * k), on: true });
    } else if (solution && rng() < P.wrongImp) {
      plan.actions.push({ at: rand(rng, P.speed[0] * k, P.speed[1] * k) * IMPOSSIBLE_SLOWER, on: true, claim: 'impossible' });
    } else if (rng() < P.bluff) {
      var at = rand(rng, 3 * k, 36 * k);
      plan.actions.push({ at: at, on: true });
      if (rng() < P.retract) plan.actions.push({ at: Math.min(at + rand(rng, 3, 8) * k, T - 2), on: false });
    }
    plan.actions.sort(function (a, b) { return a.at - b.at; });
    return plan;
  }

  /** Saat 2 pemain ON, bot yang belum nemu bisa ikut bluff supaya tidak jadi penuding. */
  function maybePressure(persona, plan, elapsed, rng, level) {
    if (plan.knows || plan.sureImpossible) return;
    var pending = plan.actions.some(function (a) { return !a.done && a.on; });
    if (pending) return;
    if (rng() < traits(persona, level).pressure) {
      plan.actions.push({ at: elapsed + rand(rng, 1, 5), on: true });
      plan.actions.sort(function (a, b) { return a.at - b.at; });
    }
  }

  // Bot sedikit lebih curiga pada manusia. Putuskan lagi setelah uji main online.
  var HUMAN_SUSPICION_BONUS = 0.3;
  var EARLY_ON_BONUS = 1.5;

  /** Pilih yang dituding. Yang ON paling cepat lebih dicurigai. */
  function chooseTarget(candidates, rng) {
    var minOrder = Math.min.apply(null, candidates.map(function (p) { return p.onOrder; }));
    var weights = candidates.map(function (p) {
      var w = 1;
      if (p.onOrder === minOrder) w += EARLY_ON_BONUS;
      if (p.human) w += HUMAN_SUSPICION_BONUS;
      return w;
    });
    var total = weights.reduce(function (a, b) { return a + b; }, 0);
    var r = rng() * total;
    for (var i = 0; i < candidates.length; i++) {
      r -= weights[i];
      if (r <= 0) return candidates[i].id;
    }
    return candidates[candidates.length - 1].id;
  }

  G.Bot = { PERSONAS: PERSONAS, LEVELS: LEVELS, traits: traits, HUMAN_SUSPICION_BONUS: HUMAN_SUSPICION_BONUS, planRound: planRound, maybePressure: maybePressure, chooseTarget: chooseTarget };
})(globalThis.G24 = globalThis.G24 || {});
