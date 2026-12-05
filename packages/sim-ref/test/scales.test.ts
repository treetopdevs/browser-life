import { describe, expect, it } from "vitest";
import {
  CH,
  G,
  M3_FOUNDERS,
  NN_BYTES,
  SCALE_BASE,
  buildKernel,
  buildWorld,
  cloneState,
  defaultConfig,
  founderGenome,
  ledgerResidual,
  scaleWeightsOf,
  stateHash,
  totalsOf,
  validateConfig,
  type WorldConfig,
  type WorldState,
} from "@bl/schema";
import { refuseCpuOnly } from "@bl/sim-gpu";
import { RefSim, growth, mutateInPlace, scaleWeight } from "@bl/sim-ref";

// Scales probe (WorldConfig.scales, scaleWeights; docs/rules.md "Scales probe"). CPU only.

const W = 32;
const N = W * W;
const physics = { tileW: W, tileH: W, kernelRadius: 3, seed: 43, mutRate: 60_000_000, lightMode: "uniform" } as const;

/** Four M3 founders in contact on a 32 x 32 tile. */
function world(cfg: WorldConfig): WorldState {
  return buildWorld(cfg, {
    nutrient: 32,
    founders: [0, 1, 2, 5].map((f, k) => ({ x: 8 + 16 * (k & 1), y: 8 + 16 * (k >> 1), radius: 6, genome: founderGenome(M3_FOUNDERS[f]), biomass: 64, energy: 128 })),
  });
}

type Inside = { affinity(): void; U: Int32Array };
function affinityOf(st: WorldState): Int32Array {
  const sim = new RefSim(st) as unknown as Inside;
  sim.affinity();
  return Int32Array.from(sim.U);
}

/** Independent statement of the rule: dilated taps by plain modular indexing, floats only where exact. */
function naiveU(st: WorldState): Int32Array {
  const c = st.cfg, k = buildKernel(c.kernelRadius), sw = scaleWeightsOf(c);
  const out = new Int32Array(N);
  const mass = (i: number) => Math.min(16383, st.cells[CH.B * N + i] + st.cells[CH.P * N + i]);
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const living = (st.genome[G.LIN_HI * N + i] | st.genome[G.LIN_LO * N + i]) !== 0;
      const p0 = living ? st.genome[G.PARAM0 * N + i] : c.defaultMu | (c.defaultSigma << 16);
      const off = living ? st.genome[G.PARAM1 * N + i] >>> 8 : 0;
      let num = 0, den = 0;
      for (let j = 0; j < c.scales!; j++) {
        const o = (off >>> (8 * j)) & 0xff;
        const a = Math.min(255, Math.max(j === 0 ? 1 : 0, sw[j] + (o > 127 ? o - 256 : o)));
        let conv = 0;
        for (let t = 0; t < k.count; t++) {
          const xx = (((x + k.taps[4 * t] * 2 ** j) % W) + W) % W, yy = (((y + k.taps[4 * t + 1] * 2 ** j) % W) + W) % W;
          conv += k.taps[4 * t + 2] * mass(yy * W + xx);
        }
        const u = Math.min(4095, Math.floor((Math.floor(conv / k.sum) * 1024) / c.massUnit));
        num += a * growth(u, Math.min(4095, p0 & 0xffff), Math.min(1023, Math.max(1, p0 >>> 16)));
        den += a;
      }
      out[i] = Math.trunc(num / den) || 0;
    }
  return out;
}

describe("scales config", () => {
  it("is absent from defaultConfig, validated when set, and refused by the GPU simulator", () => {
    const d = defaultConfig();
    expect("scales" in d || "scaleWeights" in d).toBe(false);
    const ok = (o: Partial<WorldConfig>) => validateConfig(defaultConfig({ ...physics, ...o }));
    expect(ok({ scales: 2 })).toEqual([]);
    expect(ok({ scales: 3, scaleWeights: [1, 0, 255] })).toEqual([]);
    expect(ok({ scales: 1 }).join()).toMatch(/scales must be 2 or 3/);
    expect(ok({ scales: 4 }).join()).toMatch(/scales must be 2 or 3/);
    expect(ok({ scaleWeights: [64, 64] }).join()).toMatch(/only with scales/);
    expect(ok({ scales: 3, scaleWeights: [64, 64] }).join()).toMatch(/scaleWeights must be/);
    expect(ok({ scales: 2, scaleWeights: [64, 256] }).join()).toMatch(/scaleWeights must be/);
    expect(ok({ scales: 2, scaleWeights: [64, 1.5] }).join()).toMatch(/scaleWeights must be/);
    expect(ok({ scales: 2, scaleWeights: [0, 64] }).join()).toMatch(/at least 1/);
    // (3 << 2) * 2 + 1 = 25 fits 32; (4 << 2) * 2 + 1 = 33 does not.
    expect(ok({ scales: 3, kernelRadius: 4 }).join()).toMatch(/kernelRadius << 2/);
    expect(ok({ scales: 2, kernelRadius: 7 })).toEqual([]);
    expect(ok({ scales: 2, shapeReach: 8, kernelRadius: 4 }).join()).toMatch(/scales and shapeReach are exclusive/);
    expect(ok({ scales: 2, genes: "decomp", kGene: 0, geneFlip: 0 }).join()).toMatch(/scales and genes are exclusive/);
    expect(validateConfig(defaultConfig({ tileW: 32, tileH: 32, tileD: 4, lightK: 64, kernelRadius: 3, lightMode: "uniform", scales: 2 })).join()).toMatch(/scales is not defined for a slab/);
    expect(() => refuseCpuOnly(defaultConfig({ ...physics, scales: 2 }))).toThrow(/scales/);
    expect(() => refuseCpuOnly(defaultConfig({ ...physics, scales: 2, scaleWeights: [1, 1] }))).toThrow(/scaleWeights/);
  });
});

describe("scales arithmetic", () => {
  it("scaleWeight adds the signed offset, clamps to a byte, and keeps octave 0 at least 1", () => {
    expect(scaleWeight(64, 0, 0)).toBe(64);
    expect(scaleWeight(64, 0xff, 1)).toBe(63);
    expect(scaleWeight(1, 0x80, 0)).toBe(1);
    expect(scaleWeight(1, 0x80, 2)).toBe(0);
    expect(scaleWeight(200, 127, 1)).toBe(255);
  });

  it("U is the truncated weighted mean of the octaves' growth, genome offsets included", () => {
    const cfg = defaultConfig({ ...physics, scales: 3, scaleWeights: [40, 20, 70] });
    const s = world(cfg);
    new RefSim(s).run(15);
    // Give each lineage its own offsets (a hash of its id; validateState wants one genome per lineage).
    for (let i = 0; i < N; i++) {
      const id = (s.genome[G.LIN_HI * N + i] * 2654435761 + s.genome[G.LIN_LO * N + i] * 40503) >>> 0;
      s.genome[G.PARAM1 * N + i] = ((s.genome[G.PARAM1 * N + i] & 0xff) | ((id & 0xffffff) << 8)) >>> 0;
    }
    expect(affinityOf(cloneState(s))).toEqual(naiveU(s));
  });

  it("is mirror-symmetric", () => {
    const cfg = defaultConfig({ ...physics, scales: 3, scaleWeights: [10, 200, 30], mutRate: 0 });
    const s = buildWorld(cfg, { nutrient: 0, founders: [] });
    let r = 7;
    // Masses around the density the growth peak wants, so U takes many values.
    const top = Math.ceil((2 * cfg.defaultMu * cfg.massUnit) / 1024) + 1;
    const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) >>> 8) % top;
    for (let i = 0; i < N; i++) s.cells[CH.B * N + i] = rnd();
    const m = cloneState(s);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) m.cells[CH.B * N + y * W + (W - 1 - x)] = s.cells[CH.B * N + y * W + x];
    const u0 = affinityOf(s), u1 = affinityOf(m);
    let neg = 0;
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        expect(u1[y * W + (W - 1 - x)]).toBe(u0[y * W + x]);
        if (u0[y * W + x] > -256 && u0[y * W + x] < 256) neg++;
      }
    expect(neg).toBeGreaterThan(10);
  });
});

describe("scales dynamics", () => {
  it("absent keys step exactly as RULE_VERSION 1", () => {
    const plain = new RefSim(world(defaultConfig(physics)));
    const undef = new RefSim(world(defaultConfig({ ...physics, scales: undefined, scaleWeights: undefined })));
    plain.run(40);
    undef.run(40);
    expect(stateHash(undef.state)).toBe(stateHash(plain.state));
  });

  it("weights (1, 0, 0) give RULE_VERSION 1's U; with mutation off the run is state-identical", () => {
    const one = { scales: 3, scaleWeights: [1, 0, 0] };
    // Mutation on: the first affinity pass is identical (later steps differ once a draw lands on an octave slot).
    expect(affinityOf(world(defaultConfig({ ...physics, ...one })))).toEqual(affinityOf(world(defaultConfig(physics))));
    const off = { ...physics, mutRate: 0 };
    const a = new RefSim(world(defaultConfig(off))), b = new RefSim(world(defaultConfig({ ...off, ...one })));
    a.run(40);
    b.run(40);
    expect(Array.from(b.state.cells)).toEqual(Array.from(a.state.cells));
    expect(Array.from(b.state.genome)).toEqual(Array.from(a.state.genome));
    expect(b.state.flux).toEqual(a.state.flux);
    // The other octaves matter: equal weights move the run away within a few steps.
    const c = new RefSim(world(defaultConfig({ ...off, scales: 3, scaleWeights: [1, 1, 1] })));
    c.run(5);
    const a5 = new RefSim(world(defaultConfig(off)));
    a5.run(5);
    expect(Array.from(c.state.cells)).not.toEqual(Array.from(a5.state.cells));
  }, 120_000);

  it("conserves matter and closes the energy ledger every step with the key on", () => {
    const cfg = defaultConfig({ ...physics, scales: 3, scaleWeights: [64, 64, 64] });
    const sim = new RefSim(world(cfg));
    const t0 = totalsOf(cfg, sim.state.cells);
    for (let k = 0; k < 300; k++) {
      sim.step();
      expect(totalsOf(cfg, sim.state.cells).matter).toBe(t0.matter);
      expect(ledgerResidual(t0, sim.state)).toBe(0n);
    }
    expect(totalsOf(cfg, sim.state.cells).B > 0).toBe(true);
  }, 120_000);

  it("octave weights get mutation slots only under the key, and are inherited", () => {
    const n = 1, g = new Uint32Array(44);
    // Key absent: which = NN_BYTES + 3 wraps to slot 0 (the first NN weight), PARAM1 untouched.
    mutateInPlace(g, n, 0, defaultConfig(physics), NN_BYTES + 3, 0);
    expect(g[G.PARAM1]).toBe(0);
    expect(g[G.W0] & 0xff).not.toBe(0);
    const cfg = defaultConfig({ ...physics, scales: 3, scaleWeights: [1, 64, 250] });
    for (let k = 0; k < 3; k++) {
      const h = new Uint32Array(44);
      mutateInPlace(h, n, 0, cfg, NN_BYTES + 3 + k, 0); // delta = -mutStep
      const v = (h[G.PARAM1] >>> (8 * (k + 1))) & 0xff;
      // Octave 0 sits at its floor 1 already, octave 1 drops by mutStep, octave 2 drops by mutStep.
      expect(v > 127 ? v - 256 : v).toBe(k === 0 ? 0 : -cfg.mutStep);
      expect(h[G.PARAM1] & ~(0xff << (8 * (k + 1)))).toBe(0);
      mutateInPlace(h, n, 0, cfg, NN_BYTES + 3 + k, 2 * cfg.mutStep); // delta = +mutStep
      mutateInPlace(h, n, 0, cfg, NN_BYTES + 3 + k, 2 * cfg.mutStep);
      const w = (h[G.PARAM1] >>> (8 * (k + 1))) & 0xff;
      // Octave 2 cannot pass 255 (offset +5).
      expect(w > 127 ? w - 256 : w).toBe(k === 0 ? 2 * cfg.mutStep : k === 1 ? cfg.mutStep : 5);
    }
    // In a run, offsets appear by mutation and a lineage carries one genome (validateState checks it).
    const sim = new RefSim(world(defaultConfig({ ...physics, mutRate: 400_000_000, scales: 3 })));
    sim.run(150);
    const st = sim.state;
    const carriers = new Map<string, number>();
    for (let i = 0; i < N; i++) {
      if ((st.genome[G.LIN_HI * N + i] | st.genome[G.LIN_LO * N + i]) === 0) continue;
      const off = st.genome[G.PARAM1 * N + i] >>> 8;
      if (off !== 0) carriers.set(`${st.genome[G.LIN_HI * N + i]}:${st.genome[G.LIN_LO * N + i]}`, (carriers.get(`${st.genome[G.LIN_HI * N + i]}:${st.genome[G.LIN_LO * N + i]}`) ?? 0) + 1);
    }
    expect(carriers.size).toBeGreaterThan(0);
    // Some mutant with offsets has spread past its birth cell: the weights are inherited.
    expect(Math.max(...carriers.values())).toBeGreaterThan(1);
    expect(SCALE_BASE).toBe(64);
  }, 120_000);
});
