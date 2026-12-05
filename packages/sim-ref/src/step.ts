// CPU reference implementation. This file is the specification of the rules:
// the WGSL kernels in @bl/sim-gpu must match it bit for bit.
//
// One step = affinity -> flow -> transport -> react.
//   affinity : U = G(K * (B+P); mu, sigma)            (Lenia growth field)
//   flow     : displacement = dt((1-a)grad U - a grad M + kAdhesion*grad P) + motility   (Flow-Lenia)
//              (adhesion is scaled by dt like the other two terms, unlike
//              motility; an attraction toward local polymer density, off by
//              default -- see WorldConfig.adhesion for what is and is not
//              demonstrated about its effect on cohesion)
//   transport: B, P, E and the genome move by exact integer reintegration;
//              A, C (membrane-gated) and S diffuse.
//   react    : controller + metabolism + decays + mutation; energy ledger.

import {
  CELL_CHANNELS,
  CH,
  G,
  GENOME_CHANNELS,
  B1_OFF,
  B2_OFF,
  NN_H,
  NN_I,
  NN_O,
  OUT,
  RND,
  U32_MAX,
  W1_OFF,
  W2_OFF,
  addu,
  SHAPE_BASE,
  buildKernel,
  buildShapeKernel,
  shapeRings,
  scaleWeightsOf,
  cellBase,
  cellCount,
  clampi,
  divi,
  divu,
  draw,
  lightModeId,
  mulFrac,
  muli,
  mulu,
  subu,
  worldW,
  NN_BYTES,
  LEDGER_MAX,
  MAX_STEP,
  POOL_MAX,
  DEFAULT_K_ADHESION,
  clampLesionRadius,
  mulShr,
  motilityTerm,
  validateState,
  FLUX_COUNT,
  FLUX_NAMES,
  ROLE_WORDS,
  encodeGenome,
  generalistGenome,
  packLineageLo,
  GENE_SHIFT,
  geneCount,
  geneMasks,
  popcount,
  type FluxName,
  type KernelTable,
  type ShapeKernel,
  type WorldConfig,
  type WorldState,
  isSlab,
} from "@bl/schema";

export const MOT_ZERO = 128 | (128 << 8);
const FX = Object.fromEntries(FLUX_NAMES.map((k, i) => [k, i])) as Record<FluxName, number>;
const MCAP = 16383;

export interface MutationEvent {
  childHi: number;
  childLo: number;
  parentHi: number;
  parentLo: number;
}

export interface StepResult {
  events: MutationEvent[];
  light: bigint;
  heat: bigint;
}

export class RefSim {
  readonly cfg: WorldConfig;
  readonly n: number;
  readonly W: number;
  readonly H: number;
  readonly kernel: KernelTable;
  /** Ring-tagged kernel under WorldConfig.shapeReach (then also `kernel`), else null. */
  private readonly shape: ShapeKernel | null;
  state: WorldState;
  private cellsB: Uint32Array;
  private genomeB: Uint32Array;
  private U: Int32Array;
  private disp: Uint32Array;
  private readonly massDiv: number;
  /** Reference genome expressed by every cell in neutral-shadow runs. */
  private readonly refWords: Uint32Array | null;
  /** Diagnostic: last step's per-cell reaction amounts (see ROLE_WORDS). */
  readonly roles: Uint32Array;

  constructor(state: WorldState) {
    if (isSlab(state.cfg)) throw new Error("RefSim runs the 2D rules: a slab config (tileD set) needs the slab simulator");
    const errs = validateState(state);
    if (errs.length) throw new Error(`invalid state: ${errs.join("; ")}`);
    this.state = state;
    this.cfg = state.cfg;
    this.n = cellCount(this.cfg);
    this.W = worldW(this.cfg);
    this.H = this.n / this.W;
    this.shape = this.cfg.shapeReach === undefined ? null : buildShapeKernel(this.cfg.kernelRadius, this.cfg.shapeReach);
    this.kernel = this.shape ?? buildKernel(this.cfg.kernelRadius);
    this.cellsB = new Uint32Array(this.n * CELL_CHANNELS);
    this.genomeB = new Uint32Array(this.n * GENOME_CHANNELS);
    this.U = new Int32Array(this.n);
    this.disp = new Uint32Array(this.n);
    this.massDiv = 8 * this.cfg.massUnit;
    this.refWords = this.cfg.neutral ? encodeGenome(generalistGenome(this.cfg.defaultMu, this.cfg.defaultSigma), 0, 0) : null;
    this.roles = new Uint32Array(this.n * ROLE_WORDS);
  }

  /** Index of the neighbour of cell (x, y) at offset (dx, dy), wrapping inside its tile. */
  nb(x: number, y: number, dx: number, dy: number): number {
    const { tileW, tileH } = this.cfg;
    const tx = Math.floor(x / tileW);
    const ty = Math.floor(y / tileH);
    const lx = (x - tx * tileW + dx + tileW) % tileW;
    const ly = (y - ty * tileH + dy + tileH) % tileH;
    return (ty * tileH + ly) * this.W + tx * tileW + lx;
  }

  /** Recurring injury (WorldConfig.injuryPeriod): is a wound centre within injuryRadius of (x, y) at this step? */
  injured(x: number, y: number, step: number): boolean {
    const c = this.cfg;
    const r = c.injuryRadius ?? 0, p = c.injuryProb ?? 0;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        if (draw(cellBase(c.seed, step, this.nb(x, y, dx, dy)), RND.INJURY) < p) return true;
      }
    return false;
  }

  light(x: number, y: number, step: number): number {
    const c = this.cfg;
    const lx = x % c.tileW;
    const ly = y % c.tileH;
    let L = c.lightBase;
    const mode = lightModeId(c.lightMode);
    if (mode === 0) L += c.lightAmp;
    else if (mode === 1) L += divu(mulu(c.lightAmp, ly), c.tileH - 1);
    else if (mode === 2) {
      if ((((lx >> 5) + (ly >> 5)) & 1) === 0) L += c.lightAmp;
    } else {
      // Rotating planet: a tent of light centred on the sun's meridian.
      const P = c.dayPeriod ?? 0;
      let sun = P > 0 ? divu(mulu(step % P, c.tileW), P) : 0;
      const WP = c.wanderPeriod ?? 0;
      if (WP > 0) {
        const ph = divu(mulu(step % WP, 512), WP);
        const tri = 256 - Math.abs(ph - 256);
        sun = (sun + (((c.wanderAmp ?? 0) * tri) >> 8)) % c.tileW;
      }
      const half = c.tileW >> 1;
      const d0 = (lx + c.tileW - sun) % c.tileW;
      const d = Math.min(d0, c.tileW - d0);
      L += divu(mulu(c.lightAmp, half - d), half);
    }
    if (c.seasonPeriod > 0) {
      const ph = divu(mulu(step % c.seasonPeriod, 512), c.seasonPeriod);
      const tri = Math.abs(ph - 256);
      L += (c.seasonAmp * tri) >> 8;
    }
    return clampi(L, 0, 255);
  }

  step(): StepResult {
    if (this.state.step >= MAX_STEP) throw new Error(`step limit ${MAX_STEP} reached`);
    this.affinity();
    this.flow();
    this.transport();
    const r = this.react();
    this.state.step += 1;
    if ([this.state.lightIn, this.state.heatOut, ...this.state.flux].some((v) => v >= LEDGER_MAX))
      throw new Error("ledger total reached 2^63; the run cannot continue exactly");
    return r;
  }

  run(steps: number): MutationEvent[] {
    const ev: MutationEvent[] = [];
    for (let i = 0; i < steps; i++) for (const e of this.step().events) ev.push(e);
    return ev;
  }

  private mass(cells: Uint32Array, i: number): number {
    const m = cells[CH.B * this.n + i] + cells[CH.P * this.n + i];
    return m > MCAP ? MCAP : m;
  }

  /** Capped structural-polymer amount (see `mass`), the adhesion field's substrate. */
  private poly(cells: Uint32Array, i: number): number {
    const p = cells[CH.P * this.n + i];
    return p > MCAP ? MCAP : p;
  }

  private living(genome: Uint32Array, i: number): boolean {
    return (genome[G.LIN_HI * this.n + i] | genome[G.LIN_LO * this.n + i]) !== 0;
  }

  private affinity(): void {
    const { cells, genome } = this.state;
    const { taps, count, sum } = this.kernel;
    const c = this.cfg;
    const shape = this.shape;
    const conv3 = [0, 0, 0];
    const scales = c.scales ?? 0;
    const sw = scaleWeightsOf(c);
    // Capped mass per cell, read once per pass under scales (an exact shortcut: `mass` is pure).
    let massOf: Uint32Array | null = null;
    if (scales) {
      massOf = new Uint32Array(this.n);
      for (let i = 0; i < this.n; i++) massOf[i] = this.mass(cells, i);
    }
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W; x++) {
        const i = y * this.W + x;
        let mu = c.defaultMu;
        let sigma = c.defaultSigma;
        let ringBytes = 0;
        if (!c.neutral && this.living(genome, i)) {
          const p0 = genome[G.PARAM0 * this.n + i];
          mu = p0 & 0xffff;
          sigma = p0 >>> 16;
          ringBytes = genome[G.PARAM1 * this.n + i] >>> 8;
        }
        if (scales) {
          // Scales probe (WorldConfig.scales, CPU-only; absent = RULE_VERSION 1): the same growth
          // response at radii R, 2R (, 4R), mixed by the genome's heritable octave weights.
          this.U[i] = this.scaleAffinity(x, y, massOf!, mu > 4095 ? 4095 : mu, clampi(sigma, 1, 1023), ringBytes, sw);
          continue;
        }
        let u: number;
        if (shape) {
          // Heritable shape (WorldConfig.shapeReach): one sum per ring, weighted by the genome.
          conv3[0] = conv3[1] = conv3[2] = 0;
          for (let k = 0; k < count; k++) {
            const j = this.nb(x, y, taps[k * 4], taps[k * 4 + 1]);
            const r = taps[k * 4 + 3];
            conv3[r] = addu(conv3[r], mulu(taps[k * 4 + 2], this.mass(cells, j)));
          }
          u = shapeDensity(conv3, shape.ringSum, shape.rings, ringBytes, c.massUnit);
        } else {
          let conv = 0;
          for (let k = 0; k < count; k++) {
            const j = this.nb(x, y, taps[k * 4], taps[k * 4 + 1]);
            conv = addu(conv, mulu(taps[k * 4 + 2], this.mass(cells, j)));
          }
          const uq = divu(conv, sum);
          u = divu(mulu(uq, 1024), c.massUnit);
          if (u > 4095) u = 4095;
        }
        mu = mu > 4095 ? 4095 : mu;
        sigma = clampi(sigma, 1, 1023);
        this.U[i] = growth(u, mu, sigma);
      }
    }
  }

  /**
   * U under WorldConfig.scales: octave j's density is RULE_VERSION 1's kernel density with every tap
   * (dx, dy) sampled at (dx << j, dy << j), and U = trunc(sum a_j G(u_j) / sum a_j) (divi, so G and
   * -G mix symmetrically). a_j is `scaleWeight` of the config default and the genome's offset byte
   * j + 1 of PARAM1; an octave of weight 0 is skipped, which changes nothing.
   */
  private scaleAffinity(x: number, y: number, massOf: Uint32Array, mu: number, sigma: number, ringBytes: number, sw: number[]): number {
    const { taps, count, sum } = this.kernel;
    const scales = this.cfg.scales!;
    let num = 0, den = 0;
    for (let j = 0; j < scales; j++) {
      const a = scaleWeight(sw[j], ringBytes >>> (8 * j), j);
      if (a === 0) continue;
      let conv = 0;
      for (let k = 0; k < count; k++) {
        const t = this.nb(x, y, taps[k * 4] << j, taps[k * 4 + 1] << j);
        conv = addu(conv, mulu(taps[k * 4 + 2], massOf[t]));
      }
      let u = divu(mulu(divu(conv, sum), 1024), this.cfg.massUnit);
      if (u > 4095) u = 4095;
      num += a * growth(u, mu, sigma);
      den += a;
    }
    return divi(num, den);
  }

  private flow(): void {
    const { cells, genome } = this.state;
    const c = this.cfg;
    const U = this.U;
    const n = this.n;
    const pinK = c.polyPinK;
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W; x++) {
        const i = y * this.W + x;
        const e = this.nb(x, y, 1, 0), w = this.nb(x, y, -1, 0);
        const s = this.nb(x, y, 0, 1), nn = this.nb(x, y, 0, -1);
        const ne = this.nb(x, y, 1, -1), nw = this.nb(x, y, -1, -1);
        const se = this.nb(x, y, 1, 1), sw = this.nb(x, y, -1, 1);
        const gUx = U[ne] + 2 * U[e] + U[se] - (U[nw] + 2 * U[w] + U[sw]);
        const gUy = U[sw] + 2 * U[s] + U[se] - (U[nw] + 2 * U[nn] + U[ne]);
        const m = (j: number) => this.mass(cells, j);
        const gMx = m(ne) + 2 * m(e) + m(se) - (m(nw) + 2 * m(w) + m(sw));
        const gMy = m(sw) + 2 * m(s) + m(se) - (m(nw) + 2 * m(nn) + m(ne));
        const Mi = m(i);
        const alpha = Mi >= c.thetaMass ? 256 : divu(mulu(mulu(Mi, Mi), 256), mulu(c.thetaMass, c.thetaMass));
        let Fx = divi((256 - alpha) * gUx, 2048) - divi(alpha * gMx, this.massDiv);
        let Fy = divi((256 - alpha) * gUy, 2048) - divi(alpha * gMy, this.massDiv);
        // Adhesion (off by default, see WorldConfig.adhesion): climb the
        // local polymer gradient, the same Sobel shape as gU/gM above but
        // over P alone (and, like them, scaled by dtQ below), pulling a
        // cell toward denser nearby P. Its effect on holding a moving
        // colony together is not demonstrated (see WorldConfig.adhesion);
        // this only steers displacement, and transport (below) conserves
        // matter regardless of disp, so adhesion cannot break conservation
        // either way.
        if (c.adhesion === true) {
          const gain = c.kAdhesion ?? DEFAULT_K_ADHESION;
          const p = (j: number) => this.poly(cells, j);
          const [gPx, gPy] = sobelGrad(p(ne), p(e), p(se), p(nw), p(w), p(sw), p(nn), p(s));
          Fx += divi(gain * gPx, this.massDiv);
          Fy += divi(gain * gPy, this.massDiv);
        }
        let dx = divi(c.dtQ * Fx, 1024);
        let dy = divi(c.dtQ * Fy, 1024);
        if (c.motility && this.living(genome, i)) {
          const mot = cells[CH.MOT * n + i];
          const gain = (this.refWords ? this.refWords[G.PARAM1] : genome[G.PARAM1 * n + i]) & 0xff;
          dx += motilityTerm(mot & 0xff, gain);
          dy += motilityTerm((mot >>> 8) & 0xff, gain);
        }
        const dmax = 64 - c.spread;
        dx = clampi(dx, -dmax, dmax);
        dy = clampi(dy, -dmax, dmax);
        // Polymer pinning (WorldConfig.polyPinK, CPU-only probe; absent = RULE_VERSION 1):
        // polymer-rich cells barely move. Reads this cell's pre-flow P, as gM does.
        if (pinK !== undefined) {
          const p = this.poly(cells, i);
          // Heritable pin strength (WorldConfig.polyPinGene): this cell's own K, from its genome.
          const K = c.polyPinGene === undefined ? pinK : pinKOf(pinK, (this.refWords ? this.refWords[G.PARAM1] : genome[G.PARAM1 * n + i]) >>> 8);
          dx = pinDisp(dx, K, p);
          dy = pinDisp(dy, K, p);
        }
        this.disp[i] = (dx + 64) | ((dy + 64) << 8);
      }
    }
  }

  private transport(): void {
    const { cells, genome } = this.state;
    const out = this.cellsB;
    const gout = this.genomeB;
    const c = this.cfg;
    const n = this.n;
    const seed = c.seed;
    const step = this.state.step;
    const hw = 32 + c.spread;
    const d2 = 4 * hw * hw;
    const srcs = new Int32Array(9);
    const lot = new Uint32Array(9);
    // Lossy takeover (WorldConfig.takeover; absent = RULE_VERSION 1).
    const lossy = c.takeover === "lossy";
    const kinGrowth = c.takeoverKin === "growth";
    const kinGenome = c.takeoverKin === "genome";
    const tolMu = c.takeoverTol ?? 0;
    const tolSigma = tolMu >>> 2;
    const gB = c.eB - c.eC, gP = c.eP - c.eC;
    const shB = new Uint32Array(9), shP = new Uint32Array(9);
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W; x++) {
        const t = y * this.W + x;
        let inB = 0, inP = 0, inE = 0;
        let k = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++, k++) {
            const s = this.nb(x, y, ox, oy);
            srcs[k] = s;
            const d = this.disp[s];
            const dx = (d & 0xff) - 64;
            const dy = ((d >>> 8) & 0xff) - 64;
            const qB = cells[CH.B * n + s], qP = cells[CH.P * n + s], qE = cells[CH.E * n + s];
            let sB: number, sP: number, sE: number;
            if (ox === 0 && oy === 0) {
              // Stay = everything not sent to another cell (includes rounding remainders).
              sB = qB; sP = qP; sE = qE;
              for (let ty = -1; ty <= 1; ty++) {
                for (let tx = -1; tx <= 1; tx++) {
                  if (tx === 0 && ty === 0) continue;
                  const w = w1d(dx, tx, hw) * w1d(dy, ty, hw);
                  if (w === 0) continue;
                  sB = subu(sB, mulShareD(qB, w, d2));
                  sP = subu(sP, mulShareD(qP, w, d2));
                  sE = subu(sE, mulShareD(qE, w, d2));
                }
              }
            } else {
              const w = w1d(dx, -ox, hw) * w1d(dy, -oy, hw);
              sB = mulShareD(qB, w, d2);
              sP = mulShareD(qP, w, d2);
              sE = mulShareD(qE, w, d2);
            }
            inB = addu(inB, sB);
            inP = addu(inP, sP);
            inE = addu(inE, sE);
            lot[k] = addu(sB, sP);
            shB[k] = sB;
            shP[k] = sP;
          }
        }
        out[CH.B * n + t] = inB;
        out[CH.P * n + t] = inP;
        out[CH.E * n + t] = inE;

        // Genome: mass-weighted lottery over the sources of incoming bound mass.
        const T = addu(inB, inP);
        let waste = 0;
        // Genomes are immutable per lineage id (a mutation always mints a new id),
        // so a destination that already holds the winner's lineage is left as is.
        // Words of empty cells are don't-care (see canonicalGenome).
        if (T === 0) {
          gout[G.LIN_HI * n + t] = 0;
          gout[G.LIN_LO * n + t] = 0;
          out[CH.MOT * n + t] = MOT_ZERO;
        } else {
          const r = draw(cellBase(seed, step, t), RND.LOTTERY) % T;
          let cum = 0;
          let win = 0;
          for (let j = 0; j < 9; j++) {
            cum = addu(cum, lot[j]);
            if (cum > r) {
              win = j;
              break;
            }
          }
          const s = srcs[win];
          const hi = genome[G.LIN_HI * n + s], lo = genome[G.LIN_LO * n + s];
          if (gout[G.LIN_HI * n + t] !== hi || gout[G.LIN_LO * n + t] !== lo || (hi | lo) === 0)
            for (let g = 0; g < GENOME_CHANNELS; g++) gout[g * n + t] = genome[g * n + s];
          out[CH.MOT * n + t] = cells[CH.MOT * n + s];
          if (lossy) {
            // Non-kin bound shares become waste C here; their potential
            // energy joins E (sE is kept by every source). Bound: see
            // TAKEOVER_MAX_GAP in @bl/schema (no u32 wrap, nothing clamped).
            const muW = genome[G.PARAM0 * n + s] & 0xffff, sgW = genome[G.PARAM0 * n + s] >>> 16;
            let kB = 0, kP = 0, rel = 0;
            for (let j = 0; j < 9; j++) {
              const sj = srcs[j];
              let kin = lot[j] === 0;
              if (!kin) {
                const hj = genome[G.LIN_HI * n + sj], lj = genome[G.LIN_LO * n + sj];
                if ((hj === hi && lj === lo) || !(kinGrowth || kinGenome) || (hi | lo) === 0 || (hj | lj) === 0) kin = hj === hi && lj === lo;
                else if (kinGenome) {
                  // Whole-genome kin: at most takeoverTol heritable words differ
                  // (a lineage id names one genome, so equal ids were kin above).
                  let d = 0;
                  for (let g = G.PARAM0; g < GENOME_CHANNELS && d <= tolMu; g++) if (genome[g * n + sj] !== genome[g * n + s]) d++;
                  kin = d <= tolMu;
                } else {
                  const pj = genome[G.PARAM0 * n + sj];
                  kin = Math.abs((pj & 0xffff) - muW) <= tolMu && Math.abs((pj >>> 16) - sgW) <= tolSigma;
                }
              }
              if (kin) {
                kB = addu(kB, shB[j]);
                kP = addu(kP, shP[j]);
              } else {
                waste = addu(waste, lot[j]);
                rel = addu(rel, addu(mulu(shB[j], gB), mulu(shP[j], gP)));
              }
            }
            out[CH.B * n + t] = kB;
            out[CH.P * n + t] = kP;
            out[CH.E * n + t] = addu(inE, rel);
          }
        }

        // Diffusion of dissolved species.
        const baseT = cellBase(seed, step, t);
        const nbs = [this.nb(x, y, 1, 0), this.nb(x, y, -1, 0), this.nb(x, y, 0, 1), this.nb(x, y, 0, -1)];
        const Pt = cells[CH.P * n + t];
        for (let sp = 0; sp < 3; sp++) {
          const ch = sp === 0 ? CH.A : sp === 1 ? CH.C : CH.S;
          const D = sp === 0 ? c.diffA : sp === 1 ? c.diffC : c.diffS;
          const gated = sp < 2;
          const qt = cells[ch * n + t];
          let v = qt;
          for (let d = 0; d < 4; d++) {
            const nbi = nbs[d];
            const Pn = cells[CH.P * n + nbi];
            const De = gated ? divu(mulu(D, c.gateK), addu(addu(c.gateK, Pt), Pn)) : D;
            v = subu(v, diffOut(qt, d, De, baseT, sp));
            const qn = cells[ch * n + nbi];
            const baseN = cellBase(seed, step, nbi);
            v = addu(v, diffOut(qn, d ^ 1, De, baseN, sp));
          }
          out[ch * n + t] = sp === 1 ? addu(v, waste) : v;
        }
      }
    }
    // Swap buffers.
    const oc = this.state.cells;
    this.state.cells = out;
    this.cellsB = oc;
    const og = this.state.genome;
    this.state.genome = gout;
    this.genomeB = og;
  }

  private react(): StepResult {
    const c = this.cfg;
    const n = this.n;
    const cells = this.state.cells;
    const genome = this.state.genome;
    const out = this.cellsB;
    const step = this.state.step;
    const events: MutationEvent[] = [];
    // Per-cell heat can exceed 2^32 in bounded states; totals are exact in BigInt.
    let lightTotal = 0n;
    let heatTotal = 0n;
    let heatAcc = 0;
    const fluxTotal = new Array<number>(FLUX_COUNT).fill(0);
    const F = new Array<number>(FLUX_COUNT).fill(0);
    const x = new Int32Array(NN_I);
    const h = new Int32Array(NN_H);
    const o = new Int32Array(NN_O);
    const wb = new Int8Array(NN_BYTES);
    const mutCap = c.mutRate === 0 ? 0 : divu(U32_MAX, c.mutRate);
    // Recurring injury (WorldConfig.injuryPeriod; absent = RULE_VERSION 1).
    const injuryStep = c.injuryPeriod !== undefined && (step + 1) % c.injuryPeriod === 0;
    // Capability genes (WorldConfig.genes; absent = RULE_VERSION 1): each gene in the set gates one
    // reaction (DECOMP decomposition, BUILD polymer building), every carried gene costs kGene, and a
    // share of mutation events flips a gene bit. Without genes every mask is 0 and every gate open.
    const genes = c.genes !== undefined;
    const kGene = c.kGene ?? 0;
    const geneFlip = c.geneFlip ?? 0;
    const geneDrive = c.geneDrive ?? 0;
    const masks = geneMasks(c);
    const shadeK = c.abioShadeK;

    for (let yy = 0; yy < this.H; yy++) {
      for (let xx = 0; xx < this.W; xx++) {
        const i = yy * this.W + xx;
        const base = cellBase(c.seed, step, i);
        let A = cells[CH.A * n + i];
        let B = cells[CH.B * n + i];
        let C = cells[CH.C * n + i];
        let P = cells[CH.P * n + i];
        let E = cells[CH.E * n + i];
        let S = cells[CH.S * n + i];
        let mot = MOT_ZERO;
        const L = this.light(xx, yy, step);
        let heat = 0;
        let lightIn = 0;
        let newB = 0;
        F.fill(0);
        const living = this.living(genome, i);
        // Pool caps (see POOL_MAX): excess free energy or signal leaves as heat.
        if (E > POOL_MAX) {
          heat += E - POOL_MAX;
          E = POOL_MAX;
        }
        if (S > POOL_MAX) {
          heat += S - POOL_MAX;
          S = POOL_MAX;
        }

        if (living && B > 0) {
          // Unpack weights.
          const ref = this.refWords;
          for (let b = 0; b < NN_BYTES; b++) {
            const word = ref ? ref[G.W0 + (b >> 2)] : genome[(G.W0 + (b >> 2)) * n + i];
            const byte = (word >>> ((b & 3) * 8)) & 0xff;
            wb[b] = byte > 127 ? byte - 256 : byte;
          }
          const sat = (v: number) => (v > 127 ? 127 : v);
          const cap24 = (v: number) => (v > 0xffffff ? 0xffffff : v);
          const Se = cap24(cells[CH.S * n + this.nb(xx, yy, 1, 0)]);
          const Sw = cap24(cells[CH.S * n + this.nb(xx, yy, -1, 0)]);
          const Ss = cap24(cells[CH.S * n + this.nb(xx, yy, 0, 1)]);
          const Sn = cap24(cells[CH.S * n + this.nb(xx, yy, 0, -1)]);
          x[0] = sat(A >>> 2);
          x[1] = sat(B >>> 2);
          x[2] = sat(C >>> 2);
          x[3] = sat(P >>> 2);
          x[4] = sat(divu(mulu(cap24(E), 16), addu(B, 1)));
          x[5] = L >>> 1;
          x[6] = sat(S >>> 2);
          const sg = c.signalGain ?? 1;
          x[7] = clampi(divi(muli(Se - Sw, sg), 4), -127, 127);
          x[8] = clampi(divi(muli(Ss - Sn, sg), 4), -127, 127);
          x[9] = clampi(divi(this.U[i], 2), -127, 127);
          controllerForward(wb, x, h, o);
          const r =(k: number) => (o[k] > 0 ? o[k] : 0);
          mot = ((o[OUT.MX] + 128) | ((o[OUT.MY] + 128) << 8)) >>> 0;

          // Photosynthesis A + light -> B.
          const K = c.kCatHalf;
          let t = mulShr(cat(B, K), r(OUT.PHOTO), 7);
          t = mulShr(t, L, 8);
          let q = Math.min(A, mulFrac(t, c.kPhoto, 12, draw(base, RND.PHOTO)));
          A -= q; B += q; newB += q; F[FX.photo] = q;
          lightIn = q * (c.eB - c.eA);
          // Respiration B -> C + energy.
          t = mulShr(cat(B, K), r(OUT.RESP), 7);
          q = Math.min(B, mulFrac(t, c.kResp, 12, draw(base, RND.RESP)));
          B -= q; C += q; E += q * (c.eB - c.eC); F[FX.resp] = q;
          if (E > POOL_MAX) {
            heat += E - POOL_MAX;
            E = POOL_MAX;
          }
          // Under WorldConfig.genes only a cell carrying a reaction's gene has the reaction (and its
          // output in the work sum below); neutral is excluded with genes, so the cell's own genome
          // word is the one to read.
          const word = genome[G.PARAM1 * n + i];
          const decomp = masks.decomp === 0 || (word & masks.decomp) !== 0;
          const build = masks.build === 0 || (word & masks.build) !== 0;
          // Gene v2 (WorldConfig.geneDrive): a carrier of the build gene builds at least at the
          // floor whatever its weights say; max with 0 is the output itself, so absent is Gene v1.
          const rBuild = (word & masks.build) !== 0 ? Math.max(r(OUT.BUILD), geneDrive) : r(OUT.BUILD);
          // Decomposition C -> A + energy (gated by the DECOMP gene).
          if (decomp) {
            t = mulShr(cat(B, K), r(OUT.DECOMP), 7);
            q = Math.min(C, mulFrac(t, c.kDecomp, 12, draw(base, RND.DECOMP)));
            C -= q; A += q; E += q * (c.eC - c.eA); F[FX.decomp] = q;
            if (E > POOL_MAX) {
              heat += E - POOL_MAX;
              E = POOL_MAX;
            }
          }
          // Growth A + energy -> B.
          let g = c.eB - c.eA;
          t = mulShr(cat(B, K), r(OUT.GROW), 7);
          q = Math.min(A, divu(E, g), mulFrac(t, c.kGrow, 12, draw(base, RND.GROW)));
          A -= q; B += q; E -= q * g; newB += q; F[FX.grow] = q;
          // Build polymer B + energy -> P (gated by the BUILD gene).
          if (build) {
            g = c.eP - c.eB;
            t = mulShr(cat(B, K), rBuild, 7);
            q = Math.min(B, divu(E, g), mulFrac(t, c.kBuild, 12, draw(base, RND.BUILD)));
            B -= q; P += q; E -= q * g; F[FX.build] = q;
          }
          // Signal emission E -> S.
          t = mulShr(cat(B, K), r(OUT.EMIT), 7);
          q = Math.min(E, mulFrac(t, c.kEmit, 12, draw(base, RND.EMIT)));
          E -= q; S += q; F[FX.emit] = q;
          if (S > POOL_MAX) {
            heat += S - POOL_MAX;
            S = POOL_MAX;
          }
          // Work of catalysis + maintenance (+ each carried gene's maintenance under WorldConfig.genes:
          // one draw, the term times the count, so kGene stays below mulFrac's 2^16; bound: the work
          // term is < 2^29, kMaint's <= B <= 2^26 and the gene term <= 8 * 2^26 = 2^29, so the sum < 2^31).
          const sumr = r(0) + r(1) + (decomp ? r(2) : 0) + r(3) + (build ? rBuild : 0) + r(5);
          t = mulShr(cat(B, K), sumr, 7);
          let cost = mulFrac(t, c.kCost, 16, draw(base, RND.COST)) + mulFrac(B, c.kMaint, 16, draw(base, RND.MAINT));
          if (genes) {
            const carried = popcount(word & masks.set);
            if (carried > 0) cost += carried * mulFrac(B, kGene, 16, draw(base, RND.GENE));
          }
          if (E >= cost) {
            E -= cost;
            heat += cost;
          } else {
            const deficit = cost - E;
            heat += E;
            E = 0;
            q = Math.min(B, deficit);
            B -= q; C += q; F[FX.starve] = q;
            heat += q * (c.eB - c.eC);
          }

          // Mutation, at a rate per newly synthesised quantum.
          if (newB > 0 && mutCap > 0) {
            const p = mutationThreshold(newB, mutCap, c.mutRate);
            if (draw(base, RND.MUT) < p) {
              const parentHi = genome[G.LIN_HI * n + i];
              const parentLo = genome[G.LIN_LO * n + i];
              // Under WorldConfig.genes a share of events flips a gene bit instead of nudging a weight.
              if (genes && draw(base, RND.GENE_FLIP) < geneFlip) flipGene(genome, n, i, c, draw(base, RND.MUT_WHICH));
              else mutateInPlace(genome, n, i, c, draw(base, RND.MUT_WHICH), draw(base, RND.MUT_DELTA));
              const childLo = packLineageLo(c, i);
              genome[G.LIN_HI * n + i] = (step + 1) >>> 0;
              genome[G.LIN_LO * n + i] = childLo;
              events.push({ childHi: step + 1, childLo, parentHi, parentLo });
            }
          }
        }

        // Passive processes (all cells).
        let q = mulFrac(P, c.kPDecay, 16, draw(base, RND.PDECAY));
        P -= q; C += q; heat += q * (c.eP - c.eC); F[FX.pdecay] = q;
        q = mulFrac(B, c.kBDecay, 16, draw(base, RND.BDECAY));
        B -= q; C += q; heat += q * (c.eB - c.eC); F[FX.bdecay] = q;
        q = mulFrac(E, c.kELeak, 16, draw(base, RND.ELEAK));
        E -= q; heat += q;
        q = mulFrac(S, c.kSDecay, 16, draw(base, RND.SDECAY));
        S -= q; heat += q;
        // Shaded recycling (WorldConfig.abioShadeK, CPU-only probe; absent = RULE_VERSION 1): the
        // light this line uses falls under bound mass. m is the cell's capped post-transport B + P
        // (the react input snapshot, as the slab light reads), not the values after this cell's
        // reactions: it depends on nothing computed this pass, and on no other cell. Only this
        // line sees the shade; photosynthesis and the light sensor keep L. No new draw.
        const Lab = shadeK === undefined ? L : shadeLight(L, shadeK, this.mass(cells, i));
        const t = mulFrac(C, Lab, 8, draw(base, RND.ABIO1));
        q = Math.min(C, mulFrac(t, c.kAbio, 16, draw(base, RND.ABIO2)));
        C -= q; A += q; heat += q * (c.eC - c.eA); F[FX.abio] = q;

        // Injury: the cell's bound structure is destroyed as by applyLesion
        // (the lineage is cleared just below, since B and P are now 0).
        let shelled = false;
        if (injuryStep && this.injured(xx, yy, step)) {
          const shell = c.injuryShell;
          if (shell !== undefined && P >= shell) {
            // Polymer shell: the wound takes exactly `shell` polymer; B, E, motility and lineage survive
            // (even when the shell was the last polymer: the empty-cell cleanup below skips it).
            P -= shell; C += shell; heat += shell * (c.eP - c.eC);
            shelled = true;
          } else {
            heat += B * (c.eB - c.eC) + P * (c.eP - c.eC) + E;
            C += B + P;
            B = 0;
            P = 0;
            E = 0;
            mot = MOT_ZERO;
          }
        }

        if (living && B === 0 && P === 0 && !shelled) {
          genome[G.LIN_HI * n + i] = 0;
          genome[G.LIN_LO * n + i] = 0;
        }
        out[CH.A * n + i] = A;
        out[CH.B * n + i] = B;
        out[CH.C * n + i] = C;
        out[CH.P * n + i] = P;
        out[CH.E * n + i] = E;
        out[CH.S * n + i] = S;
        out[CH.MOT * n + i] = mot;
        lightTotal += BigInt(lightIn);
        heatAcc += heat;
        if (heatAcc > 2 ** 50) {
          heatTotal += BigInt(heatAcc);
          heatAcc = 0;
        }
        for (let k = 0; k < FLUX_COUNT; k++) fluxTotal[k] += F[k];
        const sat16 = (v: number) => (v > 0xffff ? 0xffff : v);
        this.roles[i * ROLE_WORDS] = (sat16(F[FX.photo]) | (sat16(F[FX.grow]) << 16)) >>> 0;
        this.roles[i * ROLE_WORDS + 1] = (sat16(F[FX.decomp]) | (sat16(F[FX.resp]) << 16)) >>> 0;
      }
    }
    const oc = this.state.cells;
    this.state.cells = out;
    this.cellsB = oc;
    heatTotal += BigInt(heatAcc);
    this.state.lightIn += lightTotal;
    this.state.heatOut += heatTotal;
    for (let k = 0; k < FLUX_COUNT; k++) this.state.flux[k] += BigInt(fluxTotal[k]);
    return { events, light: lightTotal, heat: heatTotal };
  }

  /** Affinity field from the most recent step (for inspection). */
  get affinityField(): Int32Array {
    return this.U;
  }
}

const s8 = (b: number) => ((b & 0xff) > 127 ? (b & 0xff) - 256 : b & 0xff);

/** A ring's mean capped mass with 8 fractional bits: floor(conv * 256 / sum), 0 for an empty ring. */
function ringMean(conv: number, sum: number): number {
  if (sum === 0) return 0;
  return addu(mulu(divu(conv, sum), 256), divu(mulu(conv % sum, 256), sum));
}

/**
 * Kernel density under WorldConfig.shapeReach, in 1/1024 of massUnit and capped at 4095 like
 * RULE_VERSION 1's. `conv` and `ringSum` are per ring (see buildShapeKernel); `ringBytes` is the
 * genome's PARAM1 >>> 8, three signed offsets from the neutral weights (SHAPE_BASE, SHAPE_BASE, 0),
 * each weight floored at 0, the far ring's ignored when the kernel has none. Neutral weights give
 * RULE_VERSION 1's floor(conv / sum) exactly; any other weighting is the weighted mean of the ring
 * means. Bounds: a ring mean is < 2^22 (mass is capped at 16383), weights sum to at most 509, so
 * the weighted sum stays below 2^31.
 */
export function shapeDensity(conv: ArrayLike<number>, ringSum: ArrayLike<number>, rings: number, ringBytes: number, massUnit: number): number {
  const w0 = Math.max(SHAPE_BASE + s8(ringBytes), 0);
  const w1 = Math.max(SHAPE_BASE + s8(ringBytes >>> 8), 0);
  const w2 = rings > 2 ? Math.max(s8(ringBytes >>> 16), 0) : 0;
  let u: number;
  if (w0 === SHAPE_BASE && w1 === SHAPE_BASE && w2 === 0) {
    u = divu(mulu(divu(addu(conv[0], conv[1]), addu(ringSum[0], ringSum[1])), 1024), massUnit);
  } else {
    const den = w0 + w1 + w2;
    if (den === 0) return 0;
    const num = addu(addu(mulu(w0, ringMean(conv[0], ringSum[0])), mulu(w1, ringMean(conv[1], ringSum[1]))), mulu(w2, ringMean(conv[2], ringSum[2])));
    u = divu(mulu(divu(num, den), 4), massUnit);
  }
  return u > 4095 ? 4095 : u;
}

/**
 * An octave's weight under WorldConfig.scales: the config default `base` plus the genome's signed
 * offset byte, clamped to 0..255, and at least 1 for octave 0 so the weights never sum to zero.
 * Bounds: three weights <= 255 times |G| <= 256 sum to < 2^18.
 */
export function scaleWeight(base: number, offByte: number, j: number): number {
  return clampi(base + s8(offByte), j === 0 ? 1 : 0, 255);
}

/** Polynomial Lenia growth: 2(1 - (u-mu)^2 / 9 sigma^2)^4 - 1, as i32 in [-256, 256]. */
/**
 * Draw threshold for a mutation given `newB` synthesised quanta: newB·mutRate,
 * saturating at U32_MAX only when that product would overflow (newB > mutCap,
 * mutCap = floor(U32_MAX / mutRate)).
 */
export function mutationThreshold(newB: number, mutCap: number, mutRate: number): number {
  return newB > mutCap ? U32_MAX : mulu(newB, mutRate);
}

export function growth(u: number, mu: number, sigma: number): number {
  const diff = u > mu ? u - mu : mu - u;
  const dd = mulu(diff, diff);
  const s9 = mulu(9, mulu(sigma, sigma));
  if (dd >= s9) return -256;
  const xx = divu((s9 - dd) << 8 >>> 0, s9);
  const y = mulu(xx, xx) >>> 8;
  const z = mulu(y, y) >>> 8;
  return 2 * z - 256;
}

/**
 * The Sobel-kernel gradient shape flow() uses for gU and gM, factored out so
 * adhesion's ∇P term (the only caller) is unit-testable on its own. Neighbour
 * order matches flow()'s ne, e, se, nw, w, sw, n, s.
 */
export function sobelGrad(ne: number, e: number, se: number, nw: number, w: number, sw: number, n: number, s: number): [number, number] {
  const gx = ne + 2 * e + se - (nw + 2 * w + sw);
  const gy = sw + 2 * s + se - (nw + 2 * n + ne);
  return [gx, gy];
}

/**
 * Shaded abiotic light (WorldConfig.abioShadeK): floor(L * K / (K + m)), m the capped bound mass
 * (<= 16383). L * K <= 255 * 65535 < 2^24 and K + m < 2^17, and the result is <= L.
 */
export function shadeLight(L: number, K: number, m: number): number {
  return divu(mulu(L, K), K + m);
}

/**
 * Pinned displacement (WorldConfig.polyPinK): d * K / (K + p), truncating toward zero (divi) so
 * the rule stays mirror-symmetric. |d| <= 64, so |d| * K < 2^22; |result| <= |d|, inside the clamp.
 */
/** A cell's pin constant under WorldConfig.polyPinGene: base K plus the genome's signed offset byte, in 1..65535. */
export function pinKOf(base: number, offByte: number): number {
  return clampi(base + s8(offByte), 1, 65535);
}

export function pinDisp(d: number, K: number, p: number): number {
  return divi(d * K, K + p);
}

/**
 * Overlap (1/64 cell) of a box of half-width hw centred at displacement d
 * with the cell at integer offset o, along one axis.
 */
export function w1d(d: number, o: number, hw: number): number {
  const lo = Math.max(d - hw, 64 * o - 32);
  const hi = Math.min(d + hw, 64 * o + 32);
  return hi > lo ? hi - lo : 0;
}

/** Exact floor(q * w / d2) for w <= d2 <= 2^14 without overflow. */
export function mulShareD(q: number, w: number, d2: number): number {
  return addu(mulu(divu(q, d2), w), divu(mulu(q % d2, w), d2));
}

/**
 * Effective catalyst: B^2 / (B + K). Dilute biomass catalyses poorly but pays
 * full maintenance, an Allee effect that favours dense individuals over films.
 */
export function cat(B: number, K: number): number {
  // floor(B*K/(B+K)) = K - ceil(K^2/(B+K)), which never overflows (K <= 65535).
  if (B === 0) return 0;
  const D = addu(B, K);
  const kk = mulu(K, K);
  const ceil = addu(divu(kk, D), kk % D !== 0 ? 1 : 0);
  return subu(B, subu(K, ceil));
}

/** Quanta a source sends in direction d: a quarter-portion scaled by 4*D/1024. */
export function diffOut(q: number, d: number, De: number, baseS: number, sp: number): number {
  const rot = baseS >>> 30;
  const portion = (q >>> 2) + (((d + rot) & 3) < (q & 3) ? 1 : 0);
  return mulFrac(portion, De * 4, 10, draw(baseS, RND.DIFF + d * 3 + sp));
}

/**
 * The controller's forward pass: int8 weights `wb` (NN_BYTES) and sensors `x` (NN_I) give hidden
 * units `h` (ReLU, saturating at 127) and outputs `o` (clamped to ±127). Exported so observers
 * can evaluate a genome's response with exactly the arithmetic `react` uses.
 */
export function controllerForward(wb: Int8Array, x: Int32Array, h: Int32Array, o: Int32Array): void {
  for (let j = 0; j < NN_H; j++) {
    let acc = wb[B1_OFF + j] * 128;
    for (let k = 0; k < NN_I; k++) acc += wb[W1_OFF + k * NN_H + j] * x[k];
    h[j] = clampi(divi(acc, 128), 0, 127);
  }
  for (let k = 0; k < NN_O; k++) {
    let acc = wb[B2_OFF + k] * 128;
    for (let j = 0; j < NN_H; j++) acc += wb[W2_OFF + j * NN_O + k] * h[j];
    o[k] = clampi(divi(acc, 128), -127, 127);
  }
}

/**
 * Gene-bit mutation (WorldConfig.genes): flips one of the gene set's bits in PARAM1's gene byte,
 * chosen by `which` modulo the set's size. Gain and loss are the same operation.
 */
export function flipGene(genome: Uint32Array, n: number, i: number, c: WorldConfig, which: number): void {
  const bit = GENE_SHIFT + (which % geneCount(c));
  const wi = G.PARAM1 * n + i;
  genome[wi] = (genome[wi] ^ (1 << bit)) >>> 0;
}

export function mutateInPlace(genome: Uint32Array, n: number, i: number, c: WorldConfig, which: number, deltaRnd: number): void {
  // Under WorldConfig.shapeReach each kernel ring adds one slot after the motility gain; under
  // WorldConfig.scales (exclusive with it) each octave weight does. Absent, the modulus is unchanged.
  const slot = which % (NN_BYTES + 3 + shapeRings(c) + (c.scales ?? 0) + (c.polyPinGene ?? 0));
  let delta = (deltaRnd % (2 * c.mutStep + 1)) - c.mutStep;
  if (delta === 0) delta = 1;
  if (slot < NN_BYTES) {
    const wi = (G.W0 + (slot >> 2)) * n + i;
    const sh = (slot & 3) * 8;
    const byte = (genome[wi] >>> sh) & 0xff;
    const v = clampi((byte > 127 ? byte - 256 : byte) + delta, -127, 127);
    genome[wi] = ((genome[wi] & ~(0xff << sh)) | ((v & 0xff) << sh)) >>> 0;
  } else if (slot === NN_BYTES) {
    const p0 = genome[G.PARAM0 * n + i];
    const mu = clampi((p0 & 0xffff) + delta, 16, 4095);
    genome[G.PARAM0 * n + i] = ((p0 & 0xffff0000) | mu) >>> 0;
  } else if (slot === NN_BYTES + 1) {
    const p0 = genome[G.PARAM0 * n + i];
    const sigma = clampi((p0 >>> 16) + (delta >> 2 === 0 ? (delta > 0 ? 1 : -1) : delta >> 2), 2, 1023);
    genome[G.PARAM0 * n + i] = ((p0 & 0xffff) | (sigma << 16)) >>> 0;
  } else if (slot === NN_BYTES + 2) {
    const p1 = genome[G.PARAM1 * n + i];
    const gain = clampi((p1 & 0xff) + delta, 0, 255);
    genome[G.PARAM1 * n + i] = ((p1 & 0xffffff00) | gain) >>> 0;
  } else if (c.polyPinGene !== undefined) {
    // Pin offset (WorldConfig.polyPinGene; exclusive with shapeReach and scales): sigma's quarter step.
    const p1 = genome[G.PARAM1 * n + i];
    const sd = delta >> 2 === 0 ? (delta > 0 ? 1 : -1) : delta >> 2;
    const v = clampi(s8(p1 >>> 8) + sd, Math.max(-127, 1 - c.polyPinK!), 127);
    genome[G.PARAM1 * n + i] = ((p1 & ~0xff00) | ((v & 0xff) << 8)) >>> 0;
  } else if (c.scales !== undefined) {
    // Octave weight offset, kept inside the range where it still changes the expressed weight
    // (scaleWeight's 0..255, 1.. for octave 0) and inside a signed byte.
    const k = slot - (NN_BYTES + 3);
    const sh = (k + 1) * 8;
    const base = scaleWeightsOf(c)[k];
    const p1 = genome[G.PARAM1 * n + i];
    const v = clampi(s8(p1 >>> sh) + delta, Math.max(-127, (k === 0 ? 1 : 0) - base), Math.min(127, 255 - base));
    genome[G.PARAM1 * n + i] = ((p1 & ~(0xff << sh)) | ((v & 0xff) << sh)) >>> 0;
  } else {
    // Ring weight offset: the two near rings may fall to weight 0 (offset -SHAPE_BASE), the far ring starts there.
    const k = slot - (NN_BYTES + 3);
    const sh = (k + 1) * 8;
    const p1 = genome[G.PARAM1 * n + i];
    const v = clampi(s8(p1 >>> sh) + delta, k < 2 ? -SHAPE_BASE : 0, 127);
    genome[G.PARAM1 * n + i] = ((p1 & ~(0xff << sh)) | ((v & 0xff) << sh)) >>> 0;
  }
}

/**
 * Lesion: destroy all bound structure in a disc. Biomass and polymer become
 * waste; their excess chemical energy and the free pool leave as heat.
 * Applied between steps, identically on CPU and GPU.
 */
export function applyLesion(sim: RefSim, cx: number, cy: number, radius: number): void {
  const r = clampLesionRadius(sim.cfg, radius);
  const { cells, genome } = sim.state;
  const c = sim.cfg;
  const n = sim.n;
  let heat = 0n;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const j = sim.nb(cx, cy, dx, dy);
      const B = cells[CH.B * n + j], P = cells[CH.P * n + j], E = cells[CH.E * n + j];
      heat += BigInt(B) * BigInt(c.eB - c.eC) + BigInt(P) * BigInt(c.eP - c.eC) + BigInt(E);
      cells[CH.C * n + j] = addu(cells[CH.C * n + j], addu(B, P));
      cells[CH.B * n + j] = 0;
      cells[CH.P * n + j] = 0;
      cells[CH.E * n + j] = 0;
      cells[CH.MOT * n + j] = MOT_ZERO;
      genome[G.LIN_HI * n + j] = 0;
      genome[G.LIN_LO * n + j] = 0;
    }
  }
  sim.state.heatOut += heat;
}
