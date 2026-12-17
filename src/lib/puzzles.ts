// Packs de puzzles (un fichier gzip par tranche de 100 points) et choix du prochain puzzle.
import type { Puzzle } from './store';
import { played } from './store';

interface Index {
  version: string;
  total: number;
  bands: { band: number; count: number; bytes: number }[];
  themes: { key: string; n: [number, number, number, number] }[];
}
type Row = [string, string, string, number, number, number[]];

let indexP: Promise<Index> | null = null;
const packs = new Map<number, Promise<Puzzle[]>>();

export function getIndex(): Promise<Index> {
  if (!indexP) indexP = fetch('puzzles/index.json').then((r) => { if (!r.ok) throw new Error('index des puzzles introuvable'); return r.json(); });
  return indexP;
}

async function gunzip(buf: ArrayBuffer): Promise<string> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return new TextDecoder().decode(b); // déjà décompressé par le serveur
  const stream = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export const packUrl = (band: number) => `puzzles/p${band}.bin`;

function loadBand(band: number): Promise<Puzzle[]> {
  let p = packs.get(band);
  if (!p) {
    p = (async () => {
      const [idx, res] = await Promise.all([getIndex(), fetch(packUrl(band))]);
      if (!res.ok) throw new Error(`pack ${band} introuvable`);
      const rows = JSON.parse(await gunzip(await res.arrayBuffer())) as Row[];
      return rows.map(([id, fen, moves, rating, rd, t]) => ({ id, fen, moves: moves.split(' '), rating, rd, themes: t.map((i) => idx.themes[i].key) }));
    })();
    p.catch(() => packs.delete(band));
    packs.set(band, p);
  }
  return p;
}

export interface Filter { keys?: string[]; phase?: string; exclude?: Set<string> }

function matches(p: Puzzle, f: Filter): boolean {
  if (f.keys && !f.keys.some((k) => p.themes.includes(k))) return false;
  if (f.phase && !p.themes.includes(f.phase)) return false;
  return true;
}

/** Un puzzle au hasard autour de `target` (±50, puis de plus en plus large), jamais déjà joué si possible. */
export async function pick(target: number, f: Filter = {}): Promise<Puzzle> {
  const idx = await getIndex();
  const bands = idx.bands.map((b) => b.band);
  const lo = bands[0] * 100;
  const hi = bands[bands.length - 1] * 100 + 99;
  const t = Math.min(Math.max(target, lo + 50), hi - 50);
  const exclude = f.exclude || new Set<string>();
  for (const w of [50, 100, 200, 400, 800, 3000]) {
    const from = Math.max(lo, t - w);
    const to = Math.min(hi, t + w);
    const need = bands.filter((b) => b * 100 + 99 >= from && b * 100 <= to);
    const all = (await Promise.all(need.map(loadBand))).flat();
    const inRange = all.filter((p) => p.rating >= from && p.rating <= to && matches(p, f) && !exclude.has(p.id));
    const fresh = inRange.filter((p) => !played.has(p.id));
    const pool = fresh.length ? fresh : w >= 800 ? inRange : [];
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
  }
  throw new Error('Aucun puzzle ne correspond.');
}

/** Préchauffe le pack de la tranche visée (pour que le puzzle suivant s'affiche tout de suite). */
export function warm(target: number) {
  const band = Math.floor(target / 100);
  getIndex().then((idx) => { if (idx.bands.some((b) => b.band === band)) loadBand(band).catch(() => {}); }).catch(() => {});
}

/** Fichiers indispensables hors ligne : déjà dans le cache du service worker ? */
export async function offlineStatus(): Promise<{ ready: boolean; done: number; total: number }> {
  const idx = await getIndex().catch(() => null);
  const files = ['puzzles/index.json', 'stockfish/stockfish-19-lite-single.wasm', ...(idx ? idx.bands.map((b) => packUrl(b.band)) : [])];
  if (!('caches' in window)) return { ready: false, done: 0, total: files.length };
  let done = 0;
  for (const f of files) if (await caches.match(new URL(f, location.href).href, { ignoreSearch: true })) done += 1;
  return { ready: done === files.length && !!navigator.serviceWorker?.controller, done, total: files.length };
}
