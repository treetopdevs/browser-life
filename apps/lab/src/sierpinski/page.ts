/**
 * The dev-only triangle probe page (/sierpinski/, not linked from anywhere, not built): Soft Roam's own worker, kernel and picture, with every
 * body growing the kernel's `sier` triangle. Two stages: one founder on ample food (sier.ts `sierLoneOptions`) and the ordinary garden start
 * (`sierGardenOptions`). The worker sends, with each frame of a `sier` world, where every cell is and its lattice place (view.ts
 * `softSierCells`); the readout and the colouring by place come from that.
 */

import type { SoftPaint, SoftRoamFrame, SoftRoamFromWorker, SoftRoamOptions, SoftRoamToWorker } from '../softroam/view.ts';
import { SIER_FIRM, SIER_GARDEN_MATTER, sierColour, sierGardenOptions, sierLoneOptions, sierPlaces, type SierStage } from './sier.ts';
import { softSierLegal } from '../softroam/kernel.ts';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const set = (id: string, text: string) => { el(id).textContent = text; };

const canvas = el<HTMLCanvasElement>('view');
const ctx = canvas.getContext('2d')!;
const PX = 640;

let worker: Worker | null = null;
let gen = 0;
let playing = true;
let waiting = false;
let k = 3;
let scale = 20;

const stage = (): SierStage => (el<HTMLSelectElement>('stage').value === 'garden' ? 'garden' : 'lone');
const lattice = (): boolean => el<HTMLInputElement>('lattice').checked;
const paint = (): SoftPaint => (lattice() ? 'plain' : 'garden');
const speed = (): number => Number(el<HTMLSelectElement>('speed').value);

/**
 * The world for the chosen stage, both with the best settings the headless tool found (sier.ts SIER_FIRM, releases only from a complete body).
 * The garden also has twice the page's matter (SIER_GARDEN_MATTER): with the page's own, no body there reached 27 on seeds 1 and 2.
 */
function options(): SoftRoamOptions {
  const seed = Math.max(0, Math.floor(Number(el<HTMLInputElement>('seed').value) || 0));
  const firm = { ...SIER_FIRM, releaseMin: sierPlaces(k) };
  if (stage() === 'lone') return sierLoneOptions(k, seed, firm);
  return sierGardenOptions(k, seed, { ...firm, matter: SIER_GARDEN_MATTER });
}

function post(m: SoftRoamToWorker): void {
  worker!.postMessage(m);
}

function restart(): void {
  k = Number(el<HTMLSelectElement>('k').value);
  const opts = options();
  const size = opts.size ?? 128;
  scale = Math.max(1, Math.floor(PX / size));
  canvas.width = canvas.height = size * scale;
  const firm = `braces on, slow wear, half thrust, stiffer braces, releases only from a body of ${sierPlaces(k)}`;
  set('settings', stage() === 'lone' ? `${size}-tile arena; ${firm}` : `the garden start, every body on the triangle rule; twice the matter, ${firm}`);
  set('error', '');
  worker?.terminate();
  worker = new Worker(new URL('../softroam/softroam.worker.ts', import.meta.url), { type: 'module' });
  const mine = ++gen;
  worker.onmessage = (event: MessageEvent<SoftRoamFromWorker>) => {
    const m = event.data;
    if (m.gen !== mine) return;
    waiting = false;
    if (m.type === 'error') { set('error', m.message); playing = false; showPlay(); return; }
    draw(m.frame);
  };
  waiting = true;
  post({ type: 'reset', gen: mine, opts, scale, paint: paint() });
}

/** Cells by body: size and distinct legal places held, for the largest body (most cells, then most places). */
function readout(cells: Float32Array): { largest: number; filled: number } {
  const by = new Map<number, { n: number; places: Set<number> }>();
  for (let i = 0; i < cells.length; i += 5) {
    const b = cells[i + 4];
    let e = by.get(b);
    if (!e) { e = { n: 0, places: new Set() }; by.set(b, e); }
    e.n++;
    if (softSierLegal(k, cells[i + 2], cells[i + 3])) e.places.add(cells[i + 2] * 64 + cells[i + 3]);
  }
  let largest = 0, filled = 0;
  for (const e of by.values()) if (e.n > largest || (e.n === largest && e.places.size > filled)) { largest = e.n; filled = e.places.size; }
  return { largest, filled };
}

function draw(f: SoftRoamFrame): void {
  ctx.putImageData(new ImageData(f.pixels as Uint8ClampedArray<ArrayBuffer>, f.side, f.side), 0, 0);
  const cells = f.sier ?? new Float32Array(0);
  if (lattice()) {
    // Each cell over the plain picture, coloured by its place: hue for the big copy it is in, shade for the smaller one; grey off the triangle.
    const r = scale * 0.46;
    for (let i = 0; i < cells.length; i += 5) {
      const [cr, cg, cb] = sierColour(k, cells[i + 2], cells[i + 3]);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      const x = cells[i] * scale;
      const y = cells[i + 1] * scale;
      for (const [ox, oy] of [[0, 0], [f.side, 0], [-f.side, 0], [0, f.side], [0, -f.side]]) {
        const px = x + ox, py = y + oy;
        if (px < -r || py < -r || px > f.side + r || py > f.side + r) continue;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }
  const ro = readout(cells);
  set('step', f.step.toLocaleString('en-US'));
  set('largest', String(ro.largest));
  set('filled', `${ro.filled} of ${sierPlaces(k)}`);
  set('bodies', String(f.census.bodies));
  set('cells', String(f.census.cells));
}

function showPlay(): void {
  set('play', playing ? 'Pause' : 'Play');
}

function tick(): void {
  if (worker && !waiting && playing) {
    waiting = true;
    post({ type: 'advance', gen, steps: speed(), alpha: 1, paint: paint() });
  }
  requestAnimationFrame(tick);
}

el('play').addEventListener('click', () => { playing = !playing; showPlay(); });
el('restart').addEventListener('click', () => { playing = true; showPlay(); restart(); });
for (const id of ['stage', 'k', 'seed']) el(id).addEventListener('change', () => restart());
// The look changes the picture the worker paints (plain under the colours, else the garden look), so a paused world is painted again.
el('lattice').addEventListener('change', () => {
  if (!worker || waiting) return;
  waiting = true;
  post({ type: 'paint', gen, alpha: 1, paint: paint() });
});
set('legend', 'Colours: red, blue and green are the three big copies; lighter and darker shades within each are its smaller copies.');

showPlay();
restart();
requestAnimationFrame(tick);
