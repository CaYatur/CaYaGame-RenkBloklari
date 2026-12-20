/*
 * SDK yükleyici. Sırayla dener:
 *  1. /sdk/v1/cayagame.js  (game.cayadev.com üzerinde)
 *  2. vendor/cayagame.js   (depodaki kopya; site dışında SDK kendi deneme kipine geçer)
 *  3. js/cg-lite.js        (SDK hiç yüklenemezse oyunun kendi küçük yedeği)
 * ?sdk=lite adresiyle doğrudan yedek kullanılır.
 */
(function () {
  'use strict';
  function load(src, timeout) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, timeout);
      s.src = src;
      s.onload = function () { if (done) return; done = true; clearTimeout(timer); if (window.CaYaGame) resolve(); else reject(new Error('empty')); };
      s.onerror = function () { if (done) return; done = true; clearTimeout(timer); reject(new Error('load')); };
      document.head.appendChild(s);
    });
  }
  var forceLite = /[?&]sdk=lite\b/.test(location.search);
  var chain = forceLite ? load('js/cg-lite.js', 8000)
    : load('/sdk/v1/cayagame.js', 3500)
      .catch(function () { return load('vendor/cayagame.js', 5000); })
      .catch(function () { return load('js/cg-lite.js', 8000); });
  window.RBSdkReady = chain.then(function () { return window.CaYaGame; }, function () { return null; });
})();
