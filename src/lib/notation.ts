// Notation : SAN anglaise de chess.js -> française (R D T F C) si réglée ainsi.
import { Chess } from 'chess.js';
import { settings } from './store';

const FR: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };

export function sanFr(san: string): string {
  if (settings.notation === 'en') return san;
  return san.replace(/[KQRBN]/g, (c) => FR[c]);
}

/** Numéro de coup devant un coup joué depuis `fen` : « 23. » pour les Blancs, « 22… » pour les Noirs. */
export function moveNo(fen: string): string {
  const p = fen.split(' ');
  return p[1] === 'w' ? `${p[5]}.` : `${p[5]}…`;
}

/** UCI -> SAN (anglaise) depuis une position. Renvoie null si le coup est illégal. */
export function uciToSan(fen: string, uci: string): string | null {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    return m ? m.san : null;
  } catch { return null; }
}

/** Ligne UCI -> texte « 23. Dd8+ Txd8 24. Txd8# », coupée à `max` demi-coups. */
export function lineText(fen: string, pv: string[], max = 8): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (let i = 0; i < Math.min(pv.length, max); i += 1) {
    const before = c.fen();
    let m;
    try { m = c.move({ from: pv[i].slice(0, 2), to: pv[i].slice(2, 4), promotion: pv[i][4] || undefined }); } catch { break; }
    if (!m) break;
    const side = before.split(' ')[1];
    if (i === 0 || side === 'w') out.push(moveNo(before) + ' ' + sanFr(m.san));
    else out.push(sanFr(m.san));
  }
  return out.join(' ');
}

/** Nombres à la française, espace fine insécable : 1 516. */
export const nf = (n: number) => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, ' ');
/** Écart signé : +16, −18. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
