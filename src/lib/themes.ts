// Noms français des thèmes Lichess, et regroupements de l'écran « Par thème ».

export const THEME_FR: Record<string, string> = {
  advancedPawn: 'Pion avancé', advantage: 'Avantage', anastasiaMate: "Mat d'Anastasia", arabianMate: 'Mat arabe',
  attackingF2F7: 'Attaque sur f2 ou f7', attraction: 'Attraction', backRankMate: 'Mat du couloir', balestraMate: 'Mat de Balestra',
  bishopEndgame: 'Finale de fous', blindSwineMate: 'Mat des cochons aveugles', bodenMate: 'Mat de Boden', capturingDefender: 'Capture du défenseur',
  castling: 'Roque', clearance: 'Dégagement', collinearMove: 'Coup colinéaire', cornerMate: 'Mat du coin', crushing: 'Écrasant',
  defensiveMove: 'Coup défensif', deflection: 'Déviation', discoveredAttack: 'Attaque découverte', discoveredCheck: 'Échec à la découverte',
  doubleBishopMate: 'Mat des deux fous', doubleCheck: 'Échec double', dovetailMate: "Mat en queue d'aronde", enPassant: 'Prise en passant',
  endgame: 'Finale', epauletteMate: 'Mat des épaulettes', equality: 'Égalité', exposedKing: 'Roi exposé', fork: 'Fourchette',
  hangingPiece: 'Pièce en prise', hookMate: 'Mat du crochet', interference: 'Interférence', intermezzo: 'Coup intermédiaire',
  killBoxMate: 'Mat de la boîte', kingsideAttack: "Attaque à l'aile roi", knightEndgame: 'Finale de cavaliers', long: 'Puzzle long',
  master: 'Partie de maître', masterVsMaster: 'Maître contre maître', mate: 'Mat', mateIn1: 'Mat en 1', mateIn2: 'Mat en 2',
  mateIn3: 'Mat en 3', mateIn4: 'Mat en 4', mateIn5: 'Mat en 5 et plus', middlegame: 'Milieu de partie', morphysMate: 'Mat de Morphy',
  oneMove: 'En un coup', opening: 'Ouverture', operaMate: "Mat de l'opéra", pawnEndgame: 'Finale de pions', pillsburysMate: 'Mat de Pillsbury',
  pin: 'Clouage', promotion: 'Promotion', queenEndgame: 'Finale de dames', queenRookEndgame: 'Finale dame et tour',
  queensideAttack: "Attaque à l'aile dame", quietMove: 'Coup tranquille', rookEndgame: 'Finale de tours', sacrifice: 'Sacrifice',
  short: 'Puzzle court', skewer: 'Enfilade', smotheredMate: "Mat à l'étouffée", superGM: 'Partie de super GM',
  swallowstailMate: "Mat en queue d'hirondelle", trappedPiece: 'Pièce piégée', triangleMate: 'Mat du triangle',
  underPromotion: 'Sous-promotion', veryLong: 'Très long', vukovicMate: 'Mat de Vuković', xRayAttack: 'Attaque aux rayons X',
  zugzwang: 'Zugzwang',
};

/** Thèmes qui décrivent le puzzle sans être une idée tactique : pas affichés en étiquette. */
const META = new Set(['advantage', 'crushing', 'equality', 'short', 'long', 'veryLong', 'oneMove', 'master', 'masterVsMaster',
  'superGM', 'opening', 'middlegame', 'endgame', 'mate']);

export const themeName = (k: string) => THEME_FR[k] || k;

/** Étiquettes à montrer à la fin d'un puzzle (les plus parlantes d'abord). */
export function tags(themes: string[]): string[] {
  const t = themes.filter((k) => !META.has(k));
  return (t.length ? t : themes.filter((k) => k !== 'advantage' && k !== 'crushing')).slice(0, 4).map(themeName);
}

/** Les 16 thèmes de l'écran « Par thème ». */
export interface ThemeGroup { id: string; name: string; keys: string[] }
export const THEME_GROUPS: ThemeGroup[] = [
  { id: 'mateIn1', name: 'Mat en 1', keys: ['mateIn1'] },
  { id: 'mateIn2', name: 'Mat en 2', keys: ['mateIn2'] },
  { id: 'mateIn3', name: 'Mat en 3 et plus', keys: ['mateIn3', 'mateIn4', 'mateIn5'] },
  { id: 'backRankMate', name: 'Mat du couloir', keys: ['backRankMate'] },
  { id: 'fork', name: 'Fourchette', keys: ['fork'] },
  { id: 'pin', name: 'Clouage', keys: ['pin'] },
  { id: 'skewer', name: 'Enfilade', keys: ['skewer'] },
  { id: 'discoveredAttack', name: 'Attaque découverte', keys: ['discoveredAttack'] },
  { id: 'deflection', name: 'Déviation', keys: ['deflection'] },
  { id: 'attraction', name: 'Attraction', keys: ['attraction'] },
  { id: 'sacrifice', name: 'Sacrifice', keys: ['sacrifice'] },
  { id: 'hangingPiece', name: 'Pièce en prise', keys: ['hangingPiece'] },
  { id: 'promotion', name: 'Promotion', keys: ['promotion'] },
  { id: 'pawnEndgame', name: 'Finale de pions', keys: ['pawnEndgame'] },
  { id: 'rookEndgame', name: 'Finale de tours', keys: ['rookEndgame'] },
  { id: 'defensiveMove', name: 'Coup défensif', keys: ['defensiveMove'] },
];
export const groupById = (id: string) => THEME_GROUPS.find((g) => g.id === id);

export const PHASES = [
  { id: '', name: 'Tous' },
  { id: 'opening', name: 'Ouverture' },
  { id: 'middlegame', name: 'Milieu' },
  { id: 'endgame', name: 'Finale' },
];
