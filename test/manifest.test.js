'use strict';
/* cayagame.json'u game.cayadev.com'un kendi denetleyicisiyle doğrular.
 * GameCaYaDev-System deposunun yolu: CAYAGAME_SYSTEM ortam değişkeni, ya da yan klasör. Bulunamazsa atlanır. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const candidates = [process.env.CAYAGAME_SYSTEM, path.join(ROOT, '..', 'GameCaYaDev-System'), path.join(ROOT, '..', 'gamecayadev-system')].filter(Boolean);
const sys = candidates.find((p) => fs.existsSync(path.join(p, 'src', 'games', 'manifest.js')));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'cayagame.json'), 'utf8'));

test('cayagame.json temel alanlar', () => {
  assert.strictEqual(manifest.id, 'renk-bloklari');
  assert.ok(/^\d+\.\d+\.\d+$/.test(manifest.version));
  ['icon', 'cover'].forEach((k) => assert.ok(fs.existsSync(path.join(ROOT, manifest.media[k])), k));
  manifest.media.screenshots.forEach((s) => assert.ok(fs.existsSync(path.join(ROOT, s)), s));
  Object.values(manifest.descriptionFiles).forEach((f) => assert.ok(fs.existsSync(path.join(ROOT, f)), f));
  assert.ok(fs.existsSync(path.join(ROOT, manifest.identity.defaultAvatar)));
});

test('game.cayadev.com denetleyicisi: hata ve uyarı yok', { skip: sys ? false : 'GameCaYaDev-System bulunamadı (CAYAGAME_SYSTEM)' }, () => {
  const { validate } = require(path.join(sys, 'src', 'games', 'manifest.js'));
  const ctx = {
    hasFile: (p) => fs.existsSync(path.join(ROOT, p)),
    readText: (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (_) { return null; } },
  };
  const r = validate(manifest, ctx);
  assert.deepStrictEqual(r.errors, []);
  assert.deepStrictEqual(r.warnings, []);
});
