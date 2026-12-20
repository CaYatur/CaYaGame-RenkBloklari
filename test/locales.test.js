'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function flat(o, pre, out) { out = out || {}; for (const k of Object.keys(o)) { const v = o[k], key = pre ? pre + '.' + k : k; if (typeof v === 'string') out[key] = v; else flat(v, key, out); } return out; }
const tr = flat(JSON.parse(read('locales/tr.json')));
const en = flat(JSON.parse(read('locales/en.json')));
const manifest = JSON.parse(read('cayagame.json'));

test('Türkçe ve İngilizce aynı anahtarları taşır', () => {
  assert.deepStrictEqual(Object.keys(tr).filter((k) => !(k in en)), []);
  assert.deepStrictEqual(Object.keys(en).filter((k) => !(k in tr)), []);
});

test('koddaki ve sayfadaki her metin anahtarı çeviride var', () => {
  const app = read('js/app.js') + read('js/render.js');
  const keys = new Set();
  for (const m of app.matchAll(/\bT\('([a-zA-Z0-9.-]+)'\)/g)) keys.add(m[1]);
  for (const m of app.matchAll(/opts\.t\('([a-zA-Z0-9.-]+)'/g)) keys.add(m[1]);
  const html = read('index.html');
  for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-i18n-attr="([^"]+)"/g)) m[1].split(';').forEach((p) => keys.add(p.split(':')[1]));
  const missing = [...keys].filter((k) => !(k in tr) || !(k in en));
  assert.deepStrictEqual(missing, []);
  assert.ok(keys.size > 80);
});

test('bölüm, renk, ipucu ve başarım metinleri tam', () => {
  const Levels = require('../js/levels.js');
  Levels.CHAPTERS.forEach((c) => { assert.ok(tr['chapters.' + c.id + '.name']); assert.ok(en['chapters.' + c.id + '.desc']); });
  ['red', 'yellow', 'blue', 'orange', 'green', 'purple', 'white'].forEach((c) => assert.ok(tr['colors.' + c]));
  Levels.PARAMS.forEach((p) => { if (p.tut) assert.ok(tr['tut.' + p.tut] && en['tut.' + p.tut], p.tut); });
  const appAch = read('js/app.js').match(/var ACH = \[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  assert.deepStrictEqual(appAch.slice().sort(), manifest.achievements.map((a) => a.id).sort());
  appAch.forEach((id) => { assert.ok(tr['ach.' + id + '.name'] && en['ach.' + id + '.desc'], id); });
});

test('koddaki skor tabloları cayagame.json içinde tanımlı', () => {
  const app = read('js/app.js');
  const boards = new Set();
  for (const m of app.matchAll(/scores\.submit\('([a-z-]+)'/g)) boards.add(m[1]);
  for (const m of read('index.html').matchAll(/data-board="([a-z-]+)"/g)) boards.add(m[1]);
  const ids = manifest.leaderboards.map((b) => b.id);
  [...boards].forEach((b) => assert.ok(ids.includes(b), b));
});

test('ICU biçimleri iki dilde de çözülür', () => {
  const sdk = require('../vendor/cayagame.js');
  const f = sdk._internal.formatMessage;
  assert.strictEqual(f(tr['hud.movesLeft'], { n: 1 }, 'tr'), '1 hamle kaldı');
  assert.strictEqual(f(en['hud.movesLeft'], { n: 2 }, 'en'), '2 moves left');
  assert.match(f(en['goals.color'], { n: 12, color: 'Orange' }, 'en'), /Burst 12 Orange blocks/);
});
