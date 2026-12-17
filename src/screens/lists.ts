// Écrans « Par thème » et « Rejouer mes erreurs ».
import { nf } from '../lib/notation';
import { getIndex } from '../lib/puzzles';
import { allErrors, DAY, dueErrors, startOfDay, themeStats } from '../lib/store';
import { PHASES, THEME_GROUPS, tags, themeName } from '../lib/themes';
import { esc, header, icon, miniBoard, tabbar } from '../lib/ui';

let phase = '';

export function renderThemes(app: HTMLElement) {
  app.innerHTML = `<div class="screen themes">
    ${header('Par thème', { right: '<span class="top-right muted" id="total"></span>' })}
    <main class="scroll">
      <div class="seg" role="group" aria-label="Phase de la partie">${PHASES.map((p) => `<button type="button" data-ph="${p.id}" aria-pressed="${p.id === phase}">${p.name}</button>`).join('')}</div>
      <div id="weak"></div>
      <div class="tgrid" id="grid"></div>
    </main>
    ${tabbar('#/themes')}
  </div>`;
  const paint = async () => {
    const idx = await getIndex().catch(() => null);
    const col = PHASES.findIndex((p) => p.id === phase);
    const mine = new Map(themeStats(1).map((t) => [t.key, t]));
    app.querySelector('#total')!.textContent = idx ? `${nf(idx.total)} puzzles` : '';
    const groups = THEME_GROUPS.map((g) => {
      const count = idx ? g.keys.reduce((s, k) => s + (idx.themes.find((t) => t.key === k)?.n[col] || 0), 0) : 0;
      let n = 0; let ok = 0;
      for (const k of g.keys) { const m = mine.get(k); if (m) { n += m.n; ok += Math.round((m.pct * m.n) / 100); } }
      return { g, count, n, pct: n ? Math.round((100 * ok) / n) : null };
    });
    app.querySelector('#grid')!.innerHTML = groups.map(({ g, count, pct }) => {
      const color = pct == null ? 'var(--line)' : pct >= 65 ? '#81b64c' : pct >= 45 ? '#f7c631' : '#ffa459';
      const href = `#/puzzle?mode=theme&t=${g.id}${phase ? `&ph=${phase}` : ''}&next=1`;
      return `<a class="tcard${count ? '' : ' off'}" href="${count ? href : '#/themes'}">
        <b>${esc(g.name)}</b>
        <span class="tc"><span>${count ? `${nf(count)} puzzles` : 'aucun puzzle'}</span><span style="color:${pct == null ? 'var(--ink3)' : color}">${pct == null ? '—' : `${pct}&nbsp;%`}</span></span>
        <span class="tbar"><i style="width:${pct ?? 0}%;background:${color}"></i></span></a>`;
    }).join('');
    const weak = groups.filter((x) => x.pct != null && x.n >= 5 && x.count).sort((a, b) => a.pct! - b.pct!).slice(0, 2);
    app.querySelector('#weak')!.innerHTML = weak.length
      ? `<a class="card weak" href="#/puzzle?mode=theme&t=${weak[0].g.id}${phase ? `&ph=${phase}` : ''}&next=1">
          ${icon('target', 26, '#f7c631')}<span class="lt"><b>À travailler en priorité</b><small>${weak.map((w) => `${esc(w.g.name)} ${w.pct}&nbsp;%`).join(' · ')}</small></span>
          <span class="btn-small green">S'entraîner</span></a>`
      : '<p class="hintline">Joue quelques puzzles de chaque thème pour voir tes points faibles ici.</p>';
  };
  app.querySelector('.seg')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-ph]');
    if (!b) return;
    phase = b.dataset.ph!;
    app.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', String((x as HTMLElement).dataset.ph === phase)));
    void paint();
  });
  void paint();
  return () => {};
}

function dueText(due: number) {
  const d = Math.round((startOfDay(due) - startOfDay()) / DAY);
  if (d <= 0) return { t: "À revoir aujourd'hui", c: 'pos' };
  if (d === 1) return { t: 'À revoir demain', c: 'muted' };
  return { t: `À revoir dans ${d} jours`, c: 'muted' };
}

function agoText(t: number) {
  const d = Math.round((startOfDay() - startOfDay(t)) / DAY);
  return d <= 0 ? "aujourd'hui" : d === 1 ? 'hier' : `il y a ${d} jours`;
}

export function renderErrors(app: HTMLElement) {
  const list = allErrors();
  const due = dueErrors();
  app.innerHTML = `<div class="screen errors">
    ${header('Rejouer mes erreurs', { back: '#/accueil' })}
    <main class="scroll">
      <div class="card count"><span class="bigcount">${nf(list.length)}</span><span class="lt"><b>${list.length > 1 ? 'puzzles à revoir, non classés' : list.length ? 'puzzle à revoir, non classé' : 'aucune erreur à revoir'}</b><small>Un puzzle raté revient après 1, 3 puis 7 jours, jusqu'à ce que tu le réussisses du premier coup.</small></span></div>
      <div class="elist">${list.slice(0, 40).map((e) => {
        const d = dueText(e.due);
        const isDue = e.due <= startOfDay() + DAY - 1;
        return `<a href="#/puzzle?mode=errors&id=${encodeURIComponent(e.id)}&next=1" class="erow${isDue ? '' : ' later'}">
          <span class="mb">${miniBoard(e.p.fen, { flip: e.p.fen.split(' ')[1] === 'w' })}</span>
          <span class="lt"><b>${esc(tags(e.p.themes)[0] || themeName(e.p.themes[0] || ''))}</b><small>Puzzle ${nf(e.p.rating)} · raté ${agoText(e.failed)}</small><span class="${d.c} b">${d.t}</span></span>
          ${icon('chev', 22, 'var(--ink3)', 2.4)}</a>`;
      }).join('')}</div>
      ${due.length ? `<a class="btn-big" href="#/puzzle?mode=errors&next=1">Rejouer ${due.length > 1 ? `les ${nf(due.length)} du jour` : 'celui du jour'}</a>` : list.length ? '<p class="hintline">Rien à revoir aujourd\'hui. Reviens demain&nbsp;!</p>' : '<a class="btn-big" href="#/puzzle?next=1">Faire un puzzle classé</a>'}
    </main>
  </div>`;
  return () => {};
}
