/* Couche réseau du mode en ligne : WebRTC (data channel) entre appareils,
   avec mise en relation par le serveur public PeerJS (js/vendor/peerjs.min.js).
   Le code de partie donne l'identifiant de l'hôte : "just-one-v1-<code>".
   L'hôte fait autorité sur l'état du jeu ; les clients envoient des actions. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JustOneNet = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  const APP_PREFIX = 'just-one-v1';
  const MAX_PLAYERS = 7;
  const RETRY_MS = 2000;          // pause entre deux tentatives (serveur ou salon)
  const ATTEMPT_MS = 15000;       // une connexion non ouverte après ce délai est relancée
  const JOIN_TIMEOUT_MS = 90000;  // laisse à l'hôte le temps de revenir après avoir envoyé le code
  const FLUSH_MS = 300;           // délai pour que le dernier message parte avant la fermeture

  function randomId(len) {
    const A = 'abcdefghjkmnpqrstuvwxyz23456789';
    let s = '';
    for (let i = 0; i < (len || 10); i++) s += A[Math.floor(Math.random() * A.length)];
    return s;
  }

  function hostIdFor(code) {
    return APP_PREFIX + '-' + String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function cleanName(name) {
    return String(name || 'Joueur').slice(0, 14);
  }

  /* onStatus(statut) :
     - hôte : 'connecting' (serveur injoignable pour l'instant) ou 'open' (le salon peut être rejoint) ;
     - invité : 'connecting', 'searching' (salon introuvable pour l'instant) ou 'linking' (connexion directe difficile). */
  function GameNet(opts) {
    const self = this;
    const noop = function () {};
    this.code = opts.code;
    this.name = cleanName(opts.name);
    this.isHost = !!opts.isHost;
    this.onView = opts.onView || noop;
    this.onAction = opts.onAction || noop;
    this.onPeerJoin = opts.onPeerJoin || noop;
    this.onPeerLeave = opts.onPeerLeave || noop;
    this.onAborted = opts.onAborted || noop;
    this.onError = opts.onError || noop;
    this.onStatus = opts.onStatus || noop;
    this.hostId = hostIdFor(this.code);
    this.id = this.isHost ? this.hostId : APP_PREFIX + '-joueur-' + randomId(16);
    this.token = randomId(16);    // constant : permet de reprendre le même identifiant après une coupure
    this.peer = null;
    this.conns = {};              // hôte : joueurs acceptés, par identifiant
    this.hostConn = null;         // invité : connexion vers l'hôte
    this.connected = false;
    this.closed = false;
    this.status = 'connecting';
    this._retryTimer = null;
    this._attemptTimer = null;
    this._joinTimer = null;

    // Un téléphone coupe la liaison au serveur quand le navigateur passe en arrière-plan
    // (par exemple pour envoyer le code) : on la rétablit au retour.
    this._onVisible = function () {
      if (root.document && root.document.visibilityState === 'visible') self._refresh();
    };
    this._onOnline = function () { self._refresh(); };
    if (root.document) root.document.addEventListener('visibilitychange', this._onVisible);
    if (root.addEventListener) root.addEventListener('online', this._onOnline);

    if (!this.isHost) {
      this._joinTimer = setTimeout(function () {
        self._fail(self.status === 'linking'
          ? 'Salon trouvé, mais la connexion directe entre les appareils est impossible. Essayez de vous mettre sur le même Wi-Fi.'
          : self.status === 'searching'
            ? 'Salon introuvable. Vérifie le code et que l’hôte a bien le jeu ouvert à l’écran.'
            : 'Serveur de mise en relation injoignable. Vérifie ta connexion et réessaie.');
      }, JOIN_TIMEOUT_MS);
    }
    this._connectServer();
  }

  GameNet.prototype._setStatus = function (status) {
    if (this.closed || this.status === status) return;
    this.status = status;
    this.onStatus(status);
  };

  GameNet.prototype._fail = function (message) {
    if (this.closed) return;
    this.close();
    this.onError(message);
  };

  /* ---------- liaison au serveur de mise en relation ---------- */

  GameNet.prototype._connectServer = function () {
    const self = this;
    if (this.closed) return;
    clearTimeout(this._retryTimer);
    this._retryTimer = null;
    if (this.peer && !this.peer.destroyed) {
      if (this.peer.disconnected) this.peer.reconnect();
      return;
    }
    if (!root.Peer) { setTimeout(function () { self._fail('Le mode en ligne n’a pas pu se charger. Recharge la page.'); }, 0); return; }
    // Surchargeable (tests, serveur auto-hébergé) via window.JUST_ONE_PEER_OPTIONS.
    const peer = new root.Peer(this.id, Object.assign({ debug: 0, token: this.token }, root.JUST_ONE_PEER_OPTIONS));
    this.peer = peer;
    peer.on('open', function () {
      if (self.isHost) self._setStatus('open');
      else self._joinHost();
    });
    peer.on('connection', function (conn) { self._onGuest(conn); });
    // Les connexions directes déjà ouvertes survivent à la perte du serveur.
    peer.on('disconnected', function () {
      if (self.isHost) self._setStatus('connecting');
      self._retryServer();
    });
    peer.on('error', function (err) {
      if (self.closed) return;
      const type = err && err.type;
      if (type === 'browser-incompatible') { self._fail('Ce navigateur ne permet pas de jouer en ligne.'); return; }
      if (type === 'peer-unavailable') {
        if (!self.isHost && !self.connected) { self._setStatus('searching'); self._retryJoin(); }
        return;
      }
      self._retryServer();
    });
  };

  GameNet.prototype._retryServer = function () {
    const self = this;
    if (this.closed || this.connected || this._retryTimer) return;
    this._retryTimer = setTimeout(function () { self._retryTimer = null; self._connectServer(); }, RETRY_MS);
  };

  // La liaison peut être morte sans que le navigateur l'ait signalé : on la rouvre d'office.
  GameNet.prototype._refresh = function () {
    if (this.closed || this.connected || !this.peer) return;
    if (this.peer.open && !this.peer.disconnected) this.peer.disconnect();
    this._connectServer();
  };

  /* ---------- côté invité ---------- */

  GameNet.prototype._joinHost = function () {
    const self = this;
    if (this.closed || this.connected || !this.peer || !this.peer.open) return;
    clearTimeout(this._attemptTimer);
    this._dropHostConn();
    const conn = this.peer.connect(this.hostId, { serialization: 'json', metadata: { name: this.name } });
    if (!conn) { this._retryJoin(); return; }
    this.hostConn = conn;
    this._attemptTimer = setTimeout(function () { self._setStatus('linking'); self._joinHost(); }, ATTEMPT_MS);
    conn.on('open', function () {
      if (self.closed || self.hostConn !== conn) return;
      self.connected = true;
      clearTimeout(self._attemptTimer);
      clearTimeout(self._joinTimer);
    });
    conn.on('data', function (msg) {
      if (self.closed || self.hostConn !== conn || !msg) return;
      if (msg.t === 'view') self.onView(msg.view);
      else if (msg.t === 'aborted') { self.close(); self.onAborted(msg.reason || 'Partie interrompue.'); }
      else if (msg.t === 'error') self.onError(msg.message || 'Erreur.');
    });
    conn.on('close', function () {
      if (self.closed || self.hostConn !== conn) return;
      if (self.connected) { self.close(); self.onAborted('La connexion avec l’hôte est perdue.'); }
      else self._retryJoin();
    });
    conn.on('error', function (err) {
      if (self.closed || self.hostConn !== conn || self.connected) return;
      if (err && err.type === 'negotiation-failed') self._setStatus('linking');
      self._retryJoin();
    });
  };

  GameNet.prototype._retryJoin = function () {
    const self = this;
    if (this.closed || this.connected) return;
    clearTimeout(this._attemptTimer);
    this._attemptTimer = setTimeout(function () { self._joinHost(); }, RETRY_MS);
  };

  GameNet.prototype._dropHostConn = function () {
    const old = this.hostConn;
    this.hostConn = null;
    if (old) { try { old.close(); } catch (e) {} }
  };

  /* ---------- côté hôte ---------- */

  GameNet.prototype._onGuest = function (conn) {
    const self = this;
    if (!this.isHost || this.closed) { conn.close(); return; }
    conn.on('open', function () {
      if (self.closed) return;
      if (Object.keys(self.conns).length >= MAX_PLAYERS - 1) {
        self._sayGoodbye(conn, 'Cette partie est complète (' + MAX_PLAYERS + ' joueurs max).');
        return;
      }
      self.conns[conn.peer] = conn;
      self.onPeerJoin(conn.peer, cleanName(conn.metadata && conn.metadata.name));
    });
    conn.on('data', function (msg) {
      if (msg && self.conns[conn.peer] === conn) self.onAction(conn.peer, msg);
    });
    conn.on('close', function () {
      if (self.conns[conn.peer] !== conn) return;   // jamais accepté, ou refusé
      delete self.conns[conn.peer];
      if (!self.closed) self.onPeerLeave(conn.peer);
    });
    conn.on('error', function () {});
  };

  GameNet.prototype._sayGoodbye = function (conn, reason) {
    try { conn.send({ t: 'aborted', reason: reason }); } catch (e) {}
    setTimeout(function () { try { conn.close(); } catch (e) {} }, FLUSH_MS);
  };

  // Refuse un joueur qui vient d'arriver : il ne compte pas comme un départ.
  GameNet.prototype.refuse = function (peerId, reason) {
    const conn = this.conns[peerId];
    if (!conn) return;
    delete this.conns[peerId];
    this._sayGoodbye(conn, reason);
  };

  GameNet.prototype.sendTo = function (peerId, msg) {
    const conn = this.conns[peerId];
    if (conn && conn.open) { try { conn.send(msg); } catch (e) {} }
  };

  /* ---------- commun ---------- */

  GameNet.prototype.send = function (msg) {
    if (this.isHost) Object.keys(this.conns).forEach(function (id) { this.sendTo(id, msg); }, this);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(msg);
  };

  GameNet.prototype.close = function (reason) {
    if (this.closed) return;
    if (this.isHost) this.send({ t: 'aborted', reason: reason || 'L’hôte a quitté la partie.' });
    this.closed = true;
    clearTimeout(this._retryTimer);
    clearTimeout(this._attemptTimer);
    clearTimeout(this._joinTimer);
    if (root.document) root.document.removeEventListener('visibilitychange', this._onVisible);
    if (root.removeEventListener) root.removeEventListener('online', this._onOnline);
    const peer = this.peer;
    if (peer) setTimeout(function () { try { peer.destroy(); } catch (e) {} }, this.isHost ? FLUSH_MS : 0);
    this.conns = {};
  };

  return {
    GameNet: GameNet,
    hostIdFor: hostIdFor,
    MAX_PLAYERS: MAX_PLAYERS
  };
});
