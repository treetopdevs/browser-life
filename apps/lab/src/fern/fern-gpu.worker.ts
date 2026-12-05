/**
 * Steps one fern-probe world on the GPU (GpuSim, bit for bit with RefSim: golden cases "fern", "fern-extremes-*")
 * off the main thread for /fern/. The same messages as the CPU worker (fern.worker.ts), one answer per request,
 * handled strictly in order. Painting stays on the CPU from a cells readback; stirring reads the state back,
 * spreads the food with stirFood and uploads it, so matter stays exactly conserved.
 */

import { FLUX_NAMES, stateHash, type WorldState } from '@bl/schema';
import { GpuSim, requestDevice } from '@bl/sim-gpu';
import { census, fernWorld, paint, stirFood, type FernView } from './model.ts';
import type { FernFrame, FernFromWorker, FernToWorker } from './fern.worker.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const PHOTO = FLUX_NAMES.indexOf('photo'), GROW = FLUX_NAMES.indexOf('grow');
/** Steps per GPU submission: long command buffers at 512 can trip the browser's GPU watchdog. */
const SUBMIT = 16;
let device: GPUDevice | null = null;
let sim: GpuSim | null = null;
let gen = -1;
let lastFlux = 0n;

async function frame(s: GpuSim, view: FernView, stepsDone: number): Promise<FernFrame> {
  const snap = await s.readSnapshot();
  // The "pin" view reads PARAM1, which the snapshot's first four genome channels include.
  const state = { cfg: s.cfg, cells: snap.cells, genome: snap.genomeHead } as WorldState;
  const size = s.cfg.tileW;
  const pixels = new Uint8ClampedArray(size * size * 4);
  paint(state, view, pixels, 4);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  const c = census(state, []);
  const flux = snap.flux[PHOTO] + snap.flux[GROW];
  const photoGrow = Number(flux - lastFlux);
  lastFlux = flux;
  return { step: snap.step, size, pixels, bound: c.bound, occupied: c.occupied, rg: c.rg, photoGrow, stepsDone };
}

/** Runs `count` steps, stopping on every multiple of `stir` to stir the food (as the CPU worker does after its step). */
async function advance(s: GpuSim, count: number, stir: number): Promise<void> {
  let left = count;
  while (left > 0) {
    const toStir = stir > 0 ? stir - (s.step % stir) : Infinity;
    const k = Math.min(left, toStir, SUBMIT);
    s.run(k);
    left -= k;
    if (stir > 0 && s.step % stir === 0) {
      const st = await s.readState();
      stirFood(st);
      s.upload(st);
    }
  }
}

async function handle(m: FernToWorker): Promise<void> {
  if (m.type === 'reset') {
    gen = m.gen;
    sim?.destroy();
    sim = null;
    const state = fernWorld(m.settings);
    if (!navigator.gpu) throw new Error('WebGPU is not available in this worker');
    device ??= await requestDevice(navigator.gpu, state.cfg);
    const s = await GpuSim.create(device, state);
    // A newer reset arrived while this one compiled: drop it.
    if (m.gen !== gen) {
      s.destroy();
      return;
    }
    sim = s;
    lastFlux = 0n;
    const f = await frame(s, m.view, 0);
    post({ type: 'frame', gen: m.gen, frame: f }, [f.pixels.buffer]);
    return;
  }
  const s = sim;
  if (!s || m.gen !== gen) {
    // Stale: answer so the page stops waiting (it ignores other generations).
    post({ type: 'error', gen: m.gen, message: 'stale' });
    return;
  }
  if (m.type === 'hash') {
    const st = await s.readState();
    post({ type: 'hash', gen: m.gen, step: st.step, hash: stateHash(st) });
    return;
  }
  let done = 0;
  if (m.type === 'advance') {
    await advance(s, m.maxSteps, m.stir);
    done = m.maxSteps;
  }
  const f = await frame(s, m.view, done);
  post({ type: 'frame', gen: m.gen, frame: f }, [f.pixels.buffer]);
}

function post(answer: FernFromWorker, transfer: Transferable[] = []): void {
  scope.postMessage(answer, transfer);
}

let chain: Promise<void> = Promise.resolve();
scope.onmessage = (event: MessageEvent<FernToWorker>) => {
  const m = event.data;
  chain = chain.then(
    () =>
      handle(m).catch((error) => {
        if (m.gen === gen) {
          sim?.destroy();
          sim = null;
        }
        post({ type: 'error', gen: m.gen, message: error instanceof Error ? error.message : String(error) });
      }),
  );
};
