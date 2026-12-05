/**
 * The fern probe's world (docs/rules.md "Fern probe"; exploratory, CPU reference only): one compact founder in the
 * middle of one tile of the jar's Flow-Lenia rules, with the two optional keys `abioShadeK` (shaded recycling) and
 * `polyPinK` (polymer pinning). Shared by the dev page /fern/ (its worker) and the headless tools/fern.ts. Pure: no
 * DOM, no Deno.
 */

import { CH, G, M3_FOUNDERS, buildWorld, defaultConfig, founderGenome, generalistGenome, type WorldConfig, type WorldState } from "@bl/schema";

export interface FernSettings {
  /** Tile side (one tile). */
  size: number;
  kernelRadius: number;
  /** Nutrient A quanta per cell at the start. */
  nutrient: number;
  /** WorldConfig.abioShadeK, or undefined for RULE_VERSION 1 recycling. */
  shadeK?: number;
  /** WorldConfig.polyPinK, or undefined for unpinned flow. */
  pinK?: number;
  /** WorldConfig.polyPinGene (mutation slots of the heritable pin offset), only with `pinK`; undefined = one K for all. */
  pinGene?: number;
  /** WorldConfig.shapeReach (heritable kernel rings, the far ring out to this radius), or undefined for the fixed kernel. */
  shapeReach?: number;
  /** WorldConfig.mutRate override (default 429,497), to make the pin gene vary within a watchable run. */
  mutRate?: number;
  /** WorldConfig.kAbio override (default 400). */
  kAbio?: number;
  /** WorldConfig.diffA override (default 200): slower nutrient diffusion, a deviation from the probe's grid. */
  diffA?: number;
  seed: number;
  /** "generalist" (the spots preset's genome at mu, sigma) or an index into M3_FOUNDERS. */
  founder: "generalist" | number;
  /** Lenia growth centre and width (the spots regime is 60, 20). */
  mu: number;
  sigma: number;
  /** Founder disc radius. */
  radius: number;
  /** Mean founder biomass per cell (energy is twice it, as in generalistWorld). */
  biomass: number;
  /** WorldConfig.scales (2 or 3 octaves, radii R, 2R, 4R; docs/rules.md "Scales probe"), or undefined for one kernel. */
  scales?: number;
  /** WorldConfig.scaleWeights (one byte per octave, the first >= 1), only with `scales`; undefined = 64 each. */
  scaleWeights?: number[];
}

/**
 * The page default (chosen from runs/fern, 2026-12-03): the spots preset's physics and generalist founder at kernel
 * radius 9 on a 128 tile, half the preset's food, shade 16, pin 2, and nutrient diffusion slowed from 200 to 50 (a
 * deviation from the jar, applied to both panes). Later runs (runs/fern/scarce, 2026-12-04, 20,000 steps, seeds 1 and 2) separated
 * the keys: pin alone gives the stirred core, rings and fingers and the unstirred stripe blocks; shade alone looks like
 * no keys. By step 6,000 it hollows into an open, curling band rather than branching, and the keys-off control
 * at the same settings does too; stirring the food keeps it a filled disc.
 */
export const FERN_DEFAULTS: FernSettings = {
  size: 128, kernelRadius: 9, nutrient: 16, shadeK: 16, pinK: 2, diffA: 50, seed: 1, founder: "generalist", mu: 60, sigma: 20, radius: 12, biomass: 64,
};

/** The spots preset's uniform light and regime, one tile, plus the probe keys that are set. */
export function fernConfig(s: FernSettings): WorldConfig {
  return defaultConfig({
    seed: s.seed, tileW: s.size, tileH: s.size, kernelRadius: s.kernelRadius, defaultMu: s.mu, defaultSigma: s.sigma,
    lightMode: "uniform", lightBase: 40, lightAmp: 160,
    ...(s.kAbio === undefined ? {} : { kAbio: s.kAbio }),
    ...(s.diffA === undefined ? {} : { diffA: s.diffA }),
    ...(s.shadeK === undefined ? {} : { abioShadeK: s.shadeK }),
    ...(s.pinK === undefined ? {} : { polyPinK: s.pinK }),
    ...(s.pinK === undefined || s.pinGene === undefined ? {} : { polyPinGene: s.pinGene }),
    ...(s.mutRate === undefined ? {} : { mutRate: s.mutRate }),
    ...(s.shapeReach === undefined ? {} : { shapeReach: s.shapeReach }),
    ...(s.scales === undefined ? {} : { scales: s.scales }),
    ...(s.scales === undefined || s.scaleWeights === undefined ? {} : { scaleWeights: s.scaleWeights.slice(0, s.scales) }),
  });
}

export function fernWorld(s: FernSettings): WorldState {
  const cfg = fernConfig(s);
  const genome = s.founder === "generalist" ? generalistGenome(s.mu, s.sigma) : founderGenome(M3_FOUNDERS[s.founder]);
  const c = s.size >> 1;
  return buildWorld(cfg, { nutrient: s.nutrient, founders: [{ x: c, y: c, radius: s.radius, genome, biomass: s.biomass, energy: 2 * s.biomass }] });
}

/**
 * "Stir the food": the harness (not the rules) spreads the tile's total nutrient A evenly over its cells, the
 * remainder one quantum each to the first cells in index order. Matter is exactly conserved and A carries no energy
 * difference between cells, so the ledger is untouched. One tile only (the probe's worlds have one).
 */
export function stirFood(state: WorldState): void {
  const n = state.cfg.tileW * state.cfg.tileH;
  const a = state.cells.subarray(CH.A * n, (CH.A + 1) * n);
  let total = 0;
  for (let i = 0; i < n; i++) total += a[i];
  const each = Math.floor(total / n);
  const rem = total - each * n;
  for (let i = 0; i < n; i++) a[i] = each + (i < rem ? 1 : 0);
}

export interface Census {
  /** Total bound mass B + P. */
  bound: number;
  /** Cells holding any B + P. */
  occupied: number;
  /** Centroid of B + P (no wrap; the colony starts in the middle). */
  cx: number;
  cy: number;
  /** Bound mass within each radius of the centroid, for `radii`. */
  massIn: number[];
  /** Radius of gyration of B + P. */
  rg: number;
}

export const RADII = [4, 8, 16, 32, 64] as const;

export function census(state: WorldState, radii: readonly number[] = RADII): Census {
  const W = state.cfg.tileW, H = state.cfg.tileH, n = W * H;
  const cells = state.cells;
  let bound = 0, occupied = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) {
    const m = cells[CH.B * n + i] + cells[CH.P * n + i];
    if (m === 0) continue;
    bound += m;
    occupied++;
    sx += m * (i % W);
    sy += m * Math.floor(i / W);
  }
  const cx = bound ? sx / bound : W / 2, cy = bound ? sy / bound : H / 2;
  const massIn = radii.map(() => 0);
  let r2sum = 0;
  for (let i = 0; i < n; i++) {
    const m = cells[CH.B * n + i] + cells[CH.P * n + i];
    if (m === 0) continue;
    const d2 = (i % W - cx) ** 2 + (Math.floor(i / W) - cy) ** 2;
    r2sum += m * d2;
    radii.forEach((r, k) => {
      if (d2 <= r * r) massIn[k] += m;
    });
  }
  return { bound, occupied, cx, cy, massIn, rg: bound ? Math.sqrt(r2sum / bound) : 0 };
}

/**
 * Least-squares slope of log M(r) on log r over the radii with r < rMax (inside the colony; a saturated radius
 * fakes a low dimension). NaN with fewer than two usable radii. A filled disc gives about 2, a branched cluster less.
 */
export function massSlope(c: Census, rMax: number, radii: readonly number[] = RADII): number {
  const pts = radii.map((r, k) => [Math.log(r), Math.log(c.massIn[k])]).filter(([lr, lm], k) => radii[k] < rMax && Number.isFinite(lm) && Number.isFinite(lr));
  if (pts.length < 2) return NaN;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let num = 0, den = 0;
  for (const [x, y] of pts) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  return num / den;
}

export type FernView = "biomass" | "nutrient" | "polymer" | "pin" | "rings";

/** RGB (3 bytes per cell, row-major) of one channel, scaled by `scale` (the quantity shown at full brightness). */
export function paint(state: WorldState, view: FernView, out: Uint8Array | Uint8ClampedArray, stride = 3, scale?: number): void {
  const n = state.cfg.tileW * state.cfg.tileH;
  const cells = state.cells;
  if (view === "rings") {
    // Each cell's kernel ring weights (WorldConfig.shapeReach) as colour: red = near ring, green = middle ring,
    // blue = far ring (0 in the founder), each from 0 to 127; brightness is biomass. The founder is olive.
    for (let i = 0; i < n; i++) {
      const b = Math.min(1, Math.sqrt(cells[CH.B * n + i] / (scale ?? 1024)));
      const w = state.genome[G.PARAM1 * n + i] >>> 8;
      const s8 = (v: number) => ((v & 0xff) > 127 ? (v & 0xff) - 256 : v & 0xff);
      const o = i * stride;
      out[o] = 16 + b * 239 * Math.min(1, Math.max(0, 64 + s8(w)) / 127);
      out[o + 1] = 20 + b * 235 * Math.min(1, Math.max(0, 64 + s8(w >>> 8)) / 127);
      out[o + 2] = 28 + b * 227 * Math.min(1, Math.max(0, s8(w >>> 16)) / 127);
    }
    return;
  }
  if (view === "pin") {
    // Each cell's own pin constant K (WorldConfig.polyPinGene) as colour, blue = small K (strongly pinned) through
    // green (the base K) to orange = large K (weakly pinned), on a log scale from a quarter of the base K to four times
    // it; brightness is biomass.
    const base = state.cfg.polyPinK ?? 0, gene = state.cfg.polyPinGene !== undefined;
    for (let i = 0; i < n; i++) {
      const b = Math.min(1, Math.sqrt(cells[CH.B * n + i] / (scale ?? 1024)));
      const byte = gene ? (state.genome[G.PARAM1 * n + i] >>> 8) & 0xff : 0;
      const K = Math.max(1, base + (byte > 127 ? byte - 256 : byte));
      const t = Math.min(1, Math.max(0, 0.5 + Math.log2(K / Math.max(1, base)) / 4));
      const o = i * stride;
      out[o] = 16 + b * 239 * Math.min(1, 2 * t);
      out[o + 1] = 20 + b * (90 + 140 * (1 - Math.abs(2 * t - 1)));
      out[o + 2] = 28 + b * 227 * Math.min(1, 2 - 2 * t);
    }
    return;
  }
  const ch = view === "nutrient" ? CH.A : view === "polymer" ? CH.P : CH.B;
  const full = scale ?? (view === "nutrient" ? 64 : view === "polymer" ? 512 : 1024);
  for (let i = 0; i < n; i++) {
    const v = Math.min(1, Math.sqrt(cells[ch * n + i] / full));
    const o = i * stride;
    if (view === "biomass") {
      out[o] = 20 + 200 * v; out[o + 1] = 24 + 220 * v; out[o + 2] = 30 + 60 * v;
    } else if (view === "nutrient") {
      out[o] = 16 + 40 * v; out[o + 1] = 20 + 120 * v; out[o + 2] = 30 + 220 * v;
    } else {
      out[o] = 24 + 220 * v; out[o + 1] = 20 + 120 * v; out[o + 2] = 30 + 40 * v;
    }
  }
}
