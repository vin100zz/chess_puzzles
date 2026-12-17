// Outils d'interface : échappement, icônes, en-tête, barre d'onglets, mini-échiquier, toast.
import { parsePlacement, pieceImg, uciSquares } from './board';
import { nf } from './notation';
import { profile } from './store';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel)!;
export const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];

const P: Record<string, string> = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  home: '<path d="M3.5 11L12 4l8.5 7v9h-5.5v-6h-6v6H3.5z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  stats: '<path d="M5 20V12M12 20V5M19 20v-9"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
  replay: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4.5h4.5"/>',
  first: '<path d="M6 5v14M18 5l-8 7 8 7"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/>',
  warn: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.1"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  up: '<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  rise: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  flip: '<path d="M7 4v16M7 4L4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3"/>',
  wifi: '<path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0"/><circle cx="12" cy="19" r="1"/>',
};

export function icon(name: keyof typeof P | string, size = 24, color = 'currentColor', sw = 2.2) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

// Pastilles de qualité / résultat : disque coloré à rebord, glyphe blanc dessiné au trait.
// Même grille 24×24 que les icônes : ✓ et × reprennent exactement P.check et P.x.
const GW = 3.2;
const dot = (x: number) => `<path d="M${x} 19.2h.01" stroke-width="${GW + 0.8}"/>`;
const bang = (x = 12) => `<path d="M${x} 5.2v8.3"/>${dot(x)}`;
const quest = `<path d="M8.6 8.6a3.6 3.6 0 1 1 5.2 3.2c-1.1.55-1.8 1.3-1.8 2.4v.1"/>${dot(12)}`;
const at = (dx: number, s: number, g: string) => `<g transform="translate(${12 + dx} 12) scale(${s}) translate(-12 -12)">${g}</g>`;
const star = (() => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 3.3 : 7.8;
    return `${(12 + r * Math.cos(a)).toFixed(2)},${(12.7 + r * Math.sin(a)).toFixed(2)}`;
  });
  return `<polygon points="${pts.join(' ')}" fill="currentColor" stroke-width="2"/>`;
})();
const G: Record<string, string> = {
  check: P.check, x: P.x, star, bang: bang(), bang2: bang(8.6) + bang(15.4),
  quest, quest2: at(-4.4, 0.84, quest) + at(4.4, 0.84, quest),
  questbang: at(-2.6, 0.84, quest) + at(5.3, 0.84, bang()),
};
export type Glyph = 'check' | 'x' | 'star' | 'bang' | 'bang2' | 'quest' | 'quest2' | 'questbang';

/** Pastille ronde : `label` la rend lisible par les lecteurs d'écran, sinon elle est décorative. */
export function mark(g: Glyph, color: string, label = '') {
  const glyph = (c: string, dy: number) => `<g transform="translate(16 ${15.5 + dy}) translate(-12 -12)" color="${c}" stroke="currentColor" fill="none" stroke-width="${GW}" stroke-linecap="round" stroke-linejoin="round">${G[g]}</g>`;
  return `<svg class="mark" viewBox="0 0 32 32" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>`
    + `<circle cx="16" cy="16.5" r="15.5" fill="${color}"/><circle cx="16" cy="16.5" r="15.5" fill="#000" opacity=".25"/>`
    + `<circle cx="16" cy="15.5" r="15.5" fill="${color}"/>${glyph('rgba(0,0,0,.2)', 1.1)}${glyph('#fff', 0)}</svg>`;
}

export const ratingChip = () => `<span class="chip-rating"><img src="pieces/wN.png" alt="">${profile ? nf(profile.r) : '—'}</span>`;

export function header(title: string, o: { back?: string; right?: string; sub?: string } = {}) {
  return `<header class="top${o.back ? ' with-back' : ''}">
    ${o.back ? `<a class="iconbtn" href="${o.back}" aria-label="Retour">${icon('back', 24, '#fff', 2.4)}</a>` : ''}
    <h1>${esc(title)}</h1>${o.sub ? `<span class="top-sub">${o.sub}</span>` : ''}
    ${o.right ?? ''}
  </header>`;
}

const TABS = [
  { r: '#/accueil', name: 'Accueil', i: 'home' },
  { r: '#/themes', name: 'Thèmes', i: 'grid' },
  { r: '#/stats', name: 'Stats', i: 'stats' },
  { r: '#/reglages', name: 'Réglages', i: 'sliders' },
];
export function tabbar(active: string) {
  return `<nav class="tabs" aria-label="Navigation principale">${TABS.map((t) => {
    const on = t.r === active;
    return `<a href="${t.r}"${on ? ' aria-current="page" class="on"' : ''}>${icon(t.i, 24, on ? 'var(--green)' : 'currentColor')}${t.name}</a>`;
  }).join('')}</nav>`;
}

/** Échiquier statique (listes, cartes). */
export function miniBoard(fen: string, o: { last?: string; flip?: boolean } = {}) {
  const b = parsePlacement(fen);
  const last: number[] = o.last ? uciSquares(o.last) : [];
  let h = '';
  for (let k = 0; k < 64; k += 1) {
    const row = k >> 3; const col = k & 7;
    const sq = o.flip ? row * 8 + (7 - col) : (7 - row) * 8 + col;
    const light = ((sq & 7) + (sq >> 3)) % 2 === 1;
    const hl = last.includes(sq);
    h += `<i class="${light ? 'l' : 'd'}${hl ? ' hl' : ''}">${b[sq] ? pieceImg(b[sq]) : ''}</i>`;
  }
  return `<span class="mini" aria-hidden="true">${h}</span>`;
}

let toastTimer = 0;
export function toast(msg: string) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t!.classList.remove('show'), 3200);
}

export const plural = (n: number, one: string, many: string) => `${nf(n)} ${n > 1 ? many : one}`;
