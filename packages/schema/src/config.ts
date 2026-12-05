// World configuration. Every value is an integer so that the CPU reference
// and the WGSL kernels agree exactly. Fractions are numerators over the
// power of two named in the comment.
import type { PondArm } from "./ponds.ts";
import { SHAPE_MAX_REACH } from "./kernel.ts";
import { GENE_BIT, GENE_SHIFT, GENOME_CHANNELS } from "./layout.ts";
import { GENOME_CHANNELS3 } from "./layout3d.ts";

export const SCHEMA_VERSION = 3;
export const RULE_VERSION = 1;
/**
 * Bumped whenever a metric's *definition* changes (e.g. `compressionRatio`'s
 * compressor) in a way that makes its values incomparable to earlier runs,
 * so those runs are never pooled together. Lives here rather than in
 * `@bl/metrics` because every one of its callers (`runExperiment`,
 * `stitchRun`, `analyze.ts`) already imports `SCHEMA_VERSION`/`RULE_VERSION`
 * from `@bl/schema` alongside it — one "versions this manifest records" home,
 * no new inter-package import. A manifest without this field predates the
 * constant and is treated as version 1.
 */
export const METRICS_VERSION = 2;

export type LightMode = "uniform" | "gradient" | "patches" | "sweep";

export interface WorldConfig {
  /** Opt-in vacancy predation, Amendment 3. All four keys together; mutation disabled. */
  rpsTypes?: number;
  rpsRate?: number;
  rpsMin?: number;
  rpsKill?: "vacancy";
  /**
   * Share of mutation events (in 1/65536, 0..65536) sent to the RPS type operator instead of the controller mutation
   * (docs/rules.md, "Optional slab levers"). Only with the four vacancy keys; it lifts their `mutRate 0` requirement.
   * Absent: the vacancy kill is mutation-free as before.
   */
  rpsMutate?: number;
  ruleVersion: number;
  seed: number;
  /** One tile is an independent torus; tiles let many small worlds share one dispatch. */
  tileW: number;
  tileH: number;
  tilesX: number;
  tilesY: number;

  // Potential energy per quantum of each species (A nutrient, B biomass, C waste, P polymer).
  eA: number;
  eB: number;
  eC: number;
  eP: number;

  /** Quanta that make one Lenia mass unit. */
  massUnit: number;
  kernelRadius: number;
  /** Flow-Lenia crowding threshold θ, in quanta. */
  thetaMass: number;
  /** Flow-Lenia dt, /256. */
  dtQ: number;
  /** Extra half-width of the reintegration box, /64 cell (Flow-Lenia's s - 1/2). */
  spread: number;
  /** Growth-function defaults for cells without a genome, /1024 Lenia units. */
  defaultMu: number;
  defaultSigma: number;

  // Diffusion per 4-neighbour, /1024 (<= 256).
  diffA: number;
  diffC: number;
  diffS: number;
  /** Membrane gate: D_eff = D * gateK / (gateK + P_s + P_t). */
  gateK: number;

  /** Catalyst half-saturation (quanta): effective catalyst = B^2 / (B + kCatHalf). */
  kCatHalf: number;
  // Catalysed reaction capacity at full controller output, /4096 of B per step.
  kPhoto: number;
  kResp: number;
  kDecomp: number;
  kGrow: number;
  kBuild: number;
  kEmit: number;
  // Costs and decays, /65536 per step.
  kCost: number;
  kMaint: number;
  kPDecay: number;
  kBDecay: number;
  kELeak: number;
  kSDecay: number;
  /** Uncatalysed light-driven C -> A, /2^24 per quantum per light level. */
  kAbio: number;

  /** Mutation probability per newly synthesised quantum, /2^32. */
  mutRate: number;
  /** Max absolute change of one weight per mutation. */
  mutStep: number;

  lightMode: LightMode;
  /** 0..255 */
  lightBase: number;
  /** Added across the tile (gradient), inside patches, or at the sun's meridian (sweep). */
  lightAmp: number;
  /** Steps per seasonal cycle; 0 disables seasons. */
  seasonPeriod: number;
  seasonAmp: number;

  /** Capacity of the per-dispatch mutation event buffer. */
  eventCap: number;

  /**
   * Neutral shadow control: genomes, lineages and mutations propagate as usual
   * but every cell expresses the same reference phenotype (the generalist
   * built from defaultMu/defaultSigma), so lineage dynamics are pure drift.
   */
  neutral: boolean;
  /** Active motility enabled (controller outputs move biomass). Off in the no-coordination control. */
  motility: boolean;
  /**
   * Adhesion actuator: an attraction term toward local structural-polymer
   * density (gradient climbing on P, the membrane matter the BUILD output
   * already deposits — see docs/plan.md decision 4). A cell is pulled toward
   * denser nearby P; this is a measured, tested effect (see
   * packages/sim-ref/test/adhesion.test.ts) on the single-step, motility-off
   * displacement of a cell next to a strong polymer source.
   *
   * Whether this is *enough* to hold a moving, growing colony together
   * against its own members' independent motility -- "coherent group
   * movement", the M7 collective-tracker property -- is a hypothesis. Its
   * effect on cohesion is **not demonstrated**: an exploratory multistep test
   * (motility on, a colony with chemistry-driven per-cell motility, growing
   * over 300 steps) showed no measurable reduction in dispersion at the
   * default gain, and only about 1% even at the maximum `kAdhesion`.
   * Evaluating and, if needed, strengthening cohesion (larger gain, an
   * evolvable per-lineage multiplier, or a different mechanism entirely) is
   * left to M7 rather than asserted here.
   *
   * There is no free NN output or genome slot to spend on a dedicated
   * adhesion signal without changing genome layout (all 8 controller
   * outputs and all 3 extra mutation slots are already spoken for), so
   * adhesion is derived from the existing "deposition of structural
   * polymer" actuator (BUILD/P) instead of adding one: a lineage that
   * builds more membrane is pulled more strongly toward it.
   *
   * Both fields are **optional and omitted from `defaultConfig()`'s own
   * defaults** rather than defaulting to `false`/a number: `stateHash` and
   * the coordinator's checkpoint digest hash the whole config object
   * (canonical JSON, sorted keys), so every existing checkpoint, run bundle
   * and replay-verification digest was computed without these keys. Adding
   * them to the defaults would silently change those digests for every
   * config, adhesion-enabled or not. Treat `adhesion` as on only when it is
   * exactly `true`; treat a missing `kAdhesion` as `DEFAULT_K_ADHESION`. A
   * config that never sets either key round-trips (encode, decode, hash)
   * byte-for-byte as if this actuator did not exist.
   */
  adhesion?: boolean;
  /** Adhesion gain: F += kAdhesion * grad(P) / massDiv, only when `adhesion` is true. */
  kAdhesion?: number;

  /**
   * Migration between tiles ("islands" of one archipelago run — see
   * docs/plan.md §7 and this file's tileW/tileH/tilesX/tilesY doc, "One tile
   * is an independent torus"): every `migrationPeriod` steps (an *absolute*
   * step count, so segmented and continuous runs trigger it identically —
   * see packages/schema/src/migration.ts), `migrantCount` cell-sized packets
   * rotate one tile position around a ring. Absent or 0 disables migration
   * (the default, and the "no-migration" control —
   * packages/runner/src/conditions.ts).
   *
   * Genuinely *optional* (not just zero-valued) so that a config with no
   * migration configured — every preset but "archipelago" — serialises to
   * exactly the same bytes `canonicalConfig`/`stateHash` hashed before this
   * feature existed: `stateHash` and `artifactDigest` hash the config's own
   * JSON, so an always-present `migrationPeriod: 0` field would still change
   * every existing golden hash and checkpoint digest, migration-disabled or
   * not. `defaultConfig` never sets these two keys itself — only an
   * `overrides`/preset `cfg` that mentions them does — and `validateConfig`
   * checks them explicitly rather than through the generic per-key loop
   * below, which walks `Object.keys(defaultConfig())` and so never sees a key
   * `defaultConfig` doesn't set.
   */
  migrationPeriod?: number;
  /** Cells migrated from each tile to its ring neighbour at each migration event. Must be >= 1 when migrationPeriod > 0. See `migrationPeriod`'s doc on why this is optional rather than defaulted to 0. */
  migrantCount?: number;

  /**
   * This run's position in a cross-run metapopulation ring (see
   * packages/schema/src/exchange.ts and Coordinator.Queue's `:metapopulation`
   * spec), mixed into every founder's and mutation's LIN_LO at birth via
   * `packLineageLo` so lineage ids stay unique *across* the ring's runs, not
   * only within one run. Without this, two different seeds' founders (both
   * `(0, 1)`, `(0, 2)`, ...) or two runs' mutations born at the same absolute
   * step at the same cell index collide: `applyExchange` copies a foreign
   * lineage id verbatim, and `validateState`'s "same id -> same genome words"
   * check (which this must never weaken) correctly rejects the result once
   * the two same-id, different-genome cells coexist after an exchange.
   *
   * Optional and absent by default for the same reason `migrationPeriod`/
   * `adhesion` are: `stateHash`/`artifactDigest` hash the config's own JSON,
   * so an always-present `ringNamespace: 0` would change every existing
   * golden hash whether or not a run belongs to a metapopulation.
   * `packLineageLo` returns its input completely unchanged when this is
   * absent, so both the CPU reference and the WGSL kernels mint exactly the
   * ids they always have unless a namespace is actually configured.
   *
   * 0 is reserved for "unnamespaced" bit patterns (never assigned by the
   * runner, which numbers ring members from 1); values are bounded by
   * `MAX_RING_NAMESPACE` (`RING_NAMESPACE_BITS` bits), and a namespaced
   * config's `cellCount` is additionally capped at `2 ** RING_CELL_BITS` (see
   * `validateConfig`) so the cell-index portion of a packed LIN_LO can never
   * overflow into the namespace bits.
   */
  ringNamespace?: number;

  /**
   * Pond cycle of the ecological-scaffolding protocol (docs/scaffold-protocol-v1.md,
   * "Pond cycle"; docs/scaffold-integration-v1.md): tiles are ponds, and at
   * every step s > 0 with s mod `pondPeriod` = 0 (an *absolute* step, so
   * segmented and continuous runs cycle at the same steps, as migration does)
   * every pond is ground back to nutrient and reseeded by a `pondK` x `pondK`
   * packet from a donor pond chosen by `pondArm` (packages/schema/src/ponds.ts,
   * a host-side transform between steps). The cycle index is
   * step / `pondPeriod`. Absent disables the cycle (the default).
   *
   * Optional, with `pondK` and `pondArm`, for the reason `migrationPeriod` is:
   * `stateHash`/`artifactDigest` hash the config's own JSON, so `defaultConfig`
   * never sets these keys and every config without them hashes exactly as it
   * did before the pond cycle existed. `validateConfig` checks them
   * explicitly: all three together, 64 x 64 tiles, at least 4 ponds, and no
   * tile migration or `ringNamespace` -- both move matter between ponds or
   * runs, which breaks the per-pond matter invariant the cycle restores.
   */
  pondPeriod?: number;
  /** Packet side k of the pond cycle, 1..64. Set exactly when `pondPeriod` is; see its doc. */
  pondK?: number;
  /**
   * Donor rule of the pond cycle: "scaf" (the ponds with the largest trait
   * donate), "rand" (random surviving ponds donate), "cont" (no transform;
   * each boundary only records one row per pond), or the transition hunt's
   * "nat" and "shuf" (the current: ponds die at random and are reseeded from
   * the export zone of a donor drawn in proportion to its export mass, or to a
   * shuffled copy of it; docs/scaffold-transition-hunt-v1.md). Set exactly
   * when `pondPeriod` is; see its doc.
   */
  pondArm?: PondArm;
  /**
   * The current's per-boundary death probability, `pondDeath` / 65,536 (integer
   * 1..65,536; the hunt uses 32,768, so e = 1/2, and 65,536 kills every pond):
   * a pond dies at a boundary if it is unoccupied or its death key is below
   * `pondDeath * 65,536` (applyCurrentCycle, packages/schema/src/ponds.ts).
   * Set exactly when `pondArm` is "nat" or "shuf", and then required; absent
   * for "scaf", "rand", "cont" and without a pond cycle.
   *
   * Optional, absent from `defaultConfig()` and from every preset, for the
   * reason `pondPeriod` is: the keys enter `stateHash`/`artifactDigest` through
   * the config's own JSON, so every config without them hashes exactly as it
   * did before the current existed.
   */
  pondDeath?: number;
  /**
   * The current's export threshold (integer 1..32; the hunt uses 28): the
   * export zone is the cells of a pond whose torus Chebyshev distance from the
   * landing centre (32, 32) is at least `pondExport` (`exportDistance`; 1,071
   * cells at 28). Set exactly when `pondArm` is "nat" or "shuf"; see
   * `pondDeath`.
   */
  pondExport?: number;
  /**
   * The breeder (wild sandbox): what the pond cycle ranks ponds by, a named
   * integer measure of the pre-cycle snapshot or a combination of several
   * (`PondScore`, `POND_TERMS`, and `pondScores` in
   * packages/schema/src/ponds.ts). Required when `pondArm` is "breed", whose
   * donors are the ponds with the largest score (bound mass breaking ties).
   * Allowed with "scaf" and "rand", which then record the same score in
   * ponds.tsv while choosing donors as they always do (the breeder's
   * controls), and with no other arm.
   *
   * Optional and absent from `defaultConfig()` and from every v1 preset, for
   * the reason `pondPeriod` is: a config without it hashes, and its ponds.tsv
   * reads, exactly as before the breeder existed.
   */
  pondScore?: PondScore;

  /**
   * Lossy takeover (exploratory sandbox, docs/sandbox-ownership.md). Absent =
   * RULE_VERSION 1. With "lossy", transport still picks the lottery winner
   * exactly as before, but bound matter (B, P) arriving from a source that is
   * not kin to the winner is not merged: it lands in the target as waste C,
   * and its released potential energy sB*(eB-eC) + sP*(eP-eC) joins the
   * target's E. Matter and energy content stay exactly conserved inside
   * transport; react's POOL_MAX cap exports any excess as heat. Optional and
   * absent from `defaultConfig()` for the same hashing reason as `adhesion`.
   */
  takeover?: "lossy";
  /**
   * Kin test for `takeover`: "lineage" (same LIN_HI/LIN_LO; the default),
   * "growth" (Lenia mu and sigma within `takeoverTol`) or "genome" (at most
   * `takeoverTol` of the heritable genome words PARAM0.. differ from the
   * winner's; the lineage id words are not compared).
   */
  takeoverKin?: TakeoverKin;
  /**
   * Kin tolerance. "growth": |mu_s - mu_w| <= tol and |sigma_s - sigma_w| <= tol >> 2.
   * "genome": number of differing genome words <= tol (0..TAKEOVER_GENOME_WORDS). Absent = 0.
   */
  takeoverTol?: number;

  /**
   * Declared cells (cells sandbox; absent = RULE_VERSION 1): every
   * `cellPeriod` steps a host-side pass (applyCellPass in @bl/sim-ref) gives
   * each connected body of one lineage id its own id, the heaviest keeping
   * the old one, and mutates each new daughter with probability
   * `cellMutProb` / 2^32. Set together, and only with mutRate 0: a genome
   * then changes at a cell's birth and nowhere else.
   */
  cellPeriod?: number;
  cellMutProb?: number;
  /**
   * Heritable kernel shape (cells sandbox; absent = RULE_VERSION 1). The
   * kernel is split into rings (see buildShapeKernel in kernel.ts): the
   * RULE_VERSION 1 taps inside and outside half the kernel radius, plus a far
   * shell out to `shapeReach` when that exceeds kernelRadius. Bytes 1..3 of a
   * genome's PARAM1 are signed offsets from the neutral ring weights
   * (64, 64, 0); a cell's kernel density is the weighted mean of its genome's
   * ring means, and mutation gains one slot per ring. A genome whose ring
   * bytes are all zero has exactly the RULE_VERSION 1 density.
   */
  shapeReach?: number;
  /**
   * Recurring injury (exploratory sandbox, docs/sandbox-ownership.md). Absent =
   * RULE_VERSION 1. On every step with (step + 1) % injuryPeriod === 0, each
   * cell is a wound centre with probability injuryProb / 2^32 (counter PRNG,
   * stream RND.INJURY), and react ends by lesioning every cell within
   * injuryRadius (Euclidean, wrapping inside its tile) of a centre exactly as
   * `applyLesion` does: B and P become waste C, their excess chemical energy
   * and the free pool E leave as heat, motility resets and the lineage is
   * cleared. Matter is conserved and the energy ledger closes. The three keys
   * are set together; optional and absent from `defaultConfig()` for the same
   * hashing reason as `adhesion`.
   */
  injuryPeriod?: number;
  /** Wound disc radius in cells, 0..INJURY_MAX_RADIUS and at most maxLesionRadius(cfg). */
  injuryRadius?: number;
  /** Per-cell probability of being a wound centre at an injury step, as a numerator over 2^32 (1..2^32-1). */
  injuryProb?: number;
  /**
   * Polymer shell (polymer-world line, optional, valid only with the three injury
   * keys; integer 1..65535). At an injury step a wounded cell whose polymer, after
   * the passive decays, is at least `injuryShell` loses exactly that much polymer
   * to waste C (heat += injuryShell * (eP - eC)) and keeps its B, E, motility and
   * lineage; a cell with less polymer is lesioned as above. Absent = every wound
   * is a lesion. Absent from `defaultConfig()` so existing configs hash identically.
   */
  injuryShell?: number;

  /**
   * lightMode "sweep" (a rotating planet): the sun's meridian crosses each
   * tile along x once every `dayPeriod` steps, and light falls off linearly
   * with circular x-distance from it, from lightBase + lightAmp at the
   * meridian to lightBase at the antipode. The spatial mean is about the
   * gradient mode's, so the two differ mainly in that the light moves. Absent
   * or 0: the sun stands still at x = 0 (the matched static control).
   *
   * Optional and absent by default for the same reason `migrationPeriod` is:
   * a config without it hashes exactly as before this feature existed.
   * `validateConfig` requires dayPeriod * tileW < 2^32 so the sun's position
   * `(step % dayPeriod) * tileW / dayPeriod` fits in u32 on both backends.
   */
  dayPeriod?: number;

  /**
   * Sandbox: multiplies the sensed signal gradient (SGX, SGY) before the
   * existing /4 and the clamp to +-127. At the default settings a neighbour
   * difference below 8 reads as nothing to the int8 controller. Absent means 1,
   * which is the original sensor exactly. Bounded by 127 so
   * (Se - Sw) * signalGain stays below 2^31 with Se, Sw capped at 2^24 - 1.
   * Optional and absent by default for the same reason `migrationPeriod` is.
   */
  signalGain?: number;

  /**
   * lightMode "sweep" only (sandbox): a wandering sun. The meridian is offset
   * by wanderAmp * tri(step / wanderPeriod) cells, where tri rises 0 -> 1 over
   * the first half of each period and falls back over the second, quantised
   * to 1/256. On top of the dayPeriod rotation (or alone, with dayPeriod 0)
   * the sun's velocity alternates each half-period, e.g. reverses. Absent or
   * 0: no wander. Optional and absent by default like `migrationPeriod`.
   */
  wanderPeriod?: number;
  /** Wander amplitude in cells (see `wanderPeriod`). */
  wanderAmp?: number;

  /**
   * Capability genes (the game kernel line, docs/evolution-game-brainstorm-2026-10-16.md "Gene
   * v0"; absent = RULE_VERSION 1). The gene byte is byte 3 of a genome's PARAM1 (`GENE_SHIFT`,
   * `GENE_BIT`), zero in every founder. Each gene gates one reaction: "decomp" has one gene,
   * decomposition (bit 0); "ladder" has two, decomposition (bit 0) and polymer building (bit 1).
   * A living cell without a gene skips its reaction and leaves that output out of the catalysis
   * work sum (the machinery is not there to pay for); a cell with it runs the reaction as
   * RULE_VERSION 1 does, and every carried gene pays `kGene` / 65,536 of the cell's B per step in
   * E on top of kMaint (one RND.GENE draw, the term times the number carried). A mutation event
   * first draws RND.GENE_FLIP: below `geneFlip` / 2^32 it flips one of the set's gene bits (gain
   * or loss) instead of nudging a weight. The three keys are set
   * together; exclusive with `shapeReach` (byte 3 is its far-ring offset) and with `neutral`
   * (the reference genome has no genes, so none could ever be gained). Optional and absent from
   * `defaultConfig()` for the same hashing reason as `adhesion`: every config without them steps
   * and hashes exactly as before.
   */
  genes?: GeneSet;
  /** Maintenance per carried gene, /65536 of B per step (0..65535), when `genes` is set. */
  kGene?: number;
  /** Share of mutation events that flip a gene bit, /2^32 (0..2^32-1), when `genes` is set. */
  geneFlip?: number;
  /**
   * Gene v2 (docs/evolution-game-brainstorm-2026-10-16.md "Gene v2"): a floor (0..127) on the
   * rectified BUILD output of a cell that carries the build gene, in its building capacity and its
   * catalysis work term, so a carrier builds whether or not its weights say so. Non-carriers and
   * the decomposition gene are unchanged. Only with `genes`, and only the "ladder" set has the
   * build gene, so under "decomp" it is accepted and changes nothing; absent or 0 is Gene v1 to
   * the bit, and the floored output is still <= 127, so no bound changes.
   */
  geneDrive?: number;
  /**
   * Fern probe (docs/rules.md "Fern probe"; exploratory; CPU reference and GPU, golden cases fern*). Shaded
   * abiotic recycling: the light the C -> A recycling line uses becomes floor(L * K / (K + m)), m the
   * cell's capped post-transport B + P, so a dense mat's interior recycles little and starves. Integer
   * 1..65535; 2D only. Absent from `defaultConfig()` for the same hashing reason as `adhesion`.
   */
  abioShadeK?: number;
  /**
   * Fern probe, like `abioShadeK`. Polymer pinning: after flow's clamp each displacement
   * component d becomes d * K / (K + min(P, 16383)), truncating toward zero, so polymer-rich cells
   * barely move. Integer 1..65535; 2D only. Absent from `defaultConfig()`.
   */
  polyPinK?: number;
  /**
   * Heritable pin strength (docs/rules.md "Fern probe"; exploratory). With it, a cell's pin constant is
   * clamp(polyPinK + o, 1, 65535), o the signed byte 1 of its genome's PARAM1 (0 in empty cells and in every
   * genome made without the key), and mutation gains this many extra slots (after the motility gain), each
   * nudging o by the quarter step sigma uses, kept in max(-127, 1 - polyPinK)..127. Integer 1..255 (more slots
   * = the pin gene mutates more often). Only with `polyPinK`; 2D only; exclusive with `shapeReach` and `scales`
   * (the same byte). Absent from `defaultConfig()`.
   */
  polyPinGene?: number;
  /**
   * Scales probe (docs/rules.md "Scales probe"; exploratory, CPU reference only, the GPU refuses it). The growth
   * response is evaluated at `scales` distances: octave j samples the RULE_VERSION 1 kernel's taps at (dx << j,
   * dy << j), so radii R, 2R (and 4R), and U is the truncated weighted mean of the octaves' G values. The weights are
   * heritable: bytes 1..3 of PARAM1 are signed offsets from `scaleWeights` (as `shapeReach` offsets its rings), one
   * mutation slot per octave. Integer 2 or 3; 2D only; exclusive with `shapeReach` and `genes` (the same bytes).
   * Absent from `defaultConfig()` for the same hashing reason as `adhesion`.
   */
  scales?: number;
  /**
   * The scales probe's default octave weights (one byte each, `scales` of them, the first >= 1): what empty cells,
   * the neutral shadow and a genome with zero offsets express. Only with `scales`; absent = SCALE_BASE each.
   */
  scaleWeights?: number[];
  /**
   * The slab (rung 1b, docs/3d-rung1b-plan-2026-10-23.md): present, the world is one tileW x tileH tile that is
   * `tileD` layers deep (a multiple of 4 up to 32, or 64 for the jar; x and y wrap, z is closed), run by the slab rules (RefSim3 / GpuSim3) with the
   * 49-word genome of layout3d.ts. Absent from `defaultConfig()`, so every 2D config hashes as before.
   * Set together with `lightK`; `validateSlab` lists what a slab cannot combine with.
   */
  tileD?: number;
  /** Slab light shading half-saturation: T(m) = floor(256 * lightK / (lightK + m)) per layer. Slab only; set with `tileD`. */
  lightK?: number;
  /**
   * Slab levers (step A2 of docs/3d-expansion-plan-2026-11-15.md; docs/rules.md, "Optional slab levers"), all optional and
   * absent from `defaultConfig()`. `sinkShift` (1..16): each step a cell above the floor sends `C / 2^sinkShift` of its waste
   * (stochastic rounding) to the cell below. `floorDecay` (0..65535, /65536): floor waste decays to nutrient, the energy
   * difference leaving as heat. `upwellPeriod` (1..2^31-1) with `upwellShift` (1..16): every `upwellPeriod` steps each cell
   * exchanges `1 / 2^upwellShift` of its A and kept C with its mirror cell `(x, y, D - 1 - z)`.
   */
  sinkShift?: number;
  floorDecay?: number;
  upwellPeriod?: number;
  upwellShift?: number;
}

/** Draw slots of the slab levers and of `rpsMutate` (docs/3d-rung1b-step-spec.md section 17); drawn only when their key is set. */
export const RND3_LEVER = { RPS_FLIP: 41, SINK: 42, FLOOR: 43, UPWELL_A: 44, UPWELL_C: 45 } as const;
/** Within an `rpsMutate` event, the share (in 1/256 of `which & 0xff`) that flips a mask bit; the rest relabel the type. */
export const RPS_EDGE_SHARE = 128;

/**
 * The named gene sets of WorldConfig.genes: "decomp" has one gene, decomposition (GENE_BIT.DECOMP);
 * "ladder" has two, decomposition and polymer building (GENE_BIT.BUILD).
 */
export type GeneSet = "decomp" | "ladder";
export const GENE_SETS: readonly GeneSet[] = ["decomp", "ladder"];
/** Gainable genes in a gene set (the bits the flip mutation may touch, contiguous from bit 0). */
export function geneCount(c: Pick<WorldConfig, "genes">): number {
  return c.genes === "decomp" ? 1 : c.genes === "ladder" ? 2 : 0;
}
/**
 * A gene set's masks in the PARAM1 word (already shifted by GENE_SHIFT): `set` is all of its bits,
 * `decomp` and `build` the bit gating each reaction, 0 when the set lacks that gene. Without
 * `genes` every mask is 0, so a gate `mask === 0 || (word & mask) !== 0` is always open.
 */
export function geneMasks(c: Pick<WorldConfig, "genes">): { set: number; decomp: number; build: number } {
  const count = geneCount(c);
  const bit = (b: number) => (count > b ? (1 << (GENE_SHIFT + b)) >>> 0 : 0);
  return { set: (((1 << count) - 1) << GENE_SHIFT) >>> 0, decomp: bit(GENE_BIT.DECOMP), build: bit(GENE_BIT.BUILD) };
}

export type TakeoverKin = "lineage" | "growth" | "genome";
/** Genome words the "genome" kin test compares: PARAM0, PARAM1 and the NN weight words (GENOME_CHANNELS - G.PARAM0). */
export const TAKEOVER_GENOME_WORDS = 42;

/**
 * Bit layout for a namespaced LIN_LO (see `WorldConfig.ringNamespace`): the
 * top `RING_NAMESPACE_BITS` bits hold the ring member's namespace, the rest
 * hold the founder/mutation-cell index LIN_LO always encoded before
 * namespacing existed. 10 bits comfortably covers a metapopulation ring (the
 * coordinator caps `seeds` at 1000 per experiment); the remaining 22 bits
 * cover any preset in use today (all well under `2 ** 22` cells) and are
 * enforced as a hard cap on a *namespaced* config's `cellCount` specifically
 * (see `validateConfig`) — an unnamespaced config keeps the unrelated,
 * looser `2 ** 24` cap `cellCount(c) > 1 << 24` already checks.
 */
export const RING_NAMESPACE_BITS = 10;
export const RING_CELL_BITS = 32 - RING_NAMESPACE_BITS;
export const RING_CELL_MASK = (1 << RING_CELL_BITS) - 1;
export const MAX_RING_NAMESPACE = (1 << RING_NAMESPACE_BITS) - 1;

/**
 * Packs a founder/mutation's raw LIN_LO (`< 2 ** RING_CELL_BITS` for a
 * namespaced config — `validateConfig` enforces this via `cellCount`) with
 * `cfg.ringNamespace`. Returns `raw` completely unchanged when `ringNamespace`
 * is absent (the default for every config that predates this field), so
 * every existing checkpoint/golden hash is byte-for-byte unaffected. The CPU
 * reference (packages/sim-ref) and WGSL kernels
 * (packages/sim-gpu/src/shaders.ts) both mint LIN_LO through this exact
 * formula — the GPU side inlines the identical arithmetic in WGSL (which
 * can't import a TS function), importing `RING_CELL_BITS`/`RING_CELL_MASK`
 * from here so the bit widths are the one shared source of truth.
 */
export function packLineageLo(cfg: { ringNamespace?: number }, raw: number): number {
  if (cfg.ringNamespace === undefined) return raw >>> 0;
  return (((cfg.ringNamespace & MAX_RING_NAMESPACE) << RING_CELL_BITS) | (raw & RING_CELL_MASK)) >>> 0;
}

/**
 * The largest `raw` value `packLineageLo` can pack without silently
 * truncating it (`raw & RING_CELL_MASK` wraps modulo `2 ** RING_CELL_BITS`
 * otherwise, which is exactly how two founders can collide onto the same
 * lineage id -- review P3). A mutation's own `raw` (a cell index) is already
 * bounded by this via `validateConfig`'s `cellCount` check, but a founder's
 * `raw` (`founderIndex + 1`, from `InitSpec.founders.length` -- see
 * `buildWorld` in world.ts) is a *separate* input `validateConfig` never
 * sees, so callers that mint a raw id from something other than a cell index
 * must check it against this themselves before calling `packLineageLo`.
 */
export function maxPackableRaw(cfg: { ringNamespace?: number }): number {
  return cfg.ringNamespace === undefined ? 0xffffffff : RING_CELL_MASK;
}

/** `kAdhesion` when `adhesion` is enabled but `kAdhesion` itself is not set. */
export const DEFAULT_K_ADHESION = 64;

export function defaultConfig(overrides: Partial<WorldConfig> = {}): WorldConfig {
  return {
    ruleVersion: RULE_VERSION,
    seed: 1,
    tileW: 256,
    tileH: 256,
    tilesX: 1,
    tilesY: 1,
    eA: 0,
    eB: 10,
    eC: 2,
    eP: 12,
    massUnit: 256,
    kernelRadius: 9,
    thetaMass: 512,
    dtQ: 51,
    spread: 8,
    defaultMu: 154,
    defaultSigma: 24,
    diffA: 200,
    diffC: 200,
    diffS: 150,
    gateK: 64,
    kCatHalf: 128,
    kPhoto: 160,
    kResp: 128,
    kDecomp: 96,
    kGrow: 128,
    kBuild: 64,
    kEmit: 64,
    kCost: 64,
    kMaint: 200,
    kPDecay: 66,
    kBDecay: 20,
    kELeak: 330,
    kSDecay: 1300,
    kAbio: 400,
    mutRate: 429_497,
    mutStep: 24,
    lightMode: "gradient",
    lightBase: 40,
    lightAmp: 200,
    seasonPeriod: 0,
    seasonAmp: 0,
    eventCap: 1 << 16,
    neutral: false,
    motility: true,
    // migrationPeriod/migrantCount, pondPeriod/pondK/pondArm, pondDeath/pondExport and pondScore deliberately absent here — see their docs on WorldConfig.
    ...overrides,
  };
}

export const worldW = (c: WorldConfig) => c.tileW * c.tilesX;
export const worldH = (c: WorldConfig) => c.tileH * c.tilesY;
export const cellCount = (c: WorldConfig) => worldW(c) * worldH(c) * (c.tileD ?? 1);

/** True when the config is a slab (WorldConfig.tileD present). */
export const isSlab = (c: Pick<WorldConfig, "tileD">): boolean => c.tileD !== undefined;

/** Genome words per cell: 44 for a 2D config, 49 for a slab. */
export const genomeChannels = (c: Pick<WorldConfig, "tileD">): number => (c.tileD !== undefined ? GENOME_CHANNELS3 : GENOME_CHANNELS);

/** Numeric view of the config used for WGSL constants and validation. */
export function lightModeId(m: LightMode): number {
  return m === "uniform" ? 0 : m === "gradient" ? 1 : m === "patches" ? 2 : 3;
}

/**
 * Arithmetic-safety bounds. Every intermediate product in the rules is proved
 * to fit in u32/i32 under these limits (see docs/rules.md, "Bounds"):
 *  - total world matter <= MATTER_MAX, so every matter channel and every
 *    per-reaction amount is <= 2^26;
 *  - energy ladder values <= 31, so amount x energy gap < 2^31;
 *  - free energy E and signal S per cell are capped at POOL_MAX; excess is
 *    exported as heat, which keeps the ledger exact.
 */
export const MATTER_MAX = 2 ** 26;
export const POOL_MAX = 2 ** 28;
/** The slab's per-cell cap on E and S: transport sums up to 27 sources (docs/3d-rung1b-plan-2026-10-23.md section 4). */
export const POOL_MAX3 = 2 ** 27;
/** Cumulative ledger ceiling for accepted states; steps that would cross 2^64 raise an overflow flag. */
export const LEDGER_MAX = 1n << 63n;
/** Last step index that can be taken; lineage ids use step + 1 as a u32. */
export const MAX_STEP = 0xffff_fff0;

type Range = [number, number];
const RANGES: Partial<Record<keyof WorldConfig, Range>> = {
  seed: [0, 0xffffffff],
  tileW: [8, 4096],
  tileH: [8, 4096],
  tilesX: [1, 256],
  tilesY: [1, 256],
  eA: [0, 31],
  eB: [0, 31],
  eC: [0, 31],
  eP: [0, 31],
  massUnit: [16, 4096],
  kernelRadius: [2, 16],
  thetaMass: [1, 2048],
  dtQ: [0, 1024],
  spread: [0, 32],
  defaultMu: [0, 4095],
  defaultSigma: [1, 1023],
  diffA: [0, 256],
  diffC: [0, 256],
  diffS: [0, 256],
  gateK: [1, 65535],
  kCatHalf: [0, 65535],
  kPhoto: [0, 4096],
  kResp: [0, 4096],
  kDecomp: [0, 4096],
  kGrow: [0, 4096],
  kBuild: [0, 4096],
  kEmit: [0, 4096],
  kCost: [0, 65535],
  kMaint: [0, 65535],
  kPDecay: [0, 65535],
  kBDecay: [0, 65535],
  kELeak: [0, 65535],
  kSDecay: [0, 65535],
  kAbio: [0, 65535],
  // Bounded so kAdhesion * gradP (|gradP| <= 4*16383 = 65532, see poly() in
  // packages/sim-ref/src/step.ts) stays far under 2^31, matching the same
  // margin as the existing alpha * gradM term in flow().
  kAdhesion: [0, 1024],
  mutRate: [0, 0xffffffff],
  mutStep: [1, 127],
  lightBase: [0, 255],
  lightAmp: [0, 255],
  seasonPeriod: [0, 8_000_000],
  seasonAmp: [0, 255],
  eventCap: [1, 1 << 22],
};
/** Bounds for migrationPeriod/migrantCount, checked explicitly in `validateConfig` (see WorldConfig's doc on why they're not in `RANGES`/the generic per-key loop). */
const MIGRATION_PERIOD_RANGE: Range = [0, 8_000_000];
const MIGRANT_COUNT_RANGE: Range = [0, 4096];
/** Bounds for pondPeriod/pondK, checked explicitly in `validateConfig` like migration's. A pond is a 64 x 64 tile, so k <= 64. */
const POND_PERIOD_RANGE: Range = [1, MAX_STEP];
const POND_K_RANGE: Range = [1, 64];
/** Bounds for pondDeath (a probability in 1/65,536) and pondExport (a Chebyshev distance on the 64-torus is at most 32). */
const POND_DEATH_RANGE: Range = [1, 65_536];
const POND_EXPORT_RANGE: Range = [1, 32];
const POND_ARMS: readonly PondArm[] = ["scaf", "rand", "cont", "nat", "shuf", "breed"];
/**
 * The measures a pond score is built from (the breeder, wild sandbox; `pondTermValues` in ponds.ts computes them, and
 * they live here because ponds.ts imports this module). Each is a nonnegative integer measure of one pond on one
 * pre-cycle snapshot:
 * - "mass": bound mass, v1's trait (`pondTraits`);
 * - "drive": moving mass, the bound mass of each living cell at the census support threshold times the size of the
 *   motility term flow adds to its displacement (`pondDrives`);
 * - "reach": bound mass in the pond's export zone at Chebyshev distance >= 28 from the landing centre
 *   (`pondExportMasses`), i.e. how much of the packet's descent reached the pond's edge within one cycle;
 * - "seed": the expected bound mass of a packet drawn from the pond, which decides whether the pond it founds lasts
 *   (`pondSeeds`);
 * - "body": the size, in 1/256 cell, of the body a unit of the pond's bound mass sits in (`pondBodies`).
 */
export const POND_TERMS = ["mass", "drive", "reach", "seed", "body"] as const;
export type PondTerm = (typeof POND_TERMS)[number];
/**
 * What the breeder ranks ponds by (config key `pondScore`; `pondScores` in ponds.ts): one term, whose value is the
 * score, or two or more distinct terms joined by "+" ("drive+seed+body"), a combined score under which a pond is as
 * good as its worst term -- its score is the smallest, over the terms, of the number of ponds it beats on that term.
 */
export type PondScore = PondTerm | `${PondTerm}+${string}`;

/** The terms of a `pondScore`, in its order. Throws unless it is one term or distinct terms joined by "+". */
export function pondScoreTerms(score: unknown): PondTerm[] {
  const terms = typeof score === "string" ? score.split("+") : [];
  if (!terms.length || terms.some((t) => !(POND_TERMS as readonly string[]).includes(t)) || new Set(terms).size !== terms.length)
    throw new Error(`pondScore must be one of ${POND_TERMS.join(", ")}, or distinct ones joined by "+", got ${JSON.stringify(score)}`);
  return terms as PondTerm[];
}
const DAY_PERIOD_RANGE: Range = [0, 8_000_000];

export function validateConfig(c: WorldConfig): string[] {
  const errs: string[] = [];
  if (c === null || typeof c !== "object") return ["config must be an object"];
  const defaults = defaultConfig();
  for (const k of Object.keys(defaults) as (keyof WorldConfig)[]) {
    const v = c[k];
    const want = typeof defaults[k];
    if (typeof v !== want) {
      errs.push(`${k} must be a ${want}`);
      continue;
    }
    const r = RANGES[k];
    if (r && (!Number.isInteger(v) || (v as number) < r[0] || (v as number) > r[1])) errs.push(`${k} must be an integer in ${r[0]}..${r[1]}`);
  }
  // adhesion/kAdhesion are optional (see WorldConfig) and so are not in
  // defaultConfig()'s keys above; validate them only when present, since a
  // missing key is a valid, meaningful value (off / DEFAULT_K_ADHESION).
  if (c.adhesion !== undefined && typeof c.adhesion !== "boolean") errs.push("adhesion must be a boolean");
  if (c.kAdhesion !== undefined) {
    const r = RANGES.kAdhesion!;
    if (typeof c.kAdhesion !== "number" || !Number.isInteger(c.kAdhesion) || c.kAdhesion < r[0] || c.kAdhesion > r[1])
      errs.push(`kAdhesion must be an integer in ${r[0]}..${r[1]}`);
  }
  if (errs.length) return errs;
  if (c.ruleVersion !== RULE_VERSION) errs.push(`ruleVersion ${c.ruleVersion} != ${RULE_VERSION}`);
  if (!["uniform", "gradient", "patches", "sweep"].includes(c.lightMode)) errs.push("lightMode must be uniform, gradient, patches or sweep");
  if (c.tileW % 8 !== 0 || c.tileH % 8 !== 0) errs.push("tile dimensions must be multiples of 8");
  if (c.kernelRadius * 2 + 1 > Math.min(c.tileW, c.tileH)) errs.push("kernel larger than tile");
  if (cellCount(c) > 1 << 24) errs.push("world larger than 2^24 cells");
  if (!(c.eB > c.eC && c.eC >= c.eA && c.eP > c.eB)) errs.push("energy ladder must satisfy eP > eB > eC >= eA");
  if ((c.massUnit & (c.massUnit - 1)) !== 0) errs.push("massUnit must be a power of two");
  if (c.lightBase + c.lightAmp + c.seasonAmp > 255) errs.push("light must stay within 0..255");
  // Optional fields, so checked explicitly rather than through the generic loop above
  // (see WorldConfig's doc on migrationPeriod for why they're not in `defaultConfig`/`RANGES`).
  for (const [key, range] of [
    ["migrationPeriod", MIGRATION_PERIOD_RANGE],
    ["migrantCount", MIGRANT_COUNT_RANGE],
    ["ringNamespace", [0, MAX_RING_NAMESPACE] as Range],
    ["dayPeriod", DAY_PERIOD_RANGE],
    ["signalGain", [1, 127] as Range],
    ["wanderPeriod", [0, 8_000_000] as Range],
    ["wanderAmp", [0, 4096] as Range],
    ["pondPeriod", POND_PERIOD_RANGE],
    ["pondK", POND_K_RANGE],
    ["pondDeath", POND_DEATH_RANGE],
    ["pondExport", POND_EXPORT_RANGE],
    ["tileD", [4, 64] as Range],
    ["lightK", [1, 65536] as Range],
    ["abioShadeK", [1, 65535] as Range],
    ["polyPinK", [1, 65535] as Range],
    ["polyPinGene", [1, 255] as Range],
  ] as const) {
    const v = c[key];
    if (v === undefined) continue;
    if (!Number.isInteger(v) || v < range[0] || v > range[1]) errs.push(`${key} must be an integer in ${range[0]}..${range[1]}`);
  }
  if (c.pondArm !== undefined && !POND_ARMS.includes(c.pondArm)) errs.push("pondArm must be scaf, rand, cont, nat, shuf or breed");
  const pondKeys = [c.pondPeriod, c.pondK, c.pondArm].filter((v) => v !== undefined).length;
  if (pondKeys !== 0 && pondKeys !== 3) errs.push("pondPeriod, pondK and pondArm must be set together");
  // The current's keys go with its arms, both required there and neither anywhere else.
  const current = c.pondArm === "nat" || c.pondArm === "shuf";
  for (const key of ["pondDeath", "pondExport"] as const) {
    if (current && c[key] === undefined) errs.push(`${key} is required when pondArm is nat or shuf`);
    if (!current && c[key] !== undefined) errs.push(`${key} may be set only when pondArm is nat or shuf`);
  }
  // The breeder's score goes with arm breed (required) and its controls scaf and rand (optional), and with nothing else.
  if (c.pondScore !== undefined) {
    try {
      pondScoreTerms(c.pondScore);
    } catch {
      errs.push(`pondScore must be one of ${POND_TERMS.join(", ")}, or distinct ones joined by "+"`);
    }
  }
  if (c.pondArm === "breed" && c.pondScore === undefined) errs.push("pondScore is required when pondArm is breed");
  if (c.pondScore !== undefined && c.pondArm !== "breed" && c.pondArm !== "scaf" && c.pondArm !== "rand") errs.push("pondScore may be set only when pondArm is breed, scaf or rand");
  if (errs.length) return errs;
  const migrationPeriod = c.migrationPeriod ?? 0;
  const migrantCount = c.migrantCount ?? 0;
  if (migrationPeriod > 0 && c.tilesX * c.tilesY < 2) errs.push("migrationPeriod > 0 requires at least 2 tiles (tilesX * tilesY > 1)");
  if (migrationPeriod > 0 && migrantCount < 1) errs.push("migrationPeriod > 0 requires migrantCount >= 1");
  // migration.ts assigns each migrant slot a unique within-tile offset (linear
  // probing over the tile's own cells); more slots than cells in a tile could
  // never all be unique.
  if (migrationPeriod > 0 && migrantCount > c.tileW * c.tileH) errs.push("migrantCount must be at most tileW * tileH (offsets must be unique within a tile)");
  // A namespaced LIN_LO reserves its top RING_NAMESPACE_BITS bits for
  // ringNamespace, leaving only RING_CELL_BITS for the founder/mutation-cell
  // index packLineageLo packs in -- every cell index (and founder index) must
  // fit in that narrower range, or two different cells could pack to the same
  // LIN_LO (a real, not just cosmetic, collision).
  if ((c.dayPeriod ?? 0) * c.tileW > 0xffffffff) errs.push("dayPeriod * tileW must be below 2^32");
  if (c.ringNamespace !== undefined && cellCount(c) > 1 << RING_CELL_BITS) errs.push(`a namespaced config (ringNamespace set) must have cellCount at most 2^${RING_CELL_BITS}`);
  // The pond cycle (see WorldConfig's pondPeriod): ponds are the protocol's
  // 64 x 64 tiles, D = max(1, floor(R / 4)) donors need R >= 4 ponds, and each
  // pond's matter must stay its own -- so no tile migration and no
  // metapopulation ring (the runner rejects an immigrant state as well).
  if (c.pondPeriod !== undefined) {
    if (c.tileW !== 64 || c.tileH !== 64) errs.push("a pond config (pondPeriod set) must have 64x64 tiles");
    if (c.tilesX * c.tilesY < 4) errs.push("a pond config (pondPeriod set) must have at least 4 ponds (tilesX * tilesY >= 4)");
    if (migrationPeriod > 0) errs.push("a pond config (pondPeriod set) cannot migrate between tiles (migrationPeriod > 0)");
    if (c.ringNamespace !== undefined) errs.push("a pond config (pondPeriod set) cannot be a metapopulation member (ringNamespace set)");
  }
  errs.push(...validateTakeover(c));
  errs.push(...validateInjury(c));
  errs.push(...validateShape(c));
  errs.push(...validateCells(c));
  errs.push(...validateGenes(c));
  errs.push(...validateSlab(c));
  errs.push(...validateRps(c));
  errs.push(...validateLevers(c));
  errs.push(...validateScales(c));
  if (c.polyPinGene !== undefined) {
    if (c.polyPinK === undefined) errs.push("polyPinGene is set only with polyPinK");
    if (c.shapeReach !== undefined || c.scales !== undefined) errs.push("polyPinGene is exclusive with shapeReach and scales (both use PARAM1 byte 1)");
    if (isSlab(c)) errs.push("polyPinGene is not defined for a slab (tileD set)");
  }
  // The fern probe's keys have no slab rule (RefSim3 would ignore them).
  for (const key of FERN_KEYS) if (c[key] !== undefined && isSlab(c)) errs.push(`${key} is not defined for a slab (tileD set)`);
  return errs;
}

/** The fern probe's optional keys (docs/rules.md "Fern probe"): CPU reference only, refused by the GPU simulator. */
export const FERN_KEYS = ["abioShadeK", "polyPinK"] as const satisfies readonly (keyof WorldConfig)[];

/** The scales probe's optional keys (docs/rules.md "Scales probe"): CPU reference only, refused by the GPU simulator. */
export const SCALE_KEYS = ["scales", "scaleWeights"] as const satisfies readonly (keyof WorldConfig)[];
/** Default weight of every octave under WorldConfig.scales (room for mutStep-sized nudges either way). */
export const SCALE_BASE = 64;

/** The scales probe's default octave weights, three entries (the third 0 when `scales` is 2); [] without the key. */
export function scaleWeightsOf(c: Pick<WorldConfig, "scales" | "scaleWeights">): number[] {
  if (c.scales === undefined) return [];
  const w = c.scaleWeights ?? Array.from({ length: c.scales }, () => SCALE_BASE);
  return [w[0], w[1], c.scales > 2 ? w[2] : 0];
}

function validateScales(c: WorldConfig): string[] {
  if (c.scales === undefined) return c.scaleWeights === undefined ? [] : ["scaleWeights is set only with scales"];
  const errs: string[] = [];
  if (c.scales !== 2 && c.scales !== 3) return ["scales must be 2 or 3"];
  // The widest octave's taps reach (kernelRadius << (scales - 1)) and must not wrap onto themselves.
  if ((c.kernelRadius << (c.scales - 1)) * 2 + 1 > Math.min(c.tileW, c.tileH)) errs.push(`scales ${c.scales} needs (kernelRadius << ${c.scales - 1}) * 2 + 1 <= min(tileW, tileH)`);
  const w = c.scaleWeights;
  if (w !== undefined) {
    const byte = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 255;
    if (!Array.isArray(w) || w.length !== c.scales || !w.every(byte)) errs.push("scaleWeights must be `scales` integers in 0..255");
    else if (w[0] < 1) errs.push("scaleWeights[0] must be at least 1 (the weights' sum is never zero)");
  }
  if (c.shapeReach !== undefined) errs.push("scales and shapeReach are exclusive (both use PARAM1 bytes 1..3)");
  if (c.genes !== undefined) errs.push("scales and genes are exclusive (both use PARAM1 byte 3)");
  for (const key of SCALE_KEYS) if (c[key] !== undefined && isSlab(c)) errs.push(`${key} is not defined for a slab (tileD set)`);
  return errs;
}

/** The slab levers (WorldConfig.sinkShift ...): slab only, integer ranges, the two upwelling keys together. */
function validateLevers(c: WorldConfig): string[] {
  const errs: string[] = [];
  const keys = [["sinkShift", 1, 16], ["floorDecay", 0, 65535], ["upwellPeriod", 1, 2 ** 31 - 1], ["upwellShift", 1, 16]] as const;
  for (const [key, lo, hi] of keys) {
    const v = c[key];
    if (v === undefined) continue;
    if (!isSlab(c)) errs.push(`${key} is a slab lever (tileD set)`);
    if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > hi) errs.push(`${key} must be an integer in ${lo}..${hi}`);
  }
  if ((c.upwellPeriod === undefined) !== (c.upwellShift === undefined)) errs.push("upwellPeriod and upwellShift are set together");
  return errs;
}

/**
 * Keys a slab may not set: each is a 2D-only mechanism with no slab rule in v1. The other 2D keys a slab admits
 * (lightBase, lightAmp, seasonPeriod, seasonAmp, eventCap, motility, signalGain, neutral) are deliberate: they
 * are slab rules too (seasons act on uniform and gradient light), so M1 and M2 must implement them, not reject them.
 */
export const SLAB_EXCLUDED_KEYS = [
  "migrationPeriod", "migrantCount", "ringNamespace", "pondPeriod", "pondK", "pondArm", "pondDeath", "pondExport", "pondScore",
  "takeover", "takeoverKin", "takeoverTol", "cellPeriod", "cellMutProb", "shapeReach", "injuryPeriod", "injuryRadius", "injuryProb",
  "adhesion", "kAdhesion", "genes", "kGene", "geneFlip", "wanderPeriod", "wanderAmp", "dayPeriod",
] as const satisfies readonly (keyof WorldConfig)[];

function validateSlab(c: WorldConfig): string[] {
  if (c.tileD === undefined && c.lightK === undefined) return [];
  if (c.tileD === undefined || c.lightK === undefined) return ["tileD and lightK are set together"];
  const errs: string[] = [];
  if (c.tileD % 4 !== 0) errs.push("tileD must be a multiple of 4");
  // The jar (docs/3d-rung2-plan-2026-10-23.md): 64 is allowed beside 4..32. Every slab bound is per cell or per
  // neighbourhood, and the light pass walks a column one layer at a time, so none depends on D (docs/rules.md, the slab).
  if (c.tileD > 32 && c.tileD !== 64) errs.push("tileD above 32 must be 64 (the jar)");
  if (c.tilesX !== 1 || c.tilesY !== 1) errs.push("a slab (tileD set) is one tile: tilesX and tilesY must be 1");
  if (c.kernelRadius !== 3) errs.push("a slab (tileD set) needs kernelRadius 3");
  if (c.lightMode !== "uniform" && c.lightMode !== "gradient") errs.push("a slab (tileD set) needs lightMode uniform or gradient");
  for (const key of SLAB_EXCLUDED_KEYS) if (c[key] !== undefined) errs.push(`${key} is not defined for a slab (tileD set)`);
  return errs;
}

function validateGenes(c: WorldConfig): string[] {
  const keys = [c.genes, c.kGene, c.geneFlip];
  if (keys.every((k) => k === undefined)) return c.geneDrive === undefined ? [] : ["geneDrive is set only with genes"];
  if (keys.some((k) => k === undefined)) return ["genes, kGene and geneFlip are set together"];
  const errs: string[] = [];
  if (!GENE_SETS.includes(c.genes as GeneSet)) errs.push(`genes must be one of ${GENE_SETS.join(", ")}`);
  const int = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
  // Bounded like kMaint: mulFrac(B, kGene, 16) is exact for kGene < 2^16 and B <= MATTER_MAX.
  if (!int(c.kGene, 0, 65535)) errs.push("kGene must be an integer in 0..65535");
  if (!int(c.geneFlip, 0, 2 ** 32 - 1)) errs.push("geneFlip must be an integer in 0..2^32-1");
  // A floor on a rectified output, so it stays inside the outputs' own 0..127.
  if (c.geneDrive !== undefined && !int(c.geneDrive, 0, 127)) errs.push("geneDrive must be an integer in 0..127");
  if (c.shapeReach !== undefined) errs.push("genes and shapeReach are exclusive (both use PARAM1 byte 3)");
  if (c.neutral) errs.push("genes are not defined with the neutral shadow (the reference genome has none)");
  // Declared cells mutate at a cell's birth through mutateInPlace alone (mutRate 0), so no flip could ever happen.
  if (c.cellPeriod !== undefined || c.cellMutProb !== undefined) errs.push("genes are not defined with declared cells (cellPeriod): their birth mutation never flips a gene");
  return errs;
}

function validateCells(c: WorldConfig): string[] {
  if (c.cellPeriod === undefined && c.cellMutProb === undefined) return [];
  if (c.cellPeriod === undefined || c.cellMutProb === undefined) return ["cellPeriod and cellMutProb are set together"];
  const errs: string[] = [];
  if (!Number.isInteger(c.cellPeriod) || c.cellPeriod < 1 || c.cellPeriod > 2 ** 31 - 1) errs.push("cellPeriod must be an integer in 1..2^31-1");
  if (!Number.isInteger(c.cellMutProb) || c.cellMutProb < 0 || c.cellMutProb > 2 ** 32) errs.push("cellMutProb must be an integer in 0..2^32");
  if (c.mutRate !== 0) errs.push("declared cells need mutRate 0 (genomes change at a cell's birth only)");
  if (c.migrationPeriod || c.pondPeriod !== undefined || c.neutral) errs.push("declared cells are not defined with migration, the pond cycle or the neutral shadow");
  return errs;
}

/** Rings of the heritable-shape kernel: 0 without WorldConfig.shapeReach, 2 without a far ring, else 3. */
export function shapeRings(c: Pick<WorldConfig, "shapeReach" | "kernelRadius">): number {
  return c.shapeReach === undefined ? 0 : c.shapeReach > c.kernelRadius ? 3 : 2;
}

function validateShape(c: WorldConfig): string[] {
  if (c.shapeReach === undefined) return [];
  const maxR = Math.min(SHAPE_MAX_REACH, Math.floor((Math.min(c.tileW, c.tileH) - 1) / 2));
  if (!Number.isInteger(c.shapeReach) || c.shapeReach < c.kernelRadius || c.shapeReach > maxR)
    return [`shapeReach must be an integer in kernelRadius..${maxR} (the far ring must fit inside a tile)`];
  // Below radius 3 the inner ring (|d| < radius / 2) has no taps, and its weight would only dilute the mean.
  if (c.kernelRadius < 3) return ["shapeReach needs kernelRadius >= 3 (the inner ring must have taps)"];
  return [];
}

/** Largest injuryRadius: bounds the per-cell centre scan to (2 * 16 + 1)^2 draws on an injury step. */
export const INJURY_MAX_RADIUS = 16;

function validateInjury(c: WorldConfig): string[] {
  const keys = [c.injuryPeriod, c.injuryRadius, c.injuryProb];
  if (keys.every((k) => k === undefined)) {
    return c.injuryShell === undefined ? [] : ["injuryShell needs injuryPeriod, injuryRadius and injuryProb"];
  }
  if (keys.some((k) => k === undefined)) return ["injuryPeriod, injuryRadius and injuryProb are set together"];
  const errs: string[] = [];
  const int = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
  if (!int(c.injuryPeriod, 1, 2 ** 31 - 1)) errs.push("injuryPeriod must be an integer in 1..2^31-1");
  const maxR = Math.min(INJURY_MAX_RADIUS, Math.floor((Math.min(c.tileW, c.tileH) - 1) / 2));
  if (!int(c.injuryRadius, 0, maxR)) errs.push(`injuryRadius must be an integer in 0..${maxR} (a disc must not wrap onto itself)`);
  if (!int(c.injuryProb, 1, 2 ** 32 - 1)) errs.push("injuryProb must be an integer in 1..2^32-1");
  if (c.injuryShell !== undefined && !int(c.injuryShell, 1, 65535)) errs.push("injuryShell must be an integer in 1..65535");
  return errs;
}

/** Bounds for takeoverTol: mu and sigma are 16-bit genome fields. */
const TAKEOVER_TOL_RANGE: Range = [0, 0xffff];

/**
 * Lossy takeover's u32 bound (see WorldConfig.takeover). A target's transport
 * E is the sum of nine sources' E shares, each source <= POOL_MAX (states are
 * capped), so <= 9 * POOL_MAX, plus the potential energy released by non-kin
 * bound matter, <= (eP - eC) * (incoming B + P) <= (eP - eC) * MATTER_MAX
 * (total world matter). 9 * 2^28 + g * 2^26 < 2^32 needs g <= 27, so a
 * takeover config requires eP - eC <= 27; nothing is clamped.
 */
export const TAKEOVER_MAX_GAP = Math.floor((2 ** 32 - 1 - 9 * POOL_MAX) / MATTER_MAX);

function validateTakeover(c: WorldConfig): string[] {
  const errs: string[] = [];
  if (c.takeover === undefined) {
    if (c.takeoverKin !== undefined || c.takeoverTol !== undefined) errs.push("takeoverKin and takeoverTol require takeover");
    return errs;
  }
  if (c.takeover !== "lossy") errs.push('takeover must be "lossy"');
  if (c.takeoverKin !== undefined && c.takeoverKin !== "lineage" && c.takeoverKin !== "growth" && c.takeoverKin !== "genome") errs.push('takeoverKin must be "lineage", "growth" or "genome"');
  const t = c.takeoverTol;
  if (t !== undefined && (typeof t !== "number" || !Number.isInteger(t) || t < TAKEOVER_TOL_RANGE[0] || t > TAKEOVER_TOL_RANGE[1]))
    errs.push(`takeoverTol must be an integer in ${TAKEOVER_TOL_RANGE[0]}..${TAKEOVER_TOL_RANGE[1]}`);
  else if (c.takeoverKin === "genome" && t !== undefined && t > TAKEOVER_GENOME_WORDS) errs.push(`takeoverTol must be <= ${TAKEOVER_GENOME_WORDS} with "genome" kin`);
  if (c.eP - c.eC > TAKEOVER_MAX_GAP) errs.push(`a takeover config needs eP - eC <= ${TAKEOVER_MAX_GAP} (transport E bound)`);
  return errs;
}

/** Largest lesion radius that keeps a disc inside one tile without wrapping onto itself. */
export function maxLesionRadius(c: WorldConfig): number {
  return Math.floor((Math.min(c.tileW, c.tileH) - 1) / 2);
}

export function clampLesionRadius(c: WorldConfig, r: number): number {
  return Math.max(0, Math.min(Math.floor(r), maxLesionRadius(c)));
}

/** Narrow vacancy-only transfer: mutation operators require a later amendment. */
export function validateRps(c: WorldConfig): string[] {
  const extra = c as WorldConfig & { rpsFlip?: unknown; rpsEdge?: unknown };
  const errors: string[] = [];
  if (extra.rpsFlip !== undefined || extra.rpsEdge !== undefined) errors.push("rpsFlip and rpsEdge are unsupported in the vacancy transfer");
  const keys = [c.rpsTypes, c.rpsRate, c.rpsMin, c.rpsKill];
  if (keys.every(v => v === undefined)) return c.rpsMutate === undefined ? errors : [...errors, "rpsMutate is set only with the vacancy keys"];
  if (keys.some(v => v === undefined)) errors.push("rpsTypes, rpsRate, rpsMin and rpsKill are set together");
  if (!isSlab(c)) errors.push("RPS requires a slab");
  // rpsMutate (docs/rules.md, "Optional slab levers") is the one key that lifts the transfer's mutation-off rule.
  if (c.rpsMutate === undefined && c.mutRate !== 0) errors.push("RPS transfer requires mutRate 0");
  if (c.rpsMutate !== undefined && (typeof c.rpsMutate !== "number" || !Number.isInteger(c.rpsMutate) || c.rpsMutate < 0 || c.rpsMutate > 65536))
    errors.push("rpsMutate must be an integer in 0..65536");
  if (c.rpsKill !== "vacancy") errors.push("rpsKill must be vacancy");
  for (const [key, max] of [["rpsTypes", 8], ["rpsRate", 16384], ["rpsMin", 255]] as const) {
    const v = c[key], min = key === "rpsTypes" ? 3 : key === "rpsMin" ? 1 : 0;
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) errors.push(`${key} must be an integer in ${min}..${max}`);
  }
  return errors;
}
