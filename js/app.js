/*
 * Renk Blokları: arayüz, kipler ve CaYaGame bağlantısı.
 */
(function () {
  'use strict';
  var Core = window.RBCore, Levels = window.RBLevels, Render = window.RBRender, Audio = window.RBAudio;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var CG = null, T = function (k) { return k; };
  var view = null, st = null, game = null, net = null;
  var shownScore = 0, idleTimer = null, inputLocked = false, pendingAttacks = [];
  var dpr = Math.min(2, window.devicePixelRatio || 1);

  var ACH = ['first-mix', 'first-white', 'first-special', 'chain-3', 'chain-5', 'prism', 'prism-combo', 'atelier', 'glacier', 'quarry', 'cavern', 'tower', 'all-stars', 'endless-20k', 'daily', 'race-win', 'stones-100', 'gems-50'];
  var HIDDEN_ACH = { 'chain-5': 1, 'prism-combo': 1, 'all-stars': 1 };
  var DUEL_MOVES = 15;

  var settings = { sound: true, music: true, volume: 80, shapes: false, motion: 'auto', vibrate: true, autoHint: true };
  var progress = { v: 1, levels: {}, endlessBest: 0, daily: {}, raceWins: 0, duels: 0, totals: { stones: 0, gems: 0 }, seenTut: {} };
  var unlockedAch = {};

  // ------------------------------------------------------------------ yardımcılar
  function num(n) { return CG ? CG.i18n.number(n) : String(n); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function swatch(cell, size) {
    var c = el('canvas', { width: Math.round(size * dpr), height: Math.round(size * dpr), 'aria-hidden': 'true' });
    c.style.width = size + 'px'; c.style.height = size + 'px';
    Render.paintSwatch(c, cell, { shapes: settings.shapes, time: 0 });
    return c;
  }
  function colorName(c) { return T('colors.' + Core.COLOR_KEYS[c]); }
  function reduced() {
    if (settings.motion === 'reduced') return true;
    if (settings.motion === 'full') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function toast(text, cls) {
    var t = el('div', { class: 'toast' + (cls ? ' ' + cls : ''), text: text });
    $('#toasts').appendChild(t);
    // üst üste yığılıp tahtayı kapatmasın
    var all = $('#toasts').children; if (all.length > 2) all[0].remove();
    setTimeout(function () { t.remove(); }, 3300);
  }
  function sfx(name, arg) { Audio.play(name, arg); }
  function haptic(ms) { if (settings.vibrate && navigator.vibrate && !reduced()) try { navigator.vibrate(ms); } catch (e) { /* */ } }
  function today() { var d = new Date(); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  var saveTimer = null;
  function saveProgress() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      CG.storage.set('progress', progress).catch(function () {});
      CG.save.store('progress', progress).catch(function () {});
    }, 400);
  }
  function saveSettings() { CG.storage.set('settings', settings).catch(function () {}); }
  function totalStars() { var n = 0; Object.keys(progress.levels).forEach(function (k) { n += progress.levels[k].stars || 0; }); return n; }
  function levelDone(n) { return !!(progress.levels[n] && progress.levels[n].stars > 0); }
  function nextLevel() { for (var i = 0; i < Levels.count(); i++) if (!levelDone(i)) return i; return Levels.count() - 1; }
  function unlocked(n) { return n === 0 || levelDone(n - 1); }

  function unlock(id) {
    if (unlockedAch[id]) return;
    unlockedAch[id] = 1;
    CG.achievements.unlock(id).then(function (r) {
      if (CG.env !== 'hub' && (!r || r.new !== false)) toast(T('ach.unlocked').replace('{name}', T('ach.' + id + '.name')), 'ach');
    }).catch(function () {});
  }

  // ------------------------------------------------------------------ ekranlar
  var current = 'loading';
  function show(name) {
    current = name;
    $('#app').dataset.screen = name;
    $$('.screen').forEach(function (s) { s.hidden = s.id !== 'scr-' + name; });
    var inGame = name === 'game';
    $('#hud').hidden = !inGame; $('#hud-bottom').hidden = !inGame;
    if (!inGame) { view.setTheme('menu'); clearIdle(); startDemo(); }
    if (name === 'menu') renderMenu();
    if (name === 'map') renderMap();
    if (name === 'scores') loadScores($('#score-tabs [aria-selected="true"]') ? $('#score-tabs [aria-selected="true"]').dataset.board : 'endless');
    if (name === 'ach') renderAch();
    if (name === 'help') renderHelp();
    if (name === 'settings') renderSettings();
    if (name === 'versus') renderVersus();
    if (name === 'room') { if (net && net.isHost() && !net.inMatch) net.setStarted(false); renderRoom(); }
    var first = document.querySelector('#scr-' + name + ' button, #scr-' + name + ' [tabindex]');
    if (first && name !== 'game') setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) { /* */ } }, 50);
  }

  function modal(title, body, actions, opts) {
    opts = opts || {};
    $('#modal-title').textContent = title;
    var b = $('#modal-body'); b.innerHTML = '';
    (Array.isArray(body) ? body : [body]).forEach(function (x) { if (x) b.appendChild(typeof x === 'string' ? el('p', { text: x }) : x); });
    var a = $('#modal-actions'); a.innerHTML = '';
    actions.forEach(function (ac) {
      a.appendChild(el('button', { class: 'btn' + (ac.primary ? ' primary' : '') + (ac.danger ? ' danger' : ''), text: ac.label, onclick: function () { if (!ac.keep) closeModal(); sfx('click'); ac.run && ac.run(); } }));
    });
    $('#modal').hidden = false;
    $('#modal').dataset.kind = opts.kind || '';
    var btn = a.querySelector('.primary') || a.querySelector('button');
    if (btn) setTimeout(function () { btn.focus(); }, 60);
  }
  function closeModal() { $('#modal').hidden = true; $('#modal').dataset.kind = ''; }
  function modalOpen() { return !$('#modal').hidden; }

  // ------------------------------------------------------------------ menü
  function renderMenu() {
    var p = CG.player;
    $('#me-name').textContent = p.name || T('menu.guest');
    $('#me-avatar').src = p.avatarOr('assets/avatar.png');
    $('#me-stars').textContent = T('menu.stars').replace('{n}', totalStars()).replace('{max}', Levels.count() * 3);
    $('#btn-name').hidden = !p.guest;
    $('#btn-signin').hidden = !(p.guest && CG.env === 'hub');
    var nl = nextLevel();
    $('#campaign-sub').textContent = Object.keys(progress.levels).length ? T('menu.continue').replace('{n}', nl + 1) : T('menu.campaignSub', { n: Levels.count() });
    fillLang($('#menu-lang'));
    $('#endless-sub').textContent = progress.endlessBest ? T('hud.best') + ': ' + num(progress.endlessBest) : '';
    var best = progress.daily[today()];
    $('#daily-sub').textContent = best ? T('hud.best') + ': ' + num(best) : T('menu.dailySub');
  }
  /** Dil listesi hem menüde hem ayarlarda. */
  function fillLang(sel) {
    sel.innerHTML = '';
    CG.i18n.languages.forEach(function (l) { sel.appendChild(el('option', { value: l, text: CG.i18n.name(l), selected: l === CG.i18n.lang })); });
  }

  // ------------------------------------------------------------------ canlı sahne
  // Menülerin arkasında bilgisayar kendi tahtasında oynar; solda düz yüzey olan ekranlarda tahta sağı doldurur.
  var SIDE = { menu: 1, versus: 1 };
  var demo = null, demoTimer = null;
  function startDemo() {
    if (!demo) demo = Core.createGame({ mode: 'race', seed: 'renk-menu-' + Math.floor(Math.random() * 1e6), w: 10, h: 8, layout: ['..........', '......v...', '..........', '...b......', '..........', '.......p..', '..h.......', '..........'] });
    if (view.st !== demo) { layoutScene(); view.setGame(demo); }
    else layoutScene();
    clearTimeout(demoTimer);
    demoTimer = setTimeout(demoMove, 1100);
  }
  function stopDemo() { clearTimeout(demoTimer); view.halt(); view.setScene(null); }
  function demoMove() {
    if (current === 'game' || view.st !== demo) return;
    if (!view.busy && !reduced() && !document.hidden) {
      var m = Core.bestMove(demo), res = m && Core.applyMove(demo, m[0], m[1]);
      if (!res || !res.ok || demo.over) { demo = null; startDemo(); return; }
      view.play(res.steps, {});
    }
    demoTimer = setTimeout(demoMove, 1500);
  }
  function layoutScene() {
    var w = window.innerWidth || 1280, H = window.innerHeight || 720, a = { x: 0, y: 0, w: w, h: H };
    if (SIDE[current]) {
      if (w <= 700 || (w <= 1000 && H > w)) { a.y = 60; a.h = Math.min(H, H * 0.27 + w * 0.25) - 60; }
      else {
        var box = document.querySelector('#scr-' + current + ' .side-wrap').getBoundingClientRect();
        a.x = Math.min(w * 0.7, (box.right || 480) + 60 - H * 0.12); a.w = w - a.x;
      }
    }
    view.setScene(a);
  }

  // ------------------------------------------------------------------ harita
  function renderMap() {
    var box = $('#map-chapters'); box.innerHTML = '';
    $('#map-total').textContent = T('menu.stars').replace('{n}', totalStars()).replace('{max}', Levels.count() * 3);
    var n = 0, nl = nextLevel();
    Levels.CHAPTERS.forEach(function (ch) {
      var start = n, have = 0;
      for (var k = 0; k < ch.levels; k++) have += (progress.levels[start + k] && progress.levels[start + k].stars) || 0;
      var lockedCh = !unlocked(start);
      var grid = el('div', { class: 'levels' });
      for (var j = 0; j < ch.levels; j++) {
        (function (lv) {
          var rec = progress.levels[lv];
          var stars = el('span', { class: 'stars', 'aria-hidden': 'true' }, [0, 1, 2].map(function (s) { return el('i', { class: rec && rec.stars > s ? 'on' : '', text: '★' }); }));
          var b = el('button', { class: 'lvl' + (lv === nl && unlocked(lv) ? ' next' : ''), disabled: !unlocked(lv), 'aria-label': T('map.level').replace('{n}', lv + 1) + (rec ? ', ' + rec.stars + '★' : ''), onclick: function () { sfx('click'); startLevel(lv); } }, [el('span', { text: String(lv + 1) }), stars]);
          grid.appendChild(b);
        })(start + j);
      }
      box.appendChild(el('section', { class: 'chapter' + (lockedCh ? ' locked' : '') }, [
        el('header', null, [el('h3', { text: T('chapters.' + ch.id + '.name') }), el('p', { text: lockedCh ? T('map.locked') : T('chapters.' + ch.id + '.desc') })]),
        grid,
        el('span', { class: 'got', text: have + '/' + ch.levels * 3 }),
      ]));
      n += ch.levels;
    });
    var nextBtn = box.querySelector('.lvl.next');
    if (nextBtn) setTimeout(function () { nextBtn.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); }, 80);
  }

  // ------------------------------------------------------------------ oyun kurulumu
  function begin(cfg, meta) {
    closeModal();
    game = Object.assign({ cfg: cfg }, meta);
    st = Core.createGame(cfg);
    shownScore = 0; pendingAttacks = []; inputLocked = false;
    stopDemo(); view.clear();
    show('game');
    $('#duel-bar').hidden = game.kind !== 'duel';
    $('#race-bar').hidden = game.kind !== 'race';
    $('#starbar').hidden = game.kind !== 'level';
    $('#btn-hint').hidden = !(game.kind === 'level' || game.kind === 'endless');
    $('#hud-status').textContent = '';
    view.setTheme(cfg.theme || 'menu');
    renderHud();
    var mine = st;
    requestAnimationFrame(function () { if (st !== mine) return; fitBoard(); view.setGame(st); });
    if (game.kind === 'level') showIntro(); else armIdle();
  }
  function fitBoard() {
    var hud = $('#hud').getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    var bottom = H - $('#hud-bottom').getBoundingClientRect().top;
    view.resize();
    // yatay ekranda göstergeler solda sütun, dikeyde üstte satır
    if (W > 640 && W > H * 1.1) view.setInsets(0, 0, hud.right);
    else view.setInsets(hud.bottom + 4, Math.max(0, bottom) + 4, 0);
  }

  function startLevel(n) {
    var cfg = Levels.levelConfig(n);
    begin(cfg, { kind: 'level', level: n, title: T('map.level').replace('{n}', n + 1), sub: T('chapters.' + Levels.CHAPTERS[cfg.chapter].id + '.name') });
  }
  function startEndless() {
    begin(Levels.endlessConfig('endless-' + Date.now()), { kind: 'endless', title: T('menu.endless'), sub: T('hud.best') + ': ' + num(progress.endlessBest || 0) });
  }
  function startDaily() {
    var d = today();
    begin(Levels.dailyConfig(d), { kind: 'daily', date: d, title: T('menu.daily'), sub: CG.i18n.date(new Date(d + 'T12:00:00Z'), { dateStyle: 'long' }) });
  }
  function startDuel(n1, n2) {
    var cfg = Levels.versusConfig('duel-' + Date.now(), DUEL_MOVES * 2, 'duel');
    begin(cfg, { kind: 'duel', title: T('versus.duel'), sub: '', names: [n1, n2], scores: [0, 0], turn: 0 });
    view.say(T('versus.turnBanner').replace('{name}', n1), '#fca5a5');
  }
  function startRace(match) {
    var cfg = Levels.versusConfig(match.seed, match.moves, 'race');
    closeModal();
    countdown(function () {
      begin(cfg, { kind: 'race', round: match.round, title: T('versus.race'), sub: CG.rooms.code ? T('room.code').replace('{code}', CG.rooms.code) : '' });
      renderRivals();
    });
  }
  function countdown(done) {
    var box = $('#countdown'); box.hidden = false;
    var n = 3;
    (function tick() {
      box.innerHTML = '';
      box.appendChild(el('span', { text: n > 0 ? String(n) : T('room.go') }));
      sfx(n > 0 ? 'tick' : 'special');
      if (n === 0) { setTimeout(function () { box.hidden = true; }, 600); done(); return; }
      n--; setTimeout(tick, 800);
    })();
  }

  function showIntro() {
    var cfg = game.cfg;
    var list = el('ul', { class: 'goal-list' }, cfg.goals.map(function (g) { return el('li', null, [goalIcon(g, 30), el('span', { text: goalText(g) })]); }));
    var body = [list, el('p', { class: 'hint', text: T('intro.moves', { n: cfg.moves }) })];
    if (cfg.tut) body.push(el('div', { class: 'tip' }, [el('b', { text: T('intro.tip') }), tutVisual(cfg.tut), el('span', { text: T('tut.' + cfg.tut) })]));
    inputLocked = true;
    modal(game.title + ' · ' + game.sub, body, [{ label: T('intro.start'), primary: true, run: function () { inputLocked = false; progress.seenTut[cfg.tut] = 1; armIdle(); } }]);
  }
  function tutVisual(kind) {
    var row = el('div', { class: 'eqs' });
    function eq(a, b, c) { row.appendChild(el('div', { class: 'eq' }, [swatch(a, 34), '+', swatch(b, 34), '=', swatch(c, 34)])); }
    var B = function (c, extra) { return Object.assign({ k: 'b', c: c }, extra || {}); };
    if (kind === 'mix') eq(B(Core.R), B(Core.Y), B(Core.O));
    else if (kind === 'secondary') { eq(B(Core.Y), B(Core.B), B(Core.G)); eq(B(Core.R), B(Core.B), B(Core.P)); }
    else if (kind === 'white' || kind === 'joker') { eq(B(Core.O), B(Core.B), B(Core.W)); eq(B(Core.P), B(Core.Y), B(Core.W)); }
    else if (kind === 'special') row.appendChild(el('div', { class: 'eq' }, [swatch(B(Core.G, { s: 'h' }), 34), swatch(B(Core.P, { s: 'v' }), 34), swatch(B(Core.O, { s: 'b' }), 34)]));
    else if (kind === 'prism') row.appendChild(el('div', { class: 'eq' }, [swatch({ k: 'p' }, 34), '+', swatch(B(Core.B), 34)]));
    else if (kind === 'ice' || kind === 'ice2') row.appendChild(el('div', { class: 'eq' }, [swatch(B(Core.R, { ice: 1 }), 34), swatch(B(Core.Y, { ice: 2 }), 34)]));
    else if (kind === 'stone' || kind === 'stone2') row.appendChild(el('div', { class: 'eq' }, [swatch({ k: 'x', hp: 1 }, 34), swatch({ k: 'x', hp: 2 }, 34)]));
    else if (kind === 'gem') row.appendChild(el('div', { class: 'eq' }, [swatch({ k: 'g' }, 34)]));
    return row;
  }
  function goalIcon(g, size) {
    if (g.type === 'color') return swatch({ k: 'b', c: g.color }, size);
    if (g.type === 'ice') return swatch({ k: 'b', c: Core.B, ice: 1 }, size);
    if (g.type === 'stones') return swatch({ k: 'x', hp: 1 }, size);
    if (g.type === 'gems') return swatch({ k: 'g' }, size);
    var s = el('span', { text: '★', 'aria-hidden': 'true' }); s.style.cssText = 'font-size:' + Math.round(size * 0.8) + 'px;line-height:1;color:#fbbf24;width:' + size + 'px;text-align:center'; return s;
  }
  function goalText(g) {
    if (g.type === 'score') return T('goals.score', { n: g.need });
    if (g.type === 'color') return T('goals.color', { n: g.need, color: colorName(g.color) });
    if (g.type === 'gems') return T('goals.gems', { n: g.need });
    return T('goals.' + g.type);
  }

  // ------------------------------------------------------------------ HUD
  function renderHud() {
    if (!st) return;
    $('#hud-title').textContent = game.title;
    $('#hud-sub').textContent = game.sub || '';
    var mv = $('#hud-moves');
    mv.textContent = st.movesLeft === null ? '∞' : String(Math.max(0, st.movesLeft));
    mv.parentNode.classList.toggle('low', st.movesLeft !== null && st.movesLeft <= 3 && !st.over);
    setScore(shownScore);
    var goals = $('#hud-goals'); goals.innerHTML = '';
    if (game.kind === 'level') {
      Core.goalProgress(st).forEach(function (g) {
        var left = g.type === 'score' ? num(g.need) : String(Math.max(0, g.need - g.have));
        goals.appendChild(el('li', { class: 'goal' + (g.done ? ' done' : ''), title: goalText(g) }, [goalIcon(g, 24), el('b', { text: g.type === 'score' ? num(Math.min(g.have, g.need)) + '/' + left : left })]));
      });
    } else if (game.kind === 'endless' || game.kind === 'daily') {
      var best = game.kind === 'endless' ? progress.endlessBest : progress.daily[game.date];
      goals.appendChild(el('li', { class: 'goal' }, [el('span', { text: T('hud.best') + ': ' }), el('b', { text: num(best || 0) })]));
    }
    if (game.kind === 'duel') {
      ['#duel-p1', '#duel-p2'].forEach(function (id, k) {
        var box = $(id);
        box.querySelector('span').textContent = game.names[k];
        box.querySelector('b').textContent = num(game.scores[k]);
        box.classList.toggle('turn', game.turn === k && !st.over);
      });
      $('#hud-status').textContent = st.over ? '' : T('hud.turn').replace('{name}', game.names[game.turn]);
    }
  }
  function setScore(v) {
    $('#hud-score').textContent = num(v);
    if (game && game.kind === 'level') {
      var s2 = st.stars[1] || 1, s3 = st.stars[2] || s2 + 1;
      var pct = v < s2 ? 66 * v / s2 : 66 + 34 * Math.min(1, (v - s2) / Math.max(1, s3 - s2));
      $('#starfill').style.width = Math.min(100, pct) + '%';
      $('#starbar .s1').style.left = '33%'; $('#starbar .s2').style.left = '66%'; $('#starbar .s3').style.left = '97%';
      $('#starbar .s1').classList.toggle('on', st.won || Core.goalsDone(st));
      $('#starbar .s2').classList.toggle('on', v >= s2);
      $('#starbar .s3').classList.toggle('on', v >= s3);
    }
  }
  function renderRivals() {
    if (!game || game.kind !== 'race' || !net) return;
    var bar = $('#race-bar'); bar.innerHTML = '';
    net.rivals().forEach(function (r) {
      var c = el('canvas', { width: 56 * dpr, height: 56 * dpr });
      if (r.board) { var ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); Render.drawMini(ctx, Core.decodeBoard(r.board, st.w), 2, 2, 52, 52); }
      var repBtn = el('button', { type: 'button', class: 'report-btn', text: T('room.report'), 'aria-label': T('room.reportAria').replace('{name}', r.name), 'data-report-id': r.id });
      repBtn.addEventListener('click', function () { net.report(r.id); });
      var statusTxt = !r.connected ? T('room.disconnected') : (r.done ? T('room.done') : T('hud.movesLeft', { n: r.moves }));
      bar.appendChild(el('div', { class: 'rival' + (r.done ? ' done' : '') + (!r.connected ? ' off' : '') }, [c, el('div', null, [el('span', { text: r.name }), el('b', { text: num(r.score) }), el('small', { text: statusTxt })]), repBtn]));
    });
    requestAnimationFrame(fitBoard);
  }

  // ------------------------------------------------------------------ girdi
  var drag = null;
  function canInput() { return st && !st.over && !view.busy && !inputLocked && !modalOpen() && current === 'game'; }
  function selectable(i) { var c = st.cells[i]; return !!c && (Core.isFree(c) || c.k === 'p'); }
  function select(i) {
    view.sel = i;
    view.preview = [];
    var w = st.w;
    [i - 1, i + 1, i - w, i + w].forEach(function (j) {
      if (j < 0 || j >= st.cells.length || !Core.adjacent(st, i, j) || !Core.canMix(st, i, j)) return;
      var a = st.cells[i], b = st.cells[j];
      view.preview.push({ i: j, color: a.k === 'p' || b.k === 'p' ? 0 : Core.mixColor(a.c, b.c) });
    });
    sfx('select');
  }
  function deselect() { view.sel = -1; view.preview = []; }
  function tap(i) {
    if (i < 0) { deselect(); return; }
    if (view.sel < 0) { if (selectable(i)) select(i); else sfx('invalid'); return; }
    if (i === view.sel) { deselect(); return; }
    if (Core.adjacent(st, view.sel, i)) { var a = view.sel; deselect(); attempt(a, i); return; }
    if (selectable(i)) select(i); else deselect();
  }
  function attempt(a, b) {
    if (!canInput()) return;
    clearIdle();
    if (!Core.canMix(st, a, b)) {
      sfx('invalid');
      [a, b].forEach(function (i) { var c = st.cells[i]; if (c && view.sprites[c.id]) view.sprites[c.id].spin = { t0: view.time, dur: 260 }; });
      return;
    }
    var res = Core.applyMove(st, a, b);
    if (!res.ok) return;
    if (game.kind === 'duel') game.turnOf = game.turn;
    renderHud();
    inputLocked = true;
    view.play(res.steps, hooks).then(function () { afterMove(res); });
  }
  var hooks = {
    sound: function (n, a) { sfx(n, a); },
    haptic: haptic,
    points: function (step) {
      var d = (step.score || 0) - shownScore;
      if (d <= 0) return null;
      shownScore = step.score; setScore(shownScore);
      return num(d);
    },
  };

  function afterMove(res) {
    inputLocked = false;
    if (!st || !game) return;
    shownScore = st.score;
    if (st.leftoverBonus) view.floatText('+' + num(st.leftoverBonus), view.W / 2, view.oy + view.cs * st.h / 2, '#fde047');
    // başarımlar
    unlock('first-mix');
    if (st.stats.whites) unlock('first-white');
    if (st.stats.specials) unlock('first-special');
    if (res.cascades >= 3) unlock('chain-3');
    if (res.cascades >= 5) unlock('chain-5');
    if (st.stats.prisms) unlock('prism');
    if (st.stats.prismCombo) unlock('prism-combo');
    if (st.lastMove && st.lastMove.bonusMoves) { view.say(T('hud.bonusMoves', { n: st.lastMove.bonusMoves }), '#86efac'); $('.moves').classList.remove('bump'); void $('.moves').offsetWidth; $('.moves').classList.add('bump'); }
    if (game.kind === 'duel') {
      game.scores[game.turnOf] += res.gained;
      if (!st.over) { game.turn = 1 - game.turnOf; view.say(T('versus.turnBanner').replace('{name}', game.names[game.turn]), game.turn ? '#93c5fd' : '#fca5a5'); }
    }
    if (game.kind === 'race' && net) {
      net.progress(st.score, st.movesLeft, Core.encodeBoard(st));
      var pw = Core.attackPower(res);
      if (pw > 0) { var target = net.attack(pw); if (target) { view.say(T('fx.attackOut').replace('{n}', Math.min(4, pw)), '#fda4af'); sfx('attack'); } }
    }
    renderHud();
    if (st.over) { setTimeout(onOver, reduced() ? 150 : 650); return; }
    flushAttacks();
    armIdle();
  }

  function flushAttacks() {
    if (!pendingAttacks.length || !st || st.over || view.busy || inputLocked) return;
    var a = pendingAttacks.shift();
    var steps = Core.receiveAttack(st, a.n);
    view.say(T('fx.attackIn').replace('{n}', a.n), '#fca5a5');
    sfx('thud');
    inputLocked = true;
    view.play(steps, hooks).then(function () { inputLocked = false; if (!st || !game) return; renderHud(); if (net) net.progress(st.score, st.movesLeft, Core.encodeBoard(st)); flushAttacks(); });
  }

  // İpucu
  function clearIdle() { clearTimeout(idleTimer); if (view) view.hint = null; }
  function armIdle() {
    clearIdle();
    if (!st || st.over || !settings.autoHint || !(game.kind === 'level' || game.kind === 'endless')) return;
    idleTimer = setTimeout(showHint, 9000);
  }
  function showHint() { if (!st || st.over || view.busy) return; var m = Core.bestMove(st); if (m) { view.hint = m; } }

  function bindInput() {
    var cv = $('#stage');
    cv.addEventListener('pointerdown', function (e) {
      Audio.unlock();
      if (!canInput()) return;
      var r = cv.getBoundingClientRect();
      var i = view.cellAt(e.clientX - r.left, e.clientY - r.top);
      view.showCursor = false;
      clearIdle();
      drag = { i: i, x: e.clientX, y: e.clientY, moved: false };
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* */ }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drag || drag.moved || drag.i < 0 || !canInput()) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < view.cs * 0.38) return;
      drag.moved = true;
      var j = Math.abs(dx) > Math.abs(dy) ? drag.i + (dx > 0 ? 1 : -1) : drag.i + (dy > 0 ? st.w : -st.w);
      if (Math.abs(dx) > Math.abs(dy) && ((drag.i % st.w) + (dx > 0 ? 1 : -1) < 0 || (drag.i % st.w) + (dx > 0 ? 1 : -1) >= st.w)) return;
      if (j < 0 || j >= st.cells.length) return;
      deselect();
      attempt(drag.i, j);
    });
    cv.addEventListener('pointerup', function () {
      if (!drag) return;
      var d = drag; drag = null;
      if (!d.moved && canInput()) tap(d.i);
    });
    cv.addEventListener('pointercancel', function () { drag = null; });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (modalOpen()) { if ($('#modal').dataset.kind === 'pause') { closeModal(); armIdle(); } return; }
        if (current === 'game') { pauseMenu(); e.preventDefault(); return; }
        var back = document.querySelector('.screen:not([hidden]) [data-back]'); if (back) back.click();
        return;
      }
      if (current !== 'game' || !canInput()) return;
      var dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (dirs[e.key]) {
        e.preventDefault();
        Audio.unlock();
        var d = dirs[e.key];
        if (view.cursor < 0 || view.cursor >= st.cells.length) view.cursor = Math.floor(st.h / 2) * st.w + Math.floor(st.w / 2);
        var x = view.cursor % st.w, y = (view.cursor / st.w) | 0;
        var nx = x + d[0], ny = y + d[1];
        if (view.sel >= 0) {
          var sx = view.sel % st.w, sy = (view.sel / st.w) | 0, tx = sx + d[0], ty = sy + d[1];
          if (tx >= 0 && ty >= 0 && tx < st.w && ty < st.h) { var a = view.sel; deselect(); view.cursor = ty * st.w + tx; attempt(a, ty * st.w + tx); }
          return;
        }
        // Delikleri atlayarak ilerle.
        while (nx >= 0 && ny >= 0 && nx < st.w && ny < st.h && st.holes[ny * st.w + nx]) { nx += d[0]; ny += d[1]; }
        if (nx >= 0 && ny >= 0 && nx < st.w && ny < st.h) view.cursor = ny * st.w + nx;
        view.showCursor = true;
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (view.cursor >= 0) { e.preventDefault(); view.showCursor = true; tap(view.cursor); }
      } else if (e.key === 'h' || e.key === 'H') { if (!$('#btn-hint').hidden) showHint(); }
    });
  }

  // ------------------------------------------------------------------ duraklatma ve bitiş
  function pauseMenu() {
    if (!st) return;
    clearIdle();
    var acts = [{ label: T('pause.resume'), primary: true, run: armIdle }];
    if (game.kind !== 'race') acts.push({ label: T('pause.restart'), run: restart });
    acts.push({ label: game.kind === 'race' ? T('pause.quitRace') : T('pause.quit'), danger: game.kind === 'race', run: quitGame });
    modal(T('pause.title'), [], acts, { kind: 'pause' });
  }
  function restart() {
    if (game.kind === 'level') startLevel(game.level);
    else if (game.kind === 'endless') startEndless();
    else if (game.kind === 'daily') startDaily();
    else if (game.kind === 'duel') startDuel(game.names[0], game.names[1]);
  }
  function quitGame() {
    var k = game && game.kind;
    st = null; game = null;
    if (k === 'race' && net) { net.leave(); show('versus'); return; }
    show(k === 'level' ? 'map' : k === 'duel' ? 'versus' : 'menu');
  }

  function onOver() {
    var res = st.result || { win: false, score: st.score };
    progress.totals.stones = (progress.totals.stones || 0) + st.stats.stones;
    progress.totals.gems = (progress.totals.gems || 0) + st.stats.gems;
    if (progress.totals.stones >= 100) unlock('stones-100');
    if (progress.totals.gems >= 50) unlock('gems-50');
    if (game.kind === 'level') overLevel(res);
    else if (game.kind === 'endless') overEndless(res);
    else if (game.kind === 'daily') overDaily(res);
    else if (game.kind === 'duel') overDuel();
    else if (game.kind === 'race') overRace();
    saveProgress();
  }

  function starsRow(n) {
    var row = el('div', { class: 'big-stars', 'aria-label': n + ' ★' }, [0, 1, 2].map(function () { return el('i', { text: '★' }); }));
    var kids = row.children;
    for (var i = 0; i < n; i++) (function (k) { setTimeout(function () { kids[k].classList.add('on'); sfx('star', k); }, (reduced() ? 60 : 380) * (k + 1)); })(i);
    return row;
  }
  function overLevel(res) {
    var n = game.level;
    var prev = progress.levels[n] || { stars: 0, best: 0 };
    if (res.win) {
      sfx('win'); view.confetti();
      var isBest = st.score > (prev.best || 0);
      progress.levels[n] = { stars: Math.max(prev.stars || 0, res.stars), best: Math.max(prev.best || 0, st.score) };
      // bölüm başarımları
      var acc = 0;
      Levels.CHAPTERS.forEach(function (ch) {
        var all = true; for (var k = 0; k < ch.levels; k++) if (!levelDone(acc + k)) all = false;
        if (all) unlock(ch.id);
        acc += ch.levels;
      });
      if (totalStars() >= Levels.count() * 3) unlock('all-stars');
      CG.scores.submit('stars', totalStars()).catch(function () {});
      var lines = el('div', { class: 'result-lines' }, [
        st.leftoverBonus ? el('span', { text: T('result.leftover', { n: st.leftoverBonus }) }) : null,
        isBest && prev.best ? el('span', { class: 'newbest', text: T('result.newBest') }) : el('span', { text: T('result.best') + ': ' + num(Math.max(prev.best || 0, st.score)) }),
      ].filter(Boolean));
      var acts = [];
      if (n + 1 < Levels.count()) acts.push({ label: T('result.next'), primary: true, run: function () { startLevel(n + 1); } });
      acts.push({ label: T('result.retry'), run: function () { startLevel(n); } });
      acts.push({ label: T('result.map'), run: function () { st = null; show('map'); } });
      modal(T('result.win'), [starsRow(res.stars), el('div', { class: 'result-score', text: num(st.score) }), lines], acts, { kind: 'result' });
    } else {
      sfx('lose');
      var list = el('ul', { class: 'goal-list' }, Core.goalProgress(st).map(function (g) { return el('li', { class: g.done ? 'done' : '' }, [goalIcon(g, 30), el('span', { text: goalText(g) + ' · ' + (g.type === 'score' ? num(g.have) : g.have + '/' + g.need) })]); }));
      modal(T('result.lose'), [el('p', { class: 'hint', text: T('result.loseHint') }), list], [
        { label: T('result.retry'), primary: true, run: function () { startLevel(n); } },
        { label: T('result.map'), run: function () { st = null; show('map'); } },
      ], { kind: 'result' });
    }
  }
  function submitAndRank(board, score, box) {
    CG.scores.submit(board, score).then(function (r) {
      if (r && r.rank) box.appendChild(el('span', { text: T('result.rank').replace('{n}', num(r.rank)) }));
      else if (r && r.local) box.appendChild(el('span', { class: 'small', text: T('result.localOnly') }));
    }).catch(function () {});
  }
  function overEndless() {
    sfx('lose');
    var best = Math.max(progress.endlessBest || 0, st.score), isBest = st.score > (progress.endlessBest || 0);
    progress.endlessBest = best;
    if (st.score >= 20000) unlock('endless-20k');
    var lines = el('div', { class: 'result-lines' }, [isBest ? el('span', { class: 'newbest', text: T('result.newBest') }) : el('span', { text: T('result.best') + ': ' + num(best) })]);
    submitAndRank('endless', st.score, lines);
    if (isBest) view.confetti();
    modal(T('result.endlessOver'), [el('div', { class: 'result-score', text: num(st.score) }), lines], [
      { label: T('result.again'), primary: true, run: startEndless },
      { label: T('result.menu'), run: function () { st = null; show('menu'); } },
    ], { kind: 'result' });
  }
  function overDaily() {
    sfx('win'); view.confetti();
    var prev = progress.daily[game.date] || 0;
    progress.daily[game.date] = Math.max(prev, st.score);
    // Yalnız son 14 günü sakla.
    Object.keys(progress.daily).sort().slice(0, -14).forEach(function (k) { delete progress.daily[k]; });
    unlock('daily');
    var lines = el('div', { class: 'result-lines' }, [st.score > prev && prev ? el('span', { class: 'newbest', text: T('result.newBest') }) : el('span', { text: T('result.best') + ': ' + num(progress.daily[game.date]) }), el('span', { class: 'small', text: T('result.dailyNote') })]);
    submitAndRank('daily', st.score, lines);
    modal(T('result.dailyOver'), [el('div', { class: 'result-score', text: num(st.score) }), lines], [
      { label: T('result.again'), primary: true, run: startDaily },
      { label: T('result.menu'), run: function () { st = null; show('menu'); } },
    ], { kind: 'result' });
  }
  function overDuel() {
    sfx('win'); view.confetti();
    progress.duels = (progress.duels || 0) + 1;
    var s = game.scores, title = s[0] === s[1] ? T('versus.draw') : T('versus.duelWin').replace('{name}', game.names[s[0] > s[1] ? 0 : 1]);
    var list = el('ol', { class: 'rank-list' }, [0, 1].sort(function (a, b) { return s[b] - s[a]; }).map(function (k) { return el('li', null, [el('span', { text: game.names[k] }), el('b', { text: num(s[k]) })]); }));
    var names = game.names.slice();
    modal(title, [list], [
      { label: T('result.again'), primary: true, run: function () { startDuel(names[1], names[0]); } },
      { label: T('result.menu'), run: function () { st = null; show('menu'); } },
    ], { kind: 'result' });
  }
  function overRace() {
    $('#hud-status').textContent = T('hud.waitingOthers');
    if (net) net.finish(st.score);
  }
  function showRaceResult(r) {
    if (current !== 'game' && current !== 'room') return;
    var me = CG.rooms.me;
    var win = r.ranking.length && r.ranking[0].id === me && (r.ranking.length < 2 || r.ranking[0].score > r.ranking[1].score);
    if (win) {
      progress.raceWins = (progress.raceWins || 0) + 1;
      unlock('race-win');
      CG.scores.submit('race-wins', progress.raceWins).catch(function () {});
      sfx('win'); view.confetti(); saveProgress();
    } else sfx('lose');
    var title = win ? T('room.youWin') : (r.ranking[0] ? T('room.winner').replace('{name}', r.ranking[0].name) : T('room.standing'));
    var list = el('ol', { class: 'rank-list' }, r.ranking.map(function (p) { return el('li', { class: p.id === me ? 'me' : '' }, [el('span', { text: p.name + (p.id === me ? ' (' + T('room.you') + ')' : '') }), el('b', { text: num(p.score) })]); }));
    $('#hud-status').textContent = '';
    modal(title, [list], [
      { label: T('room.rematch'), primary: true, run: function () { st = null; game = null; net.setReady(true); show('room'); } },
      { label: T('room.leave'), run: function () { st = null; game = null; net.leave(); show('versus'); } },
    ], { kind: 'result' });
  }

  // ------------------------------------------------------------------ skorlar ve başarımlar
  function loadScores(board) {
    $$('#score-tabs button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.board === board)); });
    var list = $('#score-list'), note = $('#score-note');
    list.innerHTML = ''; note.textContent = T('loading');
    CG.scores.top(board, { limit: 20 }).then(function (r) {
      note.textContent = '';
      var top = (r && r.top) || [];
      if (r && r.local) {
        var mine = { endless: progress.endlessBest, daily: progress.daily[today()], stars: totalStars(), 'race-wins': progress.raceWins }[board] || 0;
        note.textContent = T('scores.local', { n: mine });
        return;
      }
      if (!top.length) { note.textContent = T('scores.empty'); return; }
      var meId = CG.player.id;
      top.forEach(function (row) {
        list.appendChild(el('li', { class: row.playerId && row.playerId === meId ? 'me' : '' }, [el('span', { class: 'rank', text: String(row.rank) }), el('img', { src: row.avatar || 'assets/avatar.png', alt: '', width: 34, height: 34 }), el('span', { class: 'nm', text: row.name || '?' }), el('b', { text: num(row.score) })]));
      });
      if (r.me && !top.some(function (x) { return x.rank === r.me.rank; })) list.appendChild(el('li', { class: 'me' }, [el('span', { class: 'rank', text: String(r.me.rank) }), el('img', { src: r.me.avatar || 'assets/avatar.png', alt: '', width: 34, height: 34 }), el('span', { class: 'nm', text: T('scores.you') }), el('b', { text: num(r.me.score) })]));
    }).catch(function () { note.textContent = T('scores.empty'); });
  }
  function renderAch() {
    var list = $('#ach-list'); list.innerHTML = '';
    CG.achievements.list().then(function (r) {
      ((r && r.unlocked) || []).forEach(function (a) { unlockedAch[a.id] = 1; });
    }).catch(function () {}).then(function () {
      var have = 0;
      ACH.forEach(function (id) {
        var on = !!unlockedAch[id]; if (on) have++;
        var secret = HIDDEN_ACH[id] && !on;
        list.appendChild(el('li', { class: on ? 'on' : '' }, [el('span', { class: 'badge-ico', 'aria-hidden': 'true', text: on ? '★' : '☆' }), el('div', null, [el('b', { text: secret ? T('ach.hidden') : T('ach.' + id + '.name') }), el('small', { text: secret ? '' : T('ach.' + id + '.desc') })])]));
      });
      $('#ach-count').textContent = T('ach.count').replace('{have}', have).replace('{max}', ACH.length);
    });
  }
  function renderHelp() {
    var B = function (c, x) { return Object.assign({ k: 'b', c: c }, x || {}); };
    var mix = $('#help-mix'); mix.innerHTML = '';
    [[Core.R, Core.Y, Core.O], [Core.Y, Core.B, Core.G], [Core.R, Core.B, Core.P]].forEach(function (e) { mix.appendChild(el('div', { class: 'eq' }, [swatch(B(e[0]), 34), '+', swatch(B(e[1]), 34), '=', swatch(B(e[2]), 34), el('span', { text: colorName(e[2]) })])); });
    var wh = $('#help-white'); wh.innerHTML = '';
    [[Core.O, Core.B], [Core.G, Core.R], [Core.P, Core.Y]].forEach(function (e) { wh.appendChild(el('div', { class: 'eq' }, [swatch(B(e[0]), 34), '+', swatch(B(e[1]), 34), '=', swatch(B(Core.W), 34)])); });
    var map = { line: B(Core.G, { s: 'h' }), bomb: B(Core.O, { s: 'b' }), prism: { k: 'p' }, ice: B(Core.B, { ice: 2 }), stone: { k: 'x', hp: 2 }, gem: { k: 'g' } };
    $$('[data-swatch]').forEach(function (s) { s.innerHTML = ''; s.appendChild(swatch(map[s.dataset.swatch], 38)); });
  }

  // ------------------------------------------------------------------ ayarlar
  function applySettings() {
    Audio.configure({ sound: settings.sound, music: settings.music, volume: settings.volume / 100 });
    document.documentElement.classList.toggle('reduced', reduced());
  }
  function renderSettings() {
    fillLang($('#set-lang'));
    $('#set-sound').checked = settings.sound; $('#set-music').checked = settings.music; $('#set-volume').value = settings.volume;
    $('#set-shapes').checked = settings.shapes; $('#set-motion').value = settings.motion; $('#set-vibrate').checked = settings.vibrate; $('#set-hint').checked = settings.autoHint;
  }
  function bindSettings() {
    ['#set-lang', '#menu-lang'].forEach(function (id) { $(id).addEventListener('change', function (e) { CG.i18n.set(e.target.value); }); });
    [['#set-sound', 'sound'], ['#set-music', 'music'], ['#set-shapes', 'shapes'], ['#set-vibrate', 'vibrate'], ['#set-hint', 'autoHint']].forEach(function (p) {
      $(p[0]).addEventListener('change', function (e) { settings[p[1]] = e.target.checked; applySettings(); saveSettings(); if (p[1] === 'sound' && settings.sound) { Audio.unlock(); sfx('click'); } });
    });
    $('#set-volume').addEventListener('input', function (e) { settings.volume = +e.target.value; applySettings(); });
    $('#set-volume').addEventListener('change', function () { saveSettings(); sfx('click'); });
    $('#set-motion').addEventListener('change', function (e) { settings.motion = e.target.value; applySettings(); saveSettings(); });
    $('#btn-fullscreen').addEventListener('click', function () { CG.ui.fullscreen(!document.fullscreenElement); });
    $('#btn-reset').addEventListener('click', function () {
      modal(T('settings.reset'), [T('settings.resetConfirm')], [
        { label: T('settings.yes'), danger: true, run: function () { progress.levels = {}; progress.endlessBest = 0; progress.daily = {}; progress.seenTut = {}; saveProgress(); toast(T('settings.resetDone')); } },
        { label: T('settings.cancel'), primary: true },
      ]);
    });
  }

  // ------------------------------------------------------------------ iki oyuncu
  function renderVersus() {
    $('#duel-text').textContent = T('versus.duelText', { n: DUEL_MOVES });
    if (!$('#duel-n1').value) $('#duel-n1').value = CG.player.name || T('versus.p1');
    if (!$('#duel-n2').value) $('#duel-n2').value = T('versus.p2');
    $('#btn-lobby').hidden = CG.env !== 'hub';
  }
  function ensureName() {
    if (CG.player.name) return Promise.resolve();
    return new Promise(function (resolve) { askName(resolve); });
  }
  function enterRoom(p) {
    Audio.unlock();
    ensureName().then(function () { return p(); }).then(function () { net.setReady(false).catch(function () {}); show('room'); }).catch(function (e) {
      if (e && e.code === 'NO_BROADCAST') toast(T('room.error'));
      else if (e && e.code !== 'CANCELLED') toast(T('room.error'));
    });
  }
  function renderRoom() {
    if (!net || current !== 'room') return;
    var info = CG.rooms.info;
    $('#room-code').textContent = info && info.code ? info.code : '';
    $('#room-local').hidden = CG.env === 'hub';
    var ul = $('#room-players'); ul.innerHTML = '';
    var ps = net.players();
    ps.forEach(function (p) {
      var repBtn = !p.me ? el('button', { type: 'button', class: 'report-btn', text: T('room.report'), 'aria-label': T('room.reportAria').replace('{name}', p.name), 'data-report-id': p.id }) : null;
      if (repBtn) repBtn.addEventListener('click', function () { net.report(p.id); });
      ul.appendChild(el('li', null, [
        el('img', { src: p.avatar || 'assets/avatar.png', alt: '', width: 34, height: 34 }),
        el('span', { class: 'nm', text: p.name + (p.me ? ' (' + T('room.you') + ')' : '') }),
        !p.connected ? el('span', { class: 'tag off', text: T('room.disconnected') }) : null,
        p.host ? el('span', { class: 'tag host', text: T('room.host') }) : null,
        p.ready && p.connected ? el('span', { class: 'tag ok', text: T('room.readyTag') }) : null,
        repBtn
      ].filter(Boolean)));
    });
    var me = ps.filter(function (p) { return p.me; })[0];
    $('#btn-ready').textContent = me && me.ready ? T('room.notReady') : T('room.ready');
    $('#btn-ready').classList.toggle('primary', !(me && me.ready));
    $('#btn-ready').hidden = !!(me && me.host);
    $('#btn-race-start').hidden = !net.isHost();
    $('#btn-race-start').disabled = !net.canStart();
    $('#room-status').textContent = ps.length < 2 ? T('room.waiting') : net.isHost() ? (net.canStart() ? '' : T('room.allReady')) : T('room.hostOnly');
  }
  function setupNet() {
    net = new window.RBNet(CG, {
      room: function () { if (current !== 'game') show('room'); },
      players: function () { renderRoom(); renderRivals(); },
      match: function (m) { if (current === 'room' || current === 'versus' || current === 'menu') startRace(m); },
      progress: function () { renderRivals(); },
      attack: function (n) { pendingAttacks.push({ n: n }); flushAttacks(); },
      result: function (r) { showRaceResult(r); },
      left: function (name) { toast(T('room.playerLeft').replace('{name}', name)); },
      reconnected: function (name) { toast(T('room.reconnected').replace('{name}', name)); },
      host: function (name) { toast(T('room.hostChanged').replace('{name}', name)); if (current === 'room' && net && net.isHost() && !net.inMatch) net.setStarted(false); },
      closed: function () {
        if (current === 'room' || (current === 'game' && game && game.kind === 'race')) {
          toast(T('room.closed'));
          st = null; game = null;
          show('versus');
        }
      },
    });
  }

  // ------------------------------------------------------------------ ad
  function askName(done) {
    var input = el('input', { type: 'text', maxlength: '24', 'aria-label': T('name.label'), placeholder: T('name.label'), value: CG.player.name || '' });
    var err = el('p', { class: 'hint small', text: '' });
    var save = function () {
      CG.player.setName(input.value).then(function () { toast(T('toast.nameSaved')); closeModal(); renderMenu(); if (done) done(); })
        .catch(function () { err.textContent = T('name.bad'); });
    };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });
    modal(T('name.title'), [input, err], [{ label: T('name.save'), primary: true, keep: true, run: save }, { label: T('settings.cancel'), run: function () { if (done) done(); } }]);
    setTimeout(function () { input.focus(); }, 80);
  }

  // ------------------------------------------------------------------ bağlama
  function bindUi() {
    // odak rengi yalnız klavyeyle gezilirken
    document.addEventListener('keydown', function () { document.documentElement.classList.add('keys'); });
    document.addEventListener('pointerdown', function () { document.documentElement.classList.remove('keys'); });
    $('#go-campaign').addEventListener('click', function () { sfx('click'); show('map'); });
    $('#go-endless').addEventListener('click', function () { sfx('click'); startEndless(); });
    $('#go-daily').addEventListener('click', function () { sfx('click'); startDaily(); });
    $('#go-versus').addEventListener('click', function () { sfx('click'); show('versus'); });
    $('#go-scores').addEventListener('click', function () { sfx('click'); show('scores'); });
    $('#go-ach').addEventListener('click', function () { sfx('click'); show('ach'); });
    $('#go-help').addEventListener('click', function () { sfx('click'); show('help'); });
    $('#go-settings').addEventListener('click', function () { sfx('click'); show('settings'); });
    $$('[data-back]').forEach(function (b) { b.addEventListener('click', function () { sfx('click'); show('menu'); }); });
    $('#btn-name').addEventListener('click', function () { askName(); });
    $('#btn-signin').addEventListener('click', function () { CG.ui.signIn(); });
    $$('#score-tabs button').forEach(function (b) { b.addEventListener('click', function () { sfx('click'); loadScores(b.dataset.board); }); });
    $('#btn-pause').addEventListener('click', function () { sfx('click'); pauseMenu(); });
    $('#btn-hint').addEventListener('click', function () { sfx('click'); showHint(); });
    $('#btn-duel').addEventListener('click', function () {
      sfx('click');
      var n1 = $('#duel-n1').value.trim() || T('versus.p1'), n2 = $('#duel-n2').value.trim() || T('versus.p2');
      startDuel(n1.slice(0, 16), n2.slice(0, 16));
    });
    $('#btn-quick').addEventListener('click', function () { sfx('click'); enterRoom(function () { return net.quick(); }); });
    $('#btn-create').addEventListener('click', function () { sfx('click'); enterRoom(function () { return net.create(); }); });
    $('#btn-lobby').addEventListener('click', function () { sfx('click'); enterRoom(function () { return net.lobby(); }); });
    $('#join-form').addEventListener('submit', function (e) { e.preventDefault(); var code = $('#join-code').value.trim(); if (code) enterRoom(function () { return net.join(code); }); });
    $('#btn-ready').addEventListener('click', function () { sfx('click'); var me = net.players().filter(function (p) { return p.me; })[0]; net.setReady(!(me && me.ready)).then(renderRoom); });
    $('#btn-race-start').addEventListener('click', function () { sfx('click'); if (net.canStart()) net.start(); });
    $('#btn-room-leave').addEventListener('click', function () { sfx('click'); net.leave(); show('versus'); });
    window.addEventListener('resize', function () { if (current === 'game') fitBoard(); else { view.resize(); layoutScene(); } });
    window.addEventListener('blur', function () { drag = null; });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { drag = null; Audio.pause(); return; }
      Audio.resume();
      if (net && CG.rooms.inRoom) {
        net.syncActiveMatch();
        if (current === 'room') renderRoom();
        else if (current === 'game' && game && game.kind === 'race') {
          renderRivals();
          if (st && st.over && net.inMatch) net.finish(st.score);
        }
      }
    });
  }

  function onLang() {
    CG.i18n.apply();
    document.title = T('title');
    if (current === 'game' && game) {
      if (game.kind === 'level') { game.title = T('map.level').replace('{n}', game.level + 1); game.sub = T('chapters.' + Levels.CHAPTERS[game.cfg.chapter].id + '.name'); }
      renderHud();
    } else show(current);
  }

  // ------------------------------------------------------------------ başlangıç
  function boot() {
    window.RBSdkReady.then(function (sdk) {
      if (!sdk) throw new Error('SDK yok');
      CG = sdk;
      return CG.init();
    }).then(function () {
      T = function (k, v) { return CG.t(k, v); };
      var s = CG.storage.get('settings'); if (s && typeof s === 'object') Object.assign(settings, s);
      var p = CG.storage.get('progress'); if (p && typeof p === 'object') Object.assign(progress, p);
      return CG.save.load('progress').then(function (r) {
        var cloud = r && r.data;
        if (cloud && typeof cloud === 'object' && cloud.levels) {
          // Bulut ile yereli birleştir: her seviyede en iyisi kalır.
          Object.keys(cloud.levels).forEach(function (k) {
            var a = progress.levels[k] || { stars: 0, best: 0 }, b = cloud.levels[k];
            progress.levels[k] = { stars: Math.max(a.stars || 0, b.stars || 0), best: Math.max(a.best || 0, b.best || 0) };
          });
          progress.endlessBest = Math.max(progress.endlessBest || 0, cloud.endlessBest || 0);
          progress.raceWins = Math.max(progress.raceWins || 0, cloud.raceWins || 0);
          Object.assign(progress.seenTut, cloud.seenTut || {});
        }
      }).catch(function () {});
    }).then(function () {
      view = new Render.BoardView($('#stage'), { reducedMotion: reduced, shapes: function () { return settings.shapes; }, t: function (k, v) { return T(k, v); } });
      applySettings();
      bindUi(); bindSettings(); bindInput(); setupNet();
      CG.on('lang', onLang);
      CG.on('player', function () { if (current === 'menu') renderMenu(); });
      CG.on('pause', function () { Audio.pause(); });
      CG.on('resume', function () { Audio.resume(); });
      CG.achievements.list().then(function (r) { ((r && r.unlocked) || []).forEach(function (a) { unlockedAch[a.id] = 1; }); }).catch(function () {});
      CG.i18n.apply();
      document.title = T('title');
      document.addEventListener('pointerdown', function () { Audio.unlock(); }, { once: true });
      show('menu');
      $('#loading').classList.add('gone');
      CG.ready();
      if (CG.rooms.inRoom) show('room');
      window.RenkBloklari = { get state() { return st; }, get game() { return game; }, startLevel: startLevel, startEndless: startEndless, startDaily: startDaily, startDuel: startDuel, attempt: attempt, show: show, get view() { return view; } };
    }).catch(function (e) {
      console.error(e);
      $('#loading').innerHTML = '';
      $('#loading').appendChild(el('p', { text: 'Renk Blokları could not start: ' + (e && e.message) }));
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
