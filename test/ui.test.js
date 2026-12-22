'use strict';
/* Arayüz akışları sahte tarayıcıda: menü, harita, seviye, sonsuz, günlük, düello, ayarlar, dil, yarış. */
const test = require('node:test');
const assert = require('node:assert');
const { openTab } = require('./fake-dom.js');

async function boot(opts) {
  const t = openTab(opts);
  await t.until(() => t.$('#app').getAttribute('data-screen') === 'menu');
  return t;
}
/** Oyunu bilgisayar hamleleriyle sonuna kadar oynatır. */
async function playOut(t, maxMoves) {
  const RB = t.win.RenkBloklari, Core = t.win.RBCore;
  for (let k = 0; k < (maxMoves || 200); k++) {
    const st = RB.state;
    if (!st || st.over) break;
    await t.until(() => !RB.view.busy && !t.win.RenkBloklari.state.over ? true : RB.state.over);
    if (RB.state.over) break;
    const m = Core.bestMove(RB.state);
    RB.attempt(m[0], m[1]);
    await t.until(() => !RB.view.busy);
    await t.pump(50);
  }
  await t.until(() => !t.$('#modal').hidden && t.$('#modal').getAttribute('data-kind') === 'result');
}

test('menü açılır, metinler Türkçe', async () => {
  const t = await boot();
  assert.strictEqual(t.$('#scr-menu').hidden, false);
  assert.strictEqual(t.$('#scr-menu h1').textContent, 'Renk Blokları');
  assert.match(t.$('#campaign-sub').textContent, /40 seviye/);
  assert.strictEqual(t.$('#me-name').textContent, 'Misafir');
  assert.strictEqual(t.$('#btn-name').hidden, false);
});

test('kampanya: harita, giriş penceresi, seviye 1 oynanır ve ilerleme kaydedilir', async () => {
  const t = await boot();
  t.click('#go-campaign');
  assert.strictEqual(t.$$('.lvl').length, 40);
  assert.strictEqual(t.$$('.lvl')[1].disabled, true, 'seviye 2 kilitli');
  t.click(t.$$('.lvl')[0]);
  assert.strictEqual(t.$('#modal').hidden, false, 'giriş penceresi');
  assert.match(t.$('#modal-body').textContent, /Turuncu/);
  t.click(t.$('#modal-actions .primary'));
  assert.strictEqual(t.$('#hud').hidden, false);
  assert.strictEqual(t.$('#hud-moves').textContent, '12');
  await t.pump(800);
  await playOut(t);
  const title = t.$('#modal-title').textContent;
  assert.ok(title === 'Seviye tamam!' || title === 'Hamleler bitti', title);
  if (title === 'Seviye tamam!') {
    await t.pump(1500);
    assert.ok(t.$$('.big-stars i.on').length >= 1);
    t.click(t.$('#modal-actions .primary'));
    assert.match(t.$('#hud-title').textContent, /Seviye 2/);
    t.click(t.$('#modal-actions .primary'));
    t.click('#btn-pause');
    assert.strictEqual(t.$('#modal-title').textContent, 'Duraklatıldı');
    t.click(t.$$('#modal-actions button')[2]);
    assert.strictEqual(t.$('#scr-map').hidden, false);
    assert.strictEqual(t.$$('.lvl')[1].disabled, false, 'seviye 2 açıldı');
    await t.pump(600);
    const saved = JSON.parse(t.win.localStorage.getItem('cg:lite:renk-bloklari'));
    assert.ok(saved.progress.levels['0'].stars >= 1);
  }
});

test('dokunma ile seçim, önizleme ve karıştırma', async () => {
  const t = await boot();
  t.click('#go-endless');
  await t.pump(600);
  const RB = t.win.RenkBloklari, Core = t.win.RBCore, v = RB.view;
  const [a, b] = Core.validMoves(RB.state)[0];
  const at = (i) => { const r = v.cellRect(i); return { clientX: r.x + r.s / 2, clientY: r.y + r.s / 2, pointerId: 1 }; };
  const cv = t.$('#stage');
  cv.dispatchEvent(t.makeEvent('pointerdown', at(a))); cv.dispatchEvent(t.makeEvent('pointerup', at(a)));
  assert.strictEqual(v.sel, a, 'seçildi');
  assert.ok(v.preview.some((p) => p.i === b), 'komşuda sonuç önizlemesi');
  const before = RB.state.movesUsed;
  cv.dispatchEvent(t.makeEvent('pointerdown', at(b))); cv.dispatchEvent(t.makeEvent('pointerup', at(b)));
  assert.strictEqual(RB.state.movesUsed, before + 1, 'dokunarak karıştırıldı');
  await t.until(() => !v.busy);
  // Sürükleme
  const [c, d] = Core.validMoves(RB.state)[0];
  const p1 = at(c), p2 = at(d);
  cv.dispatchEvent(t.makeEvent('pointerdown', p1));
  cv.dispatchEvent(t.makeEvent('pointermove', { clientX: p1.clientX + (p2.clientX - p1.clientX) * 0.8, clientY: p1.clientY + (p2.clientY - p1.clientY) * 0.8 }));
  cv.dispatchEvent(t.makeEvent('pointerup', p2));
  assert.strictEqual(RB.state.movesUsed, before + 2, 'sürükleyerek karıştırıldı');
  await t.until(() => !v.busy);
  // Klavye
  t.key('ArrowLeft'); t.key('Enter');
  assert.ok(v.sel >= 0 || v.cursor >= 0);
  t.key('Escape');
  assert.strictEqual(t.$('#modal-title').textContent, 'Duraklatıldı');
  t.key('Escape');
  assert.strictEqual(t.$('#modal').hidden, true);
});

test('sonsuz kip sonuna kadar oynanır', async () => {
  const t = await boot({ reducedMotion: true });
  t.click('#go-endless');
  await t.pump(400);
  await playOut(t, 1500);
  assert.strictEqual(t.$('#modal-title').textContent, 'Oyun bitti');
  assert.match(t.$('#modal-body').textContent, /cihazda|rekor|En iyi/);
});

test('günlük bulmaca 20 hamle sürer', async () => {
  const t = await boot({ reducedMotion: true });
  t.click('#go-daily');
  assert.strictEqual(t.$('#hud-moves').textContent, '20');
  await t.pump(400);
  await playOut(t, 30);
  assert.strictEqual(t.$('#modal-title').textContent, 'Günlük bulmaca bitti');
  assert.strictEqual(t.win.RenkBloklari.state.movesUsed, 20);
});

test('düello: sıra değişir, kazanan gösterilir', async () => {
  const t = await boot({ reducedMotion: true });
  t.click('#go-versus');
  t.$('#duel-n1').value = 'Ada'; t.$('#duel-n2').value = 'Can';
  t.click('#btn-duel');
  await t.pump(400);
  assert.ok(t.$('#duel-p1').classList.contains('turn'));
  const RB = t.win.RenkBloklari, Core = t.win.RBCore;
  const m = Core.validMoves(RB.state)[0];
  RB.attempt(m[0], m[1]);
  await t.until(() => !RB.view.busy);
  await t.pump(100);
  assert.ok(t.$('#duel-p2').classList.contains('turn'), 'sıra ikinci oyuncuda');
  await playOut(t, 40);
  assert.match(t.$('#modal-title').textContent, /kazandı|Berabere/);
});

test('ayarlar, dil değişimi ve yardım, başarım, skor ekranları', async () => {
  const t = await boot();
  t.click('#go-settings');
  assert.strictEqual(t.$$('#set-lang option').length, 2);
  t.$('#set-shapes').checked = true; t.$('#set-shapes').dispatchEvent(t.makeEvent('change'));
  t.$('#set-lang').value = 'en'; t.$('#set-lang').dispatchEvent(t.makeEvent('change'));
  await t.pump(300);
  assert.strictEqual(t.$('#scr-settings h2').textContent, 'Settings');
  t.click(t.$('#scr-settings [data-back]'));
  assert.strictEqual(t.$('#scr-menu h1').textContent, 'Color Blocks');
  t.click('#go-help');
  assert.ok(t.$$('#help-mix .eq').length === 3);
  t.click(t.$('#scr-help [data-back]'));
  t.click('#go-ach');
  await t.pump(200);
  assert.strictEqual(t.$$('#ach-list li').length, 18);
  t.click(t.$('#scr-ach [data-back]'));
  t.click('#go-scores');
  await t.pump(200);
  assert.match(t.$('#score-note').textContent, /game\.cayadev\.com/);
  t.click(t.$$('#score-tabs button')[2]);
  await t.pump(200);
  assert.strictEqual(t.$$('#score-tabs button')[2].getAttribute('aria-selected'), 'true');
});

test('ad kaydı', async () => {
  const t = await boot();
  t.click('#btn-name');
  const input = t.$('#modal-body input');
  input.value = 'Zeynep';
  t.click(t.$('#modal-actions .primary'));
  await t.pump(100);
  assert.strictEqual(t.$('#me-name').textContent, 'Zeynep');
});

for (const sdk of ['lite', 'vendor']) {
  test('çevrimiçi yarış iki sekme arasında (' + sdk + ')', async () => {
    const A = await boot({ sdk, reducedMotion: true });
    const B = await boot({ sdk, reducedMotion: true });
    for (const [t, n] of [[A, 'Ali'], [B, 'Bora']]) await t.win.CaYaGame.player.setName(n);
    // ikisi de aynı koda girer
    for (const t of [A, B]) { t.click('#go-versus'); t.$('#join-code').value = 'TEST' + sdk.toUpperCase(); t.$('#join-form').dispatchEvent(t.makeEvent('submit')); }
    const both = async (cond) => { for (let i = 0; i < 200 && !cond(); i++) { await A.pump(50); await B.pump(50); } assert.ok(cond()); };
    await both(() => A.$('#scr-room').hidden === false && B.$('#scr-room').hidden === false);
    await both(() => A.$$('#room-players li').length === 2 && B.$$('#room-players li').length === 2);
    const host = A.win.CaYaGame.rooms.isHost ? A : B, guest = host === A ? B : A;
    guest.click('#btn-ready');
    await both(() => host.$('#btn-race-start').disabled === false);
    host.click('#btn-race-start');
    await both(() => A.$('#hud').hidden === false && B.$('#hud').hidden === false);
    const encA = A.win.RBCore.encodeBoard(A.win.RenkBloklari.state), encB = B.win.RBCore.encodeBoard(B.win.RenkBloklari.state);
    assert.strictEqual(encA, encB, 'aynı tahta');
    // sırayla hamle yap
    for (let k = 0; k < 25; k++) {
      for (const t of [A, B]) {
        const RB = t.win.RenkBloklari;
        if (RB.state && !RB.state.over && !RB.view.busy) { const m = t.win.RBCore.bestMove(RB.state); RB.attempt(m[0], m[1]); }
      }
      await both(() => !A.win.RenkBloklari.view.busy && !B.win.RenkBloklari.view.busy);
      await A.pump(100); await B.pump(100);
    }
    assert.ok(A.$$('#race-bar .rival').length === 1, 'rakip çubuğu');
    await both(() => A.$('#modal').hidden === false && B.$('#modal').hidden === false && A.$('#modal').getAttribute('data-kind') === 'result');
    assert.match(A.$('#modal-body').textContent, /Ali/);
    assert.match(B.$('#modal-body').textContent, /Bora/);
    const tA = A.$('#modal-title').textContent, tB = B.$('#modal-title').textContent;
    assert.ok(/kazandın|kazandı/.test(tA) && /kazandın|kazandı/.test(tB));
    for (const t of [A, B]) t.click(t.$$('#modal-actions button')[1]);
  });
}

test('SDK 1.0.3 ve Bildir düğmesi (oda sahibi ile misafir için)', async () => {
  const A = await boot({ sdk: 'vendor', reducedMotion: true });
  const B = await boot({ sdk: 'vendor', reducedMotion: true });
  for (const [t, n] of [[A, 'Ali'], [B, 'Bora']]) await t.win.CaYaGame.player.setName(n);
  assert.strictEqual(A.win.CaYaGame.version, '1.0.3');
  assert.strictEqual(typeof A.win.CaYaGame.rooms.report, 'function');

  for (const t of [A, B]) { t.click('#go-versus'); t.$('#join-code').value = 'REP103'; t.$('#join-form').dispatchEvent(t.makeEvent('submit')); }
  const both = async (cond) => { for (let i = 0; i < 200 && !cond(); i++) { await A.pump(50); await B.pump(50); } assert.ok(cond()); };
  await both(() => A.$$('#room-players li').length === 2 && B.$$('#room-players li').length === 2);

  for (const [viewer, other] of [[A, B], [B, A]]) {
    const btns = viewer.$$('#room-players .report-btn');
    assert.strictEqual(btns.length, 1, 'yalnız diğer oyuncu için Bildir düğmesi');
    assert.strictEqual(btns[0].textContent, 'Bildir');
    const calls = [];
    const orig = viewer.win.CaYaGame.rooms.report;
    viewer.win.CaYaGame.rooms.report = (id, note) => { calls.push({ id, note }); return Promise.reject(new Error('CANCELLED')); };
    viewer.click(btns[0]);
    await viewer.pump(20);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].id, other.win.CaYaGame.rooms.me);
    assert.strictEqual(calls[0].note, undefined);
    viewer.win.CaYaGame.rooms.report = orig;
  }

  for (const t of [A, B]) t.click('#btn-room-leave');
});

test('sekme değişimi ve oyuncu düşmesi / host devri yarışı kilitlemez', async () => {
  const A = await boot({ sdk: 'vendor', reducedMotion: true });
  const B = await boot({ sdk: 'vendor', reducedMotion: true });
  for (const [t, n] of [[A, 'Ali'], [B, 'Bora']]) await t.win.CaYaGame.player.setName(n);
  for (const t of [A, B]) { t.click('#go-versus'); t.$('#join-code').value = 'DROP103'; t.$('#join-form').dispatchEvent(t.makeEvent('submit')); }
  const both = async (cond) => { for (let i = 0; i < 200 && !cond(); i++) { await A.pump(50); await B.pump(50); } assert.ok(cond()); };
  await both(() => A.$$('#room-players li').length === 2 && B.$$('#room-players li').length === 2);

  const host = A.win.CaYaGame.rooms.isHost ? A : B, guest = host === A ? B : A;
  guest.click('#btn-ready');
  await both(() => host.$('#btn-race-start').disabled === false);
  host.click('#btn-race-start');
  await both(() => A.$('#hud').hidden === false && B.$('#hud').hidden === false);

  // Misafir başka sekmeye gidip dönünce hamle yapmaya devam edebilir.
  guest.doc.hidden = true;
  guest.doc.documentElement.dispatchEvent(guest.makeEvent('visibilitychange'));
  await guest.pump(60);
  guest.doc.hidden = false;
  guest.doc.documentElement.dispatchEvent(guest.makeEvent('visibilitychange'));
  await guest.pump(60);

  const RB = guest.win.RenkBloklari;
  const beforeMoves = RB.state.movesLeft;
  const mv = guest.win.RBCore.bestMove(RB.state);
  RB.attempt(mv[0], mv[1]);
  await both(() => !RB.view.busy);
  assert.ok(RB.state.movesLeft < beforeMoves, 'sekme dönüşünde misafir hamle yapabilir');

  // Maç içi rakip çubuğunda da Bildir düğmesi görünür.
  assert.strictEqual(guest.$$('#race-bar .report-btn').length, 1);

  // Oda sahibi yarış ortasında odadan çıkınca host devri gerçekleşir ve kalan oyuncu yarışı bitirebilir.
  host.click('#btn-pause');
  host.click(host.$$('#modal-actions button')[1]);
  await both(() => guest.win.CaYaGame.rooms.isHost === true);

  for (let k = 0; k < 40 && RB.state && !RB.state.over; k++) {
    await both(() => !RB.view.busy || RB.state.over);
    if (RB.state.over) break;
    const m = guest.win.RBCore.bestMove(RB.state);
    RB.attempt(m[0], m[1]);
    await both(() => !RB.view.busy);
    await guest.pump(100);
  }
  await both(() => guest.$('#modal').hidden === false && guest.$('#modal').getAttribute('data-kind') === 'result');
  guest.click(guest.$$('#modal-actions button')[1]);
});
