import { describe, expect, it } from "vitest";
import {
  CH,
  FLUX_NAMES,
  G,
  GENOME_CHANNELS,
  NN_BYTES,
  M3_FOUNDERS,
  buildWorld,
  cloneState,
  defaultConfig,
  founderGenome,
  ledgerResidual,
  stateHash,
  totalsOf,
  validateConfig,
  type WorldConfig,
  type WorldState,
} from "@bl/schema";
import { refuseCpuOnly } from "@bl/sim-gpu";
import { RefSim, mutateInPlace, pinDisp, pinKOf, shadeLight } from "@bl/sim-ref";

// Fern probe (WorldConfig.abioShadeK, polyPinK; docs/rules.md "Fern probe"). CPU reference tests; GPU parity is in the golden cases.

const W = 24;
const N = W * W;
const physics = { tileW: W, tileH: W, kernelRadius: 3, seed: 41, mutRate: 60_000_000, lightMode: "uniform" } as const;
const ABIO = FLUX_NAMES.indexOf("abio");

/** Four M3 founders in contact on a 24 x 24 tile, with waste in the water so recycling has work to do. */
function world(cfg: WorldConfig): WorldState {
  const s = buildWorld(cfg, {
    nutrient: 32,
    founders: [0, 1, 2, 5].map((f, k) => ({ x: 6 + 12 * (k & 1), y: 6 + 12 * (k >> 1), radius: 5, genome: founderGenome(M3_FOUNDERS[f]), biomass: 64, energy: 128 })),
  });
  for (let i = 0; i < N; i++) s.cells[CH.C * N + i] += 64;
  return s;
}

/** The private affinity and flow passes and the displacement buffer, for the flow-level checks only. */
type Inside = { affinity(): void; flow(): void; disp: Uint32Array };

describe("fern probe config", () => {
  it("is absent from defaultConfig and range-checked when set", () => {
    const d = defaultConfig();
    expect("abioShadeK" in d || "polyPinK" in d).toBe(false);
    expect(validateConfig(defaultConfig({ abioShadeK: 1, polyPinK: 65535 }))).toEqual([]);
    for (const bad of [0, 65536, 1.5, -3]) {
      expect(validateConfig(defaultConfig({ abioShadeK: bad })).length).toBeGreaterThan(0);
      expect(validateConfig(defaultConfig({ polyPinK: bad })).length).toBeGreaterThan(0);
    }
    expect(validateConfig(defaultConfig({ tileW: 32, tileH: 32, tileD: 4, lightK: 64, kernelRadius: 3, lightMode: "uniform", abioShadeK: 16 })).join()).toMatch(/abioShadeK is not defined for a slab/);
  });

  it("is accepted by the GPU simulator, which now implements both keys (golden cases fern, fern-extremes-*)", () => {
    expect(() => refuseCpuOnly(defaultConfig())).not.toThrow();
    expect(() => refuseCpuOnly(defaultConfig({ abioShadeK: 16, polyPinK: 64 }))).not.toThrow();
  });
});

describe("fern probe arithmetic", () => {
  it("shadeLight is L in open water and falls under mass", () => {
    for (const L of [0, 1, 40, 200, 255]) expect(shadeLight(L, 16, 0)).toBe(L);
    expect(shadeLight(200, 16, 16)).toBe(100);
    expect(shadeLight(255, 64, 16383)).toBe(Math.floor((255 * 64) / (64 + 16383)));
    expect(shadeLight(255, 65535, 16383)).toBe(Math.floor((255 * 65535) / (65535 + 16383)));
  });

  it("pinDisp truncates toward zero, symmetrically, and never grows", () => {
    for (const d of [-64, -33, -7, -1, 0, 1, 7, 33, 64])
      for (const K of [1, 64, 256, 65535])
        for (const p of [0, 1, 100, 16383]) {
          const v = pinDisp(d, K, p);
          expect(pinDisp(-d, K, p)).toBe(-v || 0);
          expect(Math.abs(v)).toBeLessThanOrEqual(Math.abs(d));
          expect(v).toBe(Math.trunc((d * K) / (K + p)) || 0);
        }
    expect(pinDisp(-7, 64, 64)).toBe(-3);
    expect(pinDisp(5, 64, 0)).toBe(5);
  });
});

describe("fern probe dynamics", () => {
  it("absent keys step exactly as RULE_VERSION 1, and set keys change the run", () => {
    const plain = new RefSim(cloneState(world(defaultConfig(physics))));
    const undef = new RefSim(cloneState(world(defaultConfig({ ...physics, abioShadeK: undefined, polyPinK: undefined }))));
    const on = new RefSim(cloneState(world(defaultConfig({ ...physics, abioShadeK: 16, polyPinK: 64 }))));
    plain.run(60);
    undef.run(60);
    on.run(60);
    expect(stateHash(undef.state)).toBe(stateHash(plain.state));
    expect(Array.from(on.state.cells)).not.toEqual(Array.from(plain.state.cells));
  });

  it("conserves matter and closes the energy ledger every step with both keys on", () => {
    const cfg = defaultConfig({ ...physics, abioShadeK: 16, polyPinK: 64 });
    const sim = new RefSim(cloneState(world(cfg)));
    const t0 = totalsOf(cfg, sim.state.cells);
    for (let k = 0; k < 400; k++) {
      sim.step();
      expect(totalsOf(cfg, sim.state.cells).matter).toBe(t0.matter);
      expect(ledgerResidual(t0, sim.state)).toBe(0n);
    }
    expect(BigInt(totalsOf(cfg, sim.state.cells).B) > 0n).toBe(true);
  }, 120_000);

  it("shade only moves less waste back to nutrient, and only under bound mass", () => {
    const base = world(defaultConfig(physics));
    new RefSim(base).run(20);
    const a = new RefSim({ ...cloneState(base), cfg: defaultConfig({ ...physics, abioShadeK: 16 }) });
    const b = new RefSim({ ...cloneState(base), cfg: defaultConfig(physics) });
    a.step();
    b.step();
    const ca = a.state.cells, cb = b.state.cells;
    let dA = 0, dC = 0, shaded = 0;
    for (let i = 0; i < N; i++) {
      for (const ch of [CH.B, CH.P, CH.E, CH.S, CH.MOT]) expect(ca[ch * N + i]).toBe(cb[ch * N + i]);
      expect(ca[CH.A * N + i]).toBeLessThanOrEqual(cb[CH.A * N + i]);
      expect(ca[CH.C * N + i]).toBeGreaterThanOrEqual(cb[CH.C * N + i]);
      dA += cb[CH.A * N + i] - ca[CH.A * N + i];
      dC += ca[CH.C * N + i] - cb[CH.C * N + i];
      if (ca[CH.A * N + i] !== cb[CH.A * N + i]) {
        shaded++;
        // Shading needs bound mass in the cell (open water recycles exactly as before).
        expect(cb[CH.B * N + i] + cb[CH.P * N + i]).toBeGreaterThan(0);
      }
    }
    expect(dA).toBe(dC);
    expect(shaded).toBeGreaterThan(20);
    expect(a.state.flux[ABIO] < b.state.flux[ABIO]).toBe(true);
  });

  it("pinning shrinks displacement under polymer, and leaves polymer-free cells alone", () => {
    const cfgOf = (pin?: number) => defaultConfig({ ...physics, motility: false, mutRate: 0, ...(pin === undefined ? {} : { polyPinK: pin }) });
    const base = buildWorld(cfgOf(), { nutrient: 0, founders: [] });
    // A dense blob (strong -grad M) whose right half carries polymer.
    for (let y = 8; y < 16; y++)
      for (let x = 8; x < 16; x++) {
        base.cells[CH.B * N + y * W + x] = 3000;
        if (x >= 12) base.cells[CH.P * N + y * W + x] = 3000;
      }
    const disp = (pin?: number) => {
      const sim = new RefSim({ ...cloneState(base), cfg: cfgOf(pin) }) as unknown as Inside;
      sim.affinity();
      sim.flow();
      return Array.from(sim.disp, (d) => [(d & 0xff) - 64, ((d >>> 8) & 0xff) - 64]);
    };
    const free = disp(), pinned = disp(64);
    let moved = 0, smaller = 0;
    for (let i = 0; i < N; i++) {
      const P = base.cells[CH.P * N + i];
      if (P === 0) expect(pinned[i]).toEqual(free[i]);
      else {
        if (free[i][0] !== 0 || free[i][1] !== 0) moved++;
        if (Math.abs(pinned[i][0]) + Math.abs(pinned[i][1]) < Math.abs(free[i][0]) + Math.abs(free[i][1])) smaller++;
        expect(pinned[i]).toEqual([pinDisp(free[i][0], 64, P), pinDisp(free[i][1], 64, P)]);
      }
    }
    expect(moved).toBeGreaterThan(5);
    expect(smaller).toBe(moved);
  });

  it("keeps flow mirror-symmetric under pinning", () => {
    const cfg = defaultConfig({ ...physics, motility: false, mutRate: 0, polyPinK: 64 });
    const s = buildWorld(cfg, { nutrient: 0, founders: [] });
    let r = 12345;
    const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) >>> 8) % 4000;
    for (let i = 0; i < N; i++) {
      s.cells[CH.B * N + i] = rnd();
      s.cells[CH.P * N + i] = rnd() >> 2;
    }
    const m = cloneState(s);
    for (const ch of [CH.B, CH.P])
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) m.cells[ch * N + y * W + (W - 1 - x)] = s.cells[ch * N + y * W + x];
    const flowOf = (st: WorldState) => {
      const sim = new RefSim(st) as unknown as Inside;
      sim.affinity();
      sim.flow();
      return sim.disp;
    };
    const d0 = flowOf(s), d1 = flowOf(m);
    let odd = 0;
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        const a = d0[y * W + x], b = d1[y * W + (W - 1 - x)];
        expect((b & 0xff) - 64).toBe(-((a & 0xff) - 64) || 0);
        expect(b >>> 8).toBe(a >>> 8);
        if (((a & 0xff) - 64) % 2 !== 0) odd++;
      }
    expect(odd).toBeGreaterThan(10);
  });
});

describe("heritable pin strength (WorldConfig.polyPinGene)", () => {
  it("needs polyPinK and excludes scales", () => {
    expect(validateConfig(defaultConfig({ polyPinGene: 8 })).join()).toMatch(/only with polyPinK/);
    expect(validateConfig(defaultConfig({ polyPinK: 8, polyPinGene: 8, scales: 2 })).join()).toMatch(/exclusive/);
    expect(validateConfig(defaultConfig({ polyPinK: 8, polyPinGene: 8 }))).toEqual([]);
  });
  it("expresses base K plus the signed offset byte, never below 1", () => {
    expect(pinKOf(8, 0)).toBe(8);
    expect(pinKOf(8, 0xfd)).toBe(5);
    expect(pinKOf(8, 0x81)).toBe(1);
    expect(pinKOf(8, 0x7f)).toBe(135);
  });
  it("mutates only byte 1 of PARAM1 in its slots and keeps K >= 1", () => {
    const c = defaultConfig({ polyPinK: 3, polyPinGene: 4 });
    const g = new Uint32Array(GENOME_CHANNELS);
    g[G.PARAM1] = 0x00000040;
    for (let k = 0; k < 200; k++) mutateInPlace(g, 1, 0, c, NN_BYTES + 3 + (k % 4), 0); // delta = -mutStep each time
    expect(g[G.PARAM1] & 0xff).toBe(0x40);
    expect(g[G.PARAM1] >>> 16).toBe(0);
    expect(pinKOf(3, g[G.PARAM1] >>> 8)).toBe(1);
  });
});
