import { describe, expect, it } from "vitest";
import type { Experiment, State } from "../src/recursive/contract.ts";
import { experiment as paths } from "../src/recursive/paths/index.ts";
import { experiment as imprint } from "../src/recursive/imprint/index.ts";
import { experiment as cascade } from "../src/recursive/cascade/index.ts";
import { brush, compare, start, step } from "../src/recursive/session.ts";

const models: Experiment<State>[] = [paths, imprint, cascade];
for (const model of models) describe(model.name + " viewer", () => {
  const sample = () => {
    const run = start(model, model.seed);
    while (run.a.tick < model.sample) step(model, run);
    return run;
  };
  it("keeps the original future across a split, observer reads and a one-sided edit", () => {
    const run = sample();
    const untouched = structuredClone(run);
    compare(model, run);
    const before = structuredClone(run);
    const centre = model.side / 2;
    expect(model.pattern(run.a)).toHaveLength(model.side ** 2);
    model.read(run.a);
    model.probe(run.a, centre, centre);
    expect(run).toEqual(before);
    brush(model, run, 0, centre, centre, "b");
    for (let i = 0; i < 64; i++) {
      step(model, run);
      step(model, untouched);
    }
    expect(run.a.tick).toBe(run.fork!.b.tick);
    expect(model.pattern(run.a)).not.toEqual(model.pattern(run.fork!.b));
    compare(model, run);
    expect(run).toEqual(untouched);
  });

  it("preserves identical futures with equal rules and edits, including after restore", () => {
    const run = start(model, 23, false);
    for (let t = 0; t < 13; t++) step(model, run);
    compare(model, run, -1);
    expect(run.fork?.tick).toBe(13);
    const saved = structuredClone(run);
    for (const current of [run, saved]) {
      for (let i = 0; i < model.tools.length; i++) brush(model, current, i, 0, model.side-1, "both");
      for (let i = 0; i < 55; i++) step(model, current);
      expect(current.a).toEqual(current.fork!.b);
    }
    expect(run).toEqual(saved);
  });
});
