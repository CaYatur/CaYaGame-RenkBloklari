/*
 * Renk Blokları: oyun mantığı (arayüzden bağımsız, tarayıcıda ve Node'da çalışır).
 *
 * Renkler bit maskesidir: Kırmızı 1, Sarı 2, Mavi 4.
 * Yan yana iki blok karıştırılır: ortak bitleri yoksa ikisi de a|b olur.
 *   Kırmızı + Sarı = Turuncu (3), Sarı + Mavi = Yeşil (6), Kırmızı + Mavi = Mor (5)
 *   Ara renk + tümleyeni (Turuncu + Mavi gibi) = Beyaz (7). Beyaz jokerdir: her renk grubuna katılır.
 * Aynı renkten 4 ya da daha çok bitişik blok patlar (5: çizgi, 6: bomba, 7+: prizma doğar). Patlama düşüşleri ve yeni zincirleri tetikler.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RBCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var R = 1, Y = 2, B = 4, O = 3, G = 6, P = 5, W = 7;
  var COLORS = [R, Y, B, O, G, P, W];
  var PRIMARIES = [R, Y, B];
  var SECONDARIES = [O, G, P];
  var COLOR_KEYS = { 1: 'red', 2: 'yellow', 4: 'blue', 3: 'orange', 6: 'green', 5: 'purple', 7: 'white' };
  var MIN_GROUP = 4;

  // ------------------------------------------------------------------ rastgele
  function hashSeed(str) {
    str = String(str);
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  /** mulberry32: durum tek bir sayıdır, böylece oyun durumu JSON'a yazılabilir. */
  function rand(st) {
    st.rng = (st.rng + 0x6D2B79F5) >>> 0;
    var t = st.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function randInt(st, n) { return Math.floor(rand(st) * n); }

  // ------------------------------------------------------------------ yardımcılar
  function mixColor(a, b) { return (a & b) === 0 ? (a | b) : 0; }
  function isPrimary(c) { return c === R || c === Y || c === B; }
  function bits(c) { return (c & 1) + ((c >> 1) & 1) + ((c >> 2) & 1); }
  function idx(st, x, y) { return y * st.w + x; }
  function inside(st, x, y) { return x >= 0 && y >= 0 && x < st.w && y < st.h && !st.holes[y * st.w + x]; }
  function neighbors(st, i) {
    var x = i % st.w, y = (i / st.w) | 0, out = [];
    if (inside(st, x - 1, y)) out.push(i - 1);
    if (inside(st, x + 1, y)) out.push(i + 1);
    if (inside(st, x, y - 1)) out.push(i - st.w);
    if (inside(st, x, y + 1)) out.push(i + st.w);
    return out;
  }
  function adjacent(st, a, b) {
    var ax = a % st.w, ay = (a / st.w) | 0, bx = b % st.w, by = (b / st.w) | 0;
    return Math.abs(ax - bx) + Math.abs(ay - by) === 1 && inside(st, ax, ay) && inside(st, bx, by);
  }
  /** Hareket eden parça: buzsuz blok, prizma ya da kristal. */
  function isMovable(c) { return !!c && (c.k === 'g' || c.k === 'p' || (c.k === 'b' && !c.ice)); }
  /** Sabit parça: düşmeyi durdurur (taş ve buzlu blok). */
  function isFixed(c) { return !!c && (c.k === 'x' || (c.k === 'b' && c.ice)); }
  function isFree(c) { return !!c && c.k === 'b' && !c.ice; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function newBlock(st, c, extra) {
    var b = { id: ++st.nextId, k: 'b', c: c };
    if (extra) for (var k in extra) b[k] = extra[k];
    return b;
  }

  function spawnColor(st) {
    var pal = st.palette;
    if (pal.secondary.length && rand(st) < pal.secondaryRate) return pal.secondary[randInt(st, pal.secondary.length)];
    return pal.primary[randInt(st, pal.primary.length)];
  }

  function spawnPiece(st) {
    if (st.gems && st.gems.spawned < st.gems.total) {
      var onBoard = 0;
      for (var i = 0; i < st.cells.length; i++) if (st.cells[i] && st.cells[i].k === 'g') onBoard++;
      if (onBoard < (st.gems.maxOnBoard || 2) && rand(st) < 0.22) { st.gems.spawned++; return { id: ++st.nextId, k: 'g' }; }
    }
    return newBlock(st, spawnColor(st));
  }

  // ------------------------------------------------------------------ gruplar
  /** Patlayacak grupları bulur. Beyaz her renge katılır; yalnız beyazlardan da grup olur. */
  function findGroups(st) {
    var groups = [], seen = {};
    var n = st.cells.length;
    var colorsPresent = {};
    for (var i = 0; i < n; i++) { var c = st.cells[i]; if (isFree(c)) colorsPresent[c.c] = 1; }
    for (var ci = 0; ci < COLORS.length; ci++) {
      var col = COLORS[ci];
      if (!colorsPresent[col]) continue;
      var visited = new Uint8Array(n);
      for (var s = 0; s < n; s++) {
        var cell = st.cells[s];
        if (visited[s] || !isFree(cell) || cell.c !== col) continue;
        var stack = [s], comp = []; visited[s] = 1;
        while (stack.length) {
          var cur = stack.pop(); comp.push(cur);
          var nb = neighbors(st, cur);
          for (var k = 0; k < nb.length; k++) {
            var j = nb[k], cj = st.cells[j];
            if (visited[j] || !isFree(cj)) continue;
            if (cj.c === col || cj.c === W) { visited[j] = 1; stack.push(j); }
          }
        }
        if (comp.length >= MIN_GROUP) {
          comp.sort(function (a, b) { return a - b; });
          var key = comp.join(',');
          if (!seen[key]) { seen[key] = 1; groups.push({ color: col, cells: comp }); }
        }
      }
    }
    return groups;
  }

  // ------------------------------------------------------------------ hamleler
  function canMix(st, a, b) {
    if (a === b || !adjacent(st, a, b)) return false;
    var ca = st.cells[a], cb = st.cells[b];
    if (!ca || !cb) return false;
    if (ca.k === 'p' && (cb.k === 'p' || isFree(cb))) return true;
    if (cb.k === 'p' && isFree(ca)) return true;
    if (!isFree(ca) || !isFree(cb)) return false;
    return mixColor(ca.c, cb.c) !== 0;
  }

  function validMoves(st) {
    var out = [];
    for (var y = 0; y < st.h; y++) for (var x = 0; x < st.w; x++) {
      var i = idx(st, x, y);
      if (!inside(st, x, y)) continue;
      if (x + 1 < st.w && canMix(st, i, i + 1)) out.push([i, i + 1]);
      if (y + 1 < st.h && canMix(st, i, i + st.w)) out.push([i, i + st.w]);
    }
    return out;
  }

  function addScore(st, n) { st.score += n; return n; }

  function goalCount(st, type, color, amount) {
    for (var i = 0; i < st.goals.length; i++) {
      var g = st.goals[i];
      if (g.type !== type) continue;
      if (type === 'color' && g.color !== color) continue;
      g.have = Math.min(g.need === undefined ? Infinity : g.need, (g.have || 0) + amount);
    }
  }

  /** Ortadaki hücre etrafında patlama alanı. */
  function areaFor(st, i, kind) {
    var x = i % st.w, y = (i / st.w) | 0, out = [];
    if (kind === 'row') { for (var xx = 0; xx < st.w; xx++) if (inside(st, xx, y)) out.push(idx(st, xx, y)); }
    else if (kind === 'col') { for (var yy = 0; yy < st.h; yy++) if (inside(st, x, yy)) out.push(idx(st, x, yy)); }
    else if (kind === 'bomb') {
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) if (inside(st, x + dx, y + dy)) out.push(idx(st, x + dx, y + dy));
    } else if (kind === 'bigbomb') {
      for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++) if (Math.abs(dx2) + Math.abs(dy2) <= 3 && inside(st, x + dx2, y + dy2)) out.push(idx(st, x + dx2, y + dy2));
    }
    return out;
  }

  function mostCommonColor(st, exclude) {
    var cnt = {}, best = 0, bestC = 0;
    for (var i = 0; i < st.cells.length; i++) {
      var c = st.cells[i];
      if (isFree(c) && !(exclude && exclude[i])) { cnt[c.c] = (cnt[c.c] || 0) + 1; if (cnt[c.c] > best || (cnt[c.c] === best && c.c < bestC)) { best = cnt[c.c]; bestC = c.c; } }
    }
    return bestC;
  }

  /**
   * Bir dalga: verilen hücreleri patlatır, özel blokları zincirler, taş ve buzlara vurur.
   * keep: yerinde yeni özel blok doğacak hücreler (silinmez, sonra dönüştürülür).
   */
  function blastWave(st, seedCells, keep, level, step) {
    var burst = {}, order = [];
    var queue = seedCells.slice();
    var triggered = {};
    var stonesHit = {}, iceHit = {};
    var effects = [];
    function addBurst(i) {
      if (burst[i]) return;
      var c = st.cells[i];
      if (!c) return;
      if (c.k === 'x') { stonesHit[i] = (stonesHit[i] || 0) + 1; return; }
      if (c.k === 'b' && c.ice) { iceHit[i] = 1; return; }
      if (c.k === 'g') return;
      burst[i] = 1; order.push(i); queue.push(i);
    }
    seedCells.forEach(function (i) { if (!burst[i] && st.cells[i] && (isFree(st.cells[i]) || st.cells[i].k === 'p')) { burst[i] = 1; order.push(i); } });
    var qi = 0;
    while (qi < queue.length) {
      var i = queue[qi++];
      var c = st.cells[i];
      if (!c || triggered[i] || keep[i]) continue;
      if (c.k === 'p') {
        if (c.used) continue;
        triggered[i] = 1;
        var col = mostCommonColor(st, burst);
        effects.push({ kind: 'prism', at: i, color: col });
        for (var j = 0; j < st.cells.length; j++) if (isFree(st.cells[j]) && st.cells[j].c === col) addBurst(j);
        continue;
      }
      if (c.s) {
        triggered[i] = 1;
        var kind = c.s === 'h' ? 'row' : c.s === 'v' ? 'col' : 'bomb';
        effects.push({ kind: kind, at: i, color: c.c });
        areaFor(st, i, kind).forEach(addBurst);
        addScore(st, 50 * Math.min(level, 4));
      }
    }
    // Patlayan hücrelerin komşuları: taşa bir vuruş, buzu çöz.
    order.forEach(function (i) {
      neighbors(st, i).forEach(function (j) {
        var cj = st.cells[j];
        if (!cj || burst[j]) return;
        if (cj.k === 'x') stonesHit[j] = Math.max(stonesHit[j] || 0, 1);
        else if (cj.k === 'b' && cj.ice) iceHit[j] = 1;
      });
    });
    var removed = [];
    var colorTally = {};
    order.forEach(function (i) {
      if (keep[i]) return;
      var c = st.cells[i];
      if (!c) return;
      removed.push({ i: i, id: c.id, k: c.k, c: c.c || 0, s: c.s || null });
      if (c.k === 'b') colorTally[c.c] = (colorTally[c.c] || 0) + 1;
      st.cells[i] = null;
    });
    var stones = [];
    Object.keys(stonesHit).forEach(function (k) {
      var i = +k, c = st.cells[i];
      if (!c || c.k !== 'x') return;
      c.hp -= stonesHit[k];
      if (c.hp <= 0) { st.cells[i] = null; stones.push({ i: i, id: c.id, broken: true }); addScore(st, 40); goalCount(st, 'stones', null, 1); st.stats.stones++; }
      else stones.push({ i: i, id: c.id, broken: false, hp: c.hp });
    });
    var ice = [];
    Object.keys(iceHit).forEach(function (k) {
      var i = +k, c = st.cells[i];
      if (!c || c.k !== 'b' || !c.ice) return;
      c.ice--;
      addScore(st, 25);
      if (c.ice <= 0) { delete c.ice; ice.push({ i: i, id: c.id, broken: true }); goalCount(st, 'ice', null, 1); st.stats.ice++; }
      else ice.push({ i: i, id: c.id, broken: false, left: c.ice });
    });
    Object.keys(colorTally).forEach(function (k) { goalCount(st, 'color', +k, colorTally[k]); st.stats.blocks += colorTally[k]; });
    var pts = 0, mult = Math.min(level, 4);
    removed.forEach(function () { pts += 10 * mult; });
    addScore(st, pts);
    step.removed = step.removed.concat(removed);
    step.stones = step.stones.concat(stones);
    step.ice = step.ice.concat(ice);
    step.effects = step.effects.concat(effects);
    return removed.length + stones.length + ice.length;
  }

  /** Yerçekimi ve doldurma. Delikler geçilebilir; taş ve buzlu blok sütunu böler. */
  function gravity(st, step) {
    var moves = [], spawns = [];
    for (var x = 0; x < st.w; x++) {
      var segEnd = st.h - 1;
      for (var y = st.h - 1; y >= -1; y--) {
        var boundary = y === -1 || (!st.holes[idx(st, x, y)] && isFixed(st.cells[idx(st, x, y)]));
        if (!boundary) continue;
        // segment: y+1 .. segEnd
        var slots = [], pieces = [];
        for (var yy = segEnd; yy > y; yy--) {
          var i = idx(st, x, yy);
          if (st.holes[i]) continue;
          slots.push(i);
          if (st.cells[i] && isMovable(st.cells[i])) pieces.push(i);
        }
        var open = y === -1;
        var si = 0;
        for (var p = 0; p < pieces.length; p++) {
          var from = pieces[p], to = slots[si++];
          if (from !== to) { st.cells[to] = st.cells[from]; st.cells[from] = null; moves.push({ id: st.cells[to].id, from: from, to: to }); }
        }
        for (; si < slots.length; si++) {
          var t = slots[si];
          st.cells[t] = null;
          if (open) {
            var piece = spawnPiece(st);
            st.cells[t] = piece;
            // Yeni bloklar çoğunlukla hazır grup kurmasın; zincirler düşüşten gelsin.
            if (piece.k === 'b') for (var tr = 0; tr < 6 && wouldGroup(st, t); tr++) piece.c = spawnColor(st);
            spawns.push({ id: piece.id, to: t, order: si - pieces.length, cell: clone(piece) });
          }
        }
        segEnd = y - 1;
      }
    }
    step.moves = (step.moves || []).concat(moves);
    step.spawns = (step.spawns || []).concat(spawns);
    return moves.length + spawns.length;
  }

  function bottomOf(st, x) {
    for (var y = st.h - 1; y >= 0; y--) if (!st.holes[idx(st, x, y)]) return idx(st, x, y);
    return -1;
  }

  function collectGems(st, step) {
    var got = [];
    for (var x = 0; x < st.w; x++) {
      var i = bottomOf(st, x);
      if (i >= 0 && st.cells[i] && st.cells[i].k === 'g') {
        got.push({ i: i, id: st.cells[i].id });
        st.cells[i] = null;
        addScore(st, 150); goalCount(st, 'gems', null, 1); st.stats.gems++;
      }
    }
    step.gems = (step.gems || []).concat(got);
    return got.length;
  }

  /** Karışık tahtada hamle kalmadıysa serbest blokları yeniden dağıtır. */
  function shuffleIfStuck(st, steps) {
    if (validMoves(st).length) return false;
    var free = [];
    for (var i = 0; i < st.cells.length; i++) if (isFree(st.cells[i]) && !st.cells[i].s) free.push(i);
    if (free.length < 2) return false;
    for (var tries = 0; tries < 60; tries++) {
      var colors = free.map(function (i) { return st.cells[i].c; });
      if (tries > 20) colors = colors.map(function (c, n) { return n % 3 === 0 ? PRIMARIES[randInt(st, 3)] : c; });
      for (var k = colors.length - 1; k > 0; k--) { var r = randInt(st, k + 1); var t = colors[k]; colors[k] = colors[r]; colors[r] = t; }
      free.forEach(function (i, n) { st.cells[i].c = colors[n]; });
      if (!findGroups(st).length && validMoves(st).length) break;
    }
    steps.push({ type: 'shuffle', board: snapshot(st) });
    return true;
  }

  function snapshot(st) { return st.cells.map(function (c) { return c ? clone(c) : null; }); }

  /**
   * Hamleyi uygular. Dönüş: { ok, steps, gained, cascades }.
   * steps her aşamanın sonundaki tahtayı taşır; arayüz bunları sırayla canlandırır.
   */
  function applyMove(st, a, b) {
    if (st.over || !canMix(st, a, b)) return { ok: false };
    var steps = [];
    steps.push = function (step) { step.score = st.score; return Array.prototype.push.call(this, step); };
    var scoreBefore = st.score;
    var ca = st.cells[a], cb = st.cells[b];
    var horizontal = Math.abs(a - b) === 1;
    st.movesUsed++;
    if (st.movesLeft !== null) st.movesLeft--;
    var level = 1, cascades = 0, specialsMade = 0, biggest = 0;
    var mixStep = { type: 'mix', a: a, b: b, ida: ca.id, idb: cb.id, from: [ca.c || 0, cb.c || 0], removed: [], stones: [], ice: [], effects: [] };

    if (ca.k === 'p' || cb.k === 'p') {
      var prismAt = ca.k === 'p' ? a : b, other = prismAt === a ? b : a;
      var oc = st.cells[other];
      var targets = [];
      if (oc.k === 'p') {
        mixStep.effects.push({ kind: 'prism2', at: prismAt });
        for (var i = 0; i < st.cells.length; i++) if (st.cells[i] && (isFree(st.cells[i]) || st.cells[i].k === 'p')) { targets.push(i); if (st.cells[i].k === 'p') st.cells[i].used = 1; }
        st.stats.prismCombo++;
      } else {
        mixStep.effects.push({ kind: 'prism', at: prismAt, color: oc.c });
        for (var j = 0; j < st.cells.length; j++) if (isFree(st.cells[j]) && st.cells[j].c === oc.c) targets.push(j);
        targets.push(prismAt);
      }
      st.stats.prisms++;
      mixStep.to = [0, 0];
      steps.push(mixStep);
      var pstep = { type: 'burst', level: level, removed: [], stones: [], ice: [], effects: [], created: [] };
      var triggeredPrism = {}; triggeredPrism[prismAt] = 1;
      // Prizmanın kendisi zincirde yeniden tetiklenmesin.
      st.cells[prismAt].used = 1;
      blastWave(st, targets, {}, level, pstep);
      pstep.board = snapshot(st);
      steps.push(pstep);
      cascades = 1;
    } else {
      var mixed = mixColor(ca.c, cb.c);
      ca.c = mixed; cb.c = mixed;
      if (mixed === W) st.stats.whites += 2;
      mixStep.to = [mixed, mixed];
      mixStep.board = snapshot(st);
      steps.push(mixStep);
      st.stats.mixes++;
    }

    var first = !(ca.k === 'p' || cb.k === 'p');
    for (var guard = 0; guard < 60; guard++) {
      var moved = 0;
      var fstep = { type: 'fall', moves: [], spawns: [], gems: [] };
      if (!first || guard > 0) {
        moved += gravity(st, fstep);
        for (var g2 = 0; g2 < 10; g2++) { var got = collectGems(st, fstep); if (!got) break; moved += got + gravity(st, fstep); }
        if (moved) { fstep.board = snapshot(st); steps.push(fstep); }
      }
      first = false;
      var groups = findGroups(st);
      if (!groups.length) { if (guard > 0 || ca.k === 'p' || cb.k === 'p') break; else break; }
      cascades++;
      var bstep = { type: 'burst', level: level, removed: [], stones: [], ice: [], effects: [], created: [], groups: groups.map(function (g) { return { color: g.color, size: g.cells.length }; }) };
      var seeds = [], keep = {}, created = [];
      groups.forEach(function (g) {
        var size = g.cells.length;
        biggest = Math.max(biggest, size);
        addScore(st, Math.max(0, size - MIN_GROUP) * 30 * Math.min(level, 4));
        g.cells.forEach(function (i) { seeds.push(i); });
        if (size >= 5 && (level === 1 || size >= 6)) {
          var anchor = -1;
          if (level === 1) { if (g.cells.indexOf(a) >= 0) anchor = a; else if (g.cells.indexOf(b) >= 0) anchor = b; }
          if (anchor < 0) anchor = g.cells.reduce(function (best, i) { return i > best ? i : best; }, -1);
          if (keep[anchor] !== undefined) return;
          var kind;
          if (size >= 7) kind = 'p';
          else if (size === 6) kind = 'bomb';
          else {
            var xs = g.cells.map(function (i) { return i % st.w; }), ys = g.cells.map(function (i) { return (i / st.w) | 0; });
            var spanX = Math.max.apply(null, xs) - Math.min.apply(null, xs), spanY = Math.max.apply(null, ys) - Math.min.apply(null, ys);
            kind = level === 1 ? (horizontal ? 'h' : 'v') : (spanX >= spanY ? 'h' : 'v');
          }
          keep[anchor] = kind;
          created.push({ i: anchor, kind: kind, color: g.color === W ? (st.cells[anchor].c) : g.color });
        }
      });
      // Doğacak özel blok zaten özel ise, önce eski etkisi patlasın.
      created = created.filter(function (cr) { var c = st.cells[cr.i]; if (c && c.s) { delete keep[cr.i]; return false; } return true; });
      blastWave(st, seeds, keep, level, bstep);
      created.forEach(function (cr) {
        var old = st.cells[cr.i];
        var id = old ? old.id : ++st.nextId;
        if (cr.kind === 'p') st.cells[cr.i] = { id: id, k: 'p' };
        else st.cells[cr.i] = { id: id, k: 'b', c: cr.color, s: cr.kind === 'bomb' ? 'b' : cr.kind };
        specialsMade++;
        st.stats.specials++;
        bstep.created.push({ i: cr.i, id: id, kind: cr.kind, color: cr.color });
      });
      bstep.board = snapshot(st);
      steps.push(bstep);
      level++;
    }
    // Prizma ile başlayan hamlede ilk düşüş döngüde yapıldı; son kez dengele.
    var tail = { type: 'fall', moves: [], spawns: [], gems: [] };
    var m2 = gravity(st, tail); m2 += collectGems(st, tail);
    if (m2) { gravity(st, tail); tail.board = snapshot(st); steps.push(tail); }
    shuffleIfStuck(st, steps);
    var gained = st.score - scoreBefore;
    // Karıştırma da hamle bulamazsa (taşlarla dolmuş tahta) oyun biter.
    if (!validMoves(st).length) { st.stuck = true; }
    st.stats.bestCascade = Math.max(st.stats.bestCascade, cascades);
    st.stats.biggestGroup = Math.max(st.stats.biggestGroup, biggest);
    st.lastMove = { cascades: cascades, gained: gained, specials: specialsMade, biggest: biggest };
    if (st.mode === 'endless') endlessAfterMove(st, steps);
    if (!st.stuck && !validMoves(st).length) st.stuck = true;
    checkEnd(st);
    if (!st.over && st.stuck) finish(st, st.mode !== 'level');
    return { ok: true, steps: steps, gained: gained, cascades: cascades, specials: specialsMade, biggest: biggest };
  }

  // ------------------------------------------------------------------ sonsuz kip
  function endlessAfterMove(st, steps) {
    var lm = st.lastMove;
    var bonus = Math.max(0, lm.biggest - MIN_GROUP) + Math.max(0, lm.cascades - 1);
    if (bonus) { st.movesLeft += bonus; lm.bonusMoves = bonus; }
    st.endless.untilStone--;
    if (st.endless.untilStone <= 0) {
      st.endless.wave++;
      st.endless.untilStone = Math.max(4, 9 - Math.floor(st.endless.wave / 3));
      var cand = [];
      for (var i = 0; i < st.cells.length; i++) { var c = st.cells[i]; if (isFree(c) && !c.s && ((i / st.w) | 0) < Math.ceil(st.h / 2)) cand.push(i); }
      var count = 1 + Math.floor(st.endless.wave / 5);
      var placed = [];
      for (var n = 0; n < count && cand.length; n++) {
        var k = randInt(st, cand.length), at = cand.splice(k, 1)[0];
        st.cells[at] = { id: st.cells[at].id, k: 'x', hp: st.endless.wave > 6 ? 2 : 1 };
        placed.push(at);
      }
      if (placed.length) { steps.push({ type: 'stones', at: placed, board: snapshot(st) }); shuffleIfStuck(st, steps); }
    }
  }

  // ------------------------------------------------------------------ saldırı (yarış kipi)
  /** Rakipten gelen saldırı: rastgele n serbest blok tek canlı taşa döner. */
  function receiveAttack(st, n) {
    var cand = [];
    for (var i = 0; i < st.cells.length; i++) { var c = st.cells[i]; if (isFree(c) && !c.s) cand.push(i); }
    var placed = [];
    for (var k = 0; k < n && cand.length > 4; k++) {
      var at = cand.splice(randInt(st, cand.length), 1)[0];
      st.cells[at] = { id: st.cells[at].id, k: 'x', hp: 1 };
      placed.push(at);
    }
    var steps = [];
    if (placed.length) steps.push({ type: 'stones', at: placed, board: snapshot(st), score: st.score });
    shuffleIfStuck(st, steps);
    return steps;
  }
  /** Bir hamlenin rakibe gönderdiği taş sayısı. */
  function attackPower(res) {
    if (!res || !res.ok) return 0;
    return Math.max(0, res.cascades - 1) + (res.biggest >= 6 ? 1 : 0) + (res.specials >= 2 ? 1 : 0);
  }

  // ------------------------------------------------------------------ hedefler ve bitiş
  function goalsDone(st) {
    for (var i = 0; i < st.goals.length; i++) {
      var g = st.goals[i];
      if (g.type === 'score') { if (st.score < g.need) return false; }
      else if (g.type === 'stones' || g.type === 'ice') { if (remaining(st, g.type) > 0) return false; }
      else if ((g.have || 0) < g.need) return false;
    }
    return true;
  }
  function remaining(st, type) {
    var n = 0;
    for (var i = 0; i < st.cells.length; i++) {
      var c = st.cells[i];
      if (!c) continue;
      if (type === 'stones' && c.k === 'x') n++;
      if (type === 'ice' && c.k === 'b' && c.ice) n++;
    }
    return n;
  }
  function goalProgress(st) {
    return st.goals.map(function (g) {
      var have, need = g.need;
      if (g.type === 'score') have = st.score;
      else if (g.type === 'stones' || g.type === 'ice') { need = g.total; have = g.total - remaining(st, g.type); }
      else have = g.have || 0;
      return { type: g.type, color: g.color, have: Math.min(have, need), need: need, done: have >= need };
    });
  }
  function starsFor(st) {
    var s = 0;
    for (var i = 0; i < st.stars.length; i++) if (st.score >= st.stars[i]) s = i + 1;
    return s;
  }
  function checkEnd(st) {
    if (st.over) return;
    if (st.mode === 'level') {
      if (goalsDone(st)) { st.won = true; cashOut(st); }
      else if (st.movesLeft <= 0) finish(st, false);
    } else if (st.movesLeft !== null && st.movesLeft <= 0) finish(st, true);
  }
  /** Hedefler tamamlanınca kalan hamleler bonusa döner (kazanınca çağrılır). */
  function finish(st, win) {
    st.over = true;
    st.result = { win: win, score: st.score, stars: win && st.mode === 'level' ? Math.max(1, starsFor(st)) : 0, moves: st.movesUsed };
  }
  /** Kampanyada hedefler tamamlanınca kalan her hamle bonus puana döner. */
  function cashOut(st) {
    if (st.over || !st.won) return 0;
    var bonus = Math.max(0, st.movesLeft) * 120;
    addScore(st, bonus);
    st.leftoverBonus = bonus;
    st.movesLeft = 0;
    finish(st, true);
    return bonus;
  }

  // ------------------------------------------------------------------ kurulum
  /**
   * cfg: { w, h, layout?: [string], moves, palette?: {primary, secondary, secondaryRate}, goals, stars, seed, mode,
   *        stones?, ice?, gems? }
   * layout karakterleri: '.' rastgele blok, ' ' delik, 'x' taş (1), 'X' taş (2), '*' buzlu blok, '#' kalın buz (2), 'g' kristal, 'p' prizma
   */
  function createGame(cfg) {
    var st = {
      v: 1, mode: cfg.mode || 'level', w: cfg.w || 8, h: cfg.h || 8, rng: hashSeed(cfg.seed || 'renk'), nextId: 0,
      score: 0, movesUsed: 0, movesLeft: cfg.moves === undefined ? null : cfg.moves,
      palette: cfg.palette || { primary: PRIMARIES.slice(), secondary: SECONDARIES.slice(), secondaryRate: 0.45 },
      goals: (cfg.goals || []).map(function (g) { return { type: g.type, need: g.need, color: g.color, have: 0 }; }),
      stars: cfg.stars || [0, 0, 0], over: false, won: false,
      stats: { mixes: 0, whites: 0, specials: 0, prisms: 0, prismCombo: 0, stones: 0, ice: 0, gems: 0, blocks: 0, bestCascade: 0, biggestGroup: 0 },
    };
    st.holes = new Array(st.w * st.h).fill(0);
    st.cells = new Array(st.w * st.h).fill(null);
    var layout = cfg.layout || null;
    var gemsInitial = 0;
    for (var y = 0; y < st.h; y++) for (var x = 0; x < st.w; x++) {
      var ch = layout ? (layout[y] || '')[x] || '.' : '.';
      var i = idx(st, x, y);
      if (ch === ' ') { st.holes[i] = 1; continue; }
      if (ch === 'x' || ch === 'X') st.cells[i] = { id: ++st.nextId, k: 'x', hp: ch === 'X' ? 2 : 1 };
      else if (ch === 'g') { st.cells[i] = { id: ++st.nextId, k: 'g' }; gemsInitial++; }
      else if (ch === 'p') st.cells[i] = { id: ++st.nextId, k: 'p' };
      else st.cells[i] = { id: ++st.nextId, k: 'b', c: 0, ice: ch === '*' ? 1 : ch === '#' ? 2 : undefined, s: ch === 'h' || ch === 'v' ? ch : ch === 'b' ? 'b' : undefined };
      if (st.cells[i].ice === undefined) delete st.cells[i].ice;
      if (st.cells[i].s === undefined) delete st.cells[i].s;
    }
    if (cfg.gems) st.gems = { total: cfg.gems, spawned: gemsInitial, maxOnBoard: cfg.gemsOnBoard || 2 };
    // Renkleri, hazır grup olmayacak biçimde yerleştir.
    for (var j = 0; j < st.cells.length; j++) {
      var c = st.cells[j];
      if (!c || c.k !== 'b') continue;
      for (var t = 0; t < 30; t++) { c.c = spawnColor(st); if (!wouldGroup(st, j)) break; }
    }
    for (var tries = 0; tries < 40 && validMoves(st).length < 3; tries++) {
      for (var q = 0; q < st.cells.length; q++) { var cq = st.cells[q]; if (cq && cq.k === 'b' && !cq.s && rand(st) < 0.3) { var old = cq.c; cq.c = PRIMARIES[randInt(st, 3)]; if (wouldGroup(st, q)) cq.c = old; } }
    }
    st.goals.forEach(function (g) { if (g.type === 'stones' || g.type === 'ice') g.total = remaining(st, g.type); });
    if (st.mode === 'endless') st.endless = { untilStone: 9, wave: 0 };
    return st;
  }

  function wouldGroup(st, i) {
    var c = st.cells[i];
    var seen = {}; seen[i] = 1;
    var stack = [i], n = 0;
    while (stack.length) {
      var cur = stack.pop(); n++;
      if (n >= MIN_GROUP) return true;
      neighbors(st, cur).forEach(function (j) {
        var cj = st.cells[j];
        if (seen[j] || !isFree(cj) || !cj.c) return;
        if (cj.c === c.c || cj.c === W || c.c === W) { seen[j] = 1; stack.push(j); }
      });
    }
    return false;
  }

  // ------------------------------------------------------------------ ipucu ve bot
  function evaluate(st, res, weights) {
    if (!res.ok) return -1e9;
    var v = res.gained;
    weights = weights || {};
    st.goals.forEach(function (g) {
      if (g.type === 'stones') v += (g.total - remaining(st, 'stones')) * (weights.stones || 120);
      if (g.type === 'ice') v += (g.total - remaining(st, 'ice')) * (weights.ice || 90);
      if (g.type === 'color' || g.type === 'gems') v += (g.have || 0) * (weights[g.type] || 40);
    });
    // Kristal hedefi: kristallerin aşağıya yaklaşması.
    if (st.gems) for (var i = 0; i < st.cells.length; i++) if (st.cells[i] && st.cells[i].k === 'g') v += ((i / st.w) | 0) * 12;
    v += res.specials * 60;
    return v;
  }
  /** En iyi hamleyi bulur (bir adım ileri bakar). */
  function bestMove(st, weights) {
    var moves = validMoves(st), best = null, bestV = -Infinity;
    for (var k = 0; k < moves.length; k++) {
      var sim = clone(st);
      var res = applyMove(sim, moves[k][0], moves[k][1]);
      var v = evaluate(sim, res, weights) + (rand({ rng: (st.rng + k * 7919) >>> 0 }) * 0.5);
      if (v > bestV) { bestV = v; best = moves[k]; }
    }
    return best;
  }

  // ------------------------------------------------------------------ yarış için sıkıştırılmış tahta
  /** Tahtayı kısa bir metne çevirir: her hücre bir karakter (rakibin küçük tahtası için). */
  function encodeBoard(st) {
    var s = '';
    for (var i = 0; i < st.cells.length; i++) {
      var c = st.cells[i];
      if (st.holes[i]) s += ' ';
      else if (!c) s += '.';
      else if (c.k === 'x') s += c.hp > 1 ? 'X' : 'x';
      else if (c.k === 'g') s += 'g';
      else if (c.k === 'p') s += 'p';
      else s += c.ice ? String.fromCharCode(107 + c.c) : String(c.c);
    }
    return s;
  }
  function decodeBoard(str, w) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (ch === ' ') out.push({ hole: 1 });
      else if (ch === '.') out.push(null);
      else if (ch === 'x' || ch === 'X') out.push({ k: 'x', hp: ch === 'X' ? 2 : 1 });
      else if (ch === 'g' || ch === 'p') out.push({ k: ch });
      else if (ch >= '1' && ch <= '7') out.push({ k: 'b', c: +ch });
      else out.push({ k: 'b', c: ch.charCodeAt(0) - 107, ice: 1 });
    }
    return { w: w, cells: out };
  }

  return {
    R: R, Y: Y, B: B, O: O, G: G, P: P, W: W, COLORS: COLORS, PRIMARIES: PRIMARIES, SECONDARIES: SECONDARIES,
    COLOR_KEYS: COLOR_KEYS, MIN_GROUP: MIN_GROUP,
    hashSeed: hashSeed, rand: rand, mixColor: mixColor, isPrimary: isPrimary, bits: bits,
    createGame: createGame, applyMove: applyMove, canMix: canMix, validMoves: validMoves, findGroups: findGroups,
    goalProgress: goalProgress, goalsDone: goalsDone, starsFor: starsFor, cashOut: cashOut, remaining: remaining,
    bestMove: bestMove, receiveAttack: receiveAttack, attackPower: attackPower,
    encodeBoard: encodeBoard, decodeBoard: decodeBoard, clone: clone, adjacent: adjacent, inside: inside, isFree: isFree,
  };
});
