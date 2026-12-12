import { expect, it } from "vitest";
import { experiment } from "../src/recursive/cascade/index.ts";
import {
  BLANK,
  clockKey,
  code,
  compose,
  COST,
  create,
  donors,
  edit,
  erase,
  FADE,
  index,
  mix,
  pair,
  SIDE,
  SIZE,
  step,
} from "../src/recursive/cascade/kernel.ts";

const mode = { control: false, mutate: false };
function isolated() {
  const w = create(11);
  const i = 0;
  const parents = pair(i, mix(clockKey(w.seed, 1) ^ i));
  const p = parents >>> 16, q = parents & 65535;
  w.current.table.fill(BLANK);
  w.current.age.fill(FADE);
  w.current.table[p] = code(0, 1);
  w.current.table[q] = code(1, 2);
  w.current.age[p] = w.current.age[q] = 0;
  w.marked = 2;
  return { w, i, p, q };
}

it("composes ordered compatible pairs and rejects absent routes", () => {
  for (let a = 0; a < 16; a++) {
    for (let b = 0; b < 16; b++) {
      const expected = (a % 4 === Math.floor(b / 4)) ? code(Math.floor(a / 4), b % 4) : BLANK;
      expect(compose(a, b)).toBe(expected);
      expect(compose(BLANK, a)).toBe(BLANK);
      expect(compose(b, BLANK)).toBe(BLANK);
    }
  }
});

it("pays equally for all accepted arms, reads the old layer and records the intermediate", () => {
  for (const arm of [mode, { ...mode, control: true }, { ...mode, randomOutput: true }]) {
    const { w, i, p, q } = isolated();
    w.current.origin[p] = 1;
    w.current.age[p] = FADE; // donor fades synchronously with transfer
    step(w, arm);
    expect(w.current.age[i]).toBe(0);
    expect(w.current.table[p]).toBe(BLANK);
    expect(w.next.table[p]).toBe(code(0, 1));
    if (arm.control) {
      expect([code(0, 1), code(1, 2)]).toContain(w.current.table[i]);
      expect(w.last.reused).toBe(0);
    } else if ("randomOutput" in arm) {
      expect(w.current.table[i] >> 2).toBe(0);
    } else {
      expect(w.current.table[i]).toBe(code(0, 2));
      expect(w.via[code(0, 2)]).toBe(2);
      expect(w.current.origin[i]).toBe(2);
      expect(w.last.reused).toBeGreaterThan(0);
    }
    expect(w.current.age[q]).toBe(1);
  }
});

it("retains charge on failure and clears an old witness on a refresh", () => {
  for (const failure of ["mismatch", "recovering", "refresh"]) {
    const { w, i, q } = isolated();
    w.current.age[i] = failure === "recovering" ? COST - 1 : COST;
    w.current.table[i] = code(0, 2);
    w.current.origin[i] = 2;
    if (failure === "mismatch") w.current.table[q] = code(3, 2);
    step(w, mode);
    expect(w.current.age[i]).toBe(
      failure === "refresh" ? 0 : failure === "recovering" ? COST : COST + 1,
    );
    expect(w.current.origin[i]).toBe(failure === "refresh" ? 0 : 2);
  }
});

it("wraps edits, respects timers and leaves an empty world empty", () => {
  const w = create(7), i = index(SIDE - 1, 0);
  w.current.table[i] = code(1, 3);
  w.marked++;
  edit(w, 2, 0, 0);
  expect(w.current.table[i]).toBe(code(1, 1));
  edit(w, 1, 0, 0);
  expect(w.current.age[i]).toBe(0);
  edit(w, 0, 0, 0);
  expect(w.current.table[i]).toBe(BLANK);
  expect(w.current.age[i]).toBe(0);
  for (let j = 0; j < SIZE; j++) erase(w, j);
  for (let j = 0; j < 240; j++) step(w, { ...mode, mutate: true });
  expect(w.marked).toBe(0);
  expect(w.totals.writes).toBe(0);
  expect(() => edit(w, 1, SIDE, 0)).toThrow();
});

it("replays exactly with no observer feedback and preserves all tile slots", () => {
  const w = create(1), clone = structuredClone(w);
  for (let n = 0; n < 512; n++) {
    step(w, { ...mode, mutate: true });
    clone.current.origin.fill(0);
    step(clone, { ...mode, mutate: true });
    if (n % 32 === 0) {
      experiment.read(w);
      experiment.probe(w, 4, 12);
      expect(w.marked + w.current.table.filter((x) => x === BLANK).length).toBe(SIZE);
      expect(w.current.age.every((x) => x <= FADE)).toBe(true);
    }
  }
  expect(w.current.table).toEqual(clone.current.table);
  expect(w.current.age).toEqual(clone.current.age);
  expect(w.totals.reused).toBe(127);
  expect(clone.totals.reused).toBe(0);
  expect(w.totals.mutations).toBeGreaterThan(0);
});

it("keeps the planned neighbouring pair separate from the mixed-angle variant", () => {
  for (const sameSide of [true, false]) {
    for (let k = 0; k < 8; k++) {
      const packed = pair(index(5, 5), k, sameSide);
      const a = packed >>> 16, b = packed & 65535;
      const dx = a % SIDE - b % SIDE, dy = Math.floor(a / SIDE) - Math.floor(b / SIDE);
      expect(dx * dx + dy * dy).toBe(sameSide || k < 4 ? 1 : 5);
      expect(pair(index(5, 5), k | 8, sameSide)).toBe((b << 16) | a);
    }
  }
});

it("samples all four diagonals with balanced turns and records the actual geometry", () => {
  const i = index(5, 5);
  for (let d = 0; d < 4; d++) {
    const choices = [d, d | 4, d | 65536, d | 65540];
    const diagonals = choices.map(k => pair(i, k, false, true) & 65535);
    expect(new Set(diagonals)).toEqual(new Set([index(4,4), index(4,6), index(6,4), index(6,6)]));
  }
  const w = create(11);
  let writes = 0;
  for (const arm of [{}, { sameSide: true }, { balanced: true }]) {
    step(w, { ...mode, ...arm });
    for (let j = 0; j < SIZE; j++) {
      if (w.current.age[j] > 0) continue;
      const k = mix(clockKey(w.seed, w.tick) ^ j);
      expect(donors(j, w.current.entry[j], !!(k & 8))).toBe(pair(j, k, arm.sameSide, arm.balanced));
      writes++;
    }
  }
  expect(writes).toBeGreaterThan(0);
});
