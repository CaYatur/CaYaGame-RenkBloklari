/*
 * Renk Blokları: tuval (canvas) çizimi ve canlandırma.
 * Oyun mantığından gelen adımları (karıştırma, patlama, düşüş...) sırayla canlandırır.
 */
(function (root) {
  'use strict';

  var PAL = {
    1: { base: '#ef4444', hi: '#f98080', lo: '#a31d1d' },
    2: { base: '#facc15', hi: '#fde67a', lo: '#b27a08' },
    4: { base: '#3b82f6', hi: '#7db0fb', lo: '#1f4fb3' },
    3: { base: '#f9831a', hi: '#fdae66', lo: '#ab5009' },
    6: { base: '#22c55e', hi: '#62dc8f', lo: '#15803d' },
    5: { base: '#a855f7', hi: '#c48afa', lo: '#6b26b0' },
    7: { base: '#f1f1f4', hi: '#ffffff', lo: '#a1a1aa' },
  };
  // Her temanın düz zemini ve zemindeki iri blok izlerinin rengi
  var THEMES = {
    atelier: { bg: '#1c1712', mark: '#241d16' },
    glacier: { bg: '#101a21', mark: '#15222b' },
    quarry: { bg: '#1b1916', mark: '#24211c' },
    cavern: { bg: '#0f1c1a', mark: '#142522' },
    tower: { bg: '#19131f', mark: '#211929' },
    daily: { bg: '#1c1a10', mark: '#252216' },
    endless: { bg: '#1b1219', mark: '#241822' },
    versus: { bg: '#14161d', mark: '#1b1e27' },
    menu: { bg: '#151519', mark: '#1c1c21' },
  };
  var FONT = 'Geist, system-ui, -apple-system, "Segoe UI", sans-serif';

  function mixHex(a, b, t) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
    var r = ((x >> 16) & 255) * (1 - t) + ((y >> 16) & 255) * t;
    var g = ((x >> 8) & 255) * (1 - t) + ((y >> 8) & 255) * t;
    var bl = (x & 255) * (1 - t) + (y & 255) * t;
    return '#' + ((1 << 24) | ((r | 0) << 16) | ((g | 0) << 8) | (bl | 0)).toString(16).slice(1);
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  var ease = {
    out: function (t) { return 1 - Math.pow(1 - t, 3); },
    inOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    bounce: function (t) {
      var n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    },
    back: function (t) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  };

  // ------------------------------------------------------------------ renk körlüğü simgeleri
  /** Ana renkler: kırmızı daire, sarı üçgen, mavi kare. Ara renkler kendi iki ana renginin simgesini taşır. */
  function glyph(ctx, kind, cx, cy, s, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    if (kind === 1) ctx.arc(cx, cy, s * 0.5, 0, Math.PI * 2);
    else if (kind === 2) { ctx.moveTo(cx, cy - s * 0.55); ctx.lineTo(cx + s * 0.52, cy + s * 0.42); ctx.lineTo(cx - s * 0.52, cy + s * 0.42); ctx.closePath(); }
    else if (kind === 4) { ctx.rect(cx - s * 0.42, cy - s * 0.42, s * 0.84, s * 0.84); }
    ctx.fill();
  }
  function drawGlyphs(ctx, c, cx, cy, size) {
    var col = c === 2 || c === 7 ? 'rgba(15,23,42,.55)' : 'rgba(255,255,255,.78)';
    var parts = [1, 2, 4].filter(function (b) { return c & b; });
    if (parts.length === 1) glyph(ctx, parts[0], cx, cy, size * 0.32, col);
    else if (parts.length === 2) { glyph(ctx, parts[0], cx - size * 0.15, cy, size * 0.22, col); glyph(ctx, parts[1], cx + size * 0.15, cy, size * 0.22, col); }
    else { glyph(ctx, 1, cx - size * 0.18, cy + size * 0.1, size * 0.17, col); glyph(ctx, 2, cx, cy - size * 0.14, size * 0.17, col); glyph(ctx, 4, cx + size * 0.18, cy + size * 0.1, size * 0.17, col); }
  }

  // ------------------------------------------------------------------ parça çizimleri
  /**
   * Tek bir parça çizer. cell: { k, c, s, ice, hp }. x,y sol üst köşe; size hücre boyu.
   * opts: { time, shapes (renk körlüğü), glow, colorOverride }
   */
  function drawPiece(ctx, cell, x, y, size, opts) {
    opts = opts || {};
    var t = opts.time || 0;
    var m = size * 0.045, s = size - m * 2, r = size * 0.15;
    var px = x + m, py = y + m;
    if (cell.k === 'x') return drawStone(ctx, cell, px, py, s, r);
    if (cell.k === 'g') return drawGem(ctx, px, py, s, t);
    if (cell.k === 'p') return drawPrism(ctx, px, py, s, r, t);
    var pal = opts.colorOverride || PAL[cell.c] || PAL[7];
    // düz gövde, altta koyu kalınlık, üstte ince açık kenar
    ctx.fillStyle = pal.lo; rr(ctx, px, py, s, s, r); ctx.fill();
    ctx.fillStyle = pal.hi; rr(ctx, px, py, s, s * 0.88, r); ctx.fill();
    ctx.fillStyle = pal.base; rr(ctx, px, py + s * 0.045, s, s * 0.835, r); ctx.fill();
    py -= s * 0.04;
    if (cell.s) drawSpecial(ctx, cell, px, py, s, t);
    else if (opts.shapes) drawGlyphs(ctx, cell.c, px + s / 2, py + s / 2 + s * 0.04, s);
    if (cell.ice) drawIce(ctx, px, py, s, r, cell.ice);
  }

  function drawSpecial(ctx, cell, px, py, s, t) {
    var cx = px + s / 2, cy = py + s / 2;
    var pulse = 0.5 + 0.5 * Math.sin(t * 0.006);
    ctx.save();
    if (cell.s === 'h' || cell.s === 'v') {
      ctx.translate(cx, cy);
      if (cell.s === 'v') ctx.rotate(Math.PI / 2);
      ctx.globalAlpha = 0.75 + 0.25 * pulse;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-s * 0.24, -s * 0.055, s * 0.48, s * 0.11);
      ctx.fillStyle = '#ffffff';
      [-1, 1].forEach(function (d) {
        ctx.beginPath();
        ctx.moveTo(d * s * 0.42, 0); ctx.lineTo(d * s * 0.22, -s * 0.16); ctx.lineTo(d * s * 0.22, s * 0.16); ctx.closePath(); ctx.fill();
      });
    } else if (cell.s === 'b') {
      ctx.fillStyle = 'rgba(15,23,42,.55)'; ctx.beginPath(); ctx.arc(cx, cy, s * 0.26, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 + 0.4 * pulse) + ')'; ctx.lineWidth = s * 0.06;
      ctx.beginPath(); ctx.arc(cx, cy, s * (0.3 + 0.04 * pulse), 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fff7ad';
      for (var i = 0; i < 4; i++) {
        var a = t * 0.003 + i * Math.PI / 2;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * s * 0.16, cy + Math.sin(a) * s * 0.16, s * 0.045, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawIce(ctx, px, py, s, r, layers) {
    ctx.save();
    py += s * 0.04;
    ctx.fillStyle = 'rgba(186,230,253,' + (layers > 1 ? 0.72 : 0.46) + ')'; rr(ctx, px, py, s, s, r); ctx.fill();
    ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = Math.max(1.5, s * 0.05);
    rr(ctx, px + ctx.lineWidth / 2, py + ctx.lineWidth / 2, s - ctx.lineWidth, s - ctx.lineWidth, r * 0.8); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.beginPath();
    ctx.moveTo(px + s * 0.18, py + s * 0.3); ctx.lineTo(px + s * 0.38, py + s * 0.14);
    ctx.moveTo(px + s * 0.2, py + s * 0.5); ctx.lineTo(px + s * 0.55, py + s * 0.18);
    ctx.stroke();
    if (layers > 1) {
      // kar tanesi: kalın buz
      var cx = px + s * 0.68, cy = py + s * 0.68, rad = s * 0.17;
      ctx.lineWidth = Math.max(1, s * 0.035);
      for (var i = 0; i < 3; i++) {
        var a = i * Math.PI / 3;
        ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * rad, cy - Math.sin(a) * rad); ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawStone(ctx, cell, px, py, s, r) {
    var tough = cell.hp > 1;
    var pts = [[0.08, 0.2], [0.3, 0.04], [0.7, 0.06], [0.94, 0.24], [0.96, 0.72], [0.74, 0.96], [0.24, 0.94], [0.04, 0.7]];
    var path = function (k) { ctx.beginPath(); pts.forEach(function (p, i) { var X = px + p[0] * s, Y = py + p[1] * s * k; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.closePath(); };
    ctx.fillStyle = tough ? '#3f434c' : '#57534e'; path(1); ctx.fill();
    ctx.fillStyle = tough ? '#747985' : '#8f8984'; path(0.88); ctx.fill();
    if (tough) {
      ctx.fillStyle = 'rgba(15,23,42,.6)';
      [[0.25, 0.3], [0.75, 0.3], [0.25, 0.72], [0.75, 0.72]].forEach(function (p) { ctx.beginPath(); ctx.arc(px + p[0] * s, py + p[1] * s, s * 0.05, 0, Math.PI * 2); ctx.fill(); });
      ctx.strokeStyle = 'rgba(15,23,42,.45)'; ctx.lineWidth = s * 0.05;
      rr(ctx, px + s * 0.16, py + s * 0.18, s * 0.68, s * 0.66, s * 0.1); ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(15,23,42,.55)'; ctx.lineWidth = Math.max(1, s * 0.035);
      ctx.beginPath(); ctx.moveTo(px + s * 0.5, py + s * 0.08); ctx.lineTo(px + s * 0.45, py + s * 0.4); ctx.lineTo(px + s * 0.62, py + s * 0.55); ctx.lineTo(px + s * 0.55, py + s * 0.9);
      ctx.moveTo(px + s * 0.45, py + s * 0.4); ctx.lineTo(px + s * 0.2, py + s * 0.55); ctx.stroke();
    }
  }

  function drawGem(ctx, px, py, s, t) {
    var cx = px + s / 2, cy = py + s / 2;
    var P = function (i) { var a = -Math.PI / 2 + i * Math.PI / 3; return [cx + Math.cos(a) * s * 0.46, cy + Math.sin(a) * s * 0.46]; };
    ['#5eead4', '#2dd4bf', '#0f766e', '#0d9488', '#14b8a6', '#99f6e4'].forEach(function (c, i) {
      var a = P(i), b = P(i + 1); ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.closePath(); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.25 * Math.sin(t * 0.004)) + ')';
    ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.2); ctx.lineTo(cx + s * 0.17, cy - s * 0.1); ctx.lineTo(cx, cy); ctx.lineTo(cx - s * 0.17, cy - s * 0.1); ctx.closePath(); ctx.fill();
  }

  function star(ctx, x, y, r) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4, rad = i % 2 ? r * 0.35 : r; var X = x + Math.cos(a) * rad, Y = y + Math.sin(a) * rad; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
    ctx.closePath(); ctx.fill();
  }

  function drawPrism(ctx, px, py, s, r, t) {
    var cx = px + s / 2, cy = py + s / 2;
    // altı düz renk dilimi yavaşça döner, eşkenar dörtgenle kesilir
    var dia = function () { ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.49); ctx.lineTo(cx + s * 0.45, cy); ctx.lineTo(cx, cy + s * 0.49); ctx.lineTo(cx - s * 0.45, cy); ctx.closePath(); };
    ctx.save(); dia(); ctx.clip();
    ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'].forEach(function (c, i) {
      var a = t * 0.0006 + i * Math.PI / 3; ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s); ctx.lineTo(cx + Math.cos(a + Math.PI / 3 + 0.02) * s, cy + Math.sin(a + Math.PI / 3 + 0.02) * s); ctx.closePath(); ctx.fill();
    });
    ctx.restore();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.17); ctx.lineTo(cx + s * 0.155, cy); ctx.lineTo(cx, cy + s * 0.17); ctx.lineTo(cx - s * 0.155, cy); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, s * 0.045); dia(); ctx.stroke();
  }

  // ------------------------------------------------------------------ arka plan
  /** Düz zemin; üstünde yavaşça süzülen birkaç iri, soluk blok izi. */
  function Background(theme) { this.setTheme(theme); this.t = 0; }
  Background.prototype.setTheme = function (theme) { this.theme = THEMES[theme] || THEMES.menu; };
  Background.prototype.draw = function (ctx, w, h, dt, still) {
    var th = this.theme, u = Math.max(w, h);
    if (!still) this.t += dt;
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = th.mark;
    for (var i = 0; i < 5; i++) {
      var s = u * (0.16 + (i % 3) * 0.05), x = ((i * 0.27 + this.t * 0.000004 * (1 + i % 2)) % 1.3) * w - s * 0.6, y = ((i * 0.41 + 0.08) % 1) * h - s * 0.3;
      rr(ctx, x, y, s, s, s * 0.15); ctx.fill();
    }
  };

  // ------------------------------------------------------------------ tahta çizici
  function BoardView(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = opts || {};
    this.sprites = {};
    this.particles = [];
    this.texts = [];
    this.beams = [];
    this.rings = [];
    this.banner = null;
    this.shake = 0;
    this.time = 0;
    this.bg = new Background('menu');
    this.sel = -1; this.cursor = -1; this.hint = null; this.preview = [];
    this.queue = Promise.resolve();
    this.anim = null;
    this.busy = false;
    this.resize();
    var self = this;
    this._last = 0;
    this._frame = function (ts) { self.frame(ts); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(this._frame);
  }
  BoardView.PAL = PAL;
  BoardView.prototype.reduced = function () { return !!this.opts.reducedMotion(); };
  BoardView.prototype.resize = function () {
    var c = this.canvas;
    var dpr = Math.min(2.5, (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1));
    var rect = c.getBoundingClientRect ? c.getBoundingClientRect() : { width: c.width, height: c.height };
    var w = Math.max(200, rect.width), h = Math.max(200, rect.height);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    this.dpr = dpr; this.W = w; this.H = h;
    this.layout();
  };
  BoardView.prototype.layout = function () {
    if (!this.st) return;
    var a = this.scene;
    if (a) {
      // menü sahnesi: tahta verilen alanı boydan boya doldurur
      this.cs = Math.ceil(Math.max(a.w / this.st.w, a.h / this.st.h));
      this.ox = Math.round(a.x + (a.w - this.cs * this.st.w) / 2);
      this.oy = Math.round(a.y + (a.h - this.cs * this.st.h) / 2);
      return;
    }
    var ins = this.insets || { top: 0, bottom: 0 }, left = ins.left || 0;
    var pad = Math.max(10, Math.min(this.W, this.H) * 0.03);
    var availH = this.H - ins.top - ins.bottom - pad * 2;
    var cs = Math.floor(Math.min((this.W - left - pad * 2) / this.st.w, availH / this.st.h, 84));
    this.cs = Math.max(12, cs);
    this.ox = Math.round(Math.max((this.W - this.cs * this.st.w) / 2, left + pad + (this.W - left - pad * 2 - this.cs * this.st.w) / 2 * (left ? 0.5 : 1)));
    this.oy = Math.round(ins.top + pad + (availH - this.cs * this.st.h) / 2);
  };
  BoardView.prototype.setTheme = function (theme) { this.bg.setTheme(theme); };
  BoardView.prototype.setInsets = function (top, bottom, left) { this.insets = { top: top, bottom: bottom, left: left || 0 }; this.layout(); };
  BoardView.prototype.setScene = function (area) { this.scene = area; this.layout(); };
  /** Süren canlandırmayı bırakır; eski oyunun adımları yeni tahtaya karışmaz. */
  BoardView.prototype.halt = function () { this.anim = null; this.busy = false; this.sel = -1; this.preview = []; this.hint = null; this.showCursor = false; };
  /** Menüye dönünce tahtayı kaldırır, yalnız arka plan kalır. */
  BoardView.prototype.clear = function () { this.halt(); this.st = null; this.sprites = {}; this.particles = []; this.texts = []; this.banner = null; this.beams = []; this.rings = []; };
  /** Tahtayı yeniden kurar (yeni oyun). */
  BoardView.prototype.setGame = function (st) {
    this.halt();
    this.st = st;
    this.sprites = {}; this.particles = []; this.texts = []; this.beams = []; this.rings = []; this.banner = null;
    this.sel = -1; this.hint = null; this.preview = [];
    this.layout();
    this.sync(st.cells, true);
    var self = this;
    if (!this.reduced() && !this.scene) Object.keys(this.sprites).forEach(function (id) {
      var sp = self.sprites[id];
      sp.y0 = sp.y - self.st.h - 1 + (sp.y / 2); sp.t0 = self.time + sp.x * 30 + (self.st.h - sp.y) * 18; sp.dur = 520; sp.ease = 'bounce';
    });
  };
  BoardView.prototype.cellRect = function (i) {
    var x = i % this.st.w, y = (i / this.st.w) | 0;
    return { x: this.ox + x * this.cs, y: this.oy + y * this.cs, s: this.cs };
  };
  BoardView.prototype.center = function (i) { var r = this.cellRect(i); return { x: r.x + r.s / 2, y: r.y + r.s / 2 }; };
  /** Ekrandaki noktaya karşılık gelen hücre ya da -1. */
  BoardView.prototype.cellAt = function (px, py) {
    if (!this.st) return -1;
    var x = Math.floor((px - this.ox) / this.cs), y = Math.floor((py - this.oy) / this.cs);
    if (x < 0 || y < 0 || x >= this.st.w || y >= this.st.h) return -1;
    var i = y * this.st.w + x;
    return this.st.holes[i] ? -1 : i;
  };
  /** Sprite'ları tahta durumuna eşitler. */
  BoardView.prototype.sync = function (cells, hard) {
    var seen = {}, self = this;
    cells.forEach(function (c, i) {
      if (!c) return;
      var x = i % self.st.w, y = (i / self.st.w) | 0;
      var sp = self.sprites[c.id];
      if (!sp) sp = self.sprites[c.id] = { id: c.id, x: x, y: y, scale: 1, alpha: 1 };
      sp.cell = c; sp.x = x; sp.y = y;
      if (hard) { sp.y0 = undefined; sp.scale = 1; sp.alpha = 1; sp.mixFrom = null; }
      seen[c.id] = 1;
    });
    Object.keys(this.sprites).forEach(function (id) { if (!seen[id] && !self.sprites[id].dying) delete self.sprites[id]; });
  };

  // ------------------------------------------------------------------ canlandırma
  BoardView.prototype.wait = function (ms) {
    var self = this;
    var dur = this.reduced() ? ms * 0.35 : ms;
    return new Promise(function (res) { self.anim = { until: self.time + dur, done: res }; });
  };
  /** Adım dizisini sırayla oynatır; bitince çözülür. */
  BoardView.prototype.play = function (steps, hooks) {
    var self = this;
    hooks = hooks || {};
    this.busy = true;
    var p = Promise.resolve();
    steps.forEach(function (step) { p = p.then(function () { return self.playStep(step, hooks); }); });
    return p.then(function () { self.busy = false; if (self.st) self.sync(self.st.cells, false); });
  };
  BoardView.prototype.playStep = function (step, hooks) {
    var self = this, red = this.reduced();
    if (step.type === 'mix') {
      var a = this.sprites[step.ida], b = this.sprites[step.idb];
      var ca = this.center(step.a), cb = this.center(step.b);
      [a, b].forEach(function (sp, k) {
        if (!sp) return;
        sp.mixFrom = PAL[step.from[k]] || null; sp.mixT0 = self.time; sp.mixDur = 320;
        sp.pull = { dx: (k ? ca.x - cb.x : cb.x - ca.x) / self.cs * 0.18, t0: self.time, dur: 320 };
      });
      if (hooks.sound) hooks.sound('mix', step);
      if (step.to[0]) this.swirl((ca.x + cb.x) / 2, (ca.y + cb.y) / 2, PAL[step.to[0]].base, red ? 4 : 14);
      return this.wait(red ? 200 : 300).then(function () {
        if (step.board) { self.sync(step.board, false); [a, b].forEach(function (sp) { if (sp) { sp.mixFrom = null; sp.pull = null; } }); }
        if (step.effects && step.effects.length) return self.playEffects(step, hooks);
      });
    }
    if (step.type === 'burst') return this.playBurst(step, hooks);
    if (step.type === 'fall') return this.playFall(step, hooks);
    if (step.type === 'shuffle') {
      if (hooks.sound) hooks.sound('shuffle');
      this.say(this.opts.t('fx.shuffle'), '#e9d5ff');
      Object.keys(this.sprites).forEach(function (id) { var sp = self.sprites[id]; sp.spin = { t0: self.time, dur: 500 }; });
      return this.wait(500).then(function () { self.sync(step.board, true); });
    }
    if (step.type === 'stones') {
      if (hooks.sound) hooks.sound('thud');
      self.sync(step.board, false);
      step.at.forEach(function (i) { var c = self.center(i); self.debris(c.x, c.y, '#a8a29e', red ? 3 : 10); var sp = self.sprites[step.board[i].id]; if (sp) { sp.pop = { t0: self.time, dur: 380 }; } });
      if (!red) this.shake = Math.max(this.shake, 6);
      return this.wait(380);
    }
    return Promise.resolve();
  };
  BoardView.prototype.playEffects = function (step, hooks) {
    var self = this;
    step.effects.forEach(function (e) {
      var c = self.center(e.at);
      if (e.kind === 'row' || e.kind === 'col') { self.beams.push({ kind: e.kind, at: e.at, t0: self.time, dur: 420, color: (PAL[e.color] || PAL[7]).hi }); if (hooks.sound) hooks.sound('line'); }
      else if (e.kind === 'bomb') { self.rings.push({ x: c.x, y: c.y, t0: self.time, dur: 500, r: self.cs * 2.2, color: (PAL[e.color] || PAL[7]).hi }); if (!self.reduced()) self.shake = Math.max(self.shake, 10); if (hooks.sound) hooks.sound('bomb'); }
      else if (e.kind === 'prism' || e.kind === 'prism2') { self.rings.push({ x: c.x, y: c.y, t0: self.time, dur: 700, r: self.cs * 6, rainbow: true }); if (!self.reduced()) self.shake = Math.max(self.shake, 8); if (hooks.sound) hooks.sound('prism'); }
    });
    return Promise.resolve();
  };
  BoardView.prototype.playBurst = function (step, hooks) {
    var self = this, red = this.reduced();
    this.playEffects(step, hooks);
    var sumX = 0, sumY = 0;
    step.removed.forEach(function (r) {
      var sp = self.sprites[r.id];
      var c = self.center(r.i);
      sumX += c.x; sumY += c.y;
      if (sp) { sp.dying = { t0: self.time, dur: 300 }; }
      var col = r.k === 'p' ? '#ffffff' : (PAL[r.c] || PAL[7]).base;
      self.burstParticles(c.x, c.y, col, red ? 2 : (r.c === 7 ? 12 : 8));
    });
    step.stones.forEach(function (s) {
      var c = self.center(s.i);
      var sp = self.sprites[s.id];
      if (s.broken) { self.debris(c.x, c.y, '#a8a29e', red ? 3 : 12); if (sp) sp.dying = { t0: self.time, dur: 260 }; }
      else if (sp) { sp.pop = { t0: self.time, dur: 260 }; self.debris(c.x, c.y, '#78716c', red ? 1 : 4); }
    });
    step.ice.forEach(function (s) { var c = self.center(s.i); self.shards(c.x, c.y, red ? 3 : 10); });
    if (step.stones.length && hooks.sound) hooks.sound('stone');
    if (step.ice.length && hooks.sound) hooks.sound('ice');
    if (hooks.sound) hooks.sound('burst', step);
    if (hooks.haptic) hooks.haptic(step.level > 2 ? 30 : 15);
    var n = step.removed.length;
    if (n) {
      var gained = hooks.points ? hooks.points(step) : null;
      if (gained) this.floatText('+' + gained, sumX / n, sumY / n, '#fef9c3');
    }
    if (step.level >= 2) this.say(this.opts.t('fx.chain', { n: step.level }), step.level >= 4 ? '#f0abfc' : '#fde68a');
    if (step.created && step.created.length && hooks.sound) setTimeout(function () { hooks.sound('special'); }, 140);
    return this.wait(red ? 180 : 320).then(function () {
      Object.keys(self.sprites).forEach(function (id) { if (self.sprites[id].dying) delete self.sprites[id]; });
      self.sync(step.board, false);
      (step.created || []).forEach(function (cr) {
        var sp = self.sprites[cr.id];
        if (sp) sp.pop = { t0: self.time, dur: 420 };
        var c = self.center(cr.i);
        self.rings.push({ x: c.x, y: c.y, t0: self.time, dur: 420, r: self.cs * 0.9, color: '#ffffff' });
      });
    });
  };
  BoardView.prototype.playFall = function (step, hooks) {
    var self = this, red = this.reduced();
    var maxDur = 0;
    var w = this.st.w;
    step.gems.forEach(function (g) {
      var sp = self.sprites[g.id];
      var c = self.center(g.i);
      if (sp) sp.dying = { t0: self.time, dur: 380, fly: true };
      self.sparkle(c.x, c.y, '#5eead4', red ? 4 : 18);
      if (hooks.sound) hooks.sound('gem');
      self.floatText('+150', c.x, c.y, '#99f6e4');
    });
    step.moves.forEach(function (m) {
      var sp = self.sprites[m.id];
      if (!sp) return;
      var fy = (m.from / w) | 0, ty = (m.to / w) | 0;
      sp.x = m.to % w; sp.y = ty;
      sp.y0 = fy; sp.x0 = m.from % w; sp.t0 = self.time; sp.dur = red ? 120 : 150 + Math.sqrt(Math.max(1, ty - fy)) * 110; sp.ease = red ? 'out' : 'bounce';
      maxDur = Math.max(maxDur, sp.dur);
    });
    step.spawns.forEach(function (s) {
      var x = s.to % w, y = (s.to / w) | 0;
      var sp = self.sprites[s.id] = { id: s.id, x: x, y: y, cell: s.cell, scale: 1, alpha: 1 };
      sp.y0 = -1 - s.order * 0.9 - 0.3; sp.x0 = x; sp.t0 = self.time + (red ? 0 : s.order * 25); sp.dur = red ? 140 : 180 + Math.sqrt(y - sp.y0) * 100; sp.ease = red ? 'out' : 'bounce';
      maxDur = Math.max(maxDur, sp.dur + (sp.t0 - self.time));
    });
    if (step.moves.length + step.spawns.length && hooks.sound) hooks.sound('fall');
    return this.wait(Math.max(160, maxDur * (red ? 1 / 0.35 : 1))).then(function () {
      Object.keys(self.sprites).forEach(function (id) { if (self.sprites[id].dying) delete self.sprites[id]; });
      self.sync(step.board, false);
    });
  };

  // ------------------------------------------------------------------ efektler
  BoardView.prototype.burstParticles = function (x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = (0.06 + Math.random() * 0.22) * this.cs / 40;
      this.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.08, life: 0, max: 380 + Math.random() * 380, color: color, size: this.cs * (0.06 + Math.random() * 0.09), kind: Math.random() < 0.6 ? 'sq' : 'dot', rot: Math.random() * 6 });
    }
  };
  BoardView.prototype.debris = function (x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = (0.1 + Math.random() * 0.2) * this.cs / 40;
      this.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0.0012, life: 0, max: 600, color: color, size: this.cs * (0.06 + Math.random() * 0.08), kind: 'rock', rot: Math.random() * 6 });
    }
  };
  BoardView.prototype.shards = function (x, y, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = (0.08 + Math.random() * 0.18) * this.cs / 40;
      this.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0.0006, life: 0, max: 520, color: '#e0f2fe', size: this.cs * 0.1, kind: 'shard', rot: a });
    }
  };
  BoardView.prototype.sparkle = function (x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = (0.05 + Math.random() * 0.15) * this.cs / 40;
      this.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.05, life: 0, max: 700, color: color, size: this.cs * 0.09, kind: 'star', rot: 0 });
    }
  };
  BoardView.prototype.swirl = function (x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      this.particles.push({ x: x + Math.cos(a) * this.cs * 0.4, y: y + Math.sin(a) * this.cs * 0.4, vx: -Math.sin(a) * 0.12, vy: Math.cos(a) * 0.12, pull: { x: x, y: y }, life: 0, max: 380, color: color, size: this.cs * 0.07, kind: 'dot' });
    }
  };
  // Menü sahnesinde yazı çıkmaz
  BoardView.prototype.floatText = function (text, x, y, color) { if (this.scene) return; this.texts.push({ text: text, x: x, y: y, t0: this.time, dur: 900, color: color }); };
  BoardView.prototype.say = function (text, color) { if (this.scene) return; this.banner = { text: text, t0: this.time, dur: 950, color: color || '#fff' }; };
  /** Kutlama: kazanınca renk yağmuru. */
  BoardView.prototype.confetti = function () {
    var n = this.reduced() ? 20 : 120;
    var cols = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ffffff'];
    for (var i = 0; i < n; i++) this.particles.push({ x: Math.random() * this.W, y: -20 - Math.random() * this.H * 0.4, vx: (Math.random() - 0.5) * 0.08, vy: 0.08 + Math.random() * 0.15, g: 0.00008, life: 0, max: 3200, color: cols[i % cols.length], size: 4 + Math.random() * 6, kind: 'sq', rot: Math.random() * 6, spin: (Math.random() - 0.5) * 0.01 });
  };

  // ------------------------------------------------------------------ kare çizimi
  BoardView.prototype.frame = function (ts) {
    var dt = this._last ? Math.min(64, ts - this._last) : 16;
    this._last = ts;
    this.time += dt;
    if (this.anim && this.time >= this.anim.until) { var d = this.anim.done; this.anim = null; d(); }
    try { this.draw(dt); } catch (e) { if (typeof console !== 'undefined') console.error(e); }
    requestAnimationFrame(this._frame);
  };
  BoardView.prototype.draw = function (dt) {
    var ctx = this.ctx, red = this.reduced();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.bg.draw(ctx, this.W, this.H, dt, red);
    if (!this.st) return;
    ctx.save();
    if (this.shake > 0.2) { ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake); this.shake *= 0.86; } else this.shake = 0;
    this.drawBoardBase(ctx);
    this.drawPieces(ctx);
    this.drawOverlays(ctx);
    this.drawFx(ctx, dt);
    ctx.restore();
  };
  BoardView.prototype.drawBoardBase = function (ctx) {
    var st = this.st, cs = this.cs;
    // panel
    ctx.fillStyle = '#0b0b0d';
    for (var i = 0; i < st.cells.length; i++) {
      if (st.holes[i]) continue;
      var r = this.cellRect(i);
      rr(ctx, r.x - 5, r.y - 5, cs + 10, cs + 10, cs * 0.14); ctx.fill();
    }
    for (var j = 0; j < st.cells.length; j++) {
      if (st.holes[j]) continue;
      var q = this.cellRect(j);
      var x = j % st.w, y = (j / st.w) | 0;
      ctx.fillStyle = (x + y) % 2 ? '#141417' : '#18181c';
      rr(ctx, q.x + 1, q.y + 1, cs - 2, cs - 2, cs * 0.13); ctx.fill();
    }
    // kristal hedefi: alt kenarda ok işaretleri
    if (st.gems) {
      ctx.fillStyle = '#5eead4';
      for (var x2 = 0; x2 < st.w; x2++) {
        for (var y2 = st.h - 1; y2 >= 0; y2--) {
          var k = y2 * st.w + x2;
          if (st.holes[k]) continue;
          var c = this.cellRect(k);
          ctx.beginPath(); ctx.moveTo(c.x + cs * 0.4, c.y + cs + 4); ctx.lineTo(c.x + cs * 0.6, c.y + cs + 4); ctx.lineTo(c.x + cs * 0.5, c.y + cs + 10); ctx.closePath(); ctx.fill();
          break;
        }
      }
    }
  };
  BoardView.prototype.drawPieces = function (ctx) {
    var self = this, cs = this.cs, t = this.time, red = this.reduced();
    var shapes = this.opts.shapes ? this.opts.shapes() : false;
    var list = Object.keys(this.sprites).map(function (k) { return self.sprites[k]; });
    list.sort(function (a, b) { return (a.dying ? 1 : 0) - (b.dying ? 1 : 0); });
    list.forEach(function (sp) {
      var x = sp.x, y = sp.y, scale = 1, alpha = 1, rot = 0;
      if (sp.t0 !== undefined && sp.y0 !== undefined) {
        var k = (t - sp.t0) / sp.dur;
        if (k < 0) { y = sp.y0; x = sp.x0 !== undefined ? sp.x0 : x; }
        else if (k < 1) { var e = ease[sp.ease || 'out'](k); y = sp.y0 + (sp.y - sp.y0) * e; if (sp.x0 !== undefined) x = sp.x0 + (sp.x - sp.x0) * e; }
        else { sp.y0 = undefined; sp.x0 = undefined; sp.t0 = undefined; }
      }
      if (sp.pull) { var kp = Math.min(1, (t - sp.pull.t0) / sp.pull.dur); x += sp.pull.dx * Math.sin(kp * Math.PI); }
      if (sp.dying) {
        var kd = Math.min(1, (t - sp.dying.t0) / sp.dying.dur);
        if (sp.dying.fly) { y -= kd * 1.4; alpha = 1 - kd; scale = 1 + kd * 0.3; }
        else { scale = kd < 0.3 ? 1 + kd * 0.8 : Math.max(0, 1.24 * (1 - (kd - 0.3) / 0.7)); alpha = 1 - kd * 0.6; }
      }
      if (sp.pop) { var kq = (t - sp.pop.t0) / sp.pop.dur; if (kq < 1) scale *= 1 + Math.sin(kq * Math.PI) * 0.22; else sp.pop = null; }
      if (sp.spin) { var ks = (t - sp.spin.t0) / sp.spin.dur; if (ks < 1) { rot = ks * Math.PI * 2; scale *= 1 - Math.sin(ks * Math.PI) * 0.3; } else sp.spin = null; }
      var idx = sp.y * self.st.w + sp.x;
      if (self.sel >= 0 && idx === self.sel && !sp.dying) scale *= 1.08 + (red ? 0 : Math.sin(t * 0.01) * 0.03);
      if (self.hint && !red && (idx === self.hint[0] || idx === self.hint[1])) {
        var other = idx === self.hint[0] ? self.hint[1] : self.hint[0];
        var dir = (other % self.st.w) - (idx % self.st.w), dirY = ((other / self.st.w) | 0) - ((idx / self.st.w) | 0);
        var w = Math.sin(t * 0.012) * 0.06;
        x += dir * w; y += dirY * w;
      }
      var px = self.ox + x * cs, py = self.oy + y * cs;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (scale !== 1 || rot) { ctx.translate(px + cs / 2, py + cs / 2); if (rot) ctx.rotate(rot); ctx.scale(scale, scale); ctx.translate(-px - cs / 2, -py - cs / 2); }
      var cell = sp.cell;
      if (sp.mixFrom && cell.k === 'b') {
        var km = Math.min(1, (t - sp.mixT0) / sp.mixDur);
        var to = PAL[cell.c] || PAL[7];
        var over = { base: mixHex(sp.mixFrom.base, to.base, km), hi: mixHex(sp.mixFrom.hi, to.hi, km), lo: mixHex(sp.mixFrom.lo, to.lo, km) };
        drawPiece(ctx, cell, px, py, cs, { time: t, shapes: shapes, colorOverride: over });
      } else drawPiece(ctx, cell, px, py, cs, { time: red ? 0 : t, shapes: shapes });
      ctx.restore();
    });
  };
  BoardView.prototype.drawOverlays = function (ctx) {
    var cs = this.cs, self = this, t = this.time;
    if (this.sel >= 0) {
      var r = this.cellRect(this.sel);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      rr(ctx, r.x, r.y, cs, cs, cs * 0.17); ctx.stroke();
      // Karıştırılabilir komşularda sonuç renginin önizlemesi.
      this.preview.forEach(function (p) {
        var c = self.center(p.i), rad = cs * 0.17;
        ctx.fillStyle = p.color ? (PAL[p.color] || PAL[7]).base : '#ffffff';
        ctx.beginPath(); ctx.arc(c.x + cs * 0.3, c.y - cs * 0.3, rad, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#0b0b0d'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(c.x + cs * 0.3, c.y - cs * 0.3, rad + 1, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x + cs * 0.3, c.y - cs * 0.3, rad, 0, Math.PI * 2); ctx.stroke();
        if (!p.color) { ctx.fillStyle = '#111827'; ctx.font = '700 ' + Math.round(rad * 1.3) + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', c.x + cs * 0.3, c.y - cs * 0.3); }
      });
    }
    if (this.cursor >= 0 && this.showCursor) {
      var q = this.cellRect(this.cursor);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.7 + 0.3 * Math.sin(t * 0.008)) + ')'; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
      rr(ctx, q.x + 3, q.y + 3, cs - 6, cs - 6, cs * 0.22); ctx.stroke(); ctx.setLineDash([]);
    }
  };
  BoardView.prototype.drawFx = function (ctx, dt) {
    var self = this, t = this.time;
    this.beams = this.beams.filter(function (b) {
      var k = (t - b.t0) / b.dur; if (k >= 1) return false;
      var r = self.cellRect(b.at), cs = self.cs;
      ctx.save(); ctx.globalAlpha = 1 - k * k; var th = cs * 0.6 * (1 - k);
      [[1, b.color], [0.45, '#ffffff']].forEach(function (l) {
        ctx.fillStyle = l[1];
        if (b.kind === 'row') ctx.fillRect(self.ox - 10, r.y + cs / 2 - th * l[0] / 2, self.st.w * cs + 20, th * l[0]);
        else ctx.fillRect(r.x + cs / 2 - th * l[0] / 2, self.oy - 10, th * l[0], self.st.h * cs + 20);
      });
      ctx.restore();
      return true;
    });
    this.rings = this.rings.filter(function (r) {
      var k = (t - r.t0) / r.dur; if (k >= 1) return false;
      ctx.save(); ctx.globalAlpha = 1 - k; ctx.lineWidth = 6 * (1 - k) + 1;
      if (r.rainbow) {
        ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'].forEach(function (c, i) { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(r.x, r.y, Math.max(1, r.r * ease.out(k) - i * 6), 0, Math.PI * 2); ctx.stroke(); });
      } else { ctx.strokeStyle = r.color; ctx.beginPath(); ctx.arc(r.x, r.y, Math.max(1, r.r * ease.out(k)), 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
      return true;
    });
    this.particles = this.particles.filter(function (p) {
      p.life += dt; if (p.life >= p.max) return false;
      if (p.pull) { p.x += (p.pull.x - p.x) * 0.06; p.y += (p.pull.y - p.y) * 0.06; }
      p.vy += (p.g || 0.0003) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.spin) p.rot += p.spin * dt;
      var k = p.life / p.max;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k); ctx.fillStyle = p.color; ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
      var s = p.size * (1 - k * 0.5);
      if (p.kind === 'dot') { ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, Math.PI * 2); ctx.fill(); }
      else if (p.kind === 'star') star(ctx, 0, 0, s);
      else if (p.kind === 'shard') { ctx.beginPath(); ctx.moveTo(-s, 0); ctx.lineTo(0, -s * 0.3); ctx.lineTo(s, 0); ctx.lineTo(0, s * 0.3); ctx.closePath(); ctx.fill(); }
      else if (p.kind === 'rock') { ctx.beginPath(); ctx.moveTo(-s / 2, -s / 3); ctx.lineTo(s / 2, -s / 2); ctx.lineTo(s / 3, s / 2); ctx.lineTo(-s / 2, s / 3); ctx.closePath(); ctx.fill(); }
      else ctx.fillRect(-s / 2, -s / 2, s, s * 0.7);
      ctx.restore();
      return true;
    });
    this.texts = this.texts.filter(function (tx) {
      var k = (t - tx.t0) / tx.dur; if (k >= 1) return false;
      ctx.save(); ctx.globalAlpha = 1 - k * k;
      ctx.font = '700 ' + Math.round(Math.max(18, self.cs * 0.42)) + 'px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b0b0d';
      var y = tx.y - ease.out(k) * self.cs * 0.9;
      ctx.strokeText(tx.text, tx.x, y); ctx.fillStyle = tx.color; ctx.fillText(tx.text, tx.x, y);
      ctx.restore();
      return true;
    });
    if (this.banner) {
      var b = this.banner, k = (t - b.t0) / b.dur;
      if (k >= 1) this.banner = null;
      else {
        // tahtayı boydan boya kesen düz bant
        var bw = this.cs * this.st.w + 10, fs = Math.round(Math.max(20, Math.min(bw * 0.085, 44))), bh = fs * 1.9, by = this.oy + this.cs * this.st.h * 0.42;
        ctx.save(); ctx.globalAlpha = Math.min(1, k * 8, (1 - k) * 5);
        ctx.fillStyle = 'rgba(11,11,13,.9)'; ctx.fillRect(this.ox - 5, by - bh / 2, bw, bh);
        ctx.font = '700 ' + fs + 'px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = b.color; ctx.fillText(b.text, this.ox - 5 + bw / 2, by + fs * 0.05, bw - 16);
        ctx.restore();
      }
    }
  };
  // ------------------------------------------------------------------ küçük tahta (rakip)
  function drawMini(ctx, decoded, x, y, w, h) {
    var cols = decoded.w, rows = Math.ceil(decoded.cells.length / cols);
    var cs = Math.min(w / cols, h / rows);
    var ox = x + (w - cs * cols) / 2, oy = y + (h - cs * rows) / 2;
    decoded.cells.forEach(function (c, i) {
      var cx = ox + (i % cols) * cs, cy = oy + ((i / cols) | 0) * cs;
      if (c && c.hole) return;
      ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(cx + 0.5, cy + 0.5, cs - 1, cs - 1);
      if (!c) return;
      if (c.k === 'x') ctx.fillStyle = '#78716c';
      else if (c.k === 'g') ctx.fillStyle = '#2dd4bf';
      else if (c.k === 'p') ctx.fillStyle = '#ffffff';
      else ctx.fillStyle = (PAL[c.c] || PAL[7]).base;
      rr(ctx, cx + 1, cy + 1, cs - 2, cs - 2, cs * 0.2); ctx.fill();
      if (c.ice) { ctx.fillStyle = 'rgba(224,247,255,.55)'; rr(ctx, cx + 1, cy + 1, cs - 2, cs - 2, cs * 0.2); ctx.fill(); }
    });
  }

  /** Menü başlığı ve kurallar için tek parça çizimi (DOM içindeki küçük tuvaller). */
  function paintSwatch(canvas, cell, opts) {
    var dpr = Math.min(2, (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1));
    var size = canvas.width / dpr || 40;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawPiece(ctx, cell, 0, 0, size, opts || {});
  }

  var api = { BoardView: BoardView, Background: Background, drawPiece: drawPiece, drawMini: drawMini, paintSwatch: paintSwatch, PAL: PAL, THEMES: THEMES, rr: rr };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RBRender = api;
})(typeof self !== 'undefined' ? self : this);
