/**
 * /fern/ (public since 2026-12-04, linked from the story's chapter 10): the fern probe side by side. Left, the jar's
 * rules with the probe keys abioShadeK and polyPinK (docs/rules.md "Fern probe"); right, the same seed and food without
 * them. Like the other standalone experiment pages it wears the site's chrome (site-chrome.ts fills the markers) and
 * takes the Day/Night switch from theme-core.ts. Each pane steps in
 * its own worker, on the GPU (GpuSim, bit for bit with RefSim) when WebGPU is available, else on the CPU (RefSim;
 * `?cpu` forces it); the two advance in lockstep so their step counters match.
 */

import '../chrome.css';
import './style.css';
import '../theme-core.ts';
import { FERN_DEFAULTS, type FernSettings, type FernView } from './model.ts';
import type { FernFrame, FernFromWorker, FernToWorker } from './fern.worker.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface Pane {
  worker: Worker;
  hashed: ((h: { step: number; hash: string }) => void) | null;
  ctx: CanvasRenderingContext2D;
  info: HTMLElement;
  last: FernFrame | null;
  /** Requests sent and not yet answered. Every request gets exactly one reply, stale or not. */
  pending: number;
  keys: boolean;
}

/** GPU unless `?cpu` or WebGPU has no adapter here. */
async function gpuAvailable(): Promise<boolean> {
  if (new URLSearchParams(location.search).has('cpu') || !('gpu' in navigator)) return false;
  try {
    return (await navigator.gpu.requestAdapter()) !== null;
  } catch {
    return false;
  }
}
const useGpu = await gpuAvailable();

function pane(canvasId: string, infoId: string, keys: boolean): Pane {
  const worker = useGpu
    ? new Worker(new URL('./fern-gpu.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('./fern.worker.ts', import.meta.url), { type: 'module' });
  const ctx = $<HTMLCanvasElement>(canvasId).getContext('2d')!;
  return { worker, hashed: null, ctx, info: $(infoId), last: null, pending: 0, keys };
}

const busy = () => panes.some((p) => p.pending > 0);
const left = pane('left', 'left-info', true);
const right = pane('right', 'right-info', false);
const panes = [left, right];
let gen = 0;
let playing = true;
let chunk = 4;
let roundStart = 0;
let repaint = false;
let rate = 0;
let rateSteps = 0, rateT0 = performance.now();

const shade = $<HTMLInputElement>('shade'), pin = $<HTMLInputElement>('pin'), food = $<HTMLInputElement>('food'), diff = $<HTMLInputElement>('diff');
const size = $<HTMLSelectElement>('size'), radius = $<HTMLSelectElement>('radius');
const seed = $<HTMLInputElement>('seed'), stir = $<HTMLInputElement>('stir'), stirEvery = $<HTMLInputElement>('stir-every');
const playBtn = $<HTMLButtonElement>('play'), stepEl = $('step-count'), rateEl = $('rate'), errEl = $('error');

$('engine').textContent = useGpu
  ? 'Running on your graphics card (WebGPU).'
  : 'This browser has no WebGPU, so both jars run on the processor: about 12 steps a second in a 128 jar and far slower in a bigger one. The setups below open smaller than they would on a graphics card, and their patterns take much longer to show.';
// The GPU takes far larger rounds than the CPU at the same ten frames a second.
const maxChunk = useGpu ? 2000 : 200;

const view = (): FernView => (document.querySelector<HTMLInputElement>('input[name=view]:checked')?.value as FernView) ?? 'biomass';
const stirRight = $<HTMLInputElement>('stir-right');
const reach = $<HTMLInputElement>('reach');
const pinGene = $<HTMLInputElement>('pin-gene'), mutRate = $<HTMLSelectElement>('mut-rate');

/**
 * Starting setups: the settings of runs we looked at (docs/fractal-2026-12-03/NOTE.md), each with one line on what to
 * watch for. `size` is what the GPU opens; without WebGPU every setup opens at 128.
 */
interface Setup { size: number; radius: number; food: number; diff: number; pin: number; shade: number; stir: boolean; reach?: boolean; why: string }
const SETUPS: Record<string, Setup> = {
  stripes: { size: 256, radius: 9, food: 16, diff: 200, pin: 2, shade: 0, stir: false,
    why: 'Food seeps in at the first jar’s own speed and nobody stirs. By about step 10,000 the left jar is blocks of parallel stripes; the right jar grows loops with clusters of spots.' },
  rings: { size: 128, radius: 9, food: 16, diff: 50, pin: 2, shade: 0, stir: true,
    why: 'Food spreads slowly and both jars are stirred every 50 steps. By about step 10,000 the left jar has a dense core, rings of spots round it and a comb of fingers; the right jar is an even lattice of spots.' },
  lean: { size: 256, radius: 9, food: 4, diff: 50, pin: 2, shade: 16, stir: true,
    why: 'A quarter of the food, stirred. The dense core never forms and the whole body is spots and short stripes. One step less food, at 3, is the least we have seen a colony live on.' },
  layers: { size: 512, radius: 9, food: 16, diff: 200, pin: 2, shade: 16, stir: false,
    why: 'The stripes setup with four times the room. Give it 20,000 to 40,000 steps: blocks of stripes sit inside loops, inside an outer ring. Three kinds of feature, all one width.' },
  mixed: { size: 256, radius: 9, food: 16, diff: 200, pin: 8, shade: 0, stir: false, reach: true,
    why: 'The stripes setup, but each cell inherits its own sensing shape and copying errors are 1,200 times as common as in the first jar. By about step 20,000 the stripes break into territories of spots, rings and thicker blobs. Switch the view to “sensing shape” to see the lineages.' },
};
let current: string | null = null;
function applySetup(name: string): void {
  const s = SETUPS[name];
  if (!s) return;
  current = name;
  size.value = String(useGpu ? s.size : 128);
  radius.value = String(s.radius);
  food.value = String(s.food);
  diff.value = String(s.diff);
  pin.value = String(s.pin);
  shade.value = String(s.shade);
  stir.checked = s.stir;
  stirRight.checked = s.stir;
  stirEvery.value = '50';
  reach.checked = s.reach === true;
  pinGene.checked = false;
  mutRate.value = '500000000';
  $('setup-why').textContent = s.why;
  markSetup();
}
function markSetup(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-setup]')) b.setAttribute('aria-pressed', String(b.dataset.setup === current));
}
/** `#setup=<name>` opens a setup; anything else opens the stripes. */
const fromHash = () => new URLSearchParams(location.hash.slice(1)).get('setup') ?? '';
const isSetup = (name: string) => Object.hasOwn(SETUPS, name);
applySetup(isSetup(fromHash()) ? fromHash() : 'stripes');

const stirN = (p: Pane) => ((p.keys ? stir : stirRight).checked ? Math.max(1, Math.floor(Number(stirEvery.value)) || 50) : 0);

function settings(keys: boolean): FernSettings {
  const k = (v: string) => (Number(v) > 0 ? Number(v) : undefined);
  return {
    ...FERN_DEFAULTS,
    seed: Math.max(1, Math.floor(Number(seed.value)) || 1),
    size: Number(size.value),
    kernelRadius: Number(radius.value),
    nutrient: Number(food.value),
    diffA: Number(diff.value),
    shadeK: keys ? k(shade.value) : undefined,
    pinK: keys ? k(pin.value) : undefined,
    // Heritable pin strength: 40 mutation slots on the left pane; the raised mutation rate goes to both panes.
    pinGene: keys && pinGene.checked && !reach.checked && k(pin.value) !== undefined ? 40 : undefined,
    // Heritable kernel rings (WorldConfig.shapeReach), the far ring out to twice the kernel radius (16 at most); exclusive with pinGene.
    shapeReach: keys && reach.checked ? Math.min(16, 2 * Number(radius.value)) : undefined,
    mutRate: pinGene.checked || reach.checked ? Number(mutRate.value) : undefined,
  };
}

function labels(): void {
  $('shade-v').textContent = Number(shade.value) > 0 ? shade.value : 'off';
  $('pin-v').textContent = Number(pin.value) > 0 ? pin.value : 'off';
  $('food-v').textContent = food.value;
  $('diff-v').textContent = diff.value;
}

function send(p: Pane, m: FernToWorker): void {
  p.pending++;
  p.worker.postMessage(m);
}

function restart(): void {
  gen++;
  // A new size or radius can be far slower: start the round size small again.
  chunk = 4;
  labels();
  errEl.textContent = '';
  for (const p of panes) {
    p.last = null;
    send(p, { type: 'reset', gen, settings: settings(p.keys), view: view(), stir: stirN(p) });
  }
}

function round(): void {
  if (busy()) return;
  if (!playing) return;
  roundStart = performance.now();
  for (const p of panes) send(p, { type: 'advance', gen, budgetMs: 1e9, maxSteps: chunk, view: view(), stir: stirN(p) });
}

function draw(p: Pane, f: FernFrame): void {
  const img = new ImageData(f.pixels as Uint8ClampedArray<ArrayBuffer>, f.size, f.size);
  const c = p.ctx.canvas;
  if (c.width !== f.size) {
    c.width = f.size;
    c.height = f.size;
  }
  p.ctx.putImageData(img, 0, 0);
  const alive = f.bound === 0 ? 'empty' : f.photoGrow > 0 || f.stepsDone === 0 ? 'growing or feeding' : 'not feeding';
  p.info.textContent = `${f.occupied.toLocaleString()} cells hold living matter (${f.bound.toLocaleString()} units) · ${alive}`;
}

for (const p of panes) {
  p.worker.onmessage = (e: MessageEvent<FernFromWorker>) => {
    const m = e.data;
    p.pending = Math.max(0, p.pending - 1);
    // A reply to a request from before the last restart: counted, otherwise ignored.
    if (m.gen !== gen) return;
    if (m.type === 'hash') {
      p.hashed?.(m);
      p.hashed = null;
      return;
    }
    if (m.type === 'error') {
      errEl.textContent = m.message;
      playing = false;
      playBtn.textContent = 'Play';
      return;
    }
    p.last = m.frame;
    draw(p, m.frame);
    if (repaint && !busy()) {
      repaint = false;
      // While playing, the next round paints the chosen view anyway.
      if (!playing) for (const q of panes) send(q, { type: 'paint', gen, view: view() });
      else requestAnimationFrame(round);
      return;
    }
    if (panes.every((q) => q.pending === 0 && q.last)) {
      stepEl.textContent = String(left.last!.step);
      const done = m.frame.stepsDone;
      if (done > 0) {
        rateSteps += done;
        const dt = performance.now() - rateT0;
        if (dt > 1000) {
          rate = (rateSteps * 1000) / dt;
          rateSteps = 0;
          rateT0 = performance.now();
          rateEl.textContent = rate.toFixed(1);
        }
        // Aim for about ten frames a second.
        const took = performance.now() - roundStart;
        if (took < 80) chunk = Math.min(maxChunk, chunk + Math.max(1, chunk >> 3));
        else if (took > 150 && chunk > 1) chunk = Math.max(1, Math.floor((chunk * 3) / 4));
      }
      requestAnimationFrame(round);
    }
  };
}

playBtn.addEventListener('click', () => {
  playing = !playing;
  playBtn.textContent = playing ? 'Pause' : 'Play';
  rateSteps = 0;
  rateT0 = performance.now();
  round();
});
$('one').addEventListener('click', () => {
  if (busy()) return;
  for (const p of panes) send(p, { type: 'advance', gen, budgetMs: 1e9, maxSteps: 1, view: view(), stir: stirN(p) });
});
$('restart').addEventListener('click', restart);
// A hand on any dial leaves the setup: its line no longer describes what is running.
function leaveSetup(): void {
  if (current === null) return;
  current = null;
  history.replaceState(null, '', location.pathname + location.search);
  $('setup-why').textContent = 'Your own settings. Nobody has looked at this exact world, so there is nothing to say yet about what it grows.';
  markSetup();
}
for (const el of [shade, pin, food, diff, seed, size, radius, pinGene, reach, mutRate])
  el.addEventListener('change', () => {
    if (el !== seed) leaveSetup();
    restart();
  });
for (const el of [stir, stirRight, stirEvery]) el.addEventListener('change', leaveSetup);
for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-setup]'))
  b.addEventListener('click', () => {
    applySetup(b.dataset.setup!);
    history.replaceState(null, '', `#setup=${b.dataset.setup}`);
    restart();
  });
window.addEventListener('hashchange', () => {
  if (isSetup(fromHash()) && fromHash() !== current) {
    applySetup(fromHash());
    restart();
  }
});
for (const el of [shade, pin, food, diff]) el.addEventListener('input', labels);
for (const r of document.querySelectorAll<HTMLInputElement>('input[name=view]'))
  r.addEventListener('change', () => {
    // Busy workers cannot repaint now: an advance in flight still carries the old view, so repaint when they are idle.
    if (busy()) {
      repaint = true;
      return;
    }
    for (const p of panes) send(p, { type: 'paint', gen, view: view() });
  });

restart();

// For checks (dev only): pause, then each pane's step and full state hash, to compare the GPU against RefSim.
(globalThis as { fernHash?: () => Promise<{ step: number; hash: string }[]> }).fernHash = async () => {
  if (playing) playBtn.click();
  while (busy()) await new Promise((r) => setTimeout(r, 20));
  return Promise.all(
    panes.map(
      (p) =>
        new Promise<{ step: number; hash: string }>((resolve) => {
          p.hashed = resolve;
          send(p, { type: 'hash', gen });
        }),
    ),
  );
};
