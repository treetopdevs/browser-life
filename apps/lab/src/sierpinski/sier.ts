/**
 * The triangle probe (2026-12-03), shared by the dev page, the headless tool (tools/sierpinski.ts) and the tests: a Soft Roam world whose
 * bodies grow the Sierpinski triangle by the kernel's `sier` rule (see the kernel header), and what to read off it. The shape is written by us
 * on purpose: the question is only whether the mechanics and the food let one body build and keep a nested shape.
 *
 * Two stages. `lone`: one plain founder in a small arena with food spread evenly over it, no kinds, no hunters, no sun. `garden`: the ordinary
 * garden start (several founders, ordinary food patches) with every body growing the triangle instead of its plan.
 */

import { softSierLegal, type SoftRoamConfig, type SoftRoamWorld } from '../softroam/kernel.ts';
import { foundSoftRoam, softRoamConfig, type SoftRoamOptions } from '../softroam/view.ts';

export type SierStage = 'lone' | 'garden';

/**
 * The page's settings, the headless tool's `firm` arm (tools/sierpinski.ts, 2026-12-03, seeds 1 and 2 only, a probe): braces hold a body
 * together (`heal`), cells wear out five times more slowly than the page's, half the thrust, braces 2.5 times stiffer, and releases only from a
 * body that could be complete (`releaseMin` is set to 3^k where it is used). What mattered most was `heal`: without it no body of 27 completed
 * on either seed (wear deaths split bodies). At k = 3 `firm` was the only setting that completed on both seeds and kept the shape within 1.2%
 * of the plan 1000 and 3000 steps later (it held all 27 places for 45% and 33% of the steps after); half the thrust alone never completed on
 * seed 2, and stiffer braces alone stayed folded (13%) on seed 1.
 */
export const SIER_FIRM: Partial<SoftRoamConfig> = { heal: true, life: 40000, thrustMax: 120, kBrace: 160 };

/** The garden stage's matter on the page and in the tool's `sier3-firm-food` arm: twice the page's 100,000. */
export const SIER_GARDEN_MATTER = 200_000;

/** What the lone stage puts over the page's usual world (PAGE_WORLD): a small arena, food from patches that cover most of it and spread a little. */
const LONE_WORLD: Partial<SoftRoamConfig> = { matter: 40_000, maxCells: 4096, patchFood: 3000, patchRadius: 14, patchEvery: 20, startPatches: 6 };

/**
 * The lone stage as start options, so the page's worker (which founds worlds with `foundSoftRoam`) makes the very world the tool and the tests
 * make: one founder of the garden's `line` type (no kinds, so it is plain; under `sier` its plan is never read) on a 32-tile arena (48 at k = 4).
 */
export function sierLoneOptions(k: number, seed: number, over: Partial<SoftRoamConfig> = {}): SoftRoamOptions {
  // At k = 4 the triangle is 16 tiles across, so the arena is 48 tiles with the food in proportion.
  const big: Partial<SoftRoamConfig> = k >= 4 ? { matter: 90_000, patchRadius: 22 } : {};
  return { seed, size: k >= 4 ? 48 : 32, start: 'grown-lines', founders: 1, overrides: { ...LONE_WORLD, ...big, sier: k, ...over } };
}

/** The lone stage's config (as `foundSierLone` builds it). */
export const sierLoneConfig = (k: number, seed: number, over: Partial<SoftRoamConfig> = {}): SoftRoamConfig => softRoamConfig({ ...sierLoneOptions(k, seed, over), start: 'grown-lines' });

/** A lone-stage world. */
export const foundSierLone = (k: number, seed: number, over: Partial<SoftRoamConfig> = {}): SoftRoamWorld => foundSoftRoam(sierLoneOptions(k, seed, over));

/** The garden stage's start options: the ordinary garden with the triangle rule (k 0: the garden as it is, for comparison). */
export function sierGardenOptions(k: number, seed: number, over: Partial<SoftRoamConfig> = {}): SoftRoamOptions {
  return { seed, start: 'garden', overrides: k > 0 ? { sier: k, ...over } : { ...over } };
}

export interface SierBody {
  /** Body label (as of the last step), cells, distinct legal places held, cells off a legal place, and the slots. */
  label: number;
  cells: number;
  filled: number;
  off: number;
  slots: number[];
}

/** Every live body, with how much of the triangle it holds, largest first (ties by label). */
export function sierBodies(w: SoftRoamWorld, k: number): SierBody[] {
  const by = new Map<number, SierBody & { seen: Set<number> }>();
  for (let c = 0; c < w.cap; c++) {
    if (!w.alive[c]) continue;
    const l = w.body[c];
    let b = by.get(l);
    if (!b) { b = { label: l, cells: 0, filled: 0, off: 0, slots: [], seen: new Set() }; by.set(l, b); }
    b.cells++;
    b.slots.push(c);
    const x = w.gx[c];
    const y = w.gy[c];
    if (softSierLegal(k, x, y)) b.seen.add(x * 64 + y);
    else b.off++;
  }
  const out: SierBody[] = [];
  for (const b of by.values()) out.push({ label: b.label, cells: b.cells, filled: b.seen.size, off: b.off, slots: b.slots });
  out.sort((a, b) => b.cells - a.cells || b.filled - a.filled || a.label - b.label);
  return out;
}

/** The legal places of depth k: 3^k. */
export const sierPlaces = (k: number): number => 3 ** k;

/**
 * Which sub-triangle a place is in at each scale, coarsest first, as a number 0 to 3^k - 1 in base 3: at scale 2^(j-1) the digit is 0 for the
 * corner copy, 1 for the copy along x and 2 for the copy along y. Two places share their first m digits when they sit in the same copy down to
 * the m-th scale.
 */
export function sierAddress(k: number, x: number, y: number): number {
  let a = 0;
  for (let j = k - 1; j >= 0; j--) a = a * 3 + ((x >> j) & 1 ? 1 : (y >> j) & 1 ? 2 : 0);
  return a;
}

/** A colour for a place by its address: the coarsest copy sets the hue, each finer one shifts it a little and darkens or lightens it. */
export function sierColour(k: number, x: number, y: number): [number, number, number] {
  if (!softSierLegal(k, x, y)) return [128, 128, 128];
  const HUES = [[226, 92, 72], [72, 156, 226], [96, 190, 96]];
  let r = 0, g = 0, b = 0;
  let wsum = 0;
  let weight = 1;
  let shade = 1;
  for (let j = k - 1; j >= 0; j--) {
    const digit = (x >> j) & 1 ? 1 : (y >> j) & 1 ? 2 : 0;
    const h = HUES[digit];
    r += h[0] * weight; g += h[1] * weight; b += h[2] * weight;
    wsum += weight;
    if (j < k - 1) shade *= digit === 0 ? 1 : digit === 1 ? 0.82 : 1.12;
    weight *= 0.35;
  }
  const f = (v: number) => Math.max(0, Math.min(255, Math.round((v / wsum) * shade)));
  return [f(r), f(g), f(b)];
}
