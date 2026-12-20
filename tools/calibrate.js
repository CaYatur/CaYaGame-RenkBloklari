#!/usr/bin/env node
/*
 * Seviyeleri bilgisayar oyuncusuyla oynatıp hamle sayısını ve yıldız eşiklerini hesaplar.
 * Kullanım: node tools/calibrate.js [ilk] [son]   → js/levels-cal.js dosyasını yazar.
 * Oyuncu: her hamlede bir adım ileri bakar, ara sıra en iyi üç hamleden birini seçer (insan gibi kusurlu).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Core = require('../js/core.js');
const Levels = require('../js/levels.js');

const RUNS = 6;
const round = (v, s) => Math.max(s, Math.round(v / s) * s);

function pick(st, rng) {
  const moves = Core.validMoves(st);
  const scored = moves.map((m) => {
    const sim = Core.clone(st);
    const res = Core.applyMove(sim, m[0], m[1]);
    let v = res.gained + res.specials * 60;
    sim.goals.forEach((g) => {
      if (g.type === 'stones') v += (g.total - Core.remaining(sim, 'stones')) * 140;
      if (g.type === 'ice') v += (g.total - Core.remaining(sim, 'ice')) * 100;
      if (g.type === 'color' || g.type === 'gems') v += (g.have || 0) * 50;
    });
    if (sim.gems) sim.cells.forEach((c, i) => { if (c && c.k === 'g') v += ((i / sim.w) | 0) * 15; });
    if (sim.won) v += 1e6;
    return { m, v };
  }).sort((a, b) => b.v - a.v);
  const r = Core.rand(rng);
  const k = r < 0.7 ? 0 : Math.min(scored.length - 1, Math.floor(Core.rand(rng) * 3));
  return scored[k].m;
}

function play(cfg, run, limit) {
  const st = Core.createGame(Object.assign({}, cfg, { moves: limit }));
  const rng = { rng: Core.hashSeed('bot' + run) };
  while (!st.over) {
    const m = pick(st, rng);
    if (!m) break;
    Core.applyMove(st, m[0], m[1]);
  }
  return st;
}

function median(a) { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
function pct(a, p) { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }

const from = +(process.argv[2] || 1) - 1;
const to = +(process.argv[3] || Levels.count());
const outFile = path.join(__dirname, '..', 'js', 'levels-cal.js');
let cal = [];
try { const prev = fs.readFileSync(outFile, 'utf8').match(/=\s*(\[[\s\S]*\]);/); if (prev) cal = JSON.parse(prev[1]); } catch (_) { /* */ }

for (let n = from; n < to; n++) {
  const base = Levels.levelConfig(n, []);
  const hasScore = base.goals.some((g) => g.type === 'score');
  let need = 0;
  if (hasScore) {
    // Puan hedefi: sabit hamlede botun puanının %60'ı.
    const M = 18 + base.chapter * 2;
    const free = Object.assign({}, base, { goals: base.goals.filter((g) => g.type !== 'score') });
    const scores = [];
    for (let r = 0; r < RUNS; r++) {
      const cfg = Object.assign({}, free, { mode: 'race' });
      scores.push(play(cfg, r, M).score);
    }
    need = round(median(scores) * 0.85, 100);
  }
  const cfg = Levels.levelConfig(n, cal.map((c, i) => (i === n ? [200, 0, 0, need] : c)));
  const used = [];
  for (let r = 0; r < RUNS; r++) {
    const st = play(cfg, r, 200);
    if (st.result && st.result.win) used.push(st.movesUsed);
  }
  if (!used.length) { console.log(`Seviye ${n + 1}: bot bitiremedi`); cal[n] = [40, 0, 0, need]; continue; }
  let moves = Math.max(12, Math.ceil(pct(used, 0.7) * 1.3) + 2);
  if (hasScore) moves = Math.max(moves, 18 + base.chapter * 2);
  const finals = [];
  const cfg2 = Levels.levelConfig(n, cal.map((c, i) => (i === n ? [moves, 0, 0, need] : c)));
  let wins = 0;
  for (let r = 0; r < RUNS; r++) {
    const st = play(cfg2, r + 100, moves);
    if (st.result && st.result.win) { wins++; finals.push(st.score); }
  }
  const med = finals.length ? median(finals) : 0;
  cal[n] = [moves, round(med * 0.7, 50), round(med * 1.0, 50), need];
  console.log(`Seviye ${n + 1}: hamle ${moves} (bot ${used.join('/')}), kazanma ${wins}/${RUNS}, yıldız ${cal[n][1]}/${cal[n][2]}, puan hedefi ${need}`);
}

fs.writeFileSync(outFile, `/* tools/calibrate.js çıktısı: her seviye için [hamle, 2 yıldız, 3 yıldız, puan hedefi]. Elle düzenlemeyin. */\n(function (root) {\n  var CAL = ${JSON.stringify(cal)};\n  if (typeof module === 'object' && module.exports) module.exports = CAL;\n  else if (root.RBLevels) root.RBLevels.setCalibration(CAL);\n})(typeof self !== 'undefined' ? self : this);\n`);
console.log('yazıldı:', outFile);
