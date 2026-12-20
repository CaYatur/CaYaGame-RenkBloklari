/*
 * Renk Blokları: ses efektleri ve yumuşak arka plan müziği (WebAudio ile üretilir, ses dosyası yok).
 */
(function (root) {
  'use strict';
  var ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  var settings = { sound: true, music: true, volume: 0.8 };
  var music = { on: false, timer: null, step: 0 };

  function ensure() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain(); master.gain.value = settings.volume; master.connect(ctx.destination);
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(comp);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.18; musicBus.connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  /** Tarayıcılar sesi ilk dokunuşla açar. */
  function unlock() { var c = ensure(); if (c && c.state === 'suspended') c.resume(); if (settings.music && !music.on) startMusic(); }

  function tone(freq, opts) {
    if (!settings.sound || !ensure()) return;
    opts = opts || {};
    var t = ctx.currentTime + (opts.delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = opts.type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + (opts.dur || 0.2));
    var vol = opts.vol || 0.25;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (opts.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (opts.dur || 0.2));
    o.connect(g); g.connect(opts.bus || sfxBus);
    o.start(t); o.stop(t + (opts.dur || 0.2) + 0.05);
  }
  function noise(opts) {
    if (!settings.sound || !ensure()) return;
    opts = opts || {};
    var t = ctx.currentTime + (opts.delay || 0);
    var s = ctx.createBufferSource(); s.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = opts.filter || 'lowpass'; f.frequency.setValueAtTime(opts.freq || 900, t);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + (opts.dur || 0.3));
    f.Q.value = opts.q || 1;
    var g = ctx.createGain(); g.gain.setValueAtTime(opts.vol || 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (opts.dur || 0.3));
    s.connect(f); f.connect(g); g.connect(sfxBus);
    s.start(t); s.stop(t + (opts.dur || 0.3) + 0.05);
  }

  // Renklerin perdeleri: karışım sesleri renge göre değişir.
  var NOTE = { 1: 261.63, 2: 329.63, 4: 392.0, 3: 293.66, 6: 349.23, 5: 440.0, 7: 523.25 };
  var SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  function semi(base, n) { return base * Math.pow(2, n / 12); }

  var sounds = {
    click: function () { tone(660, { dur: 0.06, vol: 0.12, type: 'triangle' }); },
    select: function () { tone(520, { dur: 0.09, vol: 0.14, type: 'triangle', to: 600 }); },
    invalid: function () { tone(180, { dur: 0.16, vol: 0.18, type: 'square', to: 140 }); },
    mix: function (step) {
      var a = NOTE[step && step.from ? step.from[0] : 1] || 300, b = NOTE[step && step.from ? step.from[1] : 2] || 360;
      var to = NOTE[step && step.to ? step.to[0] : 3] || 440;
      tone(a, { dur: 0.18, vol: 0.14, type: 'sine', to: to });
      tone(b, { dur: 0.18, vol: 0.14, type: 'sine', to: to * 1.5 });
      tone(to * 2, { dur: 0.25, vol: 0.06, delay: 0.12, type: 'triangle' });
    },
    burst: function (step) {
      var lvl = step ? step.level || 1 : 1;
      var base = 330 * Math.pow(2, Math.min(lvl - 1, 6) / 12 * 2);
      var n = step && step.removed ? Math.min(5, 2 + (step.removed.length >> 2)) : 3;
      for (var i = 0; i < n; i++) tone(semi(base, SCALE[i]), { dur: 0.22, vol: 0.12, type: 'triangle', delay: i * 0.035 });
      noise({ freq: 2400, to: 600, dur: 0.18, vol: 0.06, filter: 'bandpass', q: 0.8 });
    },
    special: function () { tone(500, { dur: 0.35, vol: 0.12, type: 'sawtooth', to: 1400 }); tone(1000, { dur: 0.3, vol: 0.06, delay: 0.1, type: 'sine', to: 2000 }); },
    line: function () { noise({ freq: 400, to: 5000, dur: 0.32, vol: 0.18, filter: 'bandpass', q: 2 }); tone(880, { dur: 0.3, vol: 0.08, type: 'sawtooth', to: 220 }); },
    bomb: function () { noise({ freq: 1200, to: 80, dur: 0.6, vol: 0.4 }); tone(110, { dur: 0.5, vol: 0.3, type: 'sine', to: 40 }); },
    prism: function () { [0, 4, 7, 11, 14, 19].forEach(function (s, i) { tone(semi(523.25, s), { dur: 0.5, vol: 0.09, delay: i * 0.05, type: 'triangle' }); }); noise({ freq: 6000, to: 1500, dur: 0.6, vol: 0.08, filter: 'highpass' }); },
    stone: function () { noise({ freq: 700, to: 150, dur: 0.22, vol: 0.32 }); tone(90, { dur: 0.15, vol: 0.18, type: 'square', to: 60 }); },
    ice: function () { [0, 7, 12].forEach(function (s, i) { tone(semi(1568, s), { dur: 0.18, vol: 0.06, delay: i * 0.03, type: 'sine' }); }); noise({ freq: 7000, dur: 0.12, vol: 0.06, filter: 'highpass' }); },
    gem: function () { [0, 4, 7, 12].forEach(function (s, i) { tone(semi(659.25, s), { dur: 0.25, vol: 0.1, delay: i * 0.06, type: 'triangle' }); }); },
    fall: function () { noise({ freq: 300, dur: 0.08, vol: 0.05 }); },
    thud: function () { tone(70, { dur: 0.25, vol: 0.3, type: 'sine', to: 45 }); noise({ freq: 500, to: 100, dur: 0.25, vol: 0.2 }); },
    shuffle: function () { for (var i = 0; i < 6; i++) tone(semi(392, SCALE[i % SCALE.length]), { dur: 0.1, vol: 0.06, delay: i * 0.04, type: 'triangle' }); },
    star: function (n) { tone(semi(523.25, [0, 4, 7][Math.min(2, n || 0)] + 12), { dur: 0.35, vol: 0.14, type: 'triangle' }); },
    win: function () { [0, 4, 7, 12, 16, 19, 24].forEach(function (s, i) { tone(semi(392, s), { dur: 0.4, vol: 0.12, delay: i * 0.08, type: 'triangle' }); }); },
    lose: function () { [7, 3, 0, -5].forEach(function (s, i) { tone(semi(392, s), { dur: 0.35, vol: 0.12, delay: i * 0.14, type: 'sine' }); }); },
    tick: function () { tone(1200, { dur: 0.05, vol: 0.08, type: 'square' }); },
    attack: function () { tone(200, { dur: 0.3, vol: 0.2, type: 'sawtooth', to: 600 }); },
  };

  // ------------------------------------------------------------------ müzik: yavaş akorlar ve rastgele notalar
  var CHORDS = [[0, 4, 7, 11], [5, 9, 12, 16], [9, 12, 16, 19], [7, 11, 14, 17]];
  function musicTick() {
    if (!music.on || !ctx) return;
    var chord = CHORDS[Math.floor(music.step / 4) % CHORDS.length];
    var base = 130.81;
    if (music.step % 4 === 0) chord.forEach(function (s) { tone(semi(base, s), { dur: 3.6, vol: 0.05, attack: 0.8, type: 'sine', bus: musicBus }); });
    if (Math.random() < 0.65) tone(semi(base * 4, chord[Math.floor(Math.random() * chord.length)] + (Math.random() < 0.5 ? 0 : 12)), { dur: 1.2, vol: 0.035, attack: 0.02, type: 'triangle', bus: musicBus });
    music.step++;
  }
  function startMusic() {
    if (!settings.music || !ensure() || music.on) return;
    music.on = true; musicTick();
    music.timer = setInterval(musicTick, 900);
  }
  function stopMusic() { music.on = false; clearInterval(music.timer); music.timer = null; }

  var api = {
    unlock: unlock,
    play: function (name, arg) { if (!settings.sound) return; var f = sounds[name]; if (f && ensure()) { try { f(arg); } catch (e) { /* */ } } },
    configure: function (s) {
      Object.assign(settings, s);
      if (master) master.gain.value = settings.volume;
      if (settings.music) { if (ctx && ctx.state === 'running') startMusic(); } else stopMusic();
    },
    pause: function () { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume: function () { if (ctx && ctx.state === 'suspended') ctx.resume(); },
    get settings() { return Object.assign({}, settings); },
  };
  root.RBAudio = api;
})(typeof self !== 'undefined' ? self : this);
