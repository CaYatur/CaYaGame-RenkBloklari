/*
 * Renk Blokları: kampanya bölümleri ve seviyeleri.
 * Her seviye parametrelerden üretilir; hamle sayıları ve yıldız eşikleri tools/calibrate.js ile
 * bilgisayar oyuncusu oynatılarak ayarlanmış, CAL tablosunda saklanır.
 */
(function (root, factory) {
  var api = factory(root.RBCore || (typeof require === 'function' ? require('./core.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RBLevels = api;
})(typeof self !== 'undefined' ? self : this, function (Core) {
  'use strict';

  var R = 1, Y = 2, B = 4, O = 3, G = 6, P = 5;

  /** Bölümler: tema anahtarı arayüzde renk paletini ve arka planı seçer. */
  var CHAPTERS = [
    { id: 'atelier', theme: 'atelier', levels: 8 },
    { id: 'glacier', theme: 'glacier', levels: 8 },
    { id: 'quarry', theme: 'quarry', levels: 8 },
    { id: 'cavern', theme: 'cavern', levels: 8 },
    { id: 'tower', theme: 'tower', levels: 8 },
  ];

  /*
   * Seviye parametreleri.
   * shape: rect | corners | diamond | cross | hourglass | frame | steps | arch
   * goals: score (puan, CAL'dan), color (renk, sayı), ice, stones, gems (sayı)
   * ice/stones: { n, hp2, pattern } yerleşim, gems: başlangıçta ve toplam
   */
  var PARAMS = [
    // 1. Atölye: karıştırmayı öğren
    { w: 7, h: 7, shape: 'rect', pal: [R, Y, B], sec: 0.25, goals: [{ type: 'color', color: O, need: 12 }], tut: 'mix' },
    { w: 7, h: 7, shape: 'rect', pal: [R, Y, B], sec: 0.35, goals: [{ type: 'color', color: G, need: 12 }, { type: 'color', color: P, need: 12 }], tut: 'secondary' },
    { w: 7, h: 8, shape: 'corners', goals: [{ type: 'score' }], tut: 'white' },
    { w: 8, h: 8, shape: 'rect', goals: [{ type: 'color', color: 7, need: 10 }], tut: 'joker' },
    { w: 8, h: 8, shape: 'diamond', goals: [{ type: 'score' }], tut: 'special' },
    { w: 8, h: 8, shape: 'cross', goals: [{ type: 'color', color: O, need: 18 }, { type: 'color', color: P, need: 18 }] },
    { w: 8, h: 8, shape: 'rect', start: [['p', 3, 7]], goals: [{ type: 'score' }], tut: 'prism' },
    { w: 8, h: 9, shape: 'arch', goals: [{ type: 'color', color: G, need: 24 }, { type: 'color', color: 7, need: 12 }] },
    // 2. Buzul: buzlu bloklar
    { w: 7, h: 8, shape: 'rect', ice: { n: 8, pattern: 'row' }, goals: [{ type: 'ice' }], tut: 'ice' },
    { w: 8, h: 8, shape: 'corners', ice: { n: 12, thick: 4, pattern: 'ring' }, goals: [{ type: 'ice' }], tut: 'ice2' },
    { w: 8, h: 8, shape: 'rect', ice: { n: 14, thick: 6, pattern: 'checker' }, goals: [{ type: 'ice' }, { type: 'color', color: B, need: 18 }] },
    { w: 8, h: 8, shape: 'hourglass', ice: { n: 14, thick: 8, pattern: 'bottom' }, goals: [{ type: 'ice' }] },
    { w: 8, h: 9, shape: 'diamond', ice: { n: 18, thick: 8, pattern: 'random' }, goals: [{ type: 'ice' }, { type: 'score' }] },
    { w: 8, h: 8, shape: 'frame', ice: { n: 18, thick: 10, pattern: 'ring' }, goals: [{ type: 'ice' }] },
    { w: 9, h: 9, shape: 'cross', ice: { n: 20, thick: 12, pattern: 'checker' }, goals: [{ type: 'ice' }, { type: 'color', color: 7, need: 16 }] },
    { w: 9, h: 9, shape: 'rect', ice: { n: 28, thick: 18, pattern: 'bottom' }, goals: [{ type: 'ice' }] },
    // 3. Taş Ocağı: taşlar
    { w: 8, h: 8, shape: 'rect', stones: { n: 8, pattern: 'row' }, goals: [{ type: 'stones' }], tut: 'stone' },
    { w: 8, h: 8, shape: 'corners', stones: { n: 10, hp2: 2, pattern: 'random' }, goals: [{ type: 'stones' }] },
    { w: 8, h: 8, shape: 'rect', stones: { n: 12, hp2: 8, pattern: 'pillars' }, goals: [{ type: 'stones' }], tut: 'stone2' },
    { w: 8, h: 9, shape: 'steps', stones: { n: 12, hp2: 6, pattern: 'random' }, ice: { n: 8, thick: 4, pattern: 'random' }, goals: [{ type: 'stones' }, { type: 'ice' }] },
    { w: 8, h: 8, shape: 'diamond', stones: { n: 14, hp2: 8, pattern: 'ring' }, goals: [{ type: 'stones' }, { type: 'color', color: O, need: 24 }] },
    { w: 9, h: 9, shape: 'rect', stones: { n: 18, hp2: 12, pattern: 'pillars' }, goals: [{ type: 'stones' }] },
    { w: 9, h: 9, shape: 'hourglass', stones: { n: 16, hp2: 10, pattern: 'random' }, goals: [{ type: 'stones' }, { type: 'score' }] },
    { w: 9, h: 9, shape: 'frame', stones: { n: 22, hp2: 16, pattern: 'ring' }, goals: [{ type: 'stones' }] },
    // 4. Kristal Mağarası: kristalleri aşağı indir
    { w: 7, h: 8, shape: 'rect', gems: { start: 2, total: 3 }, goals: [{ type: 'gems', need: 3 }], tut: 'gem' },
    { w: 8, h: 8, shape: 'corners', gems: { start: 2, total: 4 }, goals: [{ type: 'gems', need: 4 }] },
    { w: 8, h: 8, shape: 'rect', gems: { start: 2, total: 5 }, stones: { n: 6, pattern: 'random' }, goals: [{ type: 'gems', need: 5 }] },
    { w: 8, h: 9, shape: 'arch', gems: { start: 3, total: 5 }, ice: { n: 8, pattern: 'checker' }, goals: [{ type: 'gems', need: 5 }, { type: 'ice' }] },
    { w: 8, h: 8, shape: 'diamond', gems: { start: 2, total: 6 }, goals: [{ type: 'gems', need: 6 }, { type: 'color', color: P, need: 20 }] },
    { w: 9, h: 9, shape: 'steps', gems: { start: 3, total: 6 }, stones: { n: 8, hp2: 2, pattern: 'random' }, goals: [{ type: 'gems', need: 6 }] },
    { w: 9, h: 9, shape: 'cross', gems: { start: 3, total: 7 }, ice: { n: 10, pattern: 'ring' }, goals: [{ type: 'gems', need: 7 }, { type: 'ice' }] },
    { w: 9, h: 10, shape: 'rect', gems: { start: 3, total: 6 }, stones: { n: 10, hp2: 4, pattern: 'pillars' }, goals: [{ type: 'gems', need: 6 }, { type: 'stones' }] },
    // 5. Prizma Kulesi: her şey bir arada
    { w: 8, h: 9, shape: 'hourglass', ice: { n: 10, pattern: 'checker' }, stones: { n: 6, pattern: 'random' }, goals: [{ type: 'ice' }, { type: 'stones' }, { type: 'color', color: 7, need: 12 }] },
    { w: 9, h: 9, shape: 'diamond', gems: { start: 2, total: 5 }, ice: { n: 10, pattern: 'random' }, goals: [{ type: 'gems', need: 5 }, { type: 'ice' }, { type: 'score' }] },
    { w: 9, h: 9, shape: 'frame', stones: { n: 12, hp2: 6, pattern: 'ring' }, ice: { n: 10, pattern: 'bottom' }, goals: [{ type: 'stones' }, { type: 'ice' }] },
    { w: 9, h: 10, shape: 'arch', sec: 0.6, ice: { n: 10, thick: 10, pattern: 'bottom' }, goals: [{ type: 'color', color: P, need: 30 }, { type: 'ice' }, { type: 'score' }] },
    { w: 9, h: 9, shape: 'cross', gems: { start: 3, total: 6 }, stones: { n: 10, hp2: 6, pattern: 'pillars' }, goals: [{ type: 'gems', need: 6 }, { type: 'stones' }] },
    { w: 9, h: 10, shape: 'steps', ice: { n: 22, thick: 14, pattern: 'checker' }, goals: [{ type: 'ice' }, { type: 'color', color: G, need: 30 }] },
    { w: 10, h: 10, shape: 'corners', gems: { start: 3, total: 7 }, ice: { n: 12, pattern: 'ring' }, stones: { n: 8, hp2: 8, pattern: 'random' }, goals: [{ type: 'gems', need: 7 }, { type: 'ice' }, { type: 'stones' }] },
    { w: 10, h: 10, shape: 'diamond', ice: { n: 18, thick: 12, pattern: 'checker' }, stones: { n: 14, hp2: 14, pattern: 'ring' }, goals: [{ type: 'ice' }, { type: 'stones' }, { type: 'score' }] },
  ];

  /** tools/calibrate.js çıktısı: [hamle, 2 yıldız, 3 yıldız, puan hedefi]. */
  var CAL = null;
  if (typeof module === 'object' && module.exports) { try { CAL = require('./levels-cal.js'); } catch (e) { CAL = null; } }

  function shapeHole(shape, x, y, w, h) {
    var cx = (w - 1) / 2, cy = (h - 1) / 2;
    var dx = Math.abs(x - cx), dy = Math.abs(y - cy);
    switch (shape) {
      case 'corners': return (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
      case 'diamond': return dx / (w / 2) + dy / (h / 2) > 1.25;
      case 'cross': return dx > w / 4 + 0.6 && dy > h / 4 + 0.6 && (dx + dy) > (w + h) / 4 + 0.5;
      case 'hourglass': return y > 1 && y < h - 2 && dx > (Math.abs(y - cy) + 1) && dx > 1.5;
      case 'frame': return dx < 1 && dy < 1;
      case 'steps': return (x + (h - 1 - y)) < 2 || ((w - 1 - x) + y) < 2;
      case 'arch': return y >= h - 2 && dx < 1.5;
      default: return false;
    }
  }

  function placePattern(cells, w, h, n, pattern, ch, rnd) {
    var cand = [];
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var c = cells[y][x];
      if (c !== '.') continue;
      var ok = true, cx = (w - 1) / 2, cy = (h - 1) / 2;
      switch (pattern) {
        case 'row': ok = y >= h - 3 && y <= h - 2; break;
        case 'bottom': ok = y >= Math.floor(h / 2); break;
        case 'checker': ok = (x + y) % 2 === 0 && y >= 2; break;
        case 'ring': ok = Math.max(Math.abs(x - cx), Math.abs(y - cy)) >= Math.min(w, h) / 2 - 2.2 && Math.max(Math.abs(x - cx), Math.abs(y - cy)) <= Math.min(w, h) / 2 - 0.8 && y >= 2; break;
        case 'pillars': ok = (x === 1 || x === w - 2 || x === Math.floor(w / 2)) && y >= 2; break;
        default: ok = y >= 2;
      }
      if (ok) cand.push([x, y]);
    }
    // Simetrik yerleşim: soldan seçip sağa yansıt.
    var placed = 0;
    while (placed < n && cand.length) {
      var k = Math.floor(rnd() * cand.length);
      var p = cand.splice(k, 1)[0];
      if (cells[p[1]][p[0]] !== '.') continue;
      cells[p[1]][p[0]] = ch; placed++;
      var mx = w - 1 - p[0];
      if (placed < n && mx !== p[0] && cells[p[1]][mx] === '.') { cells[p[1]][mx] = ch; placed++; }
    }
    return placed;
  }

  function buildLayout(p, seed) {
    var st = { rng: Core.hashSeed('layout:' + seed) };
    var rnd = function () { return Core.rand(st); };
    var cells = [];
    for (var y = 0; y < p.h; y++) { var row = []; for (var x = 0; x < p.w; x++) row.push(shapeHole(p.shape, x, y, p.w, p.h) ? ' ' : '.'); cells.push(row); }
    if (p.start) p.start.forEach(function (s) { if (cells[s[2]] && cells[s[2]][s[1]] === '.') cells[s[2]][s[1]] = s[0]; });
    if (p.stones) {
      var hp2 = p.stones.hp2 || 0;
      var n1 = p.stones.n - hp2;
      placePattern(cells, p.w, p.h, hp2, p.stones.pattern, 'X', rnd);
      placePattern(cells, p.w, p.h, n1, p.stones.pattern, 'x', rnd);
    }
    if (p.ice) {
      var thick = p.ice.thick || 0;
      placePattern(cells, p.w, p.h, thick, p.ice.pattern, '#', rnd);
      placePattern(cells, p.w, p.h, p.ice.n - thick, p.ice.pattern, '*', rnd);
    }
    if (p.gems) {
      var gx = [];
      for (var x2 = 0; x2 < p.w; x2++) if (cells[0][x2] === '.' || cells[1][x2] === '.') gx.push(x2);
      for (var g = 0; g < p.gems.start && gx.length; g++) {
        var k = Math.floor(gx.length * (g + 0.5) / p.gems.start);
        var xx = gx[Math.min(k, gx.length - 1)];
        var yy = cells[0][xx] === '.' ? 0 : 1;
        cells[yy][xx] = 'g';
      }
    }
    return cells.map(function (r) { return r.join(''); });
  }

  function count() { return PARAMS.length; }

  /** n: 0'dan başlayan seviye numarası. */
  function levelConfig(n, cal) {
    var p = PARAMS[n];
    if (!p) return null;
    var c = (cal || CAL || [])[n] || [30, 0, 0, 0];
    var seed = 'renk-level-' + (n + 1);
    var chapter = 0, acc = 0;
    for (var i = 0; i < CHAPTERS.length; i++) { if (n < acc + CHAPTERS[i].levels) { chapter = i; break; } acc += CHAPTERS[i].levels; }
    var goals = p.goals.map(function (g) {
      var o = { type: g.type };
      if (g.color) o.color = g.color;
      if (g.need) o.need = g.need;
      if (g.type === 'score') o.need = c[3] || 3000;
      return o;
    });
    var palette = {
      primary: (p.pal || [R, Y, B]).slice(),
      secondary: (p.secPal || (p.pal && p.pal.length < 3 ? [] : [O, G, P])).slice(),
      secondaryRate: p.sec === undefined ? 0.45 : p.sec,
    };
    if (p.pal && p.pal.length === 3 && p.sec !== undefined && p.sec < 0.3) palette.secondary = [O, G, P];
    return {
      n: n, number: n + 1, chapter: chapter, theme: CHAPTERS[chapter].theme, tut: p.tut || null,
      mode: 'level', seed: seed, w: p.w, h: p.h, layout: buildLayout(p, seed), moves: c[0], palette: palette, goals: goals,
      stars: [0, c[1], c[2]], gems: p.gems ? p.gems.total : 0, gemsOnBoard: 3,
    };
  }

  /** Günlük bulmaca: herkes için aynı tahta (UTC tarihine göre). */
  function dailyConfig(dateStr) {
    var st = { rng: Core.hashSeed('daily:' + dateStr) };
    var shapes = ['rect', 'corners', 'diamond', 'cross', 'hourglass', 'frame', 'steps', 'arch'];
    var shape = shapes[Math.floor(Core.rand(st) * shapes.length)];
    var p = { w: 8, h: 8, shape: shape };
    var r = Core.rand(st);
    if (r < 0.33) p.ice = { n: 8, pattern: 'checker' };
    else if (r < 0.66) p.stones = { n: 6, hp2: 2, pattern: 'random' };
    else { p.ice = { n: 4, pattern: 'random' }; p.stones = { n: 4, pattern: 'random' }; }
    var seed = 'renk-daily-' + dateStr;
    return { mode: 'daily', seed: seed, w: 8, h: 8, layout: buildLayout(p, seed), moves: 20, goals: [], stars: [0, 0, 0], theme: 'daily', date: dateStr };
  }

  function endlessConfig(seed) {
    return { mode: 'endless', seed: seed || ('renk-endless-' + Date.now()), w: 8, h: 9, moves: 25, goals: [], stars: [0, 0, 0], theme: 'endless' };
  }

  /** Yarış ve düello: aynı tohumdan aynı tahta. */
  function versusConfig(seed, moves, mode) {
    return { mode: mode || 'race', seed: seed, w: 8, h: 8, moves: moves || 20, goals: [], stars: [0, 0, 0], theme: 'versus' };
  }

  return {
    CHAPTERS: CHAPTERS, PARAMS: PARAMS, count: count, levelConfig: levelConfig, buildLayout: buildLayout,
    dailyConfig: dailyConfig, endlessConfig: endlessConfig, versusConfig: versusConfig,
    setCalibration: function (c) { CAL = c; },
  };
});
