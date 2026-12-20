/*
 * CaYaGame yedeği: game.cayadev.com'un SDK'sına ulaşılamayınca (çevrimdışı, başka bir sunucuda) devreye girer.
 * SDK'nın bu oyunun kullandığı kısmını aynı adlarla taklit eder: misafir oyuncu, cayagame.json'dan diller,
 * yerel kayıt, skor ve başarım, aynı tarayıcının sekmeleri arasında çalışan deneme odası.
 * Bu dosya oyunun kendi kodudur (MIT); asıl SDK game.cayadev.com'dan yüklenir.
 */
(function (root) {
  'use strict';
  if (root.CaYaGame) return;
  var listeners = {};
  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return function () { off(ev, fn); }; }
  function off(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(function (f) { return f !== fn; }); }
  function emit(ev, d) { (listeners[ev] || []).slice().forEach(function (f) { try { f(d); } catch (e) { console.error('[CaYaGame-lite]', e); } }); }

  // Yerel depo: localStorage yoksa bellekte tutar.
  var mem = {};
  var ls = (function () { try { var s = root.localStorage; s.setItem('__t', '1'); s.removeItem('__t'); return s; } catch (e) { return null; } })();
  function lget(k) { try { return ls ? ls.getItem(k) : (k in mem ? mem[k] : null); } catch (e) { return null; } }
  function lset(k, v) { try { if (ls) ls.setItem(k, v); else mem[k] = v; } catch (e) { mem[k] = v; } }

  var manifest = null, slug = 'game', store = {};
  var i18 = { lang: 'en', chain: ['en'], supported: ['en'], def: 'en', messages: {} };
  function storeKey() { return 'cg:lite:' + slug; }
  function persist() { lset(storeKey(), JSON.stringify(store)); }

  function format(msg, vars, lang, hash) {
    vars = vars || {};
    var out = '', i = 0;
    while (i < msg.length) {
      var ch = msg[i];
      if (ch === '#' && hash !== undefined) { out += num(hash, lang); i++; continue; }
      if (ch !== '{') { out += ch; i++; continue; }
      var depth = 0, j = i;
      for (; j < msg.length; j++) { if (msg[j] === '{') depth++; else if (msg[j] === '}') { depth--; if (!depth) break; } }
      var inner = msg.slice(i + 1, j); i = j + 1;
      var parts = inner.split(','), name = parts[0].trim(), v = vars[name];
      if (parts.length === 1) { out += v === undefined ? '{' + name + '}' : String(v); continue; }
      var type = parts[1].trim();
      if (type === 'number') { out += num(v, lang); continue; }
      if (type === 'plural' || type === 'select') {
        var body = inner.slice(inner.indexOf(',', inner.indexOf(',') + 1) + 1);
        var opts = {}, k = 0;
        while (k < body.length) {
          while (k < body.length && /\s/.test(body[k])) k++;
          var st = k; while (k < body.length && body[k] !== '{' && !/\s/.test(body[k])) k++;
          var key = body.slice(st, k); while (k < body.length && /\s/.test(body[k])) k++;
          if (body[k] !== '{') break;
          var d = 0, e = k; for (; e < body.length; e++) { if (body[e] === '{') d++; else if (body[e] === '}') { d--; if (!d) break; } }
          opts[key] = body.slice(k + 1, e); k = e + 1;
        }
        var pick;
        if (type === 'plural') { pick = opts['=' + Number(v)]; if (pick === undefined) { var cat = 'other'; try { cat = new Intl.PluralRules(lang).select(Number(v)); } catch (x) { /* */ } pick = opts[cat] !== undefined ? opts[cat] : opts.other; } out += pick === undefined ? String(v) : format(pick, vars, lang, Number(v)); }
        else { pick = opts[String(v)] !== undefined ? opts[String(v)] : opts.other; out += pick === undefined ? String(v) : format(pick, vars, lang, hash); }
        continue;
      }
      out += v === undefined ? '' : String(v);
    }
    return out;
  }
  function num(n, lang, o) { try { return new Intl.NumberFormat(lang, o).format(n); } catch (e) { return String(n); } }
  function flatten(obj, pre, out) { out = out || {}; Object.keys(obj || {}).forEach(function (k) { var v = obj[k], key = pre ? pre + '.' + k : k; if (typeof v === 'string') out[key] = v; else if (v && typeof v === 'object') flatten(v, key, out); }); return out; }
  function match(want, sup) { if (!want) return null; var w = String(want).toLowerCase().replace('_', '-'); for (var i = 0; i < sup.length; i++) if (sup[i].toLowerCase() === w) return sup[i]; var b = w.split('-')[0]; for (var j = 0; j < sup.length; j++) if (sup[j].split('-')[0].toLowerCase() === b) return sup[j]; return null; }
  function loadLang(l) {
    if (i18.messages[l] || !manifest || !manifest.languages || !manifest.languages.files) return Promise.resolve();
    return fetch(manifest.languages.files.replace('{lang}', l)).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { i18.messages[l] = flatten(j); }).catch(function () { i18.messages[l] = {}; });
  }
  function chainFor(l) { var c = [l]; if (i18.supported.indexOf('en') >= 0 && c.indexOf('en') < 0) c.push('en'); if (c.indexOf(i18.def) < 0) c.push(i18.def); return c; }
  function applyDoc() { if (root.document) { document.documentElement.lang = i18.lang; if (i18n.autoApply) i18n.apply(); } }

  var i18n = {
    autoApply: true,
    get lang() { return i18.lang; }, get dir() { return 'ltr'; }, get languages() { return i18.supported.slice(); },
    name: function (tag) { try { return new Intl.DisplayNames([tag], { type: 'language' }).of(tag); } catch (e) { return tag; } },
    t: function (key, vars) { for (var i = 0; i < i18.chain.length; i++) { var m = i18.messages[i18.chain[i]]; if (m && typeof m[key] === 'string') return format(m[key], vars, i18.chain[i]); } return key; },
    number: function (n, o) { return num(n, i18.lang, o); },
    date: function (d, o) { try { return new Intl.DateTimeFormat(i18.lang, o || { dateStyle: 'medium' }).format(d instanceof Date ? d : new Date(d)); } catch (e) { return String(d); } },
    format: function (m, v) { return format(m, v, i18.lang); },
    set: function (lang) {
      var l = match(lang, i18.supported) || i18.def;
      var ch = chainFor(l);
      return Promise.all(ch.map(loadLang)).then(function () { i18.lang = l; i18.chain = ch; lset('cg:lite:lang', l); applyDoc(); emit('lang', l); return l; });
    },
    apply: function (rootEl) {
      if (!root.document) return;
      var r = rootEl || document;
      Array.prototype.forEach.call(r.querySelectorAll('[data-i18n]'), function (el) { var v = null; try { v = el.getAttribute('data-i18n-vars') ? JSON.parse(el.getAttribute('data-i18n-vars')) : null; } catch (e) { /* */ } el.textContent = i18n.t(el.getAttribute('data-i18n'), v); });
      Array.prototype.forEach.call(r.querySelectorAll('[data-i18n-attr]'), function (el) { el.getAttribute('data-i18n-attr').split(';').forEach(function (p) { var s = p.split(':'); if (s.length === 2) el.setAttribute(s[0].trim(), i18n.t(s[1].trim())); }); });
    },
    onChange: function (fn) { return on('lang', fn); },
  };

  var me = { id: null, name: null, avatar: null, guest: true, signedIn: false };
  var player = {
    get id() { return me.id; }, get name() { return me.name; }, get avatar() { return null; },
    get guest() { return true; }, get signedIn() { return false; }, get info() { return Object.assign({}, me); },
    setName: function (n) {
      n = String(n || '').trim().slice(0, 24);
      if (n.length < 2) return Promise.reject(Object.assign(new Error('BAD_NAME'), { code: 'BAD_NAME' }));
      me.name = n; lset('cg:dev:name', n); emit('player', Object.assign({}, me)); return Promise.resolve(Object.assign({}, me));
    },
    avatarOr: function (f) { return f; },
  };
  var storage = {
    get: function (k, f) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : f; },
    keys: function () { return Object.keys(store); },
    set: function (k, v) { store[String(k)] = v; persist(); return Promise.resolve(true); },
    remove: function (k) { delete store[k]; persist(); return Promise.resolve(true); },
    clear: function () { store = {}; persist(); return Promise.resolve(true); },
  };
  var save = {
    load: function (slot) { var v = store['save:' + (slot || 'default')]; return Promise.resolve({ data: v === undefined ? null : v, local: true }); },
    store: function (slot, data) { if (data === undefined) { data = slot; slot = 'default'; } store['save:' + slot] = data; persist(); return Promise.resolve({ ok: true, local: true }); },
    list: function () { return Promise.resolve({ slots: Object.keys(store).filter(function (k) { return k.indexOf('save:') === 0; }).map(function (k) { return { slot: k.slice(5) }; }), local: true }); },
    remove: function (slot) { delete store['save:' + (slot || 'default')]; persist(); return Promise.resolve({ ok: true }); },
  };
  var scores = {
    submit: function (board, score) { var k = 'score:' + board, prev = store[k]; var imp = prev === undefined || score > prev; if (imp) { store[k] = score; persist(); } return Promise.resolve({ improved: imp, best: imp ? score : prev, rank: null, local: true }); },
    top: function () { return Promise.resolve({ top: [], me: null, local: true }); },
  };
  var achievements = {
    unlock: function (id) { var k = 'ach:' + id, isNew = !store[k]; store[k] = Date.now(); persist(); return Promise.resolve({ ok: true, new: isNew, local: true }); },
    list: function () { return Promise.resolve({ unlocked: Object.keys(store).filter(function (k) { return k.indexOf('ach:') === 0; }).map(function (k) { return { id: k.slice(4), at: store[k] }; }) }); },
  };
  var ui = {
    signIn: function () { return Promise.resolve(false); },
    toast: function (text) { emit('toast', String(text)); return Promise.resolve(true); },
    fullscreen: function (onOff) { try { if (onOff !== false) document.documentElement.requestFullscreen(); else document.exitFullscreen(); } catch (e) { /* */ } return Promise.resolve(true); },
    lobby: function () { return rooms.create({}); },
  };

  // ------------------------------------------------------------------ sekmeler arası deneme odası
  var room = { joined: false, code: null, hostId: null, players: [], state: {}, ch: null, peers: {}, timer: null, at: 0 };
  function meP() { return { id: me.id, name: me.name || 'Oyuncu', guest: true, connected: true, joinedAt: room.at }; }
  function list() { var l = [meP()]; Object.keys(room.peers).forEach(function (k) { l.push(room.peers[k].p); }); return l.sort(function (a, b) { return a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1); }); }
  function refreshHost() { var h = list()[0].id; if (h !== room.hostId) { room.hostId = h; emit('host', h); } }
  function post(m) { if (room.ch) room.ch.postMessage(Object.assign({ from: me.id }, m)); }
  function setStateLocal(key, value, by) { if (value === null || value === undefined) delete room.state[key]; else room.state[key] = value; emit('state', { key: key, value: value === undefined ? null : value, by: by }); }
  function join(code) {
    if (typeof BroadcastChannel === 'undefined') return Promise.reject(Object.assign(new Error('NO_BROADCAST'), { code: 'NO_BROADCAST' }));
    rooms.leave();
    room.joined = true; room.code = code; room.peers = {}; room.state = {}; room.at = Date.now(); room.hostId = me.id;
    room.ch = new BroadcastChannel('cayagame-lite:' + slug + ':' + code);
    room.ch.onmessage = function (e) {
      var d = e.data; if (!d || d.from === me.id) return;
      if (d.t === 'hello' || d.t === 'beat') {
        var isNew = !room.peers[d.from];
        room.peers[d.from] = { p: d.p, at: Date.now() };
        if (isNew) { emit('player-join', d.p); refreshHost(); if (d.t === 'hello') { post({ t: 'beat', p: meP() }); if (rooms.isHost) post({ t: 'all', state: room.state }); } }
      } else if (d.t === 'bye') { if (room.peers[d.from]) { var p = room.peers[d.from].p; delete room.peers[d.from]; emit('player-leave', p); refreshHost(); } }
      else if (d.t === 'msg') { if (!d.to || d.to === 'others' || d.to === 'all' || d.to === me.id || (d.to === 'host' && rooms.isHost)) emit('message', { from: d.from, data: d.data }); }
      else if (d.t === 'state') setStateLocal(d.key, d.value, d.from);
      else if (d.t === 'all') Object.keys(d.state || {}).forEach(function (k) { setStateLocal(k, d.state[k], d.from); });
    };
    clearInterval(room.timer);
    room.timer = setInterval(function () {
      post({ t: 'beat', p: meP() });
      var now = Date.now();
      Object.keys(room.peers).forEach(function (k) { if (now - room.peers[k].at > 6000) { var p = room.peers[k].p; delete room.peers[k]; emit('player-leave', p); refreshHost(); } });
    }, 1500);
    post({ t: 'hello', p: meP() });
    return new Promise(function (res) { setTimeout(function () { refreshHost(); res(rooms.info); emit('room', rooms.info); }, 350); });
  }
  if (root.addEventListener) root.addEventListener('pagehide', function () { if (room.joined) post({ t: 'bye' }); });
  var rooms = {
    get inRoom() { return room.joined; },
    get info() { return room.joined ? { id: 'local', code: room.code, name: 'Local', maxPlayers: 8, you: me.id, hostId: room.hostId, players: list(), state: Object.assign({}, room.state) } : null; },
    get code() { return room.code; }, get me() { return me.id; },
    get isHost() { return room.joined && room.hostId === me.id; }, get hostId() { return room.hostId; },
    get players() { return room.joined ? list() : []; }, get state() { return Object.assign({}, room.state); },
    list: function () { return Promise.resolve([]); },
    create: function () { return join('R' + Math.random().toString(36).slice(2, 6).toUpperCase()); },
    join: function (code) { return join(String(code || 'LOCAL').toUpperCase()); },
    quickJoin: function () { return join('LOCAL'); },
    leave: function () { if (room.joined) post({ t: 'bye' }); if (room.ch) room.ch.close(); room.ch = null; clearInterval(room.timer); room.joined = false; room.peers = {}; room.state = {}; return Promise.resolve(true); },
    send: function (data, o) { var to = o && o.to; post({ t: 'msg', to: to, data: data }); if (to === 'all' || to === me.id || (to === 'host' && rooms.isHost)) setTimeout(function () { emit('message', { from: me.id, data: data }); }, 0); return Promise.resolve({ ok: true }); },
    setState: function (key, value) {
      var own = String(key).indexOf('players.' + me.id + '.') === 0;
      if (!own && !rooms.isHost) return Promise.reject(Object.assign(new Error('NOT_HOST'), { code: 'NOT_HOST' }));
      setStateLocal(key, value, me.id); post({ t: 'state', key: key, value: value === undefined ? null : value }); return Promise.resolve({ ok: true });
    },
    setMyState: function (k, v) { return rooms.setState('players.' + me.id + '.' + k, v); },
    setProps: function () { return Promise.resolve({ ok: true }); },
    ready: function () { return Promise.resolve({ ok: true }); },
    chat: function () { return Promise.resolve({ ok: true }); },
    report: function () { return Promise.resolve({ ok: true, local: true }); },
    openLobby: function () { return ui.lobby(); },
  };

  var ready = false, initP = null;
  function init() {
    if (initP) return initP;
    initP = fetch('cayagame.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (m) {
      manifest = m || {};
      slug = manifest.id || 'game';
      try { store = JSON.parse(lget(storeKey()) || '{}'); } catch (e) { store = {}; }
      var L = manifest.languages || { default: 'en', supported: ['en'] };
      i18.supported = (L.supported || [L.default]).slice(); i18.def = L.default || i18.supported[0];
      var wanted = [];
      try { var q = new URLSearchParams(location.search).get('lang'); if (q) wanted.push(q); } catch (e) { /* */ }
      var saved = lget('cg:lite:lang'); if (saved) wanted.push(saved);
      wanted = wanted.concat((root.navigator && (navigator.languages || [navigator.language])) || []);
      var lang = null; for (var i = 0; i < wanted.length && !lang; i++) lang = match(wanted[i], i18.supported);
      if (!lang) lang = i18.supported.indexOf('en') >= 0 ? 'en' : i18.def;
      i18.lang = lang; i18.chain = chainFor(lang);
      var pid = null; try { pid = sessionStorage.getItem('cg:dev:pid'); } catch (e) { /* */ }
      if (!pid) { pid = 'dev' + Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem('cg:dev:pid', pid); } catch (e) { /* */ } }
      me.id = pid; me.name = lget('cg:dev:name');
      return Promise.all(i18.chain.map(loadLang));
    }).then(function () { ready = true; applyDoc(); var c = api.context; emit('ready', c); return c; });
    return initP;
  }

  var api = {
    version: '1.0.0-lite', lite: true,
    init: init, ready: function () { return init().then(function () { return true; }); },
    on: on, off: off,
    get env() { return 'standalone'; }, get isReady() { return ready; },
    get context() { return { env: 'standalone', player: Object.assign({}, me), lang: i18.lang, game: { slug: slug, version: manifest && manifest.version }, multiplayer: (manifest && manifest.multiplayer) || { mode: 'none' }, features: {} }; },
    get game() { return { slug: slug }; }, get multiplayer() { return (manifest && manifest.multiplayer) || { mode: 'none' }; },
    player: player, i18n: i18n, t: function (k, v) { return i18n.t(k, v); },
    storage: storage, save: save, scores: scores, achievements: achievements, rooms: rooms, ui: ui,
  };
  root.CaYaGame = api;
})(typeof self !== 'undefined' ? self : this);
