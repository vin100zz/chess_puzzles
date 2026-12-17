// Qualité d'un coup, à la chess.com : perte de chances de gain (formule Lichess).
import { Chess, type Square } from 'chess.js';
import type { Score } from './engine';
import type { Glyph } from './ui';

export interface Quality { key: string; sym: string; glyph: Glyph; color: string; label: string }
export const Q: Record<string, Quality> = {
  brilliant: { key: 'brilliant', glyph: 'bang2', sym: '!!', color: '#1baca6', label: 'Brillant' },
  best: { key: 'best', glyph: 'star', sym: '★', color: '#81b64c', label: 'Meilleur coup' },
  excellent: { key: 'excellent', glyph: 'bang', sym: '!', color: '#96bc4b', label: 'Excellent' },
  good: { key: 'good', glyph: 'check', sym: '✓', color: '#95b776', label: 'Bon coup' },
  inaccuracy: { key: 'inaccuracy', glyph: 'questbang', sym: '?!', color: '#f7c631', label: 'Imprécision' },
  mistake: { key: 'mistake', glyph: 'quest', sym: '?', color: '#ffa459', label: 'Erreur' },
  miss: { key: 'miss', glyph: 'x', sym: '×', color: '#ff7769', label: 'Occasion manquée' },
  blunder: { key: 'blunder', glyph: 'quest2', sym: '??', color: '#fa412d', label: 'Gaffe' },
};

/** Score « partie finie » : gagnant ou nulle. */
export type Eval = Score & { over?: 'w' | 'b' | 'd' };

/** Chances de gain des Blancs, 0..100. */
export function winWhite(s: Eval): number {
  if (s.over) return s.over === 'w' ? 100 : s.over === 'b' ? 0 : 50;
  if (s.mate != null) return s.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * (s.cp || 0))) - 1);
}

/** Texte court : M2, −M3, +0,7, −12, 1-0. */
export function fmtScore(s: Eval | null | undefined): string {
  if (!s) return '…';
  if (s.over) return s.over === 'w' ? '1-0' : s.over === 'b' ? '0-1' : '½-½';
  if (s.mate != null) return (s.mate < 0 ? '−' : '') + 'M' + Math.abs(s.mate);
  const v = (s.cp || 0) / 100;
  const t = Math.abs(v) >= 10 ? Math.abs(v).toFixed(0) : Math.abs(v).toFixed(1);
  return (v > 0.04 ? '+' : v < -0.04 ? '−' : '') + t.replace('.', ',');
}

/** Évaluation d'une position terminale (mat, pat, nulle), sans moteur. */
export function terminal(c: Chess): Eval | null {
  if (c.isCheckmate()) return { over: c.turn() === 'w' ? 'b' : 'w' };
  if (c.isDraw() || c.isStalemate()) return { over: 'd' };
  return null;
}

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Le coup laisse-t-il une pièce (cavalier ou plus) à prendre avec perte de matériel ? */
export function isSacrifice(fen: string, uci: string): boolean {
  const c = new Chess(fen);
  let m;
  try { m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined }); } catch { return false; }
  const v = VAL[m.promotion || m.piece];
  const gained = m.captured ? VAL[m.captured] : 0;
  if (v < 3 || v - gained < 2) return false;
  const to = m.to as Square;
  const opp = c.turn();
  const att = c.attackers(to, opp);
  if (!att.length) return false;
  const defended = c.attackers(to, m.color).length > 0;
  const vals = att.map((sq) => c.get(sq)!.type).filter((t) => t !== 'k' || !defended).map((t) => VAL[t]);
  if (!vals.length) return false;
  return !defended || Math.min(...vals) < v;
}

/** Qualité du coup `uci` joué depuis `fenBefore`. `best` : meilleur coup du moteur dans cette position. */
export function classify(fenBefore: string, uci: string, before: Eval, after: Eval, best?: string): Quality {
  const white = fenBefore.split(' ')[1] === 'w';
  const mine = (s: Eval) => (white ? winWhite(s) : 100 - winWhite(s));
  const wb = mine(before);
  const wa = mine(after);
  const drop = wb - wa;
  if (uci === best || (after.over && after.over === (white ? 'w' : 'b'))) {
    return isSacrifice(fenBefore, uci) && wa >= 50 ? Q.brilliant : Q.best;
  }
  if (drop < 2) return Q.excellent;
  if (drop < 5) return Q.good;
  if (drop < 10) return Q.inaccuracy;
  if (drop < 20) return Q.mistake;
  if (wb >= 90 && wa >= 40) return Q.miss;
  return Q.blunder;
}
