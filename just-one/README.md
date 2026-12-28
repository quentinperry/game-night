# Just One mobile

Version mobile (PWA statique, sans build ni dépendance) du jeu coopératif **Just One**
(Ludovic Roudy et Bruno Sautter, Repos Production). Projet de fan non officiel, avec sa propre liste de mots.

Trois façons de jouer, sans compte :

- **Solo** : tu es toujours le devineur, 3 robots écrivent chacun un indice (sans annulation des doublons). Tu peux demander des **indices supplémentaires** (bouton 💡), dans la limite des indices disponibles pour le mot.
- **Sélecteur de difficulté** (solo, entre amis et salon en ligne) : **Mixte**, **Facile**, **Moyen** ou **Difficile**. Chaque mot de la banque est tagué avec un niveau (champ `d`) et le paquet de 13 cartes est tiré dans ce niveau uniquement.
- **Entre amis** : 2 à 7 joueurs sur le même appareil. L'appli indique à qui le passer.
- **En ligne** : 2 à 7 joueurs, chacun sur son appareil. L'hôte crée un salon et partage un code de
  8 caractères. Les appareils se connectent en WebRTC direct ; la mise en relation passe par le
  serveur public PeerJS (0.peerjs.com, gratuit, sans garantie de disponibilité). L'hôte fait autorité : le mot en cours n'est jamais envoyé aux clients et le
  devineur ne reçoit pas les indices annulés.

## Règles implémentées

- 13 cartes par partie, un devineur à tour de rôle (toujours toi en solo).
- Chaque autre joueur, **en voyant le mot**, écrit **un seul mot** d'indice, en secret.
- Les indices **identiques sont annulés** avant d'être montrés au devineur.
- Le devineur n'a droit qu'à **une seule tentative**, ou peut **passer**.
- Bonne réponse : +1 point. Mauvaise réponse : la carte en cours **et la suivante** sont perdues.
  Passer : seule la carte en cours est perdue.
- Variante 2–3 joueurs : **2 indices** écrits par joueur.
- Barème final sur 13 : 13 parfait · 12 incroyable · 11 excellent · 9-10 très beau · 7-8 dans la
  moyenne · 4-6 bon début · 0-3 à retenter.
- Partie sauvegardée automatiquement (bouton « Continuer » à l'accueil) et meilleur score local.

## Utilisation

Ouvrir `index.html` dans un navigateur mobile, ou servir le dossier statiquement :

```bash
cd just-one
python3 -m http.server 8000
# puis ouvrir http://localhost:8000 sur le téléphone (même réseau)
```

Puis « Ajouter à l'écran d'accueil » : l'appli devient installable et fonctionne **hors-ligne**
(service worker) après le premier chargement.

## Structure

```
index.html            structure des écrans + règles
css/style.css         thème « soirée jeux » : fond nuit violette, cartes crème, indices au feutre
fonts/                Fredoka + Caveat Brush (woff2 auto-hébergées, licence SIL OFL, voir fonts/OFL.txt)
js/words.js           banque de 991 mots FR (sélection inspirée des listes Wikipédia « Articles vitaux » niveaux 2-4, mots trop simples du quotidien retirés), champ `d` = difficulté (1 facile, 2 moyen, 3 difficile) + indices d'un mot pour les robots
js/engine.js          moteur pur (navigateur + Node) : manches, doublons, score, barème, difficultés, vue publique (anti-fuite du mot)
js/net.js             mode en ligne : WebRTC, mise en relation PeerJS par code de partie
js/vendor/            bibliothèque PeerJS 1.5.5 embarquée (licence MIT)
js/app.js             interface : écrans, pass-and-play, solo, en ligne, sauvegarde
manifest.webmanifest  + icon.svg + sw.js   packaging PWA / hors-ligne
tests/                tests Node du moteur et de la banque de mots
```

## Tests

```bash
node --test
```

## Fichiers livrés tels quels

Aucun outil de build : ouvrir directement `index.html` fonctionne aussi (sauf le service worker,
qui exige un contexte sécurisé (`localhost` ou HTTPS)).
