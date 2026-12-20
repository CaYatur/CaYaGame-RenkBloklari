'use strict';
/*
 * Testler için küçük bir sahte tarayıcı: index.html'i ayrıştırır, oyunun kullandığı DOM parçalarını,
 * sahte tuvali, sanal saati ve requestAnimationFrame'i sağlar. Gerçek tarayıcının yerini tutmaz;
 * amacı arayüz kodunun her ekranı ve kipi hatasız yürüttüğünü görmek.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

// ------------------------------------------------------------------ öğeler
const VOID = new Set(['meta', 'link', 'img', 'input', 'br', 'hr', 'source']);
class Node {
  constructor(doc) { this.ownerDocument = doc; this.parentNode = null; this.childNodes = []; }
  get children() { return this.childNodes.filter((n) => n instanceof Element); }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; if (v !== '' && v !== null && v !== undefined) this.appendChild(new Text(this.ownerDocument, String(v))); }
}
class Text extends Node { constructor(doc, t) { super(doc); this.data = t; } get textContent() { return this.data; } set textContent(v) { this.data = String(v); } }
class ClassList {
  constructor(el) { this.el = el; }
  _get() { return (this.el.getAttribute('class') || '').split(/\s+/).filter(Boolean); }
  _set(a) { this.el.setAttribute('class', a.join(' ')); }
  contains(c) { return this._get().includes(c); }
  add(...c) { const a = this._get(); c.forEach((x) => { if (!a.includes(x)) a.push(x); }); this._set(a); }
  remove(...c) { this._set(this._get().filter((x) => !c.includes(x))); }
  toggle(c, force) { const has = this.contains(c); const on = force === undefined ? !has : !!force; if (on && !has) this.add(c); if (!on && has) this.remove(c); return on; }
}
class Element extends Node {
  constructor(doc, tag) {
    super(doc); this.tagName = tag.toUpperCase(); this.attrs = {}; this.listeners = {}; this.style = { cssText: '' };
    this.classList = new ClassList(this); this.value = ''; this.checked = false; this.disabled = false; this.width = 300; this.height = 150;
    const self = this;
    this.dataset = new Proxy({}, {
      get: (t, k) => self.getAttribute('data-' + String(k).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())) ?? undefined,
      set: (t, k, v) => { self.setAttribute('data-' + String(k).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), String(v)); return true; },
    });
  }
  get id() { return this.attrs.id || ''; }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = v; }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'value') this.value = String(v);
    if (k === 'checked') this.checked = true;
    if (k === 'disabled') this.disabled = true;
    if (k === 'selected' && this.parentNode && this.parentNode.tagName === 'SELECT') this.parentNode.value = this.getAttribute('value');
    if (k === 'width') this.width = +v; if (k === 'height') this.height = +v;
  }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  get hidden() { return 'hidden' in this.attrs; } set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get innerHTML() { return ''; } set innerHTML(v) { this.childNodes = []; if (v) throw new Error('innerHTML yalnız temizlemek için'); }
  get offsetWidth() { return 100; }
  get src() { return this.attrs.src || ''; } set src(v) { this.attrs.src = v; }
  get disabled() { return this._dis || false; } set disabled(v) { this._dis = !!v; }
  appendChild(n) {
    super.appendChild(n);
    if (this.tagName === 'SELECT' && n.tagName === 'OPTION' && (n.hasAttribute('selected') || !this.value)) this.value = n.getAttribute('value');
    return n;
  }
  addEventListener(t, fn, opts) { (this.listeners[t] = this.listeners[t] || []).push({ fn, once: opts && opts.once }); }
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((l) => l.fn !== fn); }
  dispatchEvent(ev) {
    ev.target = ev.target || this; ev.currentTarget = this;
    (this.listeners[ev.type] || []).slice().forEach((l) => { l.fn.call(this, ev); if (l.once) this.removeEventListener(ev.type, l.fn); });
    if (ev.bubbles !== false && !ev._stop && this.parentNode && this.parentNode.dispatchEvent) this.parentNode.dispatchEvent(ev);
    return !ev.defaultPrevented;
  }
  click() { if (this.disabled) return; this.dispatchEvent(makeEvent('click')); if (this.getAttribute('type') === 'submit') { let f = this.parentNode; while (f && f.tagName !== 'FORM') f = f.parentNode; if (f) f.dispatchEvent(makeEvent('submit')); } }
  focus() { this.ownerDocument.activeElement = this; }
  scrollIntoView() {}
  setPointerCapture() {}
  getBoundingClientRect() {
    if (this.id === 'hud') return { left: 0, top: 0, width: 400, height: 140, right: 400, bottom: 140 };
    if (this.id === 'hud-bottom') return { left: 0, top: 630, width: 400, height: 70, right: 400, bottom: 700 };
    return { left: 0, top: 0, width: 400, height: 700, right: 400, bottom: 700 };
  }
  getContext() { return fakeCtx(); }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  querySelectorAll(s) { return select(this, s); }
  requestFullscreen() {}
  matches(sel) { return parseSelector(sel).some((chain) => matchChain(this, chain)); }
}
function makeEvent(type, extra) { return Object.assign({ type, bubbles: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this._stop = true; } }, extra || {}); }

// ------------------------------------------------------------------ seçiciler
function parseCompound(s) {
  const out = { tag: null, id: null, cls: [], attrs: [], not: [] };
  const re = /(^[a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|:not\(([^)]*)\)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1]) out.tag = m[1].toUpperCase();
    else if (m[2]) out.id = m[2];
    else if (m[3]) out.cls.push(m[3]);
    else if (m[4]) out.attrs.push([m[4], m[5]]);
    else if (m[6]) out.not.push(parseCompound(m[6]));
  }
  return out;
}
function parseSelector(sel) { return sel.split(',').map((p) => p.trim().split(/\s+/).map(parseCompound)); }
function matchCompound(el, c) {
  if (!(el instanceof Element)) return false;
  if (c.tag && el.tagName !== c.tag) return false;
  if (c.id && el.id !== c.id) return false;
  if (c.cls.some((x) => !el.classList.contains(x))) return false;
  if (c.attrs.some(([k, v]) => (v === undefined ? !el.hasAttribute(k) : el.getAttribute(k) !== v))) return false;
  if (c.not.some((n) => matchCompound(el, n))) return false;
  return true;
}
function matchChain(el, chain) {
  if (!matchCompound(el, chain[chain.length - 1])) return false;
  let i = chain.length - 2, cur = el.parentNode;
  while (i >= 0 && cur) { if (matchCompound(cur, chain[i])) i--; cur = cur.parentNode; }
  return i < 0;
}
function all(root) { const out = []; (function walk(n) { n.children.forEach((c) => { out.push(c); walk(c); }); })(root); return out; }
function select(root, sel) { const chains = parseSelector(sel); return all(root).filter((el) => chains.some((ch) => matchChain(el, ch))); }

// ------------------------------------------------------------------ HTML ayrıştırıcı (oyunun kendi sayfası için yeterli)
function parseHTML(doc, html) {
  const root = new Element(doc, 'html');
  const stack = [root];
  html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<!doctype[^>]*>/i, '');
  const re = /<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1]) { while (stack.length > 1 && stack.pop().tagName !== m[1].toUpperCase()); continue; }
    if (m[2]) {
      const el = new Element(doc, m[2]);
      const ar = /([^\s=>]+)(?:="([^"]*)")?/g; let a;
      while ((a = ar.exec(m[3] || ''))) el.setAttribute(a[1], a[2] === undefined ? '' : a[2].replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
      top.appendChild(el);
      if (m[2].toLowerCase() === 'script' || m[2].toLowerCase() === 'style') { const end = html.indexOf('</' + m[2], re.lastIndex); re.lastIndex = end; stack.push(el); continue; }
      if (!VOID.has(m[2].toLowerCase()) && !m[4]) stack.push(el);
      continue;
    }
    if (m[5] && m[5].trim()) top.appendChild(new Text(doc, m[5]));
  }
  return root;
}

// ------------------------------------------------------------------ sahte tuval bağlamı
function fakeCtx() {
  const grad = { addColorStop() {} };
  const target = { canvas: null, measureText: (t) => ({ width: String(t).length * 8 }), createLinearGradient: () => grad, createRadialGradient: () => grad, createConicGradient: () => grad, getImageData: () => ({ data: [] }) };
  return new Proxy(target, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}

// ------------------------------------------------------------------ pencere
function makeStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] || null, get length() { return m.size; } }; }

/**
 * Yeni bir sahte sekme açar. opts.sdk: 'lite' | 'vendor'. Dönüş: { win, doc, $, pump, until, click }
 */
function openTab(opts) {
  opts = opts || {};
  const doc = { activeElement: null, readyState: 'complete', listeners: {} };
  const html = parseHTML(doc, fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
  doc.documentElement = html;
  doc.head = html.querySelector('head');
  doc.body = html.querySelector('body');
  doc.querySelector = (s) => html.querySelector(s);
  doc.querySelectorAll = (s) => html.querySelectorAll(s);
  doc.createElement = (t) => new Element(doc, t);
  doc.createTextNode = (t) => new Text(doc, t);
  doc.addEventListener = (t, fn, o) => html.addEventListener(t, fn, o);
  doc.removeEventListener = (t, fn) => html.removeEventListener(t, fn);
  doc.hidden = false; doc.fullscreenElement = null; doc.title = '';
  doc.exitFullscreen = () => {};

  // sanal saat
  let now = 0, seq = 0;
  const timers = new Map();
  const rafs = [];
  const win = {
    document: doc, navigator: { language: opts.lang || 'tr-TR', languages: [opts.lang || 'tr-TR'], vibrate: () => true },
    location: { search: opts.search || '', href: 'http://localhost/' },
    devicePixelRatio: 1, innerHeight: 700, innerWidth: 400,
    localStorage: makeStorage(), sessionStorage: makeStorage(),
    matchMedia: () => ({ matches: !!opts.reducedMotion }),
    console, Promise, JSON, Math, Date, Intl, URLSearchParams, Array, Object, String, Number, Uint8Array, Error, RegExp, Map, Set, Proxy, parseInt, parseFloat, isNaN,
    BroadcastChannel: global.BroadcastChannel,
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + (ms || 0), fn }); return id; },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn, ms) => { const id = ++seq; const t = { at: now + ms, fn, every: ms }; timers.set(id, t); return id; },
    clearInterval: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => { rafs.push(fn); return rafs.length; },
    addEventListener: () => {}, removeEventListener: () => {},
    fetch: (u) => {
      const p = path.join(ROOT, String(u).split('?')[0]);
      try { const t = fs.readFileSync(p, 'utf8'); return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(t)) }); }
      catch (_) { return Promise.resolve({ ok: false, json: () => Promise.resolve(null) }); }
    },
  };
  win.window = win; win.self = win; win.globalThis = win; win.parent = win; win.top = win;
  const ctx = vm.createContext(win);
  const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  load(opts.sdk === 'vendor' ? 'vendor/cayagame.js' : 'js/cg-lite.js');
  win.RBSdkReady = Promise.resolve(win.CaYaGame);
  ['js/core.js', 'js/levels.js', 'js/levels-cal.js', 'js/render.js', 'js/audio.js', 'js/net.js', 'js/app.js'].forEach(load);

  const tick = () => new Promise((r) => setImmediate(r));
  /** Sanal saati ms kadar ilerletir; zamanlayıcıları ve kareleri çalıştırır. */
  async function pump(ms, step) {
    step = step || 32;
    const end = now + ms;
    while (now < end) {
      now = Math.min(end, now + step);
      for (const [id, t] of [...timers.entries()].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now && timers.has(id)) { if (t.every) t.at += t.every; else timers.delete(id); t.fn(); }
      }
      const fr = rafs.splice(0); fr.forEach((f) => f(now));
      await tick();
    }
  }
  async function until(cond, max) { max = max || 20000; let waited = 0; while (!cond()) { if (waited > max) throw new Error('bekleme süresi doldu'); await pump(100); waited += 100; } }
  const $ = (s) => html.querySelector(s);
  function click(s) { const e = typeof s === 'string' ? $(s) : s; if (!e) throw new Error('öğe yok: ' + s); e.click(); }
  function key(k) { html.dispatchEvent(makeEvent('keydown', { key: k })); }
  return { win, doc, $, $$: (s) => html.querySelectorAll(s), pump, until, click, key, makeEvent };
}

module.exports = { openTab };
