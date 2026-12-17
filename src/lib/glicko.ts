// Glicko-2 (Glickman, 2013), une « partie » par puzzle.
// Le puzzle est l'adversaire : son classement et son écart-type viennent de Lichess.

export interface Rating { r: number; rd: number; vol: number }

const SCALE = 173.7178;
const TAU = 0.75;
const RD_MIN = 60;
const RD_MAX = 350;
const EPS = 1e-6;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));

/** Probabilité de réussir un puzzle (0..1). */
export function expected(p: Rating, puzzleRating: number, puzzleRd: number): number {
  const mu = (p.r - 1500) / SCALE;
  const muJ = (puzzleRating - 1500) / SCALE;
  return 1 / (1 + Math.exp(-g(puzzleRd / SCALE) * (mu - muJ)));
}

/** Nouveau classement après un puzzle réussi (score 1) ou raté (score 0). */
export function update(p: Rating, puzzleRating: number, puzzleRd: number, score: 0 | 1): Rating {
  const mu = (p.r - 1500) / SCALE;
  const phi = p.rd / SCALE;
  const sigma = p.vol;
  const muJ = (puzzleRating - 1500) / SCALE;
  const gJ = g(puzzleRd / SCALE);
  const E = 1 / (1 + Math.exp(-gJ * (mu - muJ)));
  const v = 1 / (gJ * gJ * E * (1 - E));
  const delta = v * gJ * (score - E);

  // Nouvelle volatilité (algorithme d'Illinois)
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d * d) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k += 1;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > EPS; i += 1) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C; fB = fC;
  }
  const sigma2 = Math.exp(A / 2);

  const phiStar = Math.sqrt(phi * phi + sigma2 * sigma2);
  let phi2 = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  phi2 = Math.min(Math.max(phi2, RD_MIN / SCALE), RD_MAX / SCALE);
  const mu2 = mu + phi2 * phi2 * gJ * (score - E);
  return { r: 1500 + mu2 * SCALE, rd: phi2 * SCALE, vol: sigma2 };
}

/** Points gagnés et perdus pour un puzzle donné, pour l'affichage. */
export function stakes(p: Rating, puzzleRating: number, puzzleRd: number) {
  const win = Math.round(update(p, puzzleRating, puzzleRd, 1).r) - Math.round(p.r);
  const loss = Math.round(update(p, puzzleRating, puzzleRd, 0).r) - Math.round(p.r);
  return { win, loss, p: expected(p, puzzleRating, puzzleRd) };
}
