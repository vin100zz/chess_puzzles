// Écran Puzzle : coup adverse automatique, puis au joueur ; indice, solution, verdict.
import { Chess } from 'chess.js';
import { Board, checkSq, legalUci, sqIndex, uciSquares } from '../lib/board';
import { lineText, moveNo, nf, sanFr, signed, uciToSan } from '../lib/notation';
import { pick, warm } from '../lib/puzzles';
import { sound } from '../lib/sound';
import { DIFF_OFFSET, dueErrors, errors, profile, recordResult, settings, type Attempt, type Mode, type Puzzle } from '../lib/store';
import { groupById, tags, themeName } from '../lib/themes';
import { esc, header, icon, mark, ratingChip, toast } from '../lib/ui';
import { setAnalysis } from './analysis';

type State = 'loading' | 'intro' | 'play' | 'good' | 'wrong' | 'solved' | 'solution' | 'empty';

interface Session {
  p: Puzzle;
  mode: Mode;
  theme?: string;
  phase?: string;
  replay: boolean;
  chess: Chess;
  ply: number;
  state: State;
  failed: boolean;
  hint: 0 | 1 | 2;
  usedHint: boolean;
  last: string | null;
  t0: number;
  attempt: Attempt | null;
  first?: { uci: string; ply: number };
  wrong?: { uci: string; san: string };
  oppSan: string;
  player: 'w' | 'b';
  solutionStep?: number;
}

let S: Session | null = null;
let board: Board | null = null;
let root: HTMLElement | null = null;
let timers: number[] = [];
let token = 0;

const later = (fn: () => void, ms: number) => { const t = window.setTimeout(fn, ms); timers.push(t); };
const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
const target = () => Math.round((profile?.r ?? 1500) + DIFF_OFFSET[settings.difficulty]);
const sideName = (c: 'w' | 'b') => (c === 'w' ? 'Blancs' : 'Noirs');

export interface PuzzleRoute { mode: Mode; theme?: string; phase?: string; id?: string; fresh?: boolean }

/** Un puzzle est commencé mais pas terminé : recharger la page le ferait perdre. */
export const puzzleBusy = () => !!S && ['loading', 'intro', 'play', 'good', 'wrong'].includes(S.state);

export function renderPuzzle(app: HTMLElement, r: PuzzleRoute) {
  root = app;
  const sameMode = S && S.mode === r.mode && S.theme === r.theme && S.phase === r.phase;
  const title = r.mode === 'errors' ? 'Mes erreurs' : r.mode === 'theme' ? (groupById(r.theme || '')?.name || themeName(r.theme || '')) : 'Puzzle classé';
  app.innerHTML = `<div class="screen puzzle">
    ${header(title, { back: r.mode === 'errors' ? '#/erreurs' : r.mode === 'theme' ? '#/themes' : '#/accueil', right: ratingChip() })}
    <div class="meta" id="meta"></div>
    <div class="board-slot" id="slot"></div>
    <main class="panel" id="panel"></main>
    <nav class="actions" id="actions" aria-label="Actions du puzzle"></nav>
  </div>`;
  board = new Board(app.querySelector('#slot')!);
  board.onMove = onMove;
  app.querySelector('#actions')!.addEventListener('click', onAction);
  if (sameMode && !r.fresh && S && S.state !== 'empty') { redraw(); }
  else void next(r);
  return () => { clearTimers(); token += 1; board?.destroy(); board = null; root = null; };
}

async function next(r: PuzzleRoute) {
  clearTimers();
  const my = ++token;
  S = null;
  paint('loading');
  let p: Puzzle | undefined;
  try {
    if (r.mode === 'errors') {
      const due = dueErrors();
      const chosen = r.id ? errors.get(r.id) : due[0];
      if (!chosen) { paint('empty'); return; }
      p = chosen.p;
    } else {
      const g = r.mode === 'theme' ? groupById(r.theme || '') : undefined;
      p = await pick(target(), { keys: g ? g.keys : r.theme ? [r.theme] : undefined, phase: r.phase || undefined });
    }
  } catch (e) {
    if (my === token) { toast(String((e as Error).message || e)); paint('empty'); }
    return;
  }
  if (my !== token || !p) return;
  start(p, r, false);
}

function start(p: Puzzle, r: { mode: Mode; theme?: string; phase?: string }, replay: boolean) {
  clearTimers();
  const chess = new Chess(p.fen);
  const before = chess.fen();
  const opp = p.moves[0];
  const oppSan = moveNo(before) + ' ' + sanFr(uciToSan(before, opp) || opp);
  S = { p, mode: r.mode, theme: r.theme, phase: r.phase, replay, chess, ply: 0, state: 'intro', failed: replay, hint: 0, usedHint: false, last: null, t0: 0, attempt: null, oppSan, player: chess.turn() === 'w' ? 'b' : 'w' };
  redraw();
  later(() => {
    if (!S) return;
    applyUci(opp, true);
    S.ply = 1;
    S.state = 'play';
    S.t0 = Date.now();
    redraw();
    warm(target());
  }, settings.anim ? 650 : 250);
}

function applyUci(uci: string, animate: boolean) {
  if (!S) return null;
  const m = S.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
  S.last = uci;
  if (m.captured) sound.capture(); else sound.move();
  if (animate) board?.set(boardState(), uciSquares(uci));
  return m;
}

function boardState() {
  const s = S!;
  const interactive = s.state === 'play';
  const exp = s.p.moves[s.ply];
  const st = {
    fen: s.chess.fen(),
    orientation: s.player,
    last: s.last ? uciSquares(s.last) : null,
    check: checkSq(s.chess),
    legal: interactive ? legalUci(s.chess) : [],
    interactive,
    ring: interactive && s.hint === 1 && exp ? sqIndex(exp.slice(0, 2)) : null,
    arrows: interactive && s.hint === 2 && exp ? [{ from: sqIndex(exp.slice(0, 2)), to: sqIndex(exp.slice(2, 4)), color: 'rgba(255,170,0,.85)' }] : [],
    red: s.state === 'wrong' && s.last ? sqIndex(s.last.slice(2, 4)) : null,
    badge: s.state === 'wrong' && s.last ? { sq: sqIndex(s.last.slice(2, 4)), html: mark('x', '#e02828') }
      : s.state === 'solved' && s.last ? { sq: sqIndex(s.last.slice(2, 4)), html: mark('check', '#81b64c') } : null,
  };
  return st;
}

function onMove(uci: string) {
  const s = S;
  if (!s || s.state !== 'play') return;
  const expected = s.p.moves[s.ply];
  const m = applyUci(uci, false);
  if (!m) return;
  const mate = s.chess.isCheckmate();
  if (uci === expected || mate) {
    s.ply += 1;
    s.hint = 0;
    if (s.ply >= s.p.moves.length || mate) { void solved(); return; }
    s.state = 'good';
    redraw();
    later(() => {
      if (!S || S !== s) return;
      applyUci(s.p.moves[s.ply], true);
      s.ply += 1;
      s.state = 'play';
      redraw();
    }, settings.anim ? 420 : 200);
    return;
  }
  s.wrong = { uci, san: sanFr(m.san) };
  s.state = 'wrong';
  sound.error();
  if (!s.failed) {
    s.failed = true;
    s.first = { uci, ply: s.ply };
    void record(false);
  }
  redraw();
}

async function record(ok: boolean) {
  const s = S;
  if (!s || s.replay || s.attempt) return;
  const a = await recordResult({ p: s.p, mode: s.mode, theme: s.theme, ok, ms: Date.now() - (s.t0 || Date.now()), try: s.first?.uci, tryPly: s.first?.ply, hint: s.usedHint });
  if (S === s) { s.attempt = a; paintMeta(); paintPanel(); const chip = root?.querySelector('.chip-rating'); if (chip) chip.outerHTML = ratingChip(); }
}

async function solved() {
  const s = S!;
  s.state = 'solved';
  sound.success();
  redraw();
  if (!s.failed) await record(true);
}

function onAction(e: Event) {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-a]');
  if (!b || b.disabled || !S) return;
  const s = S;
  switch (b.dataset.a) {
    case 'hint': {
      if (s.state !== 'play' || s.hint >= 2) return;
      s.hint = (s.hint + 1) as 1 | 2;
      s.usedHint = true;
      if (!s.failed) { s.failed = true; void record(false); }
      redraw();
      break;
    }
    case 'solution': showSolution(); break;
    case 'retry': {
      if (s.state !== 'wrong') return;
      s.chess.undo();
      s.last = s.ply > 0 ? s.p.moves[s.ply - 1] : null;
      s.state = 'play';
      redraw();
      break;
    }
    case 'replay': start(s.p, s, true); break;
    case 'analyse': {
      setAnalysis({ p: s.p, tryUci: s.first?.uci, tryPly: s.first?.ply, from: '#/puzzle' + routeQuery(s) });
      location.hash = '#/analyse';
      break;
    }
    case 'next': void next({ mode: s.mode, theme: s.theme, phase: s.phase }); break;
    default:
  }
}

export const routeQuery = (s: { mode: Mode; theme?: string; phase?: string }) =>
  s.mode === 'rated' ? '' : `?mode=${s.mode}${s.theme ? `&t=${encodeURIComponent(s.theme)}` : ''}${s.phase ? `&ph=${s.phase}` : ''}`;

function showSolution() {
  const s = S!;
  if (s.state === 'wrong') { s.chess.undo(); s.last = s.ply > 0 ? s.p.moves[s.ply - 1] : null; }
  if (!s.failed) { s.failed = true; void record(false); }
  s.state = 'solution';
  s.hint = 0;
  redraw();
  const step = () => {
    if (!S || S !== s) return;
    if (s.ply >= s.p.moves.length) { redraw(); return; }
    applyUci(s.p.moves[s.ply], true);
    s.ply += 1;
    paintPanel();
    later(step, 750);
  };
  later(step, 450);
}

/* ------------------------------------------------------------------ dessin */
function redraw() {
  if (!S || !board) return;
  board.set(boardState());
  paintMeta();
  paintPanel();
  paintActions();
}

function paint(state: 'loading' | 'empty') {
  if (!root) return;
  board?.set({ fen: '8/8/8/8/8/8/8/8 w - - 0 1' });
  root.querySelector('#meta')!.innerHTML = '';
  root.querySelector('#panel')!.innerHTML = state === 'loading'
    ? '<div class="card info"><span class="spinner" aria-hidden="true"></span><span class="ct"><b>Chargement du puzzle…</b></span></div>'
    : `<div class="card info"><span class="ib ok">${icon('check', 30, '#fff', 2.8)}</span><span class="ct"><b>Rien à revoir aujourd'hui</b><span>Les puzzles ratés reviennent ici le lendemain.</span></span></div>
       <a class="btn-big" href="#/puzzle">Puzzle classé</a>`;
  root.querySelector('#actions')!.innerHTML = '';
}

function paintMeta() {
  const s = S!;
  const el = root?.querySelector('#meta');
  if (!el || !profile) return;
  const done = ['solved', 'solution', 'wrong'].includes(s.state) || s.failed;
  const d = s.attempt && s.attempt.rated ? Math.round(s.attempt.after) - Math.round(s.attempt.before) : null;
  const left = s.mode === 'errors' || s.replay
    ? `<span>Révision · <b class="w">non classé</b></span>`
    : `<span>Ton classement <b class="w">${nf(profile.r)}</b>${d != null ? ` <b class="${d >= 0 ? 'pos' : 'neg'}">${signed(d)}</b>` : ''}</span>`;
  el.innerHTML = `${left}<span>Puzzle <b class="w">${done ? nf(s.p.rating) : '?'}</b></span>`;
}

function playerLine(s: Session) {
  // la ligne à partir du premier coup du joueur
  const c = new Chess(s.p.fen);
  c.move({ from: s.p.moves[0].slice(0, 2), to: s.p.moves[0].slice(2, 4), promotion: s.p.moves[0][4] || undefined });
  return lineText(c.fen(), s.p.moves.slice(1), 40);
}

function paintPanel() {
  const s = S!;
  const el = root?.querySelector('#panel');
  if (!el) return;
  const a = s.attempt;
  const d = a && a.rated ? Math.round(a.after) - Math.round(a.before) : null;
  const pts = d != null ? ` <b class="${d >= 0 ? 'pos' : 'neg'}">${signed(d)}</b> au classement` : '';
  const kingImg = `pieces/${s.player}K.png`;
  const themesHtml = `<span class="tags">${tags(s.p.themes).map((t) => `<span>${esc(t)}</span>`).join('')}</span>`;
  let h = '';
  switch (s.state) {
    case 'intro':
    case 'play':
    case 'good': {
      if (s.state === 'good') {
        h = `<div class="card info"><span class="ib ok">${icon('check', 30, '#fff', 2.8)}</span><span class="ct"><b>Bon coup&nbsp;!</b><span>Continue, ce n'est pas fini.</span></span></div>`;
      } else if (s.hint) {
        h = `<div class="card info"><span class="ib hint">${icon('bulb', 28, '#1c1b19', 2.2)}</span><span class="ct"><b>Indice ${s.hint} sur 2</b><span>${s.hint === 1 ? 'Joue la pièce entourée. Touche encore Indice pour voir la flèche du coup.' : 'La flèche montre le coup à jouer.'}</span></span></div>`;
        if (!s.replay && s.mode !== 'errors') h += `<div class="note warn">${icon('warn', 20, '#ffc861')}<span>Avec un indice, le puzzle compte comme raté${pts ? '&nbsp;:' + pts : ''}. Tu peux quand même le finir.</span></div>`;
      } else {
        h = `<div class="card info"><span class="ib king"><img src="${kingImg}" alt=""></span><span class="ct"><b>À toi de jouer</b><span>Les ${sideName(s.player)} jouent&nbsp;: trouve le meilleur coup.</span></span></div>`;
      }
      h += `<div class="lastmove"><i></i>Les ${sideName(s.player === 'w' ? 'b' : 'w')} viennent de jouer ${esc(s.oppSan)}.</div>`;
      if (s.failed && !s.hint) h += '<p class="hintline">Non classé désormais&nbsp;: finis le puzzle sans points en jeu.</p>';
      else if (!s.hint && s.state !== 'good') h += '<p class="hintline">Touche une pièce puis une case, ou fais-la glisser.</p>';
      break;
    }
    case 'wrong':
      h = `<div class="card info"><span class="ib bad">${icon('x', 28, '#fff', 2.8)}</span><span class="ct"><b>Ce n'est pas ça</b><span>${esc(s.wrong?.san || '')} ne fonctionne pas${pts ? '&nbsp;:' + pts : '.'}</span></span></div>
        <p class="para">Réessaie sans points en jeu, regarde la solution, ou analyse ton coup pour voir ce qu'il laisse passer.</p>`;
      break;
    case 'solved': {
      const ok = !s.failed;
      const secs = a ? Math.max(1, Math.round(a.ms / 1000)) : 0;
      const sub = ok && a && d != null ? `<b class="pos">${signed(d)}</b> · de ${nf(a.before)} à ${nf(a.after)} · en ${secs}&nbsp;s`
        : s.mode === 'errors' ? 'Révision réussie, sans points en jeu.' : 'Compté comme raté, mais bien terminé.';
      h = `<div class="card info"><span class="ib ok">${icon('check', 30, '#fff', 2.8)}</span><span class="ct"><b>${ok ? 'Puzzle résolu&nbsp;!' : 'Résolu'}</b><span>${sub}</span></span></div>
        <div class="card col"><b class="line">${esc(playerLine(s))}</b>${themesHtml}${s.mode !== 'errors' ? `<span class="muted">Prochain puzzle visé vers ${nf(target())} ± 50</span>` : ''}</div>`;
      break;
    }
    case 'solution': {
      h = `<div class="card col"><div class="row"><span class="ib neutral">${icon('eye', 28, '#fff', 2)}</span><span class="ct"><b>Solution</b><span>${s.replay || s.mode === 'errors' ? 'Révision sans points en jeu.' : `Puzzle compté comme raté${d != null ? ` (${signed(d)})` : ''}.`}</span></span></div>
        <b class="line">${esc(playerLine(s))}</b>${themesHtml}</div>`;
      break;
    }
    default:
  }
  el.innerHTML = h;
}

function paintActions() {
  const s = S!;
  const el = root?.querySelector('#actions');
  if (!el) return;
  const btn = (a: string, label: string, ic: string, o: { off?: boolean; on?: boolean } = {}) =>
    `<button type="button" class="act${o.on ? ' on' : ''}" data-a="${a}"${o.off ? ' disabled' : ''}>${icon(ic, 24)}${label}</button>`;
  const big = (a: string, label: string, green: boolean, off = false) => `<button type="button" class="act-big${green ? ' green' : ''}" data-a="${a}"${off ? ' disabled' : ''}>${label}</button>`;
  const playing = s.state === 'play' || s.state === 'intro' || s.state === 'good';
  if (playing) {
    el.innerHTML = btn('hint', s.hint ? `Indice ${Math.min(2, s.hint + 1)}` : 'Indice', 'bulb', { off: s.state !== 'play' || s.hint >= 2, on: s.hint > 0 })
      + btn('solution', 'Solution', 'eye', { off: s.state !== 'play' })
      + btn('analyse', 'Analyser', 'search', { off: true })
      + big('next', 'Suivant', false, true);
  } else if (s.state === 'wrong') {
    el.innerHTML = btn('hint', 'Indice', 'bulb', { off: true }) + btn('solution', 'Solution', 'eye') + btn('analyse', 'Analyser', 'search') + big('retry', 'Réessayer', true);
  } else {
    el.innerHTML = btn('replay', 'Rejouer', 'replay') + btn('solution', 'Solution', 'eye', { off: true }) + btn('analyse', 'Analyser', 'search') + big('next', 'Suivant', true);
  }
}

// Tests en développement uniquement : lire la solution du puzzle affiché.
if (import.meta.env.DEV) (window as unknown as { __puzzle: () => unknown }).__puzzle = () => S && { moves: S.p.moves, ply: S.ply, state: S.state, rating: S.p.rating };
