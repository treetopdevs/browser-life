/**
 * The triangle probe (2026-12-03), headless: can one Soft Roam body build and keep a nested shape? Every body grows by the kernel's `sier` rule
 * (apps/lab/src/softroam/kernel.ts, "Triangle probe"), a Sierpinski triangle of 3^k cells written by us on purpose; this tool asks whether the
 * mechanics and the food let it complete, hold, survive in the garden and be passed on. A positive control, not an experiment.
 *
 *   deno run -A --no-lock tools/sierpinski.ts                    # both stages, seeds 1 and 2, into runs/sierpinski/
 *   deno run -A --no-lock tools/sierpinski.ts --stage a --seeds 1 --out runs/sierpinski/try
 *
 * Stage A, one founder (apps/lab/src/sierpinski/sier.ts `foundSierLone`): a 32-tile arena with food spread over most of it, no kinds, no sun;
 * k = 3 for 12,000 steps under several settings (`rule`: the rule alone; `hold`: releaseMin 27, so the body releases only once complete; `heal`: and braces
 * hold it together; `heal-life`: and cells wear out five times more slowly; `heal-life-slow` and `heal-life-stiff`: heal-life with half the thrust, or
 * with braces 2.5 times stiffer; `still`: heal-life with a tenth of the thrust; `firm`: heal-life with half the thrust and braces 2.5 times stiffer), then k = 2 and k = 4
 * briefly. Stage B, the garden: the ordinary garden start with every body on k = 3 (`sier3`), the same with the best lone settings
 * (`sier3-firm`), that with twice the matter (`sier3-firm-food`), and the garden without the rule (`none`), 20,000 steps.
 *
 * Every still is one PNG: on the left the whole arena in the page's plain look (the physical positions), on the right the largest body drawn
 * from where its cells are, each coloured by its place in the triangle (hue: which of the three big copies; shade: which smaller copy), its
 * mother links as dark lines; on the far right the same window in the page's ordinary (garden) look, membranes and all. Rows print the largest body's cells, the triangle places it holds, cells off the triangle and births found
 * blocked (`sierBlocked`, cumulative), the shape error (see `shapeErr`), the mean store of its cells (a cell divides at twice the
 * birth store, 300 here), its frontier (cells next to a legal place it does not hold: how many, their mean store, how many could divide), and
 * the census counters that say what limits a body: worn deaths, starved deaths, splits, food.
 *
 * Options: --stage a | b | all (all), --seeds 1,2, --out (runs/sierpinski), --bsteps (20000). Writes summary.json beside the stills.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { type SoftRoamConfig, softSierLegal, type SoftRoamWorld } from '../apps/lab/src/softroam/kernel.ts';
import { foundSoftRoam, paintSoftRoam, SoftPaintMemory } from '../apps/lab/src/softroam/view.ts';
import { foundSierLone, SIER_FIRM, SIER_GARDEN_MATTER, sierBodies, sierColour, sierGardenOptions, sierPlaces, type SierBody } from '../apps/lab/src/sierpinski/sier.ts';
import { encodePng } from './lib/png.ts';

const KNOWN = ['stage', 'seeds', 'out', 'bsteps'];
const args: Record<string, string> = {};
for (let i = 0; i < Deno.args.length; i += 2) {
  const name = Deno.args[i];
  if (!name.startsWith('--') || !KNOWN.includes(name.slice(2))) throw new Error(`Unknown option ${name}; the options are ${KNOWN.map((k) => `--${k}`).join(', ')}`);
  if (Deno.args[i + 1] === undefined) throw new Error(`${name} needs a value`);
  args[name.slice(2)] = Deno.args[i + 1];
}
const stage = args.stage ?? 'all';
if (!['a', 'b', 'all'].includes(stage)) throw new Error(`--stage ${stage}: a, b or all`);
const seeds = (args.seeds ?? '1,2').split(',').map(Number);
for (const s of seeds) if (!Number.isSafeInteger(s) || s < 0) throw new Error(`--seeds: ${args.seeds}`);
const out = args.out ?? 'runs/sierpinski';
const bSteps = Number(args.bsteps ?? 20000);
mkdirSync(out, { recursive: true });

// ---------------------------------------------------------------------------------------------------- pictures

const CROP_PX = 24;

/** The middle of a body in units, the short way round the torus from its first cell. */
function middle(w: SoftRoamWorld, body: SierBody): [number, number] {
  const c0 = body.slots[0];
  let sx = 0, sy = 0;
  for (const c of body.slots) { sx += w.dlt(w.x[c0], w.x[c]); sy += w.dlt(w.y[c0], w.y[c]); }
  return [w.x[c0] + sx / body.slots.length, w.y[c0] + sy / body.slots.length];
}

const LOOK_PX = 12;

/** The same window round the body in the page's ordinary (garden) look, painted at LOOK_PX a tile and doubled to the crop's size. */
function lookCrop(w: SoftRoamWorld, body: SierBody | undefined, tiles: number): { side: number; rgb: Uint8Array } {
  const side = tiles * CROP_PX;
  const rgb = new Uint8Array(side * side * 3);
  if (!body) return { side, rgb };
  const full = w.size * LOOK_PX;
  const px = new Uint8ClampedArray(full * full * 4);
  // A fresh paint memory: the look as a page would show it after a reset (no ghosts of earlier deaths).
  paintSoftRoam(w, 'garden', LOOK_PX, 1, px, new SoftPaintMemory());
  const [mx, my] = middle(w, body);
  const x0 = (mx / 1024 - tiles / 2) * LOOK_PX;
  const y0 = (my / 1024 - tiles / 2) * LOOK_PX;
  const f = CROP_PX / LOOK_PX;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const sx = ((Math.floor(x0 + x / f) % full) + full) % full;
    const sy = ((Math.floor(y0 + y / f) % full) + full) % full;
    for (let ch = 0; ch < 3; ch++) rgb[3 * (y * side + x) + ch] = px[4 * (sy * full + sx) + ch];
  }
  return { side, rgb };
}

/** The largest body drawn from its cells' positions in a window round its middle, coloured by triangle place; other cells grey. */
function cropBody(w: SoftRoamWorld, k: number, body: SierBody | undefined, tiles: number): { side: number; rgb: Uint8Array } {
  const side = tiles * CROP_PX;
  const rgb = new Uint8Array(side * side * 3);
  for (let i = 0; i < side * side; i++) { rgb[3 * i] = 20; rgb[3 * i + 1] = 26; rgb[3 * i + 2] = 32; }
  if (!body) return { side, rgb };
  const [mx, my] = middle(w, body);
  const toPx = (c: number): [number, number] => [(w.dlt(mx, w.x[c]) / 1024 + tiles / 2) * CROP_PX, (w.dlt(my, w.y[c]) / 1024 + tiles / 2) * CROP_PX];
  const inBody = new Set(body.slots);
  const disc = (cx: number, cy: number, r: number, col: readonly number[]) => {
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(side - 1, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(side - 1, Math.ceil(cx + r)); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > r * r) continue;
        const o = 3 * (y * side + x);
        rgb[o] = col[0]; rgb[o + 1] = col[1]; rgb[o + 2] = col[2];
      }
    }
  };
  const line = (ax: number, ay: number, bx: number, by: number) => {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay));
    for (let i = 0; i <= n; i++) disc(ax + ((bx - ax) * i) / Math.max(1, n), ay + ((by - ay) * i) / Math.max(1, n), 1.6, [16, 18, 22]);
  };
  for (let c = 0; c < w.cap; c++) {
    if (!w.alive[c] || inBody.has(c)) continue;
    const [x, y] = toPx(c);
    if (x > -CROP_PX && y > -CROP_PX && x < side + CROP_PX && y < side + CROP_PX) disc(x, y, CROP_PX * 0.47, [78, 84, 90]);
  }
  for (const c of body.slots) { const [x, y] = toPx(c); disc(x, y, CROP_PX * 0.47, sierColour(k, w.gx[c], w.gy[c])); }
  for (const c of body.slots) {
    const m = w.mother[c];
    if (m < 0 || !inBody.has(m)) continue;
    const [ax, ay] = toPx(c);
    const [bx, by] = toPx(m);
    line(ax, ay, bx, by);
  }
  return { side, rgb };
}

/** One still: the plain whole-arena picture, the crop of the largest body coloured by place, and the same window in the page's ordinary look. */
async function still(path: string, w: SoftRoamWorld, k: number, mem: SoftPaintMemory, scale: number, body: SierBody | undefined): Promise<void> {
  const side = w.size * scale;
  const px = new Uint8ClampedArray(side * side * 4);
  paintSoftRoam(w, 'plain', scale, 1, px, mem);
  // A body that bends needs room: the window is 1.5 times the triangle's side and 6 tiles more.
  const tiles = Math.ceil(1.5 * (1 << k)) + 6;
  const crop = cropBody(w, k, body, tiles);
  const look = lookCrop(w, body, tiles);
  const W = side + 16 + 2 * crop.side;
  const H = Math.max(side, crop.side);
  const rgb = new Uint8Array(W * H * 3).fill(240);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) for (let ch = 0; ch < 3; ch++) rgb[3 * (y * W + x) + ch] = px[4 * (y * side + x) + ch];
  for (const [panel, at] of [[crop, side + 8], [look, side + 16 + crop.side]] as const) {
    for (let y = 0; y < panel.side; y++) for (let x = 0; x < panel.side; x++) for (let ch = 0; ch < 3; ch++) rgb[3 * (y * W + at + x) + ch] = panel.rgb[3 * (y * panel.side + x) + ch];
  }
  writeFileSync(path, await encodePng(W, H, rgb));
}

// ---------------------------------------------------------------------------------------------------- runs

interface Row { step: number; cells: number; bodies: number; largest: number; filled: number; off: number; shapeErr: number; store: number; frontier: number; frontierStore: number; readyFrontier: number; blocked: number; worn: number; starved: number; splits: number; releases: number; food: number; residual: number }

/**
 * How far the body's physical shape is from its lattice shape: the root mean square, over every pair of its cells, of (distance apart - lattice
 * distance) / lattice distance, in percent. A turned or mirrored copy of the plan scores 0; a folded or squashed body scores high.
 */
function shapeErr(w: SoftRoamWorld, b: SierBody): number {
  let e = 0, n = 0;
  for (const a of b.slots) for (const c of b.slots) {
    if (a >= c) continue;
    const l = Math.hypot(w.gx[a] - w.gx[c], w.gy[a] - w.gy[c]);
    if (l === 0) continue;
    const d = Math.hypot(w.dlt(w.x[a], w.x[c]), w.dlt(w.y[a], w.y[c])) / 1024;
    e += ((d - l) / l) ** 2;
    n++;
  }
  return n ? Math.round(1000 * Math.sqrt(e / n)) / 10 : 0;
}

const DXS = [1, 0, -1, 0];
const DYS = [0, 1, 0, -1];

/** The body's frontier: its cells next to a legal place it does not hold. How many, their mean store, and how many hold enough to divide. */
function frontier(w: SoftRoamWorld, k: number, b: SierBody): { n: number; store: number; ready: number } {
  const held = new Set(b.slots.map((c) => w.gx[c] * 64 + w.gy[c]));
  let n = 0, sum = 0, ready = 0;
  for (const c of b.slots) {
    let open = false;
    for (let d = 0; d < 4; d++) {
      const x = w.gx[c] + DXS[d], y = w.gy[c] + DYS[d];
      if (softSierLegal(k, x, y) && !held.has(x * 64 + y)) open = true;
    }
    if (!open) continue;
    n++;
    sum += w.store[c];
    if (w.store[c] >= 2 * w.cfg.birthStore) ready++;
  }
  return { n, store: n ? Math.round(sum / n) : 0, ready };
}

function row(w: SoftRoamWorld, k: number, top: SierBody | undefined): Row {
  const c = w.census();
  const fr = top ? frontier(w, k, top) : { n: 0, store: 0, ready: 0 };
  return { frontier: fr.n, frontierStore: fr.store, readyFrontier: fr.ready, step: c.step, cells: c.cells, bodies: c.bodies, largest: top?.cells ?? 0, filled: top?.filled ?? 0, off: top?.off ?? 0, shapeErr: top ? shapeErr(w, top) : 0, store: top ? Math.round(top.slots.reduce((a, c) => a + w.store[c], 0) / top.cells) : 0, blocked: w.sierBlocked, worn: c.worn, starved: c.cellDeaths - c.worn, splits: c.splits, releases: c.releases, food: c.food, residual: c.residual };
}
// Without the rule (places 0) the triangle columns mean nothing and are left out.
const fmtRow = (r: Row, places: number) =>
  `${String(r.step).padStart(6)} largest ${String(r.largest).padStart(3)} ` + (places > 0 ? `places ${String(r.filled).padStart(2)}/${places} off ${r.off} shape ${r.shapeErr.toFixed(1).padStart(4)}% store ${String(r.store).padStart(3)} frontier ${String(r.frontier).padStart(2)} at ${String(r.frontierStore).padStart(3)} ready ${r.readyFrontier} ` : `store ${String(r.store).padStart(3)} `) + `blocked ${String(r.blocked).padStart(6)} | cells ${String(r.cells).padStart(4)} bodies ${String(r.bodies).padStart(3)} worn ${String(r.worn).padStart(4)} starved ${String(r.starved).padStart(4)} splits ${String(r.splits).padStart(4)} releases ${String(r.releases).padStart(4)} food ${r.food}`;

/** A body's identity across steps: its lowest serial number (labels are found afresh every step). */
const bodyId = (w: SoftRoamWorld, b: SierBody) => Math.min(...b.slots.map((c) => w.cid[c]));

interface Holding {
  firstComplete: number;
  completeSteps: number;
  longestComplete: number;
  bodiesComplete: number;
  /** Of the steps from the first completion on, the share with a complete body. */
  shareAfter: number;
  nine: number;
  longestNine: number;
  /** The most of each alarm (long bonds, lasting overlaps, cells at the speed clamp) seen at once in any step. */
  alarms: { bonds: number; overlap: number; speed: number };
}

/** Tracks, every step, whether a body holds all 3^k places (or 9 or more cells) and the longest run one body kept it. */
function holder(k: number) {
  const h: Holding = { firstComplete: -1, completeSteps: 0, longestComplete: 0, bodiesComplete: 0, shareAfter: 0, nine: 0, longestNine: 0, alarms: { bonds: 0, overlap: 0, speed: 0 } };
  const everComplete = new Set<number>();
  let runC = new Map<number, number>();
  let runN = new Map<number, number>();
  return {
    h,
    see(w: SoftRoamWorld, bodies: SierBody[]) {
      const nextC = new Map<number, number>();
      const nextN = new Map<number, number>();
      let anyC = false, anyN = false;
      for (const b of bodies) {
        if (b.cells < 9) break;
        const id = bodyId(w, b);
        anyN = true;
        const n = (runN.get(id) ?? 0) + 1;
        nextN.set(id, n);
        if (n > h.longestNine) h.longestNine = n;
        if (k > 0 && b.filled === sierPlaces(k)) {
          anyC = true;
          if (!everComplete.has(id)) { everComplete.add(id); h.bodiesComplete++; }
          const m = (runC.get(id) ?? 0) + 1;
          nextC.set(id, m);
          if (m > h.longestComplete) h.longestComplete = m;
        }
      }
      if (anyC) { h.completeSteps++; if (h.firstComplete < 0) h.firstComplete = w.step; }
      if (h.firstComplete >= 0) h.shareAfter = Math.round((100 * h.completeSteps) / (w.step - h.firstComplete + 1)) / 100;
      const al = w.alarms();
      h.alarms = { bonds: Math.max(h.alarms.bonds, al.bonds), overlap: Math.max(h.alarms.overlap, al.overlap), speed: Math.max(h.alarms.speed, al.speed) };
      if (anyN) h.nine++;
      runC = nextC;
      runN = nextN;
    },
  };
}

const summary: Record<string, unknown> = {};

const LONE_ARMS: Record<string, Partial<SoftRoamConfig>> = {
  rule: {},
  hold: { releaseMin: 27 },
  heal: { releaseMin: 27, heal: true },
  'heal-life': { releaseMin: 27, heal: true, life: 40000 },
  // One knob each over heal-life, then both (firm).
  'heal-life-slow': { releaseMin: 27, heal: true, life: 40000, thrustMax: 120 },
  'heal-life-stiff': { releaseMin: 27, heal: true, life: 40000, kBrace: 160 },
  still: { releaseMin: 27, heal: true, life: 40000, thrustMax: 24 },
  firm: { releaseMin: 27, ...SIER_FIRM },
};

async function lone(k: number, seed: number, arm: string, over: Partial<SoftRoamConfig>, steps: number, stillAt: number[]): Promise<void> {
  const places = sierPlaces(k);
  // releaseMin follows k, so a body releases only once it could be complete.
  const o: Partial<SoftRoamConfig> = { ...over, ...(over.releaseMin !== undefined ? { releaseMin: places } : {}) };
  const w = foundSierLone(k, seed, o);
  const mem = new SoftPaintMemory();
  const hold = holder(k);
  const name = `a-k${k}-${arm}-s${seed}`;
  console.log(`\n== stage A k=${k} seed ${seed} ${arm} ${JSON.stringify(o)}`);
  const rows: Row[] = [];
  // The largest body as it stands 1000 and 3000 steps after the first completion, so arms that complete at different times compare alike.
  const lag: Record<string, Row> = {};
  let shotComplete = false;
  for (let s = 1; s <= steps; s++) {
    w.stepOnce();
    const bodies = sierBodies(w, k);
    hold.see(w, bodies);
    const r = w.census().residual;
    if (r !== 0) throw new Error(`${name}: residual ${r} at step ${w.step}`);
    const complete = !shotComplete && bodies[0]?.filled === places;
    const after = hold.h.firstComplete >= 0 ? w.step - hold.h.firstComplete : -1;
    if (after === 1000 || after === 3000) lag[`+${after}`] = row(w, k, bodies[0]);
    if (s % Math.max(100, steps / 20) === 0 || stillAt.includes(s) || complete) {
      const rw = row(w, k, bodies[0]);
      rows.push(rw);
      console.log(fmtRow(rw, places) + (complete ? '  <- first complete' : ''));
    }
    if (stillAt.includes(s) || complete) {
      if (complete) shotComplete = true;
      await still(`${out}/${name}-${String(s).padStart(5, '0')}.png`, w, k, mem, k === 4 ? 8 : 12, bodies[0]);
    } else mem.observe(w);
  }
  console.log(`   first complete at ${hold.h.firstComplete}; steps with a complete body ${hold.h.completeSteps} (${hold.h.shareAfter} of those since); longest one body held it ${hold.h.longestComplete}; bodies that ever completed ${hold.h.bodiesComplete}; longest run of a body of 9+ ${hold.h.longestNine}; most alarms ${JSON.stringify(hold.h.alarms)}`);
  for (const [at, rw] of Object.entries(lag)) console.log(`   ${at} after: places ${rw.filled}/${places} shape ${rw.shapeErr}% (largest ${rw.largest})`);
  summary[name] = { k, seed, arm, over: o, holding: hold.h, lag, rows };
}

const binOf = (n: number) => (n >= 27 ? '27+' : n >= 9 ? '9-26' : n >= 3 ? '3-8' : n === 2 ? '2' : '1');

async function garden(seed: number, arm: string, k: number, over: Partial<SoftRoamConfig>, steps: number, stillAt: number[]): Promise<void> {
  const w = foundSoftRoam(sierGardenOptions(k, seed, over));
  const mem = new SoftPaintMemory();
  const hold = holder(k);
  const kk = k > 0 ? k : 3;
  const name = `b-${arm}-s${seed}`;
  console.log(`\n== stage B garden seed ${seed} ${arm} sier ${w.cfg.sier ?? '-'} ${JSON.stringify(over)}`);
  const rows: (Row & { hist: Record<string, number> })[] = [];
  let shotComplete = false;
  const t0 = performance.now();
  for (let s = 1; s <= steps; s++) {
    w.stepOnce();
    const bodies = sierBodies(w, kk);
    hold.see(w, bodies);
    if (s % 1000 === 0) {
      const c = w.census();
      if (c.residual !== 0) throw new Error(`${name}: residual ${c.residual} at step ${s}`);
      const hist: Record<string, number> = { '1': 0, '2': 0, '3-8': 0, '9-26': 0, '27+': 0 };
      for (const b of bodies) hist[binOf(b.cells)]++;
      const rw = { ...row(w, kk, bodies[0]), hist };
      rows.push(rw);
      console.log(fmtRow(rw, k > 0 ? sierPlaces(k) : 0) + ` | sizes ${Object.entries(hist).map(([b, n]) => `${b}:${n}`).join(' ')} | ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    }
    const complete = k > 0 && !shotComplete && bodies[0]?.filled === sierPlaces(k);
    if (complete) { shotComplete = true; console.log(`  ${s} first complete body`); }
    if (stillAt.includes(s) || complete) await still(`${out}/${name}-${String(s).padStart(5, '0')}.png`, w, kk, mem, 4, bodies[0]);
    else mem.observe(w);
  }
  console.log(`   steps with a complete ${k > 0 ? sierPlaces(k) : '-'}: ${hold.h.completeSteps} (first ${hold.h.firstComplete}, longest one body ${hold.h.longestComplete}, bodies ${hold.h.bodiesComplete}); steps with a body of 9+: ${hold.h.nine}, longest one body ${hold.h.longestNine}; most alarms ${JSON.stringify(hold.h.alarms)}`);
  summary[name] = { seed, arm, sier: w.cfg.sier ?? 0, over, holding: hold.h, rows };
}

if (stage === 'a' || stage === 'all') {
  for (const seed of seeds) {
    for (const [arm, over] of Object.entries(LONE_ARMS)) await lone(3, seed, arm, over, 12000, [500, 1000, 2000, 4000, 6000, 9000, 12000]);
    await lone(2, seed, 'firm', LONE_ARMS.firm, 3000, [1000, 3000]);
    await lone(4, seed, 'heal-life', LONE_ARMS['heal-life'], 8000, [2000, 4000, 6000, 8000]);
    await lone(4, seed, 'firm', LONE_ARMS.firm, 10000, [2000, 4000, 6000, 8000, 10000]);
  }
}
if (stage === 'b' || stage === 'all') {
  for (const seed of seeds) {
    await garden(seed, 'sier3', 3, {}, bSteps, [2000, 5000, 10000, 20000]);
    await garden(seed, 'sier3-firm', 3, LONE_ARMS.firm, bSteps, [2000, 5000, 10000, 20000]);
    await garden(seed, 'sier3-firm-food', 3, { ...LONE_ARMS.firm, matter: SIER_GARDEN_MATTER }, bSteps, [2000, 5000, 10000, 20000]);
    await garden(seed, 'none', 0, {}, bSteps, [2000, 10000, 20000]);
  }
}
writeFileSync(`${out}/summary${stage === 'all' ? '' : `-${stage}`}.json`, JSON.stringify(summary, null, 1));
