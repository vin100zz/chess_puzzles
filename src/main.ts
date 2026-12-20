// Démarrage, routes (#/accueil, #/puzzle…), service worker.
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { load, profile } from './lib/store';
import { toast } from './lib/ui';
import { renderAnalysis } from './screens/analysis';
import { renderHome, renderWelcome } from './screens/home';
import { renderErrors, renderThemes } from './screens/lists';
import { puzzleBusy, renderPuzzle } from './screens/puzzle';
import { applyBoardTheme, renderSettings } from './screens/settings';
import { renderStats } from './screens/stats';
import type { Mode } from './lib/store';

const app = document.getElementById('app')!;
let cleanup: (() => void) | void = undefined;

function route() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const q = new URLSearchParams(query);
  if (typeof cleanup === 'function') cleanup();
  cleanup = undefined;
  window.scrollTo(0, 0);
  if (!profile && path !== 'bienvenue') { location.replace('#/bienvenue'); return; }
  switch (path) {
    case 'bienvenue': cleanup = profile ? (location.replace('#/accueil'), undefined) : renderWelcome(app); break;
    case 'puzzle': {
      const mode = (q.get('mode') as Mode) || 'rated';
      const fresh = q.has('next');
      cleanup = renderPuzzle(app, { mode, theme: q.get('t') || undefined, phase: q.get('ph') || undefined, id: q.get('id') || undefined, fresh });
      if (fresh) {
        // « next=1 » ne sert qu'une fois : on le retire pour qu'un retour arrière ne relance pas un puzzle.
        q.delete('next');
        q.delete('id');
        const rest = q.toString();
        history.replaceState(null, '', `#/puzzle${rest ? `?${rest}` : ''}`);
      }
      break;
    }
    case 'analyse': cleanup = renderAnalysis(app); break;
    case 'themes': cleanup = renderThemes(app); break;
    case 'erreurs': cleanup = renderErrors(app); break;
    case 'stats': cleanup = renderStats(app); break;
    case 'reglages': cleanup = renderSettings(app); break;
    case 'accueil': cleanup = renderHome(app); break;
    default: location.replace('#/accueil');
  }
}

async function boot() {
  try {
    await load();
  } catch (e) {
    app.innerHTML = `<p class="fatal">Impossible d'ouvrir la sauvegarde locale (${String((e as Error).message || e)}).</p>`;
    return;
  }
  applyBoardTheme();
  window.addEventListener('hashchange', route);
  route();
  // Mise à jour : le nouveau service worker prend la main dès qu'il est installé (autoUpdate),
  // puis la page se recharge, mais seulement quand ça ne coupe rien. Android garde l'appli en
  // mémoire, donc on revérifie aussi à chaque retour au premier plan, pas seulement au lancement.
  let reload = false;
  const apply = () => { if (reload && calm()) location.reload(); };
  registerSW({
    immediate: true,
    onOfflineReady() { toast('Prêt hors ligne : 100 000 puzzles et Stockfish sont sur ton téléphone.'); },
    onNeedReload() { reload = true; apply(); },
    onRegisteredSW(_url, r) {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) r?.update().catch(() => {}); });
    },
  });
  window.addEventListener('hashchange', apply);
  document.addEventListener('visibilitychange', apply);
  setInterval(apply, 1000);
}

/** Moment où recharger la page ne fait rien perdre. */
function calm() {
  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  if (['accueil', 'themes', 'stats', 'erreurs'].includes(path)) return true;
  if (path === 'reglages') return !document.hidden; // le sélecteur de fichier (import) met la page en arrière-plan
  if (path === 'puzzle') return document.hidden && !puzzleBusy(); // au retour, un nouveau puzzle
  return false; // analyse (variantes en mémoire), bienvenue (formulaire)
}

void boot();
