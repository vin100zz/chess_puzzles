// Bienvenue (choix du niveau) et Accueil.
import { nf, signed } from '../lib/notation';
import { offlineStatus } from '../lib/puzzles';
import { attempts, createProfile, dailySeries, DIFF_NAME, DIFF_OFFSET, dueErrors, errors, profile, settings, stats } from '../lib/store';
import { tags } from '../lib/themes';
import { esc, icon, miniBoard, tabbar } from '../lib/ui';
import { setAnalysis } from './analysis';

const LEVELS = [
  { name: 'Débutant', sub: 'Tu connais les règles', r: 800, rd: 150 },
  { name: 'Intermédiaire', sub: 'Tu joues en ligne ou en club', r: 1200, rd: 150 },
  { name: 'Confirmé', sub: 'Tu vois les tactiques simples', r: 1500, rd: 150 },
  { name: 'Fort', sub: 'Les combinaisons ne te font pas peur', r: 1800, rd: 150 },
  { name: 'Je ne sais pas', sub: 'Départ à 1 500, ajustement rapide', r: 1500, rd: 350 },
];

export function offlineChip(target: HTMLElement) {
  const paint = async () => {
    const s = await offlineStatus();
    target.innerHTML = s.ready
      ? `${icon('check', 16, 'var(--green)', 2.6)}Prêt hors ligne`
      : `${icon('wifi', 16, '#ffc861', 2.2)}Hors ligne&nbsp;: ${Math.round((100 * s.done) / s.total)}&nbsp;%`;
    return s.ready;
  };
  let t = 0;
  const loop = async () => { if (!(await paint()) && target.isConnected) t = window.setTimeout(loop, 1500); };
  void loop();
  return () => clearTimeout(t);
}

export function renderWelcome(app: HTMLElement) {
  let picked = 2;
  app.innerHTML = `<div class="screen welcome">
    <div class="brand"><img src="pieces/wN.png" alt=""><span>Puzzles</span></div>
    <h1>Quel est ton niveau&nbsp;?</h1>
    <p class="lead">Les premiers puzzles seront choisis autour de ce classement. Ensuite, il monte ou descend après chaque puzzle.</p>
    <div class="levels" role="radiogroup" aria-label="Niveau de départ">${LEVELS.map((l, i) => `
      <button type="button" role="radio" class="level" data-i="${i}" aria-checked="${i === picked}">
        <span class="radio"></span><span class="lt"><b>${l.name}</b><small>${l.sub}</small></span><span class="lr">${i === 4 ? '≈&nbsp;' : ''}${nf(l.r)}</span>
      </button>`).join('')}</div>
    <div class="ready" id="ready"></div>
    <button type="button" class="btn-big" id="go">Commencer</button>
  </div>`;
  const ready = app.querySelector<HTMLElement>('#ready')!;
  let stop = () => {};
  const paintReady = async () => {
    const s = await offlineStatus();
    ready.innerHTML = `${icon(s.ready ? 'check' : 'wifi', 22, s.ready ? 'var(--green)' : '#ffc861', 2.4)}
      <span><b>${s.ready ? 'Prêt hors ligne' : 'Préparation du mode hors ligne…'}</b><small>100&nbsp;000 puzzles et Stockfish sont ${s.ready ? 'sur ton téléphone' : 'en cours de copie sur ton téléphone'}</small>
      <i class="bar"><i style="width:${Math.round((100 * s.done) / s.total)}%"></i></i></span>`;
    if (!s.ready && ready.isConnected) { const t = window.setTimeout(paintReady, 1500); stop = () => clearTimeout(t); }
  };
  void paintReady();
  app.querySelector('.levels')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.level');
    if (!b) return;
    picked = +b.dataset.i!;
    app.querySelectorAll('.level').forEach((x, i) => x.setAttribute('aria-checked', String(i === picked)));
  });
  app.querySelector('#go')!.addEventListener('click', async () => {
    await createProfile(LEVELS[picked].r, LEVELS[picked].rd);
    navigator.storage?.persist?.().catch(() => {});
    location.hash = '#/accueil';
  });
  return () => stop();
}

function sparkline(v: number[], w = 150, h = 64) {
  if (v.length < 2) return '';
  const hi0 = Math.max(...v); const lo0 = Math.min(...v);
  const span = Math.max(hi0 - lo0, 40);
  const lo = (hi0 + lo0) / 2 - span / 2;
  const pts = v.map((x, i) => `${((i * w) / (v.length - 1)).toFixed(1)},${(h - 6 - ((x - lo) / span) * (h - 12)).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Classement sur 30 jours"><polyline points="${pts}" fill="none" stroke="#76a945" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

export function renderHome(app: HTMLElement) {
  const st = stats();
  const last = attempts[attempts.length - 1];
  const due = dueErrors().length;
  const nErr = errors.size;
  const target = Math.round(profile!.r + DIFF_OFFSET[settings.difficulty]);
  const lastLine = last ? (() => {
    const c = last.p.moves;
    return { fen: last.p.fen, theme: tags(last.p.themes)[0] || 'Puzzle', last: c[0] };
  })() : null;
  app.innerHTML = `<div class="screen home">
    <header class="top brandbar"><img src="pieces/wN.png" alt=""><span class="bt">Puzzles</span><span class="pill" id="offline"></span></header>
    <main class="scroll">
      <section class="card rating">
        <div class="rt">
          <div><span class="muted">Ton classement</span><span class="big">${nf(profile!.r)}</span>
            <span class="${st.todayDelta >= 0 ? 'pos' : 'neg'} b">${st.todayDelta ? `${signed(st.todayDelta)} aujourd'hui` : st.total ? 'Pas encore joué aujourd\'hui' : 'Premier puzzle à faire'}</span></div>
          ${sparkline(dailySeries(30))}
        </div>
        <div class="tiles">
          <div><b>${nf(st.streak)}</b><span>Série</span></div>
          <div><b>${nf(st.today)}</b><span>Aujourd'hui</span></div>
          <div><b>${st.total ? `${st.success}&nbsp;%` : '—'}</b><span>Réussite</span></div>
        </div>
      </section>
      <a class="cta-play" href="#/puzzle?next=1">
        <img src="pieces/wQ.png" alt="">
        <span><b>Puzzle classé</b><small>Visé vers ${nf(target)} · difficulté ${DIFF_NAME[settings.difficulty].toLowerCase()}</small></span>
        ${icon('chev', 24, '#fff', 2.6)}
      </a>
      <section class="card list">
        <a href="#/erreurs"><span class="li-ic">${icon('replay', 22, '#fff')}</span><span class="lt"><b>Rejouer mes erreurs</b><small>${nErr ? `${due ? `${nf(due)} à revoir aujourd'hui` : 'Rien à revoir aujourd\'hui'} · ${nf(nErr)} en tout` : 'Aucune erreur pour l\'instant'} · non classé</small></span>${icon('chev', 20, 'var(--ink3)', 2.4)}</a>
        <a href="#/themes"><span class="li-ic">${icon('grid', 22, '#fff')}</span><span class="lt"><b>Par thème</b><small>Fourchette, clouage, mats… 16 thèmes</small></span>${icon('chev', 20, 'var(--ink3)', 2.4)}</a>
        <a href="#/reglages"><span class="li-ic">${icon('sliders', 22, '#fff')}</span><span class="lt"><b>Difficulté&nbsp;: ${DIFF_NAME[settings.difficulty].toLowerCase()}</b><small>Facile −300 · Normale · Difficile +300</small></span>${icon('chev', 20, 'var(--ink3)', 2.4)}</a>
      </section>
      ${last && lastLine ? `<section class="card lastp">
        <span class="mb">${miniBoard(lastLine.fen, { last: lastLine.last, flip: lastLine.fen.split(' ')[1] === 'w' })}</span>
        <span class="lt"><small>Dernier puzzle</small><b>${esc(lastLine.theme)} · ${nf(last.p.rating)}</b>
          <span class="${last.ok ? 'pos' : 'neg'} b">${last.ok ? 'Résolu' : 'Raté'}${last.rated ? ` · ${signed(Math.round(last.after) - Math.round(last.before))}` : ' · non classé'}</span></span>
        <button type="button" class="btn-small" id="an">Analyser</button>
      </section>` : ''}
    </main>
    ${tabbar('#/accueil')}
  </div>`;
  app.querySelector('#an')?.addEventListener('click', () => {
    setAnalysis({ p: last.p, tryUci: last.try, tryPly: last.tryPly, from: '#/accueil' });
    location.hash = '#/analyse';
  });
  return offlineChip(app.querySelector('#offline')!);
}
