/** Steps one fern-probe world (CPU RefSim) off the main thread for /fern/: one request, one answer. */

import { FLUX_NAMES, stateHash } from '@bl/schema';
import { RefSim } from '@bl/sim-ref';
import { census, fernWorld, paint, stirFood, type FernSettings, type FernView } from './model.ts';

export type FernToWorker =
  | { type: 'reset'; gen: number; settings: FernSettings; view: FernView; stir: number }
  | { type: 'advance'; gen: number; budgetMs: number; maxSteps: number; view: FernView; stir: number }
  | { type: 'paint'; gen: number; view: FernView }
  /** The full state hash (stateHash), for checking the GPU pane against RefSim. */
  | { type: 'hash'; gen: number };

export interface FernFrame {
  step: number;
  size: number;
  /** RGBA, size * size * 4. */
  pixels: Uint8ClampedArray;
  bound: number;
  occupied: number;
  rg: number;
  /** Photosynthesis + growth since the last frame (alive = > 0). */
  photoGrow: number;
  stepsDone: number;
}

export type FernFromWorker =
  | { type: 'frame'; gen: number; frame: FernFrame }
  | { type: 'hash'; gen: number; step: number; hash: string }
  | { type: 'error'; gen: number; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const PHOTO = FLUX_NAMES.indexOf('photo'), GROW = FLUX_NAMES.indexOf('grow');
let sim: RefSim | null = null;
let gen = -1;
let lastFlux = 0n;

function frame(view: FernView, stepsDone: number): FernFrame {
  const s = sim!;
  const size = s.cfg.tileW;
  const pixels = new Uint8ClampedArray(size * size * 4);
  paint(s.state, view, pixels, 4);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  const c = census(s.state, []);
  const flux = s.state.flux[PHOTO] + s.state.flux[GROW];
  const photoGrow = Number(flux - lastFlux);
  lastFlux = flux;
  return { step: s.state.step, size, pixels, bound: c.bound, occupied: c.occupied, rg: c.rg, photoGrow, stepsDone };
}

let lastError = 'This jar has not started.';

scope.onmessage = (event: MessageEvent<FernToWorker>) => {
  const m = event.data;
  try {
    let done = 0;
    if (m.type === 'reset') {
      gen = m.gen;
      lastError = 'This jar has not started.';
      sim = new RefSim(fernWorld(m.settings));
      lastFlux = 0n;
    } else if (!sim || m.gen !== gen) {
      // No world to act on (a failed start, or another generation): answer anyway, so the page's count of
      // outstanding requests comes back to zero. The page ignores other generations.
      const answer: FernFromWorker = { type: 'error', gen: m.gen, message: lastError };
      scope.postMessage(answer);
      return;
    } else if (m.type === 'hash') {
      const answer: FernFromWorker = { type: 'hash', gen, step: sim.state.step, hash: stateHash(sim.state) };
      scope.postMessage(answer);
      return;
    } else if (m.type === 'advance') {
      const t0 = performance.now();
      while (done < m.maxSteps && (done === 0 || performance.now() - t0 < m.budgetMs)) {
        sim.step();
        done++;
        // The harness, not the rules: every `stir` steps the tile's nutrient is spread evenly.
        if (m.stir > 0 && sim.state.step % m.stir === 0) stirFood(sim.state);
      }
    }
    const f = frame(m.view, done);
    const answer: FernFromWorker = { type: 'frame', gen, frame: f };
    scope.postMessage(answer, [f.pixels.buffer]);
  } catch (error) {
    sim = null;
    lastError = error instanceof Error ? error.message : String(error);
    const answer: FernFromWorker = { type: 'error', gen: m.gen, message: lastError };
    scope.postMessage(answer);
  }
};
