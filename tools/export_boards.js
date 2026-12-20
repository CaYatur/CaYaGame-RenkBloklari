#!/usr/bin/env node
// Ekran görüntüleri için örnek tahtalar üretir (tools/make_art.py okur).
'use strict';
const Core = require('../js/core.js');
const Levels = require('../js/levels.js');
function play(cfg, n) {
  const st = Core.createGame(cfg);
  for (let i = 0; i < n && !st.over; i++) { const m = Core.bestMove(st); if (!m) break; Core.applyMove(st, m[0], m[1]); }
  return st;
}
function out(st, extra) {
  return Object.assign({ w: st.w, h: st.h, holes: st.holes, cells: st.cells, score: st.score, moves: st.movesLeft, goals: Core.goalProgress(st) }, extra);
}
const a = Levels.levelConfig(13); const sa = play(a, 3);
const b = Levels.levelConfig(31); const sb = play(b, 4);
const c = Levels.endlessConfig('shot-endless'); const sc = play(c, 9);
const d = Levels.levelConfig(39); const sd = play(d, 2);
// Seçim ve önizleme gösterimi için bir hamle bul
const sel = Core.validMoves(sc)[0];
process.stdout.write(JSON.stringify({ boards: [
  out(sa, { theme: 'glacier', title: 'Seviye 14', sub: 'Buzul', titleEn: 'Level 14', subEn: 'Glacier', stars: a.stars }),
  out(sb, { theme: 'cavern', title: 'Seviye 32', sub: 'Kristal Mağarası', titleEn: 'Level 32', subEn: 'Crystal Cavern', stars: b.stars }),
  out(sc, { theme: 'endless', title: 'Sonsuz', sub: '', titleEn: 'Endless', subEn: '', sel: sel }),
  out(sd, { theme: 'tower', title: 'Seviye 40', sub: 'Prizma Kulesi', titleEn: 'Level 40', subEn: 'Prism Tower', stars: d.stars }),
] }));
