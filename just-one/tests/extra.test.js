'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');
const WORDS = require('../js/words.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function soloGame(seed) {
  return E.createGame({
    mode: 'solo',
    players: [{ name: 'Moi' }, { name: 'R1', bot: true }, { name: 'R2', bot: true }, { name: 'R3', bot: true }],
    words: WORDS,
    rng: mulberry32(seed)
  });
}

test('extraClue (solo) : pioche hors indices déjà donnés, limité à la banque du mot', () => {
  const g = soloGame(77);
  const card = E.currentCard(g);
  const bots = E.botClues(card, 3, mulberry32(1), { forceDuplicate: false });
  bots.forEach((c, i) => E.addClue(g, i + 1, c));
  const left0 = E.extraCluesLeft(g, []);
  assert.equal(left0, card.c.length - 3, 'reste = banque - indices robots');
  const seen = new Set(bots.map(E.normalize));
  const extras = [];
  for (let i = 0; i < left0; i++) {
    const c = E.extraClue(g, mulberry32(100 + i), extras);
    assert.ok(c, 'un indice doit être disponible');
    assert.ok(card.c.includes(c), 'l’indice vient bien de la banque du mot');
    assert.ok(!seen.has(E.normalize(c)), 'jamais de doublon avec un indice déjà montré');
    seen.add(E.normalize(c));
    extras.push(c);
  }
  assert.equal(E.extraCluesLeft(g, extras), 0);
  assert.equal(E.extraClue(g, mulberry32(999), extras), null, 'plus rien à donner une fois la banque épuisée');
});

test('extraCluesLeft compte aussi les extras déjà révélés', () => {
  const g = soloGame(78);
  const card = E.currentCard(g);
  const bots = E.botClues(card, 3, mulberry32(2), { forceDuplicate: false });
  bots.forEach((c, i) => E.addClue(g, i + 1, c));
  const first = E.extraClue(g, mulberry32(3), []);
  assert.ok(first);
  assert.equal(E.extraCluesLeft(g, [first]), E.extraCluesLeft(g, []) - 1);
});
