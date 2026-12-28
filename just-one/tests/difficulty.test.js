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

function levelOf(word) {
  const full = WORDS.find(function (x) { return x.w === word; });
  return full ? full.d : 0;
}

function game(seed, difficulty) {
  return E.createGame({
    mode: 'solo',
    players: [{ name: 'Moi' }, { name: 'Bot', bot: true }],
    words: WORDS,
    rng: mulberry32(seed),
    difficulty: difficulty
  });
}

test('chaque mot de la banque a un niveau de difficulté valide (1, 2 ou 3)', () => {
  for (const entry of WORDS) {
    assert.ok([1, 2, 3].includes(entry.d), 'niveau invalide pour ' + entry.w + ' : ' + entry.d);
  }
});

test('chaque niveau a assez de mots pour constituer un paquet de 13 cartes', () => {
  for (const d of [1, 2, 3]) {
    const n = WORDS.filter(function (w) { return w.d === d; }).length;
    assert.ok(n >= E.TOTAL_CARDS, 'niveau ' + d + ' : seulement ' + n + ' mots');
  }
});

test('DIFFICULTIES expose les 4 options (mixte + 3 niveaux)', () => {
  assert.deepEqual(E.DIFFICULTIES, { mixte: 0, facile: 1, moyen: 2, difficile: 3 });
  assert.equal(E.difficultyLevel('facile'), 1);
  assert.equal(E.difficultyLevel('moyen'), 2);
  assert.equal(E.difficultyLevel('difficile'), 3);
  assert.equal(E.difficultyLevel('mixte'), 0);
  assert.equal(E.difficultyLevel('bidon'), 0);
  assert.equal(E.difficultyLevel(undefined), 0);
});

test('buildDeck filtre par niveau quand le niveau est demandé', () => {
  for (const d of ['facile', 'moyen', 'difficile']) {
    const deck = E.buildDeck(WORDS, mulberry32(7), E.TOTAL_CARDS, d);
    assert.equal(deck.length, E.TOTAL_CARDS);
    for (const card of deck) assert.equal(card.d, E.DIFFICULTIES[d], d + ' : carte hors niveau ' + card.w);
  }
});

test('buildDeck en mixte prend dans toute la banque', () => {
  const deck = E.buildDeck(WORDS, mulberry32(11), E.TOTAL_CARDS, 'mixte');
  assert.equal(deck.length, E.TOTAL_CARDS);
  const levels = new Set(deck.map(function (c) { return c.d; }));
  assert.ok(levels.size >= 2, 'un paquet mixte devrait mélanger les niveaux');
});

test('buildDeck retombe sur toute la banque si le niveau est trop pauvre', () => {
  const poor = WORDS.filter(function (w) { return w.d === 1; }).slice(0, 5)
    .concat(WORDS.filter(function (w) { return w.d !== 1; }).slice(0, 20));
  const deck = E.buildDeck(poor, mulberry32(3), E.TOTAL_CARDS, 'facile');
  assert.equal(deck.length, E.TOTAL_CARDS, 'repli sur la banque complète attendu');
});

test('createGame mémorise la difficulté et ne tire que dans ce niveau', () => {
  for (const d of ['facile', 'moyen', 'difficile']) {
    const g = game(99, d);
    assert.equal(g.difficulty, d);
    assert.equal(g.deck.length, E.TOTAL_CARDS);
    for (const card of g.deck) assert.equal(levelOf(card.w), E.DIFFICULTIES[d]);
  }
});

test('createGame sans difficulté (ou invalide) reste en mixte', () => {
  assert.equal(game(1).difficulty, 'mixte');
  assert.equal(game(2, 'bidon').difficulty, 'mixte');
  assert.equal(game(3, undefined).difficulty, 'mixte');
});

test('la difficulté survit à une sauvegarde (serialize/deserialize)', () => {
  const g = game(42, 'difficile');
  const back = E.deserialize(E.serialize(g), WORDS);
  assert.equal(back.difficulty, 'difficile');
  assert.equal(back.deck.length, g.deck.length);
});

test('la difficulté est exposée dans la vue publique (mode en ligne)', () => {
  const g = game(5, 'moyen');
  const view = E.publicState(g, 'clues', 1, {});
  assert.equal(view.difficulty, 'moyen');
  const viewMixte = E.publicState(game(6), 'clues', 1, {});
  assert.equal(viewMixte.difficulty, 'mixte');
});

test('une partie complète de 13 cartes se joue en niveau choisi', () => {
  const g = game(1234, 'facile');
  let guard = 0;
  while (!g.over && guard++ < 100) {
    const card = E.currentCard(g);
    for (const clue of E.botClues(card, 3, mulberry32(guard + 500), {})) E.addClue(g, 1, clue);
    E.revealClues(g, { cancelDuplicates: true });
    E.guess(g, card.w); // devine le mot exact : la manche se termine (guess appelle endRound)
  }
  assert.ok(g.over, 'partie terminée');
  assert.equal(g.history.length, E.TOTAL_CARDS);
  for (const h of g.history) assert.equal(levelOf(h.word), 1, 'mot hors niveau facile : ' + h.word);
});
