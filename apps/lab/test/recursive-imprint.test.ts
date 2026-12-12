import { expect, test } from "vitest";
import {
  blank,
  census,
  COOL,
  create,
  edit,
  observe,
  setMark,
  step,
  wrap,
} from "../src/recursive/imprint/kernel.ts";

const exact = { control: false, mutate: false };

function line(row: string) {
  const w = blank(9);
  const cells = [...row].map((_, j) => wrap(94 + j, 48));
  cells.forEach((i, j) => {
    setMark(w, i, Number(row[j]));
    w.cool[wrap(94 + j, 47)] = COOL;
  });
  step(w, exact);
  for (const i of cells) {
    setMark(w, i, 0);
    w.cool[i] = COOL;
  }
  step(w, exact);
  return w;
}

test("a seam-crossing line continues after removal of all original marks", () => {
  const w = line("1234");
  expect([w.pairs, w.spans, w.detached]).toEqual([4, 1, 1]);
  expect([0, 1, 2, 3].map((j) => w.mark[wrap(94 + j, 50)])).toEqual([1, 2, 3, 4]);
  expect(w.live).toBe(4);
  const i = wrap(94, 50);
  expect(observe(w, i, 1)).toBe(2);
  w.olderTick[wrap(0, 50)]++;
  expect(observe(w, i, 1)).toBe(0);
  expect(line("1212").spans).toBe(0);
  expect(line("1111").pairs).toBe(0);
});

test("reversal and errors leave current bids and both donor payments unchanged", () => {
  const normal = create(2), reversed = create(2), noisy = create(2), both = create(2);
  step(normal, exact);
  step(reversed, { ...exact, control: true });
  step(noisy, { ...exact, mutate: true });
  step(both, { mutate: true, control: true });
  expect(noisy.changes).toBe(1);
  expect(both.changes).toBe(noisy.changes);
  expect(both.mark.filter((v, i) => v !== noisy.mark[i]).length).toBe(2 * both.flips);
  expect(both.mark.slice().sort()).toEqual(noisy.mark.slice().sort());
  expect(reversed.flips).toBeGreaterThan(0);
  expect(reversed.mark.filter((v, i) => v !== normal.mark[i]).length).toBe(2 * reversed.flips);
  expect(reversed.mark.slice().sort()).toEqual(normal.mark.slice().sort());
  for (const w of [reversed, noisy, both]) {
    expect(w.pairs).toBe(normal.pairs);
    for (const key of ["choice", "cool", "wait", "age"] as const) expect(w[key]).toEqual(normal[key]);
  }
});

test("opposite enumeration resolves conflicts and disjoint transfers identically", () => {
  const a = create(1), b = create(1);
  for (let k = 0; k < 512; k++) {
    const before = a.pairs;
    step(a, { control: false, mutate: true });
    step(b, { control: false, mutate: true }, true);
    const count = a.pairs - before;
    // Every executed square has four distinct contributors in the bid snapshot.
    const wins = new Map<number, number>();
    for (const id of a.choice) if (id >= 0) wins.set(id, (wins.get(id) ?? 0) + 1);
    for (let j = 0; j < count; j++) if (wins.get(a.winners[j]) !== 4) throw Error("Overlapping contacts");
    if (a.residual || b.residual) throw Error("Material overlap");
  }
  expect(a).toEqual(b);
  expect([a.live, a.recovering, a.pairs, a.spans, a.detached]).toEqual([855, 3235, 26405, 433, 10]);
});

test("an isolated pair charges before printing and recovery excludes reuse", () => {
  const w = blank(1);
  setMark(w, 0, 6);
  setMark(w, 1, 1);
  step(w, exact);
  step(w, exact);
  expect(w.pairs).toBe(0);
  step(w, exact);
  expect(w.pairs).toBe(1);
  edit(w, 1, 0, 0);
  expect(w.live).toBe(0);
  for (let k = 0; k < COOL; k++) step(w, exact);
  expect([w.live, w.recovering, w.pairs]).toEqual([0, 0, 1]);
});

test("brush edits preserve material and the shuffle retains composition", () => {
  const w = blank(2);
  edit(w, 0, 1, 0);
  const before = w.mark.slice();
  w.flash[1] = 3;
  edit(w, 2, 1, 0);
  expect(w.flash[1]).toBe(0);
  expect(w.mark).not.toEqual(before);
  expect(w.mark.slice().sort()).toEqual(before.sort());
  expect([w.tick, w.live, w.residual]).toEqual([0, 12, 0]);
  w.cool[1] = COOL;
  expect(() => census(w)).toThrow("Overlapping");
});

// Counterexample. Physically independent dimers can pass the observer if their
// records are placed side by side. Record real tosses on the same four edges.
test("spatially isolated dimer histories pass exactly one of 16 order masks", () => {
  const outcomes = new Map<number, boolean>();
  const xs = [10, 11, 30, 31];
  for (let seed = 1; seed <= 400 && outcomes.size < 16; seed++) {
    const w = blank(seed);
    xs.forEach((x, j) => {
      setMark(w, wrap(x, 48), j + 1);
      w.cool[wrap(x, 47)] = COOL;
    });
    let mask = 0;
    for (const y of [48, 49]) {
      const expected = [10, 30].map((x) => 7 - w.mark[wrap(x, y)]);
      for (let tick = 0; tick < 3; tick++) step(w, { control: true, mutate: false });
      for (const [k, x] of [10, 30].entries()) {
        mask = mask * 2 + Number(w.mark[wrap(x, y + 1)] !== expected[k]);
      }
      for (const x of xs) {
        const i = wrap(x, y);
        setMark(w, i, 0);
        w.cool[i] = COOL;
      }
    }
    expect(w.pairs).toBe(4);
    xs.forEach((x, j) => {
      for (const key of ["mark", "age", "first", "twice", "dir", "sourceTick", "olderTick"] as const) {
        w[key][wrap(40 + j, 50)] = w[key][wrap(x, 50)];
      }
    });
    const accepted = observe(w, wrap(40, 50), 1) === 2;
    expect(accepted).toBe(mask === 0);
    outcomes.set(mask, accepted);
  }
  expect(outcomes.size).toBe(16);
});
