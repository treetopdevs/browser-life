import { describe, expect, it } from "vitest";
import {
  BODY, CAPACITY, create, intervene, matter, MAX_PIN, OUTPUT, RECOVERY,
  step, type Feedback, type World,
} from "../src/resonance/kernel.ts";
import { census, fingerprint, trial } from "../src/resonance/observe.ts";
import { History } from "../src/resonance/render.ts";

function blank(seed = 1, feedback: Feedback = "local") {
  const w = create({ seed, size: 16, feedback, mutate: false });
  for (const channel of [w.food, w.body, w.pin, w.charge, w.genes, w.stimulus]) channel.fill(0);
  return w;
}

function tissue(w: World, ...sites: number[]) {
  for (const i of sites) {
    w.body[i] = BODY;
    w.charge[i] = 13;
    w.pin[i] = 4;
  }
  w.initial = matter(w);
}

describe("Resonance", () => {
  it("tracks slow intervals even after the 256-tick display window expires", () => {
    const w = blank();
    const history = new History(w.body.length);
    for (w.tick = 1; w.tick <= 5000; w.tick++) {
      w.fired[8] = Number([1, 21, 535, 1563, 3619].includes(w.tick));
      history.record(w);
    }
    expect(history.events.length).toBe(256);
    expect(history.counts[8]).toBe(0);
    expect(history.gaps(8)).toEqual([514, 1028, 2056]);
    expect(history.gaps(9)).toEqual([]);
  });

  it("replays independently of observation and retains a checked state fingerprint", () => {
    const cfg = { size: 48, seed: 2, founders: 5 };
    const a = create(cfg), b = create(cfg);
    const result = trial(a, 1024);
    for (let i = 0; i < 1024; i++) {
      step(b);
      if (i % 5 === 0) census(b);
      expect(matter(b)).toBe(b.initial);
    }
    expect(result.end).toBe("756845e8");
    expect(result.end).toBe(fingerprint(b));
    expect(result.recentPulses).toBe(3970);
    expect(result.food).toBe(a.config.food);
    expect(a.totals).toEqual(b.totals);
    expect(result.growth).toBeGreaterThan(0);
    expect(result.deaths).toBeGreaterThan(0);
    expect(result.fieldGrowth).toBeGreaterThan(0);
    expect(result.mutations).toBeGreaterThan(0);
    expect(result.occupied).toBe(census(create(cfg)).occupied + result.growth - result.deaths);
  });

  it("compares identical starts while distinguishing feedback and mutation paths", () => {
    const starts = (["local", "contact", "shifted"] as const).map(feedback =>
      trial(create({ feedback, size: 32, mutate: false }), 512));
    expect(new Set(starts.map(r => r.start)).size).toBe(1);
    expect(new Set(starts.map(r => r.end)).size).toBe(3);
    expect(starts[1].field).toBe(0);
    expect(starts[1].fieldGrowth).toBe(0);
    for (const result of starts) {
      expect(result.mutations).toBe(0);
      expect(result.variants).toBeLessThanOrEqual(result.founders);
      expect(result.residual).toBe(0);
    }
  });

  it("carries a pulse across a water gap at the seam and funds new growth", () => {
    for (const feedback of ["local", "contact"] as const) {
      const w = blank(1, feedback);
      tissue(w, 15, 1);
      intervene(w, 15, "spark");
      step(w);
      expect(w.signal[15]).toBe(OUTPUT);
      expect(w.fired[1]).toBe(0);
      step(w);
      expect(w.fired[1]).toBe(0);
      step(w);
      expect(w.totals.fieldGrowth).toBe(feedback === "local" ? 1 : 0);
      expect(w.charge[1]).toBe(feedback === "local" ? 4 : 13);
      expect(w.signal[1]).toBe(16 + (feedback === "local" ? OUTPUT : 0));
      expect(matter(w)).toBe(w.initial);
    }
  });

  it("insulates contact and signal without cutting tissue or changing stocks", () => {
    for (const blocked of [true, false]) {
      const w = blank();
      tissue(w, 0, 240);
      const before = census(w);
      intervene(w, 0, "block");
      if (!blocked) intervene(w, 0, "unblock");
      expect(census(w)).toEqual(before);
      intervene(w, 0, "spark");
      step(w);
      step(w);
      expect(w.totals.contact).toBe(blocked ? 0 : 1);
      expect(w.signal[240]).toBe(blocked ? 0 : 128 + OUTPUT);
      expect(matter(w)).toBe(w.initial);
    }
  });

  it("lets both material pools cross an insulated edge", () => {
    const a = blank(), b = blank();
    intervene(b, 0, "block");
    for (const w of [a, b]) {
      w.food[0] = w.waste[0] = 8;
      w.initial = matter(w);
      step(w);
      expect(w.food[1]).toBe(1);
      expect(w.waste[1]).toBe(1);
    }
    expect(a.food).toEqual(b.food);
    expect(a.waste).toEqual(b.waste);
  });

  it("reads a rising field exactly half a world away in the shifted control", () => {
    for (const offset of [0, 128]) {
      const w = blank(1, "shifted");
      tissue(w, 8);
      w.signal[9 + offset] = OUTPUT;
      step(w);
      expect(w.fired[8]).toBe(offset ? 2 : 0);
    }
  });

  it("polymer speeds uptake and protects exposed tissue at fixed random draws", () => {
    function exposed(seed: number, pin: number) {
      const w = blank(seed);
      w.food.fill(8);
      w.body[8] = BODY;
      w.pin[8] = pin;
      w.initial = matter(w);
      step(w);
      expect(matter(w)).toBe(w.initial);
      return [w.body[8], w.food[8], w.charge[8]];
    }
    expect(exposed(1, 0)).toEqual([BODY, 8, 0]);
    expect(exposed(1, 12)).toEqual([BODY, 7, 1]);
    expect(exposed(13, 0)[0]).toBe(0);
    expect(exposed(13, 12)[0]).toBe(BODY);
  });

  it("debits uptake and investment separately, retaining unused reserve", () => {
    function spark(genes: number, charge: number) {
      const w = blank();
      w.body.fill(BODY);
      w.pin.fill(4);
      w.charge[8] = charge;
      w.genes[8] = genes;
      w.initial = matter(w);
      intervene(w, 8, "spark");
      intervene(w, 8, "spark");
      step(w);
      expect(w.totals.sparks).toBe(1);
      expect(w.stimulus[8]).toBe(0);
      expect(matter(w)).toBe(w.initial);
      return [w.totals.sparkHits, w.charge[8], w.pin[8], w.waste[8]];
    }
    expect(spark(0, 14)).toEqual([1, 11, 5, 2]);
    expect(spark(3, 14)).toEqual([1, 8, 5, 5]);
    expect(spark(48, 14)).toEqual([1, 8, 8, 2]);
    expect(spark(0, 9)).toEqual([1, 6, 5, 2]);
    expect(spark(3, 9)).toEqual([0, 9, 4, 0]);
  });

  it("keeps dense activity bounded and varies only one trait by one step at birth", () => {
    const w = create({ size: 24, food: 64 });
    const early = trial(w, 64);
    expect(early.window).toBe(64);
    expect(early.recentPulses).toBe(early.pulses);
    let changes = 0;
    for (let t = 0; t < 4096; t++) {
      step(w);
      for (let j = 0; j < w.winner.length; j++) {
        const i = w.winner[j];
        if (i < 0) continue;
        expect(w.body[j]).toBe(BODY);
        if (w.genes[j] === w.genes[i]) continue;
        const distances = [0, 2, 4].map(s => Math.abs(((w.genes[i] >> s) & 3) - ((w.genes[j] >> s) & 3)));
        expect(distances.sort()).toEqual([0, 0, 1]);
        changes++;
      }
      if (t % 16 === 0) {
        expect(w.signal.every(v => Math.abs(v) <= 64*OUTPUT)).toBe(true);
        expect(w.pin.every(v => v <= MAX_PIN)).toBe(true);
        expect(w.charge.every(v => v <= CAPACITY)).toBe(true);
      }
    }
    expect(changes).toBeGreaterThan(0);
    expect(changes).toBe(w.totals.mutations - early.mutations);
  });

  it("pays the entire signed source after a cut, including the last recovery tick", () => {
    const w = blank();
    tissue(w, 8);
    intervene(w, 8, "spark");
    step(w);
    for (let i = 0; i < 256; i++) intervene(w, i, "cut");
    expect(matter(w)).toBe(w.initial);
    expect(census(w).waste).toBe(w.initial);
    expect(w.totals.cutDeaths).toBe(1 + w.totals.growth);
    expect(w.totals.cutMass).toBe(w.initial - 2);
    let source = w.signal[8];
    for (let r = RECOVERY; r > 0; r--) {
      expect(w.debt[8]).toBe(r);
      const retained = Math.trunc((31*w.signal[8] + 8*(w.signal[7]+w.signal[9]+w.signal[24]+w.signal[248]))/64);
      step(w);
      source += w.signal[8] - retained;
    }
    expect(source).toBe(0);
    expect(w.debt[8]).toBe(0);
    expect(w.totals.pulses).toBe(1);
  });

  it("charges only the winning donor for a contest, and copies its local traits", () => {
    for (const sites of [[7], [9], [7, 9]]) {
      const w = blank(3);
      w.body.fill(BODY);
      w.body[8] = 0;
      w.pin.fill(4);
      for (const i of sites) {
        w.charge[i] = CAPACITY;
        w.genes[i] = i;
      }
      w.initial = matter(w);
      step(w);
      expect(w.totals.growth).toBe(1);
      expect(w.genes[8]).toBe(sites[0]);
      expect(w.fired[8]).toBe(0);
      if (sites.length === 2) {
        expect(w.waste[7]).toBe(5);
        expect(w.waste[9]).toBe(3);
        expect(w.charge[7]).toBe(CAPACITY - BODY - 1 - 5);
        expect(w.charge[9]).toBe(CAPACITY - 1 - 3);
      }
      expect(matter(w)).toBe(w.initial);
    }
  });

  it("keeps bounded channels and checks the ledger even with a concentrated stock", () => {
    const w = create({ size: 256, food: 64, seed: 0xffffffff, founders: 32 });
    w.food.fill(0);
    w.food[0] = 256*256*64;
    for (let i = 0; i < 32; i++) step(w);
    expect(matter(w)).toBe(w.initial);
    expect(w.pin.every(v => v <= MAX_PIN)).toBe(true);
    expect(w.charge.every(v => v <= CAPACITY)).toBe(true);
    expect(w.debt.every(v => v <= RECOVERY)).toBe(true);
    expect(w.signal.every(v => Math.abs(v) <= 64*OUTPUT)).toBe(true);
    expect(w.genes.every(v => v <= 63)).toBe(true);
    w.food[0]++;
    expect(() => step(w)).toThrow(/Matter imbalance/);
  });

  it("rejects invalid dimensions, seeds, budgets and coordinates", () => {
    for (const cfg of [{ size: 15 }, { size: 19 }, { size: 258 }, { food: -1 }, { seed: NaN },
      { seed: 0x100000000 }, { founders: 0 }, { seed: 3.5 }])
      expect(() => create(cfg)).toThrow();
    expect(() => intervene(blank(), -1, "cut")).toThrow();
    expect(() => trial(blank(), 0)).toThrow();
  });
});
