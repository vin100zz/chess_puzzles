# Puzzles d'échecs hors ligne

PWA pour téléphone Android : 100 000 puzzles Lichess, un classement Glicko-2 qui suit ton niveau,
et une analyse Stockfish après chaque puzzle. Tout marche sans réseau une fois l'appli installée.

**Jouer : https://vin100zz.github.io/chess_puzzles/**

## Lancer

```powershell
npm install
npm run dev        # http://127.0.0.1:5173 (sans service worker)
npm run build      # vérifie les types puis construit dist/
npm run preview    # http://127.0.0.1:4173 : la version construite, avec le mode hors ligne
```

Sur le téléphone : ouvrir https://vin100zz.github.io/chess_puzzles/ dans Chrome, menu ⋮ puis « Installer l'application ».
Il faut une première visite en ligne ; ensuite tout part du cache (environ 6,5 Mo).

Mises à jour : l'appli cherche une nouvelle version à chaque lancement et à chaque retour au premier plan.
Une fois téléchargée, elle s'applique d'elle-même dès qu'on est sur un écran calme (accueil, thèmes, stats,
erreurs, réglages), ou quand l'appli passe en arrière-plan entre deux puzzles ; jamais au milieu d'un puzzle
ou d'une analyse.

## Ce qu'il y a dedans

| Dossier | Rôle |
|---|---|
| `src/lib/board.ts` | Échiquier tactile (toucher-toucher ou glisser, promotion, flèches, animation), repris de `chess-traits/ui` |
| `src/lib/glicko.ts` | Glicko-2 : tau 0,75, écart-type entre 60 et 350 |
| `src/lib/puzzles.ts` | Packs gzip par tranche de 100 points, choix du puzzle à ±50 de la cible (puis plus large) |
| `src/lib/store.ts` | IndexedDB : réglages, classement, essais, erreurs à revoir (1, 3 puis 7 jours) |
| `src/lib/engine.ts` | Stockfish 19 lite (WASM, un fil) dans un Web Worker |
| `src/lib/classify.ts` | Qualité des coups (brillant, meilleur, imprécision, gaffe…) d'après la perte de chances de gain |
| `src/screens/` | Bienvenue, Accueil, Puzzle, Analyse, Thèmes, Erreurs, Statistiques, Réglages |
| `public/puzzles/` | 25 packs (`p4.bin` … `p28.bin`) et `index.json` |
| `public/stockfish/` | `stockfish-19-lite-single.js` et `.wasm` |

## Refaire les packs de puzzles

```powershell
curl.exe -L -o .cache/lichess_db_puzzle.csv.zst https://database.lichess.org/lichess_db_puzzle.csv.zst
npm run puzzles
```

Filtre : écart-type ≤ 90, popularité ≥ 80, au moins 300 parties, classement entre 400 et 2 899.
Le tirage est reproductible (graine fixe). Il faut Node 22.15 ou plus (décompression zstd intégrée).

## Publier sur GitHub Pages

Le workflow `.github/workflows/deploy.yml` construit et publie `dist/` à chaque push sur `main`.
Dans le dépôt : Settings → Pages → Source : « GitHub Actions ». Les chemins sont relatifs,
l'appli marche donc aussi dans un sous-dossier (`https://<compte>.github.io/<depot>/`).

## Licences

- Puzzles : [base Lichess](https://database.lichess.org/#puzzles), CC0.
- Stockfish : GPL-3.0 ([nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js)). Si l'appli est publiée,
  le code source de Stockfish doit rester accessible (le lien ci-dessus suffit).
- Pièces : sprites de `chess-traits/ui/pieces`.
