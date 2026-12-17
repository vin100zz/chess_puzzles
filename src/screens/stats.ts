// Écran Statistiques : courbe du classement, chiffres clés, réussite par thème, derniers puzzles.
import { nf, signed } from '../lib/notation';
import { attempts, dailySeries, profile, stats, themeStats } from '../lib/store';
import { themeName } from '../lib/themes';
import { esc, header, icon, tabbar } from '../lib/ui';

const RANGES = [
  { label: '7 j', days: 7 as number | null, start: 'il y a 7 j', note: 'en 7 jours' },
  { label: '30 j', days: 30, start: 'il y a 30 j', note: 'en 30 jours' },
  { label: 'Tout', days: null, start: 'début', note: 'depuis le début' },
];
let range = 1;

function chart(v: number[]) {
  const W = 356; const R = 300; const T = 8; const B = 128;
  const n = v.length;
  const mn = Math.min(...v); const mx = Math.max(...v);
  const lo = Math.floor((mn - 10) / 50) * 50; const hi = Math.ceil((mx + 10) / 50) * 50;
  const y = (x: number) => B - ((x - lo) / (hi - lo)) * (B - T);
  const x = (i: number) => 36 + (i * (R - 36)) / Math.max(1, n - 1);
  const grid: number[] = [];
  const step = hi - lo > 300 ? 100 : 50;
  for (let g = Math.ceil(lo / step) * step; g <= hi; g += step) grid.push(g);
  const pts = v.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`).join(' ');
  const pct = (px: number) => `${((px / W) * 100).toFixed(2)}%`;
  return `<div class="chart">
    <svg width="100%" height="150" viewBox="0 0 ${W} 150" preserveAspectRatio="none" aria-hidden="true">
      <path d="${grid.map((g) => `M36 ${y(g).toFixed(1)} H300`).join(' ')}" stroke="#3a3835" stroke-width="1" fill="none" vector-effect="non-scaling-stroke"/>
      <polyline points="${pts}" fill="none" stroke="#76a945" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <span class="dot" style="left:${pct(x(n - 1))};top:${y(v[n - 1]).toFixed(1)}px"></span>
    ${grid.map((g) => `<span class="gl" style="top:${Math.round(y(g) - 7)}px">${nf(g)}</span>`).join('')}
    <span class="endl" style="left:calc(${pct(R)} + 6px);top:${Math.round(y(v[n - 1]) - 9)}px">${nf(v[n - 1])}</span>
    <span class="xl">${RANGES[range].start}</span><span class="xr" style="right:${pct(W - R)}">aujourd'hui</span>
  </div>`;
}

export function renderStats(app: HTMLElement) {
  const paint = () => {
    const st = stats();
    const v = dailySeries(RANGES[range].days);
    const delta = Math.round(v[v.length - 1]) - Math.round(v[0]);
    const th = themeStats(3).sort((a, b) => b.n - a.n).slice(0, 6).sort((a, b) => b.pct - a.pct);
    const recent = attempts.slice(-10);
    app.innerHTML = `<div class="screen stats">
      ${header('Statistiques', { right: '<span class="top-right muted">Puzzles classés</span>' })}
      <main class="scroll">
        <section class="card">
          <div class="rt"><div><span class="muted">Classement</span><span class="big">${nf(profile!.r)}</span></div>
            <span class="delta">${icon(delta >= 0 ? 'rise' : 'down', 16, delta >= 0 ? 'var(--green)' : '#f05a4f', 2.6)}<b>${signed(delta)}</b> ${RANGES[range].note}</span></div>
          <div class="seg small" role="group" aria-label="Période">${RANGES.map((r, i) => `<button type="button" data-r="${i}" aria-pressed="${i === range}">${r.label}</button>`).join('')}</div>
          <div role="img" aria-label="Classement ${RANGES[range].note} : de ${Math.round(v[0])} à ${Math.round(v[v.length - 1])}">${chart(v)}</div>
        </section>
        <div class="tiles four">
          <div><b>${nf(st.total)}</b><span>Puzzles</span></div>
          <div><b>${st.total ? `${st.success}&nbsp;%` : '—'}</b><span>Réussite</span></div>
          <div><b>${nf(st.bestStreak)}</b><span>Série max</span></div>
          <div><b>${nf(st.peak)}</b><span>Record</span></div>
        </div>
        <section class="card">
          <div class="cardhead"><b>Réussite par thème</b><a href="#/themes">Tous les thèmes</a></div>
          ${th.length ? th.map((t) => `<div class="trow"><span>${esc(themeName(t.key))}</span><span class="tbar"><i style="width:${t.pct}%"></i></span><b>${t.pct}&nbsp;%</b></div>`).join('')
            : '<p class="hintline">Les thèmes apparaissent après trois puzzles du même thème.</p>'}
        </section>
        <section class="card">
          <b>${recent.length ? `${recent.length > 1 ? `${recent.length} derniers puzzles` : 'Dernier puzzle'}` : 'Derniers puzzles'}</b>
          ${recent.length ? `<div class="recent">${recent.map((a) => `<span class="${a.ok ? 'ok' : 'ko'}" title="${a.ok ? 'Réussi' : 'Raté'} · ${nf(a.p.rating)}">${icon(a.ok ? 'check' : 'x', 16, '#fff', 3)}</span>`).join('')}</div>` : '<p class="hintline">Aucun puzzle joué pour l\'instant.</p>'}
        </section>
      </main>
      ${tabbar('#/stats')}
    </div>`;
    app.querySelector('.seg')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-r]');
      if (!b) return;
      range = +b.dataset.r!;
      paint();
    });
  };
  paint();
  return () => {};
}
