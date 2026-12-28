'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { GameNet, hostIdFor, MAX_PLAYERS } = require('../js/net.js');

class Emitter {
  constructor() { this.h = {}; }
  on(n, f) { (this.h[n] = this.h[n] || []).push(f); }
  emit(n, a) { (this.h[n] || []).forEach(f => f(a)); }
}
class FakePeer extends Emitter {
  constructor(id, opts) {
    super();
    Object.assign(this, { id, opts, open: false, disconnected: false, destroyed: false, reconnects: 0, dialed: [] });
    FakePeer.last = this;
  }
  reconnect() { this.disconnected = false; this.reconnects++; }
  connect(id, opts) { const c = new FakeConn(id, opts.metadata); this.dialed.push(c); return c; }
  destroy() { this.destroyed = true; }
  up() { this.open = true; this.emit('open', this.id); }
}
class FakeConn extends Emitter {
  constructor(peer, metadata) { super(); Object.assign(this, { peer, metadata, open: false, sent: [] }); }
  send(m) { this.sent.push(m); }
  close() { this.open = false; this.emit('close'); }
}

function setup(t, opts) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.Peer = FakePeer;
  const log = [];
  const net = new GameNet(Object.assign({
    code: 'ABCDEFGH', name: 'Test',
    onPeerJoin: (id, name) => log.push('join ' + name),
    onPeerLeave: id => log.push('leave ' + id),
    onAborted: r => log.push('aborted ' + r),
    onError: m => log.push('error ' + m),
    onStatus: s => log.push('status ' + s)
  }, opts));
  return { net, log, peer: FakePeer.last };
}
function guest(peer, id) {
  const c = new FakeConn(id, { name: id });
  peer.emit('connection', c);
  c.open = true;
  c.emit('open');
  return c;
}

test('hôte : reprend le même identifiant après une coupure du serveur', t => {
  const { log, peer } = setup(t, { isHost: true });
  assert.equal(peer.id, hostIdFor('abcdefgh'));
  peer.up();
  peer.open = false; peer.disconnected = true; peer.emit('disconnected');
  t.mock.timers.tick(2000);
  assert.equal(peer.reconnects, 1);
  peer.up();
  assert.deepEqual(log, ['status open', 'status connecting', 'status open']);
});

test('hôte : un joueur refusé ne compte pas comme un départ', t => {
  const { net, log, peer } = setup(t, { isHost: true });
  const c = guest(peer, 'tard');
  net.refuse('tard', 'Partie déjà en cours.');
  t.mock.timers.tick(1000);
  assert.deepEqual(c.sent, [{ t: 'aborted', reason: 'Partie déjà en cours.' }]);
  assert.deepEqual(log, ['join tard']);
});

test('hôte : le salon se limite au nombre maximal de joueurs', t => {
  const { log, peer } = setup(t, { isHost: true });
  for (let i = 1; i < MAX_PLAYERS; i++) guest(peer, 'j' + i);
  const extra = guest(peer, 'trop');
  t.mock.timers.tick(1000);
  assert.equal(log.length, MAX_PLAYERS - 1);
  assert.equal(extra.sent[0].t, 'aborted');
});

test('invité : réessaie tant que le salon est introuvable, puis abandonne', t => {
  const { log, peer } = setup(t, { isHost: false });
  peer.up();
  peer.emit('error', { type: 'peer-unavailable' });
  t.mock.timers.tick(2000);
  assert.equal(peer.dialed.length, 2);
  peer.emit('error', { type: 'peer-unavailable' });
  for (let i = 0; i < 50; i++) { t.mock.timers.tick(2000); peer.emit('error', { type: 'peer-unavailable' }); }
  assert.equal(log.filter(l => l.startsWith('error Salon introuvable')).length, 1);
  assert.ok(peer.destroyed);
});

test('invité : prévenu si l’hôte disparaît en cours de partie', t => {
  const { log, peer } = setup(t, { isHost: false });
  peer.up();
  const c = peer.dialed[0];
  c.open = true; c.emit('open'); c.close();
  assert.deepEqual(log, ['aborted La connexion avec l’hôte est perdue.']);
});
