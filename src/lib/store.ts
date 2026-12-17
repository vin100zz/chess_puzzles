// État de l'appli et sa sauvegarde : réglages, classement, essais, erreurs à revoir.
import { db } from './db';
import { update, type Rating } from './glicko';

export interface Puzzle { id: string; fen: string; moves: string[]; rating: number; rd: number; themes: string[] }
export type Mode = 'rated' | 'theme' | 'errors';

export interface Settings {
  difficulty: 0 | 1 | 2;
  notation: 'fr' | 'en';
  coords: boolean;
  anim: boolean;
  sound: boolean;
  vib: boolean;
  board: 0 | 1 | 2;
}
export interface Profile extends Rating { created: number; peak: number }
export interface Attempt {
  n?: number;
  date: number;
  mode: Mode;
  theme?: string;
  rated: boolean;
  ok: boolean;
  p: Puzzle;
  before: number;
  after: number;
  ms: number;
  /** Premier coup faux (UCI) et l'index du coup attendu à ce moment-là. */
  try?: string;
  tryPly?: number;
  hint?: boolean;
}
export interface ErrorEntry { id: string; p: Puzzle; step: number; due: number; failed: number }

export const DIFF_OFFSET = [-300, 0, 300] as const;
export const DIFF_NAME = ['Facile', 'Normale', 'Difficile'] as const;
const INTERVALS = [1, 3, 7];
export const DAY = 86_400_000;

export const settings: Settings = { difficulty: 1, notation: 'fr', coords: true, anim: true, sound: true, vib: true, board: 0 };
export let profile: Profile | null = null;
export const attempts: Attempt[] = [];
export const errors = new Map<string, ErrorEntry>();
export const played = new Set<string>();

export const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export async function load() {
  const s = await db.get<Partial<Settings>>('kv', 'settings');
  if (s) Object.assign(settings, s);
  profile = (await db.get<Profile>('kv', 'profile')) || null;
  attempts.length = 0;
  attempts.push(...(await db.getAll<Attempt>('attempts')).sort((a, b) => a.date - b.date));
  errors.clear();
  for (const e of await db.getAll<ErrorEntry>('errors')) errors.set(e.id, e);
  played.clear();
  for (const a of attempts) played.add(a.p.id);
}

export const saveSettings = () => db.put('kv', { ...settings }, 'settings');

export async function createProfile(r: number, rd: number) {
  profile = { r, rd, vol: 0.06, created: Date.now(), peak: r };
  await db.put('kv', profile, 'profile');
}

/** Premier résultat d'un puzzle : met à jour le classement s'il est classé, note l'erreur à revoir. */
export async function recordResult(o: { p: Puzzle; mode: Mode; theme?: string; ok: boolean; ms: number; try?: string; tryPly?: number; hint?: boolean }) {
  if (!profile) throw new Error('profil absent');
  const rated = o.mode !== 'errors';
  const before = profile.r;
  if (rated) {
    const n = update(profile, o.p.rating, o.p.rd, o.ok ? 1 : 0);
    profile = { ...profile, ...n, peak: Math.max(profile.peak, n.r) };
    await db.put('kv', profile, 'profile');
  }
  const a: Attempt = { date: Date.now(), mode: o.mode, theme: o.theme, rated, ok: o.ok, p: o.p, before, after: profile.r, ms: o.ms, try: o.try, tryPly: o.tryPly, hint: o.hint };
  a.n = (await db.put('attempts', a)) as number;
  attempts.push(a);
  played.add(o.p.id);
  if (o.mode === 'errors') await review(o.p, o.ok);
  else if (!o.ok) await addError(o.p);
  return a;
}

async function addError(p: Puzzle) {
  const e: ErrorEntry = { id: p.id, p, step: 0, due: startOfDay() + INTERVALS[0] * DAY, failed: Date.now() };
  errors.set(p.id, e);
  await db.put('errors', e);
}

/** Révision espacée : raté -> revient demain ; réussi -> 3 jours, puis 7, puis sort de la liste. */
async function review(p: Puzzle, ok: boolean) {
  const e = errors.get(p.id);
  if (!ok) { await addError(p); return; }
  if (!e) return;
  if (e.step >= INTERVALS.length - 1) { errors.delete(p.id); await db.del('errors', p.id); return; }
  e.step += 1;
  e.due = startOfDay() + INTERVALS[e.step] * DAY;
  await db.put('errors', e);
}

export const dueErrors = () => [...errors.values()].filter((e) => e.due <= startOfDay() + DAY - 1).sort((a, b) => a.due - b.due || a.failed - b.failed);
export const allErrors = () => [...errors.values()].sort((a, b) => a.due - b.due || b.failed - a.failed);

/* ------------------------------------------------------------ statistiques */
const rated = () => attempts.filter((a) => a.rated);

export function stats() {
  const r = rated();
  let streak = 0;
  for (let i = r.length - 1; i >= 0 && r[i].ok; i -= 1) streak += 1;
  let best = 0;
  let cur = 0;
  for (const a of r) { cur = a.ok ? cur + 1 : 0; best = Math.max(best, cur); }
  const today = startOfDay();
  const todays = attempts.filter((a) => a.date >= today);
  const firstToday = r.find((a) => a.date >= today);
  const okCount = r.filter((a) => a.ok).length;
  return {
    streak,
    bestStreak: best,
    total: r.length,
    today: todays.length,
    success: r.length ? Math.round((100 * okCount) / r.length) : 0,
    todayDelta: firstToday && profile ? Math.round(profile.r) - Math.round(firstToday.before) : 0,
    peak: profile ? Math.max(profile.peak, profile.r) : 0,
  };
}

/** Classement en fin de journée, sur `days` jours (null : depuis le début). */
export function dailySeries(days: number | null): number[] {
  if (!profile) return [];
  const r = rated();
  const initial = r.length ? r[0].before : profile.r;
  const start = days == null ? startOfDay(r.length ? r[0].date : profile.created) : startOfDay() - (days - 1) * DAY;
  let val = initial;
  let i = 0;
  while (i < r.length && r[i].date < start) { val = r[i].after; i += 1; }
  const out: number[] = [];
  for (let d = start; d <= startOfDay() + 3_600_000; d = startOfDay(d + DAY + 3_600_000)) {
    while (i < r.length && r[i].date < startOfDay(d + DAY + 3_600_000)) { val = r[i].after; i += 1; }
    out.push(val);
  }
  if (out.length < 2) out.unshift(days == null ? initial : out[0] ?? val);
  return out;
}

/** Réussite par thème (thèmes joués au moins `min` fois), du plus joué au moins joué. */
export function themeStats(min = 3) {
  const m = new Map<string, { n: number; ok: number }>();
  for (const a of rated()) for (const t of a.p.themes) {
    const s = m.get(t) || { n: 0, ok: 0 };
    s.n += 1; if (a.ok) s.ok += 1;
    m.set(t, s);
  }
  return [...m.entries()].filter(([, s]) => s.n >= min).map(([k, s]) => ({ key: k, n: s.n, pct: Math.round((100 * s.ok) / s.n) }));
}

/* ---------------------------------------------------- export, import, remise à zéro */
export async function exportData() {
  return { app: 'puzzles-echecs', version: 1, exported: new Date().toISOString(), settings, profile, attempts, errors: [...errors.values()] };
}

export async function importData(data: { app?: string; settings?: Settings; profile?: Profile; attempts?: Attempt[]; errors?: ErrorEntry[] }) {
  if (data.app !== 'puzzles-echecs' || !data.profile) throw new Error("Ce fichier n'est pas une sauvegarde de l'appli.");
  await db.clear('attempts');
  await db.clear('errors');
  for (const a of data.attempts || []) { const { n: _n, ...rest } = a; await db.put('attempts', rest); }
  for (const e of data.errors || []) await db.put('errors', e);
  await db.put('kv', data.profile, 'profile');
  if (data.settings) await db.put('kv', data.settings, 'settings');
  await load();
}

export async function resetAll() {
  await db.clear('attempts');
  await db.clear('errors');
  await db.del('kv', 'profile');
  await load();
}
