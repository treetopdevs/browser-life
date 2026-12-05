// Fern probe (docs/rules.md "Fern probe"; exploratory, CPU reference only): can the jar's rules grow a branched,
// diffusion-limited colony once recycling is shaded under mass (abioShadeK) and polymer pins cells (polyPinK)?
// Runs one compact founder in the middle of one tile with RefSim and writes, every --every steps, PNG stills of
// biomass B, nutrient A and polymer P plus a row of table.tsv: bound mass, occupied cells, radius of gyration,
// bound mass within r = 4, 8, 16, 32, 64 of the centroid, the log-log slope of that inside the colony, and the
// photosynthesis + growth flux over the window (alive = that is > 0). Stops early when the colony is dead.
//
//   deno run -A --no-lock tools/fern.ts --out runs/fern/pilot [--size 128] [--R 9] [--nutrient 32] [--shade 16]
//     [--pin 64] [--kabio 400] [--diffa 200] [--steps 3000] [--every 500] [--founder generalist|m3:<i>] [--mu 60] [--sigma 20]
//     [--radius 12] [--biomass 64] [--seed 1] [--stir <N>] [--zoom 3] [--scales 2|3] [--weights 64,64,64] [--shift dx,dy] [--gpu]
//     [--pingene <slots>] [--mutrate <n>] [--reach <r>]   (heritable pin strength, WorldConfig.polyPinGene; adds a pin-K still)
//
// --shade/--pin absent = the key absent (RULE_VERSION 1). --stir N spreads the tile's nutrient evenly every N steps
// (the page's "stir the food" control). runs/ is gitignored.
// Scales probe (docs/rules.md "Scales probe"): --scales sets WorldConfig.scales and --weights its default octave weights
// (bytes, the first >= 1; absent = 64 each). --shift rolls the start world by (dx, dy) cells, to tell a lattice artifact
// from the pattern. The table then also has: biomass components (4-connected cells with B + P >= 64) with the largest and
// median size, grid2 / grid4 (the largest share of bound mass in one (x mod k, y mod k) class times k^2; 1 = no lattice
// texture), and, under --scales, the mass-weighted mean expressed weight of each octave over living cells.
import { parseArgs } from "jsr:@std/cli@1/parse-args";
import { CH, FLUX_NAMES, G, scaleWeightsOf, type WorldState } from "@bl/schema";
import { RefSim, pinKOf, scaleWeight } from "@bl/sim-ref";
import { GpuSim, requestDevice } from "@bl/sim-gpu";
import { RADII, census, fernWorld, massSlope, paint, stirFood, type FernSettings, type FernView } from "../apps/lab/src/fern/model.ts";
import { encodePng } from "./lib/png.ts";

const a = parseArgs(Deno.args, {
  string: ["out", "size", "R", "nutrient", "shade", "pin", "kabio", "diffa", "steps", "every", "founder", "mu", "sigma", "radius", "biomass", "seed", "stir", "zoom", "scales", "weights", "shift", "pingene", "mutrate", "reach"],
  boolean: ["gpu"],
  default: { size: "128", R: "9", nutrient: "32", steps: "3000", every: "500", founder: "generalist", mu: "60", sigma: "20", radius: "12", biomass: "64", seed: "1", zoom: "3" },
});
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const OUT = (a.out ?? (() => { throw new Error("--out DIR required"); })()).replace(/^(?!\/)/, `${ROOT}/`);
const num = (v: string | undefined) => (v === undefined || v === "none" ? undefined : Number(v));
const s: FernSettings = {
  size: Number(a.size), kernelRadius: Number(a.R), nutrient: Number(a.nutrient), shadeK: num(a.shade), pinK: num(a.pin), pinGene: num(a.pingene), mutRate: num(a.mutrate), shapeReach: num(a.reach), kAbio: num(a.kabio), diffA: num(a.diffa),
  seed: Number(a.seed), founder: a.founder === "generalist" ? "generalist" : Number(a.founder.replace(/^m3:/, "")),
  mu: Number(a.mu), sigma: Number(a.sigma), radius: Number(a.radius), biomass: Number(a.biomass),
  ...(a.scales === undefined ? {} : { scales: Number(a.scales) }),
  ...(a.weights === undefined ? {} : { scaleWeights: a.weights.split(",").map(Number) }),
};
const [shiftX, shiftY] = (a.shift ?? "0,0").split(",").map(Number);
const steps = Number(a.steps), every = Number(a.every), stir = num(a.stir), zoom = Number(a.zoom);
await Deno.mkdir(OUT, { recursive: true });
await Deno.writeTextFile(`${OUT}/settings.json`, JSON.stringify({ ...s, steps, every, stir, shift: [shiftX, shiftY] }, null, 2) + "\n");

/** Rolls every cell and genome channel of a one-tile world by (dx, dy), wrapping. */
function roll(st: WorldState, dx: number, dy: number): WorldState {
  const n = st.cfg.tileW * st.cfg.tileH, w = st.cfg.tileW, h = st.cfg.tileH;
  for (const buf of [st.cells, st.genome]) {
    const src = buf.slice();
    for (let ch = 0; ch < buf.length / n; ch++)
      for (let i = 0; i < n; i++) buf[ch * n + (((Math.floor(i / w) + dy) % h + h) % h) * w + (((i % w) + dx) % w + w) % w] = src[ch * n + i];
  }
  return st;
}

const start = roll(fernWorld(s), shiftX, shiftY);
// --gpu: GpuSim (bit for bit with RefSim, golden cases fern*) in chunks, reading the state back at each stir and still.
const ref = a.gpu ? null : new RefSim(start);
const gpu = a.gpu ? await GpuSim.create(await requestDevice(navigator.gpu, start.cfg), start) : null;
const sim = { state: start };
if (ref) sim.state = ref.state;
/** Advances to the next multiple of the stir period or of `every`, whichever is first, stirring there if due. */
async function advanceTo(target: number): Promise<void> {
  if (ref) {
    for (let k = ref.state.step + 1; k <= target; k++) {
      ref.step();
      if (stir !== undefined && k % stir === 0) stirFood(ref.state);
    }
    return;
  }
  let at = gpu!.step;
  while (at < target) {
    const stop = stir === undefined ? target : Math.min(target, (Math.floor(at / stir) + 1) * stir);
    while (at < stop) { const k = Math.min(64, stop - at); gpu!.run(k); at += k; }
    if (stir !== undefined && at % stir === 0) {
      const st = await gpu!.readState();
      stirFood(st);
      gpu!.upload(st);
    }
  }
  sim.state = await gpu!.readState();
}
const PHOTO = FLUX_NAMES.indexOf("photo"), GROW = FLUX_NAMES.indexOf("grow");
const N = s.size;
const rgb = new Uint8Array(N * N * 3);
const big = new Uint8Array(N * zoom * N * zoom * 3);

async function still(view: FernView, step: number): Promise<void> {
  paint(sim.state, view, rgb);
  for (let y = 0; y < N * zoom; y++)
    for (let x = 0; x < N * zoom; x++) {
      const i = (Math.floor(y / zoom) * N + Math.floor(x / zoom)) * 3, o = (y * N * zoom + x) * 3;
      big[o] = rgb[i]; big[o + 1] = rgb[i + 1]; big[o + 2] = rgb[i + 2];
    }
  await Deno.writeFile(`${OUT}/${view}-${String(step).padStart(6, "0")}.png`, await encodePng(N * zoom, N * zoom, big));
}

/** Components, lattice texture and expressed octave weights (see the header). */
function shapeStats(st: WorldState): string[] {
  const n = N * N, cells = st.cells, g = st.genome;
  const m = (i: number) => cells[CH.B * n + i] + cells[CH.P * n + i];
  const seen = new Uint8Array(n), sizes: number[] = [], stack: number[] = [];
  for (let i0 = 0; i0 < n; i0++) {
    if (seen[i0] || m(i0) < 64) continue;
    let size = 0;
    seen[i0] = 1;
    stack.push(i0);
    while (stack.length) {
      const i = stack.pop()!, x = i % N, y = Math.floor(i / N);
      size++;
      for (const j of [y * N + (x + 1) % N, y * N + (x + N - 1) % N, ((y + 1) % N) * N + x, ((y + N - 1) % N) * N + x])
        if (!seen[j] && m(j) >= 64) { seen[j] = 1; stack.push(j); }
    }
    sizes.push(size);
  }
  sizes.sort((p, q) => q - p);
  const grid = (k: number) => {
    const cls = new Float64Array(k * k);
    let tot = 0;
    for (let i = 0; i < n; i++) { cls[((Math.floor(i / N)) % k) * k + (i % N) % k] += m(i); tot += m(i); }
    return tot ? ((Math.max(...cls) / tot) * k * k).toFixed(2) : "-";
  };
  const out = [String(sizes.length), String(sizes[0] ?? 0), String(sizes[sizes.length >> 1] ?? 0), grid(2), grid(4)];
  if (st.cfg.scales !== undefined) {
    const sw = scaleWeightsOf(st.cfg), acc = [0, 0, 0];
    let mass = 0;
    for (let i = 0; i < n; i++) {
      if ((g[G.LIN_HI * n + i] | g[G.LIN_LO * n + i]) === 0) continue;
      const off = g[G.PARAM1 * n + i] >>> 8;
      for (let j = 0; j < st.cfg.scales; j++) acc[j] += m(i) * scaleWeight(sw[j], off >>> (8 * j), j);
      mass += m(i);
    }
    out.push(acc.slice(0, st.cfg.scales).map((v) => (mass ? v / mass : 0).toFixed(1)).join(","));
  }
  if (st.cfg.shapeReach !== undefined) {
    // Mass-weighted mean and sd of living cells' three ring weights (near, middle, far).
    const acc = [0, 0, 0], sq = [0, 0, 0];
    let mass = 0;
    const s8 = (v: number) => ((v & 0xff) > 127 ? (v & 0xff) - 256 : v & 0xff);
    for (let i = 0; i < n; i++) {
      if ((g[G.LIN_HI * n + i] | g[G.LIN_LO * n + i]) === 0 || m(i) === 0) continue;
      const w = g[G.PARAM1 * n + i] >>> 8;
      const ws = [Math.max(0, 64 + s8(w)), Math.max(0, 64 + s8(w >>> 8)), Math.max(0, s8(w >>> 16))];
      for (let j = 0; j < 3; j++) { acc[j] += m(i) * ws[j]; sq[j] += m(i) * ws[j] * ws[j]; }
      mass += m(i);
    }
    out.push(acc.map((v, j) => { const mu = mass ? v / mass : 0; return `${mu.toFixed(0)}±${Math.sqrt(Math.max(0, (mass ? sq[j] / mass : 0) - mu * mu)).toFixed(0)}`; }).join(","));
  }
  if (st.cfg.polyPinGene !== undefined) {
    // Mass-weighted mean, sd, min and max of living cells' pin constant K.
    let mass = 0, s1 = 0, s2 = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
      if ((g[G.LIN_HI * n + i] | g[G.LIN_LO * n + i]) === 0 || m(i) === 0) continue;
      const K = pinKOf(st.cfg.polyPinK!, g[G.PARAM1 * n + i] >>> 8);
      mass += m(i); s1 += m(i) * K; s2 += m(i) * K * K; lo = Math.min(lo, K); hi = Math.max(hi, K);
    }
    const mean = mass ? s1 / mass : 0;
    out.push(mass ? `${mean.toFixed(1)}±${Math.sqrt(Math.max(0, s2 / mass - mean * mean)).toFixed(1)} [${lo},${hi}]` : "-");
  }
  return out;
}

const header = ["step", "bound", "occupied", "rg", ...RADII.map((r) => `M${r}`), "slope", "photoGrow", "sps", "comps", "compMax", "compMed", "grid2", "grid4", ...(s.scales ? ["weights"] : []), ...(s.shapeReach === undefined ? [] : ["rings"]), ...(s.pinGene === undefined ? [] : ["pinK"])];
const rows = [header.join("\t")];
let lastFlux = 0n, t0 = performance.now();
const record = async () => {
  const st = sim.state.step;
  const c = census(sim.state);
  const flux = sim.state.flux[PHOTO] + sim.state.flux[GROW];
  // Slope inside the colony: radii below twice the radius of gyration (and inside the half tile).
  const slope = massSlope(c, Math.min(2 * c.rg, N / 2));
  const sps = st === 0 ? 0 : every / ((performance.now() - t0) / 1000);
  t0 = performance.now();
  rows.push([st, c.bound, c.occupied, c.rg.toFixed(1), ...c.massIn, Number.isFinite(slope) ? slope.toFixed(2) : "-", String(flux - lastFlux), sps.toFixed(1), ...shapeStats(sim.state)].join("\t"));
  const alive = st === 0 || flux > lastFlux;
  lastFlux = flux;
  for (const v of ["biomass", "nutrient", "polymer", ...(s.pinGene === undefined ? [] : ["pin" as const]), ...(s.shapeReach === undefined ? [] : ["rings" as const])] as const) await still(v, st);
  await Deno.writeTextFile(`${OUT}/table.tsv`, rows.join("\n") + "\n");
  console.log(rows.at(-1));
  return alive;
};

await record();
for (let k = every; k <= steps; k += every) {
  await advanceTo(k);
  if (!(await record())) {
    console.log("dead: no photosynthesis or growth over the last window");
    break;
  }
}
gpu?.destroy();
