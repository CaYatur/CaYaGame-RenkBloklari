'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Core = require('../js/core.js');

function board(rows, extra) {
  // rows: harf dizileri. r y b o g p w = renkler, x/X taş, * buzlu kırmızı, g kristal yerine 'k', ' ' delik
  const map = { r: 1, y: 2, b: 4, o: 3, g: 6, p: 5, w: 7 };
  const st = Core.createGame(Object.assign({ w: rows[0].length, h: rows.length, seed: 'test', moves: 10, palette: { primary: [1, 2, 4], secondary: [3, 6, 5], secondaryRate: 0.45 } }, extra));
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const i = y * st.w + x;
    st.holes[i] = ch === ' ' ? 1 : 0;
    if (ch === ' ') st.cells[i] = null;
    else if (ch === 'x' || ch === 'X') st.cells[i] = { id: 1000 + i, k: 'x', hp: ch === 'X' ? 2 : 1 };
    else if (ch === 'k') st.cells[i] = { id: 1000 + i, k: 'g' };
    else if (ch === 'P') st.cells[i] = { id: 1000 + i, k: 'p' };
    else if (ch === '*') st.cells[i] = { id: 1000 + i, k: 'b', c: 1, ice: 1 };
    else st.cells[i] = { id: 1000 + i, k: 'b', c: map[ch] };
  }));
  return st;
}

test('renk karışımı bit maskesiyle', () => {
  assert.strictEqual(Core.mixColor(Core.R, Core.Y), Core.O);
  assert.strictEqual(Core.mixColor(Core.Y, Core.B), Core.G);
  assert.strictEqual(Core.mixColor(Core.R, Core.B), Core.P);
  assert.strictEqual(Core.mixColor(Core.O, Core.B), Core.W);
  assert.strictEqual(Core.mixColor(Core.G, Core.R), Core.W);
  assert.strictEqual(Core.mixColor(Core.P, Core.Y), Core.W);
  assert.strictEqual(Core.mixColor(Core.R, Core.O), 0, 'ortak renk karışmaz');
  assert.strictEqual(Core.mixColor(Core.R, Core.R), 0);
  assert.strictEqual(Core.mixColor(Core.W, Core.R), 0);
});

test('yeni oyun hazır grupsuz başlar ve hamlesi vardır', () => {
  for (let k = 0; k < 30; k++) {
    const st = Core.createGame({ seed: 's' + k, moves: 20 });
    assert.strictEqual(Core.findGroups(st).length, 0);
    assert.ok(Core.validMoves(st).length > 0);
  }
});

test('aynı tohum aynı oyunu verir (yarış ve günlük için)', () => {
  const a = Core.createGame({ seed: 'same', moves: 20 }), b = Core.createGame({ seed: 'same', moves: 20 });
  assert.deepStrictEqual(a.cells, b.cells);
  for (let k = 0; k < 8; k++) {
    const m = Core.validMoves(a)[0];
    Core.applyMove(a, m[0], m[1]); Core.applyMove(b, m[0], m[1]);
  }
  assert.strictEqual(a.score, b.score);
  assert.deepStrictEqual(Core.encodeBoard(a), Core.encodeBoard(b));
});

test('dörtlü grup patlar, üçlü patlamaz', () => {
  const st = board(['rryb', 'bgpy', 'gpbg', 'pygp']);
  // (2,0) sarı ile (3,0) mavi karışırsa yeşil olur: yeşil grubu yok, patlama yok
  const r0 = Core.findGroups(st); assert.strictEqual(r0.length, 0);
  const st2 = board(['rrry', 'bgpb', 'gpbg', 'pygp']);
  // r r r + y: sarı ile alttaki mavi karışır → yeşil; kırmızı üçlü patlamaz
  assert.strictEqual(Core.findGroups(st2).length, 0);
  st2.cells[3].c = 1; // dört kırmızı
  assert.strictEqual(Core.findGroups(st2).length, 1);
});

test('karışım hamlesi grubu patlatır ve puan verir', () => {
  const st = board([
    'ooyb',
    'bgrp',
    'gpbg',
    'pyrp',
  ], { mode: 'race' });
  // (2,1) kırmızı ile (2,0) sarı → turuncu: o o o(2,0) + (2,1) turuncu = 4 turuncu
  const res = Core.applyMove(st, 2, 6);
  assert.ok(res.ok);
  assert.ok(res.cascades >= 1);
  assert.ok(st.score > 0);
  assert.strictEqual(st.movesLeft, 9);
  assert.strictEqual(res.steps[0].type, 'mix');
  assert.ok(res.steps.some((s) => s.type === 'burst'));
  assert.strictEqual(Core.findGroups(st).length, 0, 'hamleden sonra tahta durgun');
});

test('beyaz joker her renk grubuna katılır', () => {
  const st = board(['rrwr', 'bgpb', 'gpbg', 'pygp']);
  const g = Core.findGroups(st);
  assert.strictEqual(g.length, 1);
  assert.strictEqual(g[0].cells.length, 4);
});

test('geçersiz karışımlar reddedilir', () => {
  const st = board(['rory', 'bgpb', 'x*kg', 'pygp'], { mode: 'race' });
  assert.strictEqual(Core.canMix(st, 0, 1), false, 'kırmızı+turuncu');
  assert.strictEqual(Core.canMix(st, 0, 2), false, 'komşu değil');
  assert.strictEqual(Core.canMix(st, 4, 8), false, 'taş karışmaz');
  assert.strictEqual(Core.canMix(st, 5, 9), false, 'buzlu blok karışmaz');
  assert.strictEqual(Core.canMix(st, 6, 10), false, 'kristal karışmaz');
  assert.strictEqual(Core.applyMove(st, 0, 1).ok, false);
});

test('5li grup çizgi, 6lı bomba, 7li prizma bırakır', () => {
  const sizes = { 5: ['h', 'v'], 6: ['bomb'], 7: ['p'] };
  for (const n of [5, 6, 7]) {
    // Üst sıra: n-2 turuncu ve bir kırmızı; kırmızının altındaki sarıyla karışınca n turuncu olur.
    const top = 'o'.repeat(n - 2) + 'rb';
    const second = 'gpgpgpgp'.slice(0, n - 2) + 'yg';
    const third = 'pbpbpbpb'.slice(0, n);
    const st = board([top, second, third], { mode: 'race' });
    const res = Core.applyMove(st, n - 2, n - 2 + n);
    assert.ok(res.ok, 'hamle geçerli');
    const burst = res.steps.find((s) => s.type === 'burst');
    assert.ok(burst, 'patlama var');
    assert.strictEqual(burst.groups[0].size, n);
    assert.ok(burst.created.length >= 1, n + "'li grup özel blok bırakır");
    assert.ok(sizes[n].indexOf(burst.created[0].kind) >= 0, n + ': ' + burst.created[0].kind);
  }
});

test('prizma bir renkle karışınca o rengin hepsi patlar', () => {
  const st = board(['Pbrb', 'rgrb', 'gbgr', 'bgbp'], { mode: 'race' });
  const blues = st.cells.filter((c) => c && c.k === 'b' && c.c === 4).length;
  const res = Core.applyMove(st, 0, 1);
  assert.ok(res.ok);
  const burst = res.steps.find((s) => s.type === 'burst');
  assert.ok(burst.removed.filter((r) => r.c === 4).length >= blues);
  assert.strictEqual(st.stats.prisms, 1);
});

test('patlama yanındaki taşı ve buzu etkiler', () => {
  const st = board([
    'ooyb',
    'xbr*',
    'gpbg',
    'pygp',
  ], { goals: [{ type: 'stones' }, { type: 'ice' }] });
  st.goals.forEach((g) => { g.total = Core.remaining(st, g.type); });
  const res = Core.applyMove(st, 2, 6); // turuncu dörtlü üst satırda
  assert.ok(res.ok);
  const burst = res.steps.find((s) => s.type === 'burst');
  assert.ok(burst.stones.length >= 1, 'taş vuruldu');
});

test('kristal en alt sıraya inince toplanır', () => {
  const st = board([
    'kbry',
    'ooyb',
    'gpbg',
    'pygp',
  ], { goals: [{ type: 'gems', need: 1 }] });
  st.gems = { total: 1, spawned: 1, maxOnBoard: 2 };
  // kristali alta indirmek için altındaki blokların patlaması gerekir; doğrudan yerçekimini sınayalım:
  st.cells[4] = null; st.cells[8] = null; st.cells[12] = null;
  const m = Core.validMoves(st)[0];
  Core.applyMove(st, m[0], m[1]);
  assert.strictEqual(st.stats.gems, 1);
});

test('kampanya: hedefler bitince kalan hamle bonus olur ve oyun biter', () => {
  const st = board(['ooyb', 'bgrp', 'gpbg', 'pyrp'], { goals: [{ type: 'color', color: 3, need: 4 }], stars: [0, 100, 200] });
  const res = Core.applyMove(st, 2, 6);
  assert.ok(res.ok);
  assert.ok(st.over && st.result.win);
  assert.strictEqual(st.leftoverBonus, 9 * 120);
  assert.ok(st.result.stars >= 1);
});

test('hamleler biterse kaybedilir', () => {
  const st = Core.createGame({ seed: 'lose', moves: 1, goals: [{ type: 'color', color: 7, need: 999 }] });
  const m = Core.validMoves(st)[0];
  Core.applyMove(st, m[0], m[1]);
  assert.ok(st.over);
  assert.strictEqual(st.result.win, false);
});

test('sonsuz kipte taş düşer ve oyun hamleler bitince sona erer', () => {
  const st = Core.createGame({ seed: 'endless', mode: 'endless', moves: 30, w: 8, h: 9 });
  let stones = 0;
  while (!st.over) {
    const m = Core.validMoves(st)[0];
    const r = Core.applyMove(st, m[0], m[1]);
    stones += r.steps.filter((s) => s.type === 'stones').length;
    assert.ok(st.movesUsed < 400);
  }
  assert.ok(stones > 0);
});

test('saldırı taş ekler, tahta oynanabilir kalır', () => {
  const st = Core.createGame({ seed: 'atk', mode: 'race', moves: 20 });
  const steps = Core.receiveAttack(st, 3);
  assert.strictEqual(steps[0].type, 'stones');
  assert.strictEqual(steps[0].at.length, 3);
  assert.ok(Core.validMoves(st).length > 0);
  assert.strictEqual(Core.attackPower({ ok: true, cascades: 3, biggest: 6, specials: 0 }), 3);
});

test('tahta kodlama ve çözme', () => {
  const st = Core.createGame({ seed: 'enc', moves: 5, layout: ['x.*.', '.g..', '  ..', 'X..p'], w: 4, h: 4 });
  const s = Core.encodeBoard(st);
  assert.strictEqual(s.length, 16);
  const d = Core.decodeBoard(s, 4);
  assert.strictEqual(d.cells[0].k, 'x');
  assert.ok(d.cells[2].ice);
  assert.strictEqual(d.cells[5].k, 'g');
  assert.ok(d.cells[8].hole);
  assert.strictEqual(d.cells[12].hp, 2);
  assert.strictEqual(d.cells[15].k, 'p');
});

test('rastgele 300 hamle boyunca tahta tutarlı kalır', () => {
  const st = Core.createGame({ seed: 'fuzz', mode: 'endless', moves: 1000, layout: ['  ....  ', ' ...... ', '..x..*..', '........', '..*..x..', '........', ' ...... ', '  ....  '] });
  const ids = new Set();
  for (let k = 0; k < 300 && !st.over; k++) {
    const ms = Core.validMoves(st);
    assert.ok(ms.length > 0, 'oyun sürerken hamle var');
    const m = ms[(k * 7919) % ms.length];
    const r = Core.applyMove(st, m[0], m[1]);
    assert.ok(r.ok);
    assert.strictEqual(Core.findGroups(st).length, 0);
    ids.clear();
    st.cells.forEach((c, i) => {
      if (st.holes[i]) assert.strictEqual(c, null, 'delikte parça yok');
      if (c) { assert.ok(!ids.has(c.id), 'kimlik tekil'); ids.add(c.id); }
    });
  }
});
