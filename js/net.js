/*
 * Renk Blokları: çevrimiçi yarış (CaYaGame odaları üzerinden, oda sahibi yetkili).
 * Herkes aynı tohumla aynı tahtada oynar; her oyuncu kendi tahtasından sorumludur.
 * Paylaşılan durum:
 *   match                    { round, seed, moves, at }          (oda sahibi yazar)
 *   result                   { round, ranking:[{id,name,score}] } (oda sahibi yazar)
 *   players.<id>.ready       true/false
 *   players.<id>.prog        { round, score, moves, board }
 *   players.<id>.done        { round, score }
 * Mesaj: { t: 'atk', n, round } → rakibe n taş.
 */
(function (root) {
  'use strict';
  var RACE_MOVES = 20, RACE_TIMEOUT = 240000;

  function Net(sdk, cb) {
    this.sdk = sdk; this.cb = cb || {};
    this.round = 0; this.inMatch = false; this.finalTimer = null;
    var self = this;
    this.offs = [
      sdk.on('room', function () { self.emit('room'); }),
      sdk.on('player-join', function () { self.emit('players'); }),
      sdk.on('player-leave', function (p) { self.emit('players'); if (self.cb.left) self.cb.left(self.nameOf(p && p.id, p && p.name)); self.hostCheck(); }),
      sdk.on('host', function () { self.emit('players'); self.hostCheck(); }),
      sdk.on('state', function (e) { self.onState(e); }),
      sdk.on('message', function (m) { self.onMessage(m); }),
      sdk.on('room-closed', function () { self.emit('closed'); }),
      sdk.on('kicked', function () { self.emit('closed'); }),
    ];
  }
  Net.RACE_MOVES = RACE_MOVES;
  Net.prototype.emit = function (name, a, b) { if (this.cb[name]) this.cb[name](a, b); };
  Net.prototype.destroy = function () { this.offs.forEach(function (f) { if (f) f(); }); clearTimeout(this.finalTimer); };
  Net.prototype.rooms = function () { return this.sdk.rooms; };
  Net.prototype.me = function () { return this.sdk.rooms.me; };
  Net.prototype.isHost = function () { return this.sdk.rooms.isHost; };
  Net.prototype.state = function () { return this.sdk.rooms.state || {}; };
  Net.prototype.players = function () {
    var st = this.state(), host = this.sdk.rooms.hostId, me = this.me();
    return this.sdk.rooms.players.map(function (p) {
      return { id: p.id, name: p.name || '?', avatar: p.avatar || null, host: p.id === host, me: p.id === me, ready: !!st['players.' + p.id + '.ready'], connected: p.connected !== false };
    });
  };
  Net.prototype.nameOf = function (id, fallback) {
    var p = this.sdk.rooms.players.filter(function (x) { return x.id === id; })[0];
    return (p && p.name) || fallback || '?';
  };

  // ------------------------------------------------------------------ odaya giriş
  Net.prototype.quick = function () { return this.sdk.rooms.quickJoin({ mode: 'race', maxPlayers: 4 }); };
  Net.prototype.create = function () { return this.sdk.rooms.create({ private: true, maxPlayers: 4, mode: 'race' }); };
  Net.prototype.join = function (code) { return this.sdk.rooms.join(String(code || '').trim().toUpperCase()); };
  Net.prototype.lobby = function () { return this.sdk.rooms.openLobby(); };
  Net.prototype.leave = function () { this.inMatch = false; clearTimeout(this.finalTimer); return this.sdk.rooms.inRoom ? this.sdk.rooms.leave() : Promise.resolve(); };
  Net.prototype.setReady = function (r) { return this.sdk.rooms.setMyState('ready', !!r); };
  Net.prototype.canStart = function () {
    var ps = this.players();
    return this.isHost() && ps.length >= 2 && ps.every(function (p) { return p.ready || p.host; });
  };
  /** Oda sahibi yarışı başlatır. */
  Net.prototype.start = function () {
    if (!this.isHost()) return Promise.resolve(false);
    var cur = this.state().match;
    var round = (cur && cur.round || 0) + 1;
    var seed = 'race-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    var self = this;
    return this.sdk.rooms.setState('result', null).catch(function () {}).then(function () {
      return self.sdk.rooms.setState('match', { round: round, seed: seed, moves: RACE_MOVES, at: Date.now() });
    }).then(function () { try { self.sdk.rooms.setProps({ started: true }); } catch (e) { /* */ } return true; });
  };

  // ------------------------------------------------------------------ oyun sırasında
  Net.prototype.progress = function (score, movesLeft, board) {
    if (!this.inMatch) return;
    this.sdk.rooms.setMyState('prog', { round: this.round, score: score, moves: movesLeft, board: board }).catch(function () {});
  };
  Net.prototype.finish = function (score) {
    if (!this.inMatch) return;
    var self = this;
    this.sdk.rooms.setMyState('done', { round: this.round, score: score }).then(function () { self.hostCheck(); }).catch(function () {});
    this.sdk.rooms.setMyState('ready', false).catch(function () {});
  };
  /** Rastgele bir rakibe saldırı. */
  Net.prototype.attack = function (n) {
    if (!this.inMatch || n <= 0) return null;
    var me = this.me(), st = this.state(), round = this.round;
    var targets = this.sdk.rooms.players.filter(function (p) {
      var d = st['players.' + p.id + '.done'];
      return p.id !== me && !(d && d.round === round);
    });
    if (!targets.length) return null;
    var t = targets[Math.floor(Math.random() * targets.length)];
    this.sdk.rooms.send({ t: 'atk', n: Math.min(4, n), round: round }, { to: t.id }).catch(function () {});
    return t;
  };
  Net.prototype.rivals = function () {
    var me = this.me(), st = this.state(), round = this.round, self = this;
    return this.sdk.rooms.players.filter(function (p) { return p.id !== me; }).map(function (p) {
      var prog = st['players.' + p.id + '.prog'], done = st['players.' + p.id + '.done'];
      prog = prog && prog.round === round ? prog : null;
      done = done && done.round === round ? done : null;
      return { id: p.id, name: self.nameOf(p.id, p.name), avatar: p.avatar || null, score: done ? done.score : (prog ? prog.score : 0), moves: prog ? prog.moves : RACE_MOVES, board: prog ? prog.board : null, done: !!done };
    });
  };

  Net.prototype.onMessage = function (m) {
    var d = m && m.data;
    if (!d || d.t !== 'atk' || !this.inMatch || d.round !== this.round) return;
    this.emit('attack', Math.max(1, Math.min(4, d.n | 0)), this.nameOf(m.from));
  };
  Net.prototype.onState = function (e) {
    var key = e.key, v = e.value;
    if (key === 'match' && v && v.round > this.round) {
      this.round = v.round; this.inMatch = true;
      this.emit('match', v);
      var self = this;
      clearTimeout(this.finalTimer);
      this.finalTimer = setTimeout(function () { self.hostCheck(true); }, RACE_TIMEOUT);
      return;
    }
    if (key === 'result' && v && v.round === this.round) {
      this.inMatch = false; clearTimeout(this.finalTimer);
      this.emit('result', v);
      return;
    }
    if (/^players\./.test(key)) {
      if (/\.prog$/.test(key) || /\.done$/.test(key)) { this.emit('progress'); this.hostCheck(); }
      else this.emit('players');
    }
  };
  /** Oda sahibi: herkes bitirince (ya da süre dolunca) sonucu yazar. */
  Net.prototype.hostCheck = function (force) {
    if (!this.isHost() || !this.inMatch) return;
    var st = this.state(), round = this.round, self = this;
    var res = st.result;
    if (res && res.round === round) return;
    var players = this.sdk.rooms.players;
    var allDone = players.every(function (p) { var d = st['players.' + p.id + '.done']; return d && d.round === round; });
    if (!allDone && !force) return;
    var ranking = players.map(function (p) {
      var d = st['players.' + p.id + '.done'], pr = st['players.' + p.id + '.prog'];
      var score = d && d.round === round ? d.score : (pr && pr.round === round ? pr.score : 0);
      return { id: p.id, name: self.nameOf(p.id, p.name), score: score };
    }).sort(function (a, b) { return b.score - a.score; });
    this.sdk.rooms.setState('result', { round: round, ranking: ranking, at: Date.now() }).catch(function () {});
  };

  root.RBNet = Net;
})(typeof self !== 'undefined' ? self : this);
