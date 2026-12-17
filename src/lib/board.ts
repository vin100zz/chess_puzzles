// Échiquier tactile (repris de chess-traits/ui) : toucher-toucher ou glisser, promotion,
// flèches, anneau d'indice, case rouge, pastille de qualité, animation des coups.
import type { Chess } from 'chess.js';
import { settings } from './store';

export const FILES = 'abcdefgh';
export const sqName = (i: number) => FILES[i & 7] + ((i >> 3) + 1);
export const sqIndex = (n: string) => FILES.indexOf(n[0]) + 8 * (+n[1] - 1);

export interface Arrow { from: number; to: number; color: string }
/** Pastille posée sur une case : `html` est une icône SVG (ui.icon) ou un symbole texte. */
export interface Badge { sq: number; html: string; color: string }
export interface BoardState {
  fen: string;
  last?: [number, number] | null;
  check?: number | null;
  legal?: string[];
  interactive?: boolean;
  arrows?: Arrow[];
  ring?: number | null;
  red?: number | null;
  badge?: Badge | null;
  orientation?: 'w' | 'b';
}

export const pieceImg = (p: string) => `<img class="pc" src="pieces/${p === p.toUpperCase() ? 'w' : 'b'}${p.toUpperCase()}.png" alt="" draggable="false">`;

export function parsePlacement(fen: string): string[] {
  const board = Array<string>(64).fill('');
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') f += +ch;
      else { board[(7 - i) * 8 + f] = ch; f += 1; }
    }
  });
  return board;
}

export const legalUci = (c: Chess) => c.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));

export function checkSq(c: Chess): number | null {
  if (!c.inCheck()) return null;
  const b = parsePlacement(c.fen());
  const k = b.indexOf(c.turn() === 'w' ? 'K' : 'k');
  return k >= 0 ? k : null;
}

export const uciSquares = (u: string): [number, number] => [sqIndex(u.slice(0, 2)), sqIndex(u.slice(2, 4))];

const ANIM_MS = 300;
const ANIM_EASE = 'cubic-bezier(.4, 0, .2, 1)';
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface Anim { moves: [number, number][]; gone: { sq: number; p: string } | null; t0: number }

/** Pièces qui glissent (la tour aussi pour un roque) et pièce prise qui s'efface (prise en passant comprise). */
function planAnim(prev: string[], from: number, to: number): Omit<Anim, 't0'> {
  const p = prev[from].toLowerCase();
  const moves: [number, number][] = [[from, to]];
  let gone: Anim['gone'] = prev[to] ? { sq: to, p: prev[to] } : null;
  const df = (to & 7) - (from & 7);
  if (p === 'k' && Math.abs(df) === 2) moves.push(df > 0 ? [from + 3, from + 1] : [from - 4, from - 1]);
  if (p === 'p' && df !== 0 && !prev[to]) {
    const ep = (from & ~7) | (to & 7);
    if (prev[ep]) gone = { sq: ep, p: prev[ep] };
  }
  return { moves, gone };
}

export class Board {
  readonly root: HTMLElement;
  private el: HTMLElement;
  private svg: SVGSVGElement;
  private promo: HTMLElement;
  private badgeEl: HTMLElement;
  private s: Required<BoardState> = { fen: '8/8/8/8/8/8/8/8 w - - 0 1', last: null, check: null, legal: [], interactive: false, arrows: [], ring: null, red: null, badge: null, orientation: 'w' };
  private board: string[] = Array(64).fill('');
  private selected: number | null = null;
  private drag: { from: number; ghost: HTMLElement; hover: number | null } | null = null;
  private anim: Anim | null = null;
  onMove: ((uci: string) => void) | null = null;
  private off: (() => void)[] = [];

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'board-wrap';
    this.root.innerHTML = '<div class="board"></div><svg class="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg><span class="qbadge hidden"></span><div class="promo hidden"></div>';
    container.appendChild(this.root);
    this.el = this.root.querySelector('.board')!;
    this.svg = this.root.querySelector('.arrows')!;
    this.promo = this.root.querySelector('.promo')!;
    this.badgeEl = this.root.querySelector('.qbadge')!;
    this.el.addEventListener('pointerdown', (e) => this.down(e));
    const mv = (e: PointerEvent) => this.move(e);
    const up = (e: PointerEvent) => this.up(e);
    const cancel = () => { this.cancelDrag(); this.render(); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    this.off.push(() => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); });
  }

  destroy() { this.cancelDrag(); this.off.forEach((f) => f()); this.root.remove(); }

  set(s: BoardState, animate?: [number, number] | null) {
    const prev = this.board;
    this.s = { ...this.s, last: null, check: null, legal: [], interactive: false, arrows: [], ring: null, red: null, badge: null, ...s };
    this.board = parsePlacement(this.s.fen);
    // Même position (simple redessin) : l'animation en cours continue ; sinon elle s'arrête.
    if (this.board.join() !== prev.join()) this.anim = null;
    if (animate && settings.anim && !reducedMotion() && prev[animate[0]]) this.anim = { ...planAnim(prev, animate[0], animate[1]), t0: performance.now() };
    this.selected = null;
    this.cancelDrag();
    this.promo.classList.add('hidden');
    this.render();
  }

  /** Met à jour flèches et pastille sans toucher au reste (analyse en direct). */
  overlay(o: { arrows?: Arrow[]; badge?: Badge | null }) {
    if (o.arrows) this.s.arrows = o.arrows;
    if (o.badge !== undefined) this.s.badge = o.badge;
    this.drawArrows();
    this.drawBadge();
  }

  private turn() { return this.s.fen.split(' ')[1] || 'w'; }
  private flipped() { return this.s.orientation === 'b'; }

  private screenSq(k: number) {
    const row = k >> 3; const col = k & 7;
    return this.flipped() ? row * 8 + (7 - col) : (7 - row) * 8 + col;
  }

  private xy(sq: number): [number, number] {
    const f = sq & 7; const r = sq >> 3;
    return this.flipped() ? [7 - f, r] : [f, 7 - r];
  }

  private targets(from: number | null) {
    const m = new Map<number, string[]>();
    if (from == null) return m;
    const n = sqName(from);
    for (const u of this.s.legal) {
      if (!u.startsWith(n)) continue;
      const to = sqIndex(u.slice(2, 4));
      if (!m.has(to)) m.set(to, []);
      m.get(to)!.push(u);
    }
    return m;
  }

  private own(sq: number) {
    const p = this.board[sq];
    return !!p && (p === p.toUpperCase()) === (this.turn() === 'w');
  }

  private render() {
    const { last, check, interactive, ring, red } = this.s;
    const b = this.board;
    const tg = this.targets(this.selected);
    let h = '';
    for (let k = 0; k < 64; k += 1) {
      const sq = this.screenSq(k); const f = sq & 7; const r = sq >> 3;
      const c = ['sq', (f + r) % 2 ? 'l' : 'd'];
      if ((last && (last[0] === sq || last[1] === sq)) || this.selected === sq) c.push('hl');
      if (check === sq) c.push('check');
      if (red === sq) c.push('red');
      if (ring === sq) c.push('hint');
      if (tg.has(sq)) c.push(b[sq] ? 'ring' : 'dot');
      if (interactive && this.own(sq)) c.push('own');
      let inner = '';
      if (settings.coords && (k & 7) === 0) inner += `<span class="coord rank">${r + 1}</span>`;
      if (settings.coords && k >= 56) inner += `<span class="coord file">${FILES[f]}</span>`;
      if (b[sq]) inner += pieceImg(b[sq]);
      h += `<div class="${c.join(' ')}" data-sq="${sq}">${inner}</div>`;
    }
    this.el.innerHTML = h;
    this.playAnim();
    this.drawArrows();
    this.drawBadge();
  }

  private drawArrows() {
    const P = (x: number, y: number) => `${x.toFixed(3)},${y.toFixed(3)}`;
    this.svg.innerHTML = (this.s.arrows || []).map((a) => {
      const [fx, fy] = this.xy(a.from); const [tx, ty] = this.xy(a.to);
      const x1 = fx + 0.5; const y1 = fy + 0.5; const x2 = tx + 0.5; const y2 = ty + 0.5;
      const len = Math.hypot(x2 - x1, y2 - y1);
      const ux = (x2 - x1) / len; const uy = (y2 - y1) / len; const px = -uy; const py = ux;
      const sw = 0.2; const hw = 0.54; const hl = 0.46;
      const tipX = x2 - ux * 0.1; const tipY = y2 - uy * 0.1;
      const bx = tipX - ux * hl; const by = tipY - uy * hl;
      const sx = x1 + ux * 0.15; const sy = y1 + uy * 0.15;
      const pts = [
        P(sx + px * sw / 2, sy + py * sw / 2), P(bx + px * sw / 2, by + py * sw / 2),
        P(bx + px * hw / 2, by + py * hw / 2), P(tipX, tipY),
        P(bx - px * hw / 2, by - py * hw / 2), P(bx - px * sw / 2, by - py * sw / 2),
        P(sx - px * sw / 2, sy - py * sw / 2)];
      return `<polygon fill="${a.color}" points="${pts.join(' ')}"/>`;
    }).join('');
  }

  private drawBadge() {
    const bd = this.s.badge;
    this.badgeEl.classList.toggle('hidden', !bd);
    if (!bd) return;
    const [x, y] = this.xy(bd.sq);
    this.badgeEl.innerHTML = bd.html;
    this.badgeEl.style.background = bd.color;
    this.badgeEl.style.left = `calc(${Math.min(x + 1, 8) * 12.5}% - var(--badge) * 0.72)`;
    this.badgeEl.style.top = `calc(${y * 12.5}% - var(--badge) * 0.28)`;
    this.badgeEl.classList.toggle('edge-r', x === 7);
    this.badgeEl.classList.toggle('edge-t', y === 0);
  }

  private cell(sq: number) { return this.el.querySelector<HTMLElement>(`[data-sq="${sq}"]`); }

  /** (Re)lance l'animation du dernier coup là où elle en est : un redessin pendant le glissement ne la coupe pas. */
  private playAnim() {
    const a = this.anim;
    if (!a) return;
    const t = performance.now() - a.t0;
    if (t >= ANIM_MS) { this.anim = null; return; }
    const opts: KeyframeAnimationOptions = { duration: ANIM_MS, easing: ANIM_EASE, delay: -t };
    if (a.gone) {
      const cell = this.cell(a.gone.sq);
      if (cell) {
        cell.insertAdjacentHTML('beforeend', pieceImg(a.gone.p));
        const img = cell.lastElementChild as HTMLElement;
        img.classList.add('gone');
        img.animate([{ opacity: 1 }, { opacity: 0 }], { ...opts, easing: 'ease-in', fill: 'forwards' }).onfinish = () => img.remove();
      }
    }
    for (const [from, to] of a.moves) {
      const img = this.cell(to)?.querySelector<HTMLElement>('.pc:not(.gone)');
      if (!img) continue;
      const [fx, fy] = this.xy(from); const [tx, ty] = this.xy(to);
      // translate en % de la pièce (= une case) ; z-index pour passer au-dessus des autres pièces.
      img.animate([
        { transform: `translate(${(fx - tx) * 100}%, ${(fy - ty) * 100}%)`, zIndex: 4 },
        { transform: 'none', zIndex: 4 },
      ], opts);
    }
  }

  private sqAt(x: number, y: number) {
    const r = this.el.getBoundingClientRect();
    if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return null;
    const col = Math.floor(((x - r.left) / r.width) * 8);
    const row = Math.floor(((y - r.top) / r.height) * 8);
    return this.screenSq(row * 8 + col);
  }

  private down(e: PointerEvent) {
    if (!this.s.interactive || e.button !== 0) return;
    const sq = this.sqAt(e.clientX, e.clientY);
    if (sq == null) return;
    e.preventDefault();
    if (this.selected != null && sq !== this.selected && this.targets(this.selected).has(sq)) { this.attempt(this.selected, sq); return; }
    if (!this.own(sq)) {
      if (this.selected != null) { this.selected = null; this.render(); }
      return;
    }
    this.selected = sq;
    this.render();
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.innerHTML = pieceImg(this.board[sq]);
    const cw = this.el.getBoundingClientRect().width / 8;
    ghost.style.width = `${cw}px`;
    ghost.style.height = `${cw}px`;
    ghost.style.left = `${e.clientX}px`;
    ghost.style.top = `${e.clientY}px`;
    document.body.appendChild(ghost);
    this.cell(sq)?.classList.add('dragfrom');
    this.drag = { from: sq, ghost, hover: null };
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    d.ghost.style.left = `${e.clientX}px`;
    d.ghost.style.top = `${e.clientY}px`;
    const sq = this.sqAt(e.clientX, e.clientY);
    if (sq !== d.hover) {
      if (d.hover != null) this.cell(d.hover)?.classList.remove('hover');
      if (sq != null) this.cell(sq)?.classList.add('hover');
      d.hover = sq;
    }
  }

  private up(e: PointerEvent) {
    if (!this.drag) return;
    const { from } = this.drag;
    this.cancelDrag();
    const sq = this.sqAt(e.clientX, e.clientY);
    if (sq != null && sq !== from && this.targets(from).has(sq)) { this.attempt(from, sq); return; }
    this.render();
  }

  private cancelDrag() {
    if (!this.drag) return;
    this.drag.ghost.remove();
    this.drag = null;
  }

  private attempt(from: number, to: number) {
    const opts = this.targets(from).get(to)!;
    this.selected = null;
    if (opts.length > 1) this.askPromo(from, to, opts);
    else this.commit(opts[0]);
  }

  private commit(u: string) {
    const [f, t] = uciSquares(u);
    const b = this.board.slice();
    const p = b[f];
    b[t] = u[4] ? (p === p.toUpperCase() ? u[4].toUpperCase() : u[4]) : p;
    b[f] = '';
    this.board = b;
    this.anim = null;
    this.s = { ...this.s, last: [f, t], check: null, legal: [], interactive: false, arrows: [], ring: null, badge: null };
    this.render();
    this.onMove?.(u);
  }

  private askPromo(from: number, to: number, opts: string[]) {
    const white = this.board[from] === 'P';
    const [x, y] = this.xy(to);
    const atTop = y === 0;
    this.promo.className = `promo${atTop ? '' : ' up'}`;
    this.promo.style.left = `${x * 12.5}%`;
    this.promo.style.top = atTop ? '0' : 'auto';
    this.promo.style.bottom = atTop ? 'auto' : '0';
    const names: Record<string, string> = { q: 'Dame', n: 'Cavalier', r: 'Tour', b: 'Fou' };
    this.promo.innerHTML = ['q', 'n', 'r', 'b']
      .map((p) => `<button type="button" data-p="${p}" aria-label="${names[p]}">${pieceImg(white ? p.toUpperCase() : p)}</button>`).join('')
      + '<button type="button" class="x" data-p="" aria-label="Annuler">✕</button>';
    this.render();
    this.promo.onclick = (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      if (!btn) return;
      this.promo.classList.add('hidden');
      const p = btn.dataset.p;
      if (!p) { this.render(); return; }
      this.commit(opts.find((u) => u[4] === p)!);
    };
  }
}
