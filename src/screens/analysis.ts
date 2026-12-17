// Écran Analyse : arbre de variantes libre, Stockfish en direct (3 lignes), qualité de chaque coup.
import { Chess } from 'chess.js';
import { Board, checkSq, legalUci, sqIndex, uciSquares } from '../lib/board';
import { classify, fmtScore, terminal, winWhite, type Eval, type Quality } from '../lib/classify';
import { engine, type Analysis, type Line } from '../lib/engine';
import { lineText, moveNo, sanFr } from '../lib/notation';
import { sound } from '../lib/sound';
import { attempts, type Puzzle } from '../lib/store';
import { esc, header, icon, ratingChip } from '../lib/ui';

export interface AnalysisCtx { p: Puzzle; tryUci?: string; tryPly?: number; from: string }

interface Node {
  id: number;
  fen: string;
  uci?: string;
  san?: string;
  parent: Node | null;
  children: Node[];
  tag?: 'partie' | 'solution' | 'essai' | 'variante';
  eval?: Eval;
  depth: number;
  lines: Line[];
}

let ctx: AnalysisCtx | null = null;
let rootNode: Node | null = null;
let cur: Node | null = null;
let ids = 0;
let board: Board | null = null;
let el: HTMLElement | null = null;
let gen = 0;
let live: Analysis | null = null;
let raf = 0;

/** Marque d'une qualité : ✓ et × en icônes SVG (comme les cartes de résultat), les autres en symbole. */
const mark = (q: Quality) => q.key === 'good' ? icon('check', 24, '#fff', 2.8) : q.key === 'miss' ? icon('x', 24, '#fff', 2.8) : q.sym;

const DEEP = 18;
const QUICK = 12;

export function setAnalysis(c: AnalysisCtx) { ctx = c; rootNode = null; cur = null; }

function mk(fen: string, parent: Node | null, uci?: string, san?: string, tag?: Node['tag']): Node {
  const n: Node = { id: ids += 1, fen, parent, children: [], uci, san, tag, depth: 0, lines: [] };
  const t = terminal(new Chess(fen));
  if (t) { n.eval = t; n.depth = 99; }
  if (parent) parent.children.push(n);
  return n;
}

function play(n: Node, uci: string, tag?: Node['tag']): Node {
  const found = n.children.find((c) => c.uci === uci);
  if (found) return found;
  const c = new Chess(n.fen);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
  return mk(c.fen(), n, uci, m.san, tag);
}

function build(c: AnalysisCtx) {
  rootNode = mk(new Chess(c.p.fen).fen(), null);
  let n = rootNode;
  let key: Node = rootNode;
  c.p.moves.forEach((u, i) => {
    n = play(n, u, i === 0 ? 'partie' : 'solution');
    if (i === 0) key = n;
  });
  if (c.tryUci && c.tryPly != null) {
    let at = rootNode;
    for (let i = 0; i < c.tryPly; i += 1) at = at.children[0];
    try { play(at, c.tryUci, 'essai'); } catch { /* coup illisible */ }
  }
  cur = key;
}

const player = () => (ctx ? (new Chess(ctx.p.fen).turn() === 'w' ? 'b' : 'w') : 'w');

function quality(n: Node): Quality | null {
  const p = n.parent;
  if (!p || !n.uci || !p.eval || !n.eval || p.depth < QUICK || n.depth < QUICK) return null;
  return classify(p.fen, n.uci, p.eval, n.eval, p.lines[0]?.pv[0]);
}

export function renderAnalysis(app: HTMLElement) {
  if (!ctx) {
    const last = attempts[attempts.length - 1];
    if (!last) { location.hash = '#/accueil'; return () => {}; }
    ctx = { p: last.p, tryUci: last.try, tryPly: last.tryPly, from: '#/accueil' };
  }
  if (!rootNode) build(ctx);
  el = app;
  app.innerHTML = `<div class="screen analysis">
    ${header('Analyse', { back: ctx.from, sub: '<span id="depth">Stockfish</span>', right: ratingChip() })}
    <div class="evalbar" id="evalbar" role="img"><span class="fill"></span><b></b></div>
    <div class="lines" id="lines"></div>
    <div class="board-slot" id="slot"></div>
    <div class="strip" id="strip"></div>
    <main class="panel compare" id="compare"></main>
    <nav class="actions" aria-label="Navigation dans l'analyse">
      <button type="button" class="act" data-n="first">${icon('first', 24)}Début</button>
      <button type="button" class="act" data-n="prev">${icon('prev', 24, 'currentColor', 2.4)}Préc.</button>
      <button type="button" class="act" data-n="next">${icon('next', 24, 'currentColor', 2.4)}Suiv.</button>
      <a class="act-big green" href="${esc(nextHref())}">Suivant</a>
    </nav>
  </div>`;
  board = new Board(app.querySelector('#slot')!);
  board.onMove = (uci) => { if (!cur) return; const n = play(cur, uci, 'variante'); const m = new Chess(cur.fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined }); if (m.captured) sound.capture(); else sound.move(); go(n, false); };
  app.querySelector('.actions')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-n]');
    if (!b || b.disabled || !cur) return;
    if (b.dataset.n === 'first') go(rootNode!);
    if (b.dataset.n === 'prev' && cur.parent) go(cur.parent);
    if (b.dataset.n === 'next' && cur.children[0]) go(cur.children[0]);
  });
  app.querySelector('#strip')!.addEventListener('click', jump);
  app.querySelector('#compare')!.addEventListener('click', jump);
  const key = (e: KeyboardEvent) => {
    if (!cur) return;
    if (e.key === 'ArrowLeft' && cur.parent) go(cur.parent);
    if (e.key === 'ArrowRight' && cur.children[0]) go(cur.children[0]);
  };
  window.addEventListener('keydown', key);
  go(cur!);
  return () => { gen += 1; engine.cancel(); cancelAnimationFrame(raf); window.removeEventListener('keydown', key); board?.destroy(); board = null; el = null; };
}

function nextHref() {
  const f = ctx?.from || '#/puzzle';
  if (!f.startsWith('#/puzzle')) return '#/puzzle?next=1';
  return f + (f.includes('?') ? '&' : '?') + 'next=1';
}

function find(id: number, n: Node | null = rootNode): Node | null {
  if (!n) return null;
  if (n.id === id) return n;
  for (const c of n.children) { const f = find(id, c); if (f) return f; }
  return null;
}

function jump(e: Event) {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
  if (!t) return;
  const n = find(+t.dataset.id!);
  if (n) go(n);
}

function go(n: Node, animate = true) {
  const prev = cur;
  cur = n;
  gen += 1;
  live = n.depth ? { fen: n.fen, depth: n.depth, multipv: 3, lines: n.lines, done: true } : null;
  const anim = animate && prev && n.parent === prev && n.uci ? uciSquares(n.uci) : null;
  drawBoard(anim);
  drawAll();
  void think(n, gen);
}

function drawBoard(anim: [number, number] | null = null) {
  if (!board || !cur) return;
  const c = new Chess(cur.fen);
  const q = quality(cur);
  const best = live?.lines[0]?.pv[0];
  board.set({
    fen: cur.fen,
    orientation: player(),
    last: cur.uci ? uciSquares(cur.uci) : null,
    check: checkSq(c),
    legal: legalUci(c),
    interactive: true,
    arrows: best ? [{ from: sqIndex(best.slice(0, 2)), to: sqIndex(best.slice(2, 4)), color: 'rgba(255,170,0,.8)' }] : [],
    badge: q && cur.uci ? { sq: sqIndex(cur.uci.slice(2, 4)), html: mark(q), color: q.color } : null,
  }, anim);
}

async function think(n: Node, g: number) {
  if (n.depth < DEEP && !(n.eval && n.eval.over)) {
    const a = await engine.analyse(n.fen, {
      depth: DEEP, multipv: 3, urgent: true,
      onInfo: (x) => { if (g !== gen) return; live = x; schedule(); },
    });
    if (g !== gen) return;
    store(n, a);
    live = { ...a, lines: n.lines };
    drawBoard();
    drawAll();
  }
  // Ensuite, en tâche de fond : de quoi classer les coups de la ligne et des variantes voisines.
  const todo: Node[] = [];
  const walk = (x: Node) => { todo.push(x); x.children.forEach(walk); };
  walk(rootNode!);
  todo.sort((a, b) => dist(a, n) - dist(b, n));
  for (const x of todo) {
    if (g !== gen) return;
    if (x.depth >= QUICK || (x.eval && x.eval.over)) continue;
    const a = await engine.analyse(x.fen, { depth: QUICK, multipv: 1 });
    if (g !== gen) return;
    store(x, a);
    drawAll();
    if (x === cur || x.parent === cur || cur?.parent === x) drawBoard();
  }
}

function dist(a: Node, b: Node) {
  const path = (x: Node) => { const p: Node[] = []; for (let y: Node | null = x; y; y = y.parent) p.push(y); return p; };
  const pa = path(a); const pb = new Set(path(b));
  const common = pa.findIndex((x) => pb.has(x));
  return common + path(b).indexOf(pa[common]);
}

function store(n: Node, a: Analysis) {
  if (!a.lines.length || a.depth < n.depth) return;
  n.depth = a.depth;
  n.lines = a.lines;
  const l = a.lines[0];
  n.eval = l.mate != null ? { mate: l.mate } : { cp: l.cp };
}

function schedule() {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; drawLive(); });
}

function drawAll() { drawLive(); drawStrip(); drawCompare(); }

function drawLive() {
  if (!el || !cur) return;
  const t = cur.eval && cur.eval.over ? cur.eval : null;
  const a = live;
  const top: Eval | undefined = t || (a?.lines[0] ? (a.lines[0].mate != null ? { mate: a.lines[0].mate } : { cp: a.lines[0].cp }) : cur.eval);
  const bar = el.querySelector<HTMLElement>('#evalbar')!;
  const w = top ? winWhite(top) : 50;
  bar.querySelector<HTMLElement>('.fill')!.style.width = `${w}%`;
  const label = bar.querySelector('b')!;
  label.textContent = fmtScore(top);
  label.className = w >= 50 ? 'onwhite' : 'ondark';
  bar.setAttribute('aria-label', `Évaluation : ${fmtScore(top)}`);
  el.querySelector('#depth')!.textContent = t ? 'Partie terminée' : `Stockfish · prof. ${a?.depth || 0}`;
  const lines = el.querySelector('#lines')!;
  if (t) {
    lines.innerHTML = `<div class="ln"><span class="sc ${t.over === 'b' ? 'dark' : 'white'}">${fmtScore(t)}</span><span>${t.over === 'd' ? 'Nulle' : 'Échec et mat'}</span></div>`;
  } else {
    const ls = (a?.lines || []).slice(0, 3);
    lines.innerHTML = ls.map((l) => {
      const s: Eval = l.mate != null ? { mate: l.mate } : { cp: l.cp };
      return `<div class="ln"><span class="sc ${winWhite(s) >= 50 ? 'white' : 'dark'}">${fmtScore(s)}</span><span class="pv">${esc(lineText(cur!.fen, l.pv, 10))}</span></div>`;
    }).join('') || '<div class="ln"><span class="sc dark">…</span><span class="pv">Stockfish réfléchit…</span></div>';
  }
  // flèche du meilleur coup, en direct
  const best = a?.lines[0]?.pv[0];
  board?.overlay({ arrows: best && !t ? [{ from: sqIndex(best.slice(0, 2)), to: sqIndex(best.slice(2, 4)), color: 'rgba(255,170,0,.8)' }] : [] });
}

function chip(n: Node, first: boolean, on: boolean, dim: boolean) {
  const q = quality(n);
  const side = n.parent!.fen.split(' ')[1];
  const num = side === 'w' ? moveNo(n.parent!.fen) : first ? moveNo(n.parent!.fen) : '';
  return `<button type="button" class="mv${on ? ' on' : ''}${dim ? ' dim' : ''}" data-id="${n.id}">${num ? `<span class="no">${num}</span>` : ''}${q ? `<span class="q" style="background:${q.color}">${mark(q)}</span>` : ''}${esc(sanFr(n.san || ''))}</button>`;
}

function drawStrip() {
  if (!el || !cur) return;
  const path: Node[] = [];
  for (let x: Node | null = cur; x && x.parent; x = x.parent) path.unshift(x);
  const after: Node[] = [];
  for (let x = cur.children[0]; x; x = x.children[0]) after.push(x);
  const tagNote = cur.tag === 'essai' ? 'ton essai' : cur.tag === 'variante' ? 'variante' : '';
  const strip = el.querySelector<HTMLElement>('#strip')!;
  strip.innerHTML = (path.length ? '' : '<span class="note">Position de départ</span>')
    + path.map((n, i) => chip(n, i === 0, n === cur, false)).join('')
    + after.map((n, i) => chip(n, !path.length && i === 0, false, true)).join('')
    + (tagNote ? `<span class="note">${tagNote}</span>` : '');
  strip.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function drawCompare() {
  if (!el || !cur) return;
  const box = el.querySelector('#compare')!;
  const rows: string[] = [];
  const best = cur.lines[0]?.pv[0];
  const kids = [...cur.children];
  const label = (n: Node) => (n.tag === 'solution' || n.tag === 'partie' ? (n.tag === 'partie' ? 'partie' : 'solution') : n.tag === 'essai' ? 'ton essai' : 'variante');
  for (const n of kids) {
    const q = quality(n);
    const reply = n.lines[0]?.pv[0];
    const then = n.eval && n.eval.over ? (n.eval.over === 'd' ? 'nulle' : 'échec et mat') : reply ? `puis ${esc(lineText(n.fen, [reply], 1))}` : '…';
    const ev = n.eval ? fmtScore(n.eval) : '…';
    const white = n.eval ? winWhite(n.eval) >= 50 : true;
    rows.push(`<button type="button" class="cmp" data-id="${n.id}">
      <span class="q" style="background:${q ? q.color : '#55524f'}">${q ? mark(q) : '·'}</span>
      <b>${esc(moveNo(cur.fen))} ${esc(sanFr(n.san || ''))}</b>
      <span class="sc ${white ? 'white' : 'dark'}">${ev}</span>
      <span class="why">${then}</span>
      <span class="tag">${label(n)}</span></button>`);
  }
  if (best && !kids.some((k) => k.uci === best)) {
    const c = new Chess(cur.fen);
    let san = best;
    try { san = c.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] || undefined }).san; } catch { /* */ }
    const l = cur.lines[0];
    const s: Eval = l.mate != null ? { mate: l.mate } : { cp: l.cp };
    rows.push(`<button type="button" class="cmp" data-play="${best}">
      <span class="q" style="background:#81b64c">★</span>
      <b>${esc(moveNo(cur.fen))} ${esc(sanFr(san))}</b>
      <span class="sc ${winWhite(s) >= 50 ? 'white' : 'dark'}">${fmtScore(s)}</span>
      <span class="why">meilleur coup du moteur</span>
      <span class="tag">Stockfish</span></button>`);
  }
  const q = quality(cur);
  const head = q && cur.parent
    ? `<div class="verdict"><span class="q" style="background:${q.color}">${mark(q)}</span><span><b>${esc(moveNo(cur.parent.fen))} ${esc(sanFr(cur.san || ''))}</b> : ${q.label.toLowerCase()}${verdictMore(cur, q)}</span></div>`
    : '';
  box.innerHTML = head + (rows.length ? `<span class="sub">Coups depuis cette position</span>${rows.join('')}` : '')
    + '<span class="hintline">Bouge n\'importe quelle pièce pour explorer une autre idée.</span>';
  box.querySelectorAll<HTMLElement>('[data-play]').forEach((b) => b.addEventListener('click', () => {
    const n = play(cur!, b.dataset.play!, 'variante');
    sound.move();
    go(n);
  }));
}

function verdictMore(n: Node, q: Quality) {
  const p = n.parent!;
  const best = p.lines[0]?.pv[0];
  if (!best || best === n.uci || ['best', 'brilliant', 'excellent'].includes(q.key)) return '.';
  const bestSan = lineText(p.fen, [best], 1).replace(/^\S+\s/, '');
  return `. Le meilleur était ${esc(bestSan)} (${fmtScore(p.eval)}).`;
}
