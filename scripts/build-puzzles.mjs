// Construit les packs de puzzles de l'appli à partir de la base Lichess (CC0).
//   node scripts/build-puzzles.mjs [chemin/vers/lichess_db_puzzle.csv.zst]
// Sortie : public/puzzles/p{tranche}.bin (JSON gzip, une tranche de 100 points)
//          public/puzzles/index.json (tranches, thèmes, nombres)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';

const SRC = process.argv[2] || '.cache/lichess_db_puzzle.csv.zst';
const OUT = 'public/puzzles';
const TOTAL = 100_000;
const MIN_RATING = 400;
const MAX_RATING = 2900; // exclu
const CAP = 9000; // réservoir par tranche
const FILTER = { maxRd: 90, minPopularity: 80, minPlays: 300 };

// Tirage reproductible (mulberry32)
let seed = 20261217;
const rand = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const bands = new Map(); // tranche -> { seen, res: [] }
let rows = 0;
let kept = 0;
const t0 = Date.now();

const input = fs.createReadStream(SRC).pipe(zlib.createZstdDecompress());
const rl = readline.createInterface({ input, crlfDelay: Infinity });
let header = true;
for await (const line of rl) {
  if (header) { header = false; continue; }
  rows += 1;
  const c = line.split(',');
  const rating = +c[3];
  const rd = +c[4];
  const pop = +c[5];
  const plays = +c[6];
  if (rd > FILTER.maxRd || pop < FILTER.minPopularity || plays < FILTER.minPlays) continue;
  if (rating < MIN_RATING || rating >= MAX_RATING) continue;
  const band = Math.floor(rating / 100);
  let b = bands.get(band);
  if (!b) { b = { seen: 0, res: [] }; bands.set(band, b); }
  b.seen += 1;
  kept += 1;
  const row = [c[0], c[1], c[2], rating, rd, c[7]];
  if (b.res.length < CAP) b.res.push(row);
  else {
    const j = Math.floor(rand() * b.seen);
    if (j < CAP) b.res[j] = row;
  }
  if (rows % 500_000 === 0) console.log(`${rows.toLocaleString('fr')} lignes lues, ${kept.toLocaleString('fr')} retenues…`);
}
console.log(`${rows.toLocaleString('fr')} puzzles lus, ${kept.toLocaleString('fr')} passent le filtre (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

// Quotas : remplissage par le bas, pour arriver à TOTAL au plus près
const keys = [...bands.keys()].sort((a, b) => a - b);
const avail = new Map(keys.map((k) => [k, bands.get(k).res.length]));
const quota = new Map(keys.map((k) => [k, 0]));
let left = TOTAL;
let open = keys.filter((k) => avail.get(k) > 0);
while (left > 0 && open.length) {
  const share = Math.max(1, Math.floor(left / open.length));
  for (const k of open) {
    const add = Math.min(share, avail.get(k) - quota.get(k), left);
    quota.set(k, quota.get(k) + add);
    left -= add;
    if (left <= 0) break;
  }
  open = open.filter((k) => quota.get(k) < avail.get(k));
}

// Thèmes : liste triée par fréquence, puzzles encodés par indices
const chosen = new Map();
const themeCount = new Map();
for (const k of keys) {
  const res = bands.get(k).res;
  for (let i = res.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [res[i], res[j]] = [res[j], res[i]]; }
  const pick = res.slice(0, quota.get(k)).sort((a, b) => a[3] - b[3]);
  chosen.set(k, pick);
  for (const r of pick) for (const t of r[5].split(' ').filter(Boolean)) themeCount.set(t, (themeCount.get(t) || 0) + 1);
}
const themes = [...themeCount.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
const tIndex = new Map(themes.map((t, i) => [t, i]));
const PHASES = ['opening', 'middlegame', 'endgame'];
const byPhase = {}; // thème -> [tous, ouverture, milieu, finale]
for (const t of themes) byPhase[t] = [0, 0, 0, 0];

fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (/^p\d+\.bin$/.test(f)) fs.unlinkSync(path.join(OUT, f));
const index = { version: new Date().toISOString().slice(0, 10), source: 'Lichess puzzle database (CC0)', filter: FILTER, total: 0, bands: [], themes: [] };
let bytes = 0;
for (const k of keys) {
  const pick = chosen.get(k);
  if (!pick.length) continue;
  const data = pick.map((r) => {
    const ts = r[5].split(' ').filter(Boolean);
    const ph = PHASES.findIndex((p) => ts.includes(p)) + 1;
    for (const t of ts) { byPhase[t][0] += 1; if (ph) byPhase[t][ph] += 1; }
    return [r[0], r[1], r[2], r[3], r[4], ts.map((t) => tIndex.get(t))];
  });
  const gz = zlib.gzipSync(JSON.stringify(data), { level: 9 });
  fs.writeFileSync(path.join(OUT, `p${k}.bin`), gz);
  bytes += gz.length;
  index.bands.push({ band: k, count: data.length, bytes: gz.length });
  index.total += data.length;
}
index.themes = themes.map((t) => ({ key: t, n: byPhase[t] }));
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index));
console.log(`${index.total.toLocaleString('fr')} puzzles dans ${index.bands.length} packs, ${(bytes / 1048576).toFixed(1)} Mo`);
console.log(index.bands.map((b) => `${b.band * 100}:${b.count}`).join(' '));
