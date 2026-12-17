// Stockfish 19 « lite » (WASM, un seul fil) dans un Web Worker, protocole UCI.
// Une seule recherche à la fois ; une nouvelle demande arrête la précédente.

export interface Score { cp?: number; mate?: number } // du point de vue des Blancs
export interface Line extends Score { pv: string[] }
export interface Analysis { fen: string; depth: number; multipv: number; lines: Line[]; done: boolean }

type Job = { fen: string; depth: number; multipv: number; onInfo?: (a: Analysis) => void; resolve: (a: Analysis) => void; result: Analysis };

const URL_JS = 'stockfish/stockfish-19-lite-single.js';

class Engine {
  private w: Worker | null = null;
  private ready: Promise<void> | null = null;
  private job: Job | null = null;
  private queue: Job[] = [];
  private waiters: ((line: string) => boolean)[] = [];
  private multipv = 0;
  private cache = new Map<string, Analysis>();

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      try { this.w = new Worker(URL_JS); } catch (e) { reject(e); return; }
      this.w.onmessage = (e) => this.line(String(e.data));
      this.w.onerror = (e) => reject(e);
      this.expect((l) => l === 'uciok', () => {
        this.send('setoption name Hash value 32');
        this.send('isready');
        this.expect((l) => l === 'readyok', resolve);
      });
      this.send('uci');
    });
    return this.ready;
  }

  private send(cmd: string) { this.w?.postMessage(cmd); }

  private expect(test: (l: string) => boolean, then: () => void) {
    this.waiters.push((l) => { if (test(l)) { then(); return true; } return false; });
  }

  private line(l: string) {
    for (let i = 0; i < this.waiters.length; i += 1) if (this.waiters[i](l)) { this.waiters.splice(i, 1); return; }
    const j = this.job;
    if (!j) return;
    if (l.startsWith('info ') && l.includes(' pv ') && !l.includes('bound')) {
      const tok = l.split(' ');
      const at = (k: string) => tok.indexOf(k);
      const depth = +tok[at('depth') + 1];
      const k = at('multipv') >= 0 ? +tok[at('multipv') + 1] - 1 : 0;
      const sIdx = at('score');
      const kind = tok[sIdx + 1];
      const val = +tok[sIdx + 2];
      const pv = tok.slice(at('pv') + 1);
      const white = j.fen.split(' ')[1] === 'w';
      const sc: Score = kind === 'mate' ? { mate: white ? val : -val } : { cp: white ? val : -val };
      if (depth > j.result.depth) j.result.depth = depth;
      j.result.lines[k] = { ...sc, pv };
      j.onInfo?.({ ...j.result, lines: j.result.lines.filter(Boolean) });
    } else if (l.startsWith('bestmove')) {
      this.job = null;
      j.result.done = true;
      const parts = l.split(' ');
      if (!j.result.lines.length && parts[1] && parts[1] !== '(none)') j.result.lines = [{ pv: [parts[1]] }];
      j.result.lines = j.result.lines.filter(Boolean);
      const prev = this.cache.get(j.fen);
      if (!prev || prev.multipv < j.multipv || (prev.multipv === j.multipv && prev.depth <= j.result.depth)) this.cache.set(j.fen, j.result);
      j.resolve(j.result);
      this.next();
    }
  }

  private next() {
    if (this.job || !this.queue.length) return;
    const j = this.queue.shift()!;
    const hit = this.cache.get(j.fen);
    if (hit && hit.depth >= j.depth && hit.multipv >= j.multipv) {
      j.onInfo?.(hit);
      j.resolve(hit);
      this.next();
      return;
    }
    this.job = j;
    if (this.multipv !== j.multipv) { this.send(`setoption name MultiPV value ${j.multipv}`); this.multipv = j.multipv; }
    this.send(`position fen ${j.fen}`);
    this.send(`go depth ${j.depth}`);
  }

  cached(fen: string) { return this.cache.get(fen) || null; }

  /** Analyse une position. `urgent` passe devant (et arrête) tout le reste. */
  async analyse(fen: string, o: { depth: number; multipv?: number; urgent?: boolean; onInfo?: (a: Analysis) => void }): Promise<Analysis> {
    await this.start();
    return new Promise((resolve) => {
      const j: Job = { fen, depth: o.depth, multipv: o.multipv || 1, onInfo: o.onInfo, resolve, result: { fen, depth: 0, multipv: o.multipv || 1, lines: [], done: false } };
      if (o.urgent) {
        for (const q of this.queue) q.resolve(this.cache.get(q.fen) || q.result);
        this.queue = [j];
        if (this.job) this.send('stop'); else this.next();
      } else {
        this.queue.push(j);
        this.next();
      }
    });
  }

  /** Abandonne tout ce qui est en attente (changement d'écran). */
  cancel() {
    for (const q of this.queue) q.resolve(this.cache.get(q.fen) || q.result);
    this.queue = [];
    if (this.job) this.send('stop');
  }
}

export const engine = new Engine();
