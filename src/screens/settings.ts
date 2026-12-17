// Écran Réglages : difficulté, notation, affichage et retours, couleurs, données.
import { offlineStatus, getIndex } from '../lib/puzzles';
import { DIFF_NAME, exportData, importData, resetAll, saveSettings, settings, type Settings } from '../lib/store';
import { header, icon, tabbar, toast } from '../lib/ui';

const BOARDS = [
  { name: 'Vert', l: '#ebecd0', d: '#739552' },
  { name: 'Brun', l: '#f0d9b5', d: '#b58863' },
  { name: 'Bleu', l: '#dee3e6', d: '#8ca2ad' },
];
const DIFF_NOTE = ['Puzzles 300 points sous ton niveau', 'Puzzles à ton niveau', 'Puzzles 300 points au-dessus'];
const TOGGLES: [keyof Settings, string][] = [
  ['coords', "Coordonnées sur l'échiquier"],
  ['anim', 'Animer les coups'],
  ['sound', 'Sons'],
  ['vib', "Vibration à l'erreur"],
];

export function applyBoardTheme() {
  const b = BOARDS[settings.board] || BOARDS[0];
  const r = document.documentElement.style;
  r.setProperty('--light', b.l);
  r.setProperty('--dark', b.d);
  r.setProperty('--light-hl', settings.board === 0 ? '#f5f682' : '#f6eb72');
  r.setProperty('--dark-hl', settings.board === 0 ? '#b9ca43' : '#dcc34b');
}

export function renderSettings(app: HTMLElement) {
  const paint = () => {
    app.innerHTML = `<div class="screen settings">
      ${header('Réglages')}
      <main class="scroll">
        <span class="sec">Puzzles</span>
        <section class="card">
          <div class="cardhead"><b>Difficulté</b><span class="muted">${DIFF_NOTE[settings.difficulty]}</span></div>
          <div class="seg" role="group" aria-label="Difficulté">${DIFF_NAME.map((n, i) => `<button type="button" data-diff="${i}" aria-pressed="${i === settings.difficulty}">${n}</button>`).join('')}</div>
        </section>
        <span class="sec">Affichage et retours</span>
        <section class="card rows">
          <div class="srow"><span class="lt"><b>Notation</b><small>${settings.notation === 'fr' ? 'R D T F C · ex. Dd8+' : 'K Q R B N · ex. Qd8+'}</small></span>
            <div class="seg small w184" role="group" aria-label="Notation"><button type="button" data-nota="fr" aria-pressed="${settings.notation === 'fr'}">Française</button><button type="button" data-nota="en" aria-pressed="${settings.notation === 'en'}">Anglaise</button></div></div>
          ${TOGGLES.map(([k, label]) => `<button type="button" class="srow toggle" role="switch" aria-checked="${!!settings[k]}" data-t="${k}"><span>${label}</span><span class="sw"><i></i></span></button>`).join('')}
          <div class="srow"><span>Couleurs de l'échiquier</span><div class="swatches" role="group" aria-label="Couleurs de l'échiquier">${BOARDS.map((b, i) => `<button type="button" data-board="${i}" aria-label="${b.name}" aria-pressed="${i === settings.board}"><i style="background:${b.l}"></i><i style="background:${b.d}"></i><i style="background:${b.d}"></i><i style="background:${b.l}"></i></button>`).join('')}</div></div>
        </section>
        <span class="sec">Données</span>
        <section class="card rows">
          <button type="button" class="srow" data-do="export">${icon('down', 20, 'var(--ink2)')}<span class="grow">Exporter ma progression</span><small class="muted">.json</small></button>
          <button type="button" class="srow" data-do="import">${icon('up', 20, 'var(--ink2)')}<span class="grow">Importer une sauvegarde</span></button>
          <button type="button" class="srow danger" data-do="reset">${icon('trash', 20, '#f05a4f')}<span class="grow">Réinitialiser la progression</span></button>
        </section>
        <p class="foot" id="foot"></p>
        <input type="file" id="file" accept="application/json,.json" hidden>
      </main>
      ${tabbar('#/reglages')}
    </div>`;
    void (async () => {
      const [s, idx] = await Promise.all([offlineStatus(), getIndex().catch(() => null)]);
      const foot = app.querySelector('#foot');
      if (foot) foot.innerHTML = `${icon(s.ready ? 'check' : 'wifi', 18, s.ready ? 'var(--green)' : '#ffc861', 2.6)}<span>${s.ready ? 'Hors ligne' : 'Copie hors ligne en cours'} · ${idx ? idx.total.toLocaleString('fr-FR').replace(/\s/g, ' ') : '…'} puzzles · Stockfish 19 · version ${__APP_VERSION__}</span>`;
    })();
  };
  paint();
  const save = () => { void saveSettings(); applyBoardTheme(); paint(); };
  const onClick = async (e: Event) => {
    const t = e.target as HTMLElement;
    const b = t.closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.diff) { settings.difficulty = +b.dataset.diff as 0 | 1 | 2; save(); }
    else if (b.dataset.nota) { settings.notation = b.dataset.nota as 'fr' | 'en'; save(); }
    else if (b.dataset.t) { const k = b.dataset.t as 'coords' | 'anim' | 'sound' | 'vib'; settings[k] = !settings[k]; save(); }
    else if (b.dataset.board) { settings.board = +b.dataset.board as 0 | 1 | 2; save(); }
    else if (b.dataset.do === 'export') {
      const data = await exportData();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `puzzles-echecs-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } else if (b.dataset.do === 'import') {
      app.querySelector<HTMLInputElement>('#file')!.click();
    } else if (b.dataset.do === 'reset') {
      if (!confirm('Effacer ton classement, tes statistiques et tes erreurs à revoir ? Cette action est définitive (exporte d\'abord si tu veux garder une copie).')) return;
      await resetAll();
      location.hash = '#/bienvenue';
    }
  };
  const onChange = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.id !== 'file' || !input.files?.[0]) return;
    try {
      const data = JSON.parse(await input.files[0].text());
      if (!confirm('Remplacer ta progression actuelle par cette sauvegarde ?')) return;
      await importData(data);
      applyBoardTheme();
      toast('Sauvegarde importée.');
      paint();
    } catch (err) {
      toast((err as Error).message || 'Fichier illisible.');
    }
  };
  app.addEventListener('click', onClick);
  app.addEventListener('change', onChange);
  return () => { app.removeEventListener('click', onClick); app.removeEventListener('change', onChange); };
}
