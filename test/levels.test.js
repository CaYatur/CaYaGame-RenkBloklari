'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Core = require('../js/core.js');
const Levels = require('../js/levels.js');
const CAL = require('../js/levels-cal.js');

test('40 seviye, 5 bölüm, hepsi ayarlı', () => {
  assert.strictEqual(Levels.count(), 40);
  assert.strictEqual(Levels.CHAPTERS.reduce((a, c) => a + c.levels, 0), 40);
  assert.strictEqual(CAL.length, 40);
  CAL.forEach((c, i) => { assert.ok(c[0] >= 10, 'seviye ' + (i + 1) + ' hamle'); assert.ok(c[2] >= c[1], 'yıldız sırası'); });
});

test('her seviye kurulur, hedefleri ve engelleri tutarlı', () => {
  for (let n = 0; n < Levels.count(); n++) {
    const cfg = Levels.levelConfig(n);
    assert.strictEqual(cfg.layout.length, cfg.h);
    cfg.layout.forEach((row) => assert.strictEqual(row.length, cfg.w));
    const st = Core.createGame(cfg);
    assert.strictEqual(Core.findGroups(st).length, 0, 'seviye ' + (n + 1) + ' hazır grup');
    assert.ok(Core.validMoves(st).length > 0, 'seviye ' + (n + 1) + ' hamle');
    cfg.goals.forEach((g) => {
      if (g.type === 'ice') assert.ok(Core.remaining(st, 'ice') > 0, 'seviye ' + (n + 1) + ' buz hedefi var ama buz yok');
      if (g.type === 'stones') assert.ok(Core.remaining(st, 'stones') > 0, 'seviye ' + (n + 1) + ' taş yok');
      if (g.type === 'gems') assert.ok(cfg.gems >= g.need, 'seviye ' + (n + 1) + ' yeterli kristal');
      if (g.type === 'score') assert.ok(g.need > 0);
    });
  }
});

test('bilgisayar oyuncusu her seviyeyi verilen hamlede bitirebiliyor', () => {
  const fails = [];
  for (let n = 0; n < Levels.count(); n++) {
    let won = false;
    for (let run = 0; run < 3 && !won; run++) {
      const cfg = Levels.levelConfig(n);
      const st = Core.createGame(cfg);
      const rng = { rng: Core.hashSeed('t' + run) };
      while (!st.over) {
        const m = run === 0 ? Core.bestMove(st) : (Core.rand(rng) < 0.8 ? Core.bestMove(st) : Core.validMoves(st)[0]);
        Core.applyMove(st, m[0], m[1]);
      }
      won = st.result.win;
    }
    if (!won) fails.push(n + 1);
  }
  assert.deepStrictEqual(fails, [], 'bitirilemeyen seviyeler');
});

test('günlük bulmaca tarihe göre sabit, tarihler arasında farklı', () => {
  const a = Levels.dailyConfig('2026-12-20'), b = Levels.dailyConfig('2026-12-20'), c = Levels.dailyConfig('2026-12-21');
  assert.deepStrictEqual(a, b);
  const sa = Core.createGame(a), sc = Core.createGame(c);
  assert.notStrictEqual(Core.encodeBoard(sa), Core.encodeBoard(sc));
  assert.strictEqual(a.moves, 20);
});
