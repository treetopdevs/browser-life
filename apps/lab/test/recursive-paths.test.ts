import { expect, test } from "vitest";
import { experiment } from "../src/recursive/paths/index.ts";
import {
  at,
  BUD,
  CAP,
  create,
  edit,
  MARK,
  MUTE,
  RANGE,
  REST,
  SIDE,
  step,
} from "../src/recursive/paths/kernel.ts";

const settings = { control: false, mutate: true };

function empty() {
  const w = create(1);
  for (const a of [w.loose, w.integrity, w.rule, w.light]) a.fill(0);
  w.count = w.initial = w.flashes = 0;
  return w;
}

test("a gate keeps the turn and the travel time, stripping only renewal across a seam", () => {
  const start = empty();
  const x = SIDE - 1;
  start.initial = start.count = 2;
  start.rule[x] = 6;
  start.rule[1] = 5;
  start.integrity[x] = start.integrity[1] = 20;
  start.light[4 * x + 3] = MARK + 1; // north turns east
  for (const mode of ["open", "east", "west", "restored"]) {
    const w = structuredClone(start);
    if (mode === "east" || mode === "restored") edit(w, 0, x, 0);
    if (mode === "west") edit(w, 1, x, 0);
    if (mode === "restored") edit(w, 2, x, 0);
    const muted = mode === "east";
    step(w, settings);
    expect(w.light[0]).toBe(1 + (muted ? MUTE : 0));
    expect(w.rest[x]).toBe(REST);
    edit(w, 2, x, 0);
    step(w, settings);
    expect(w.light[4]).toBe(2 + (muted ? MUTE : 0));
    expect(w.integrity[1]).toBe(18);
    step(w, settings);
    expect(w.integrity[1]).toBe(muted ? 17 : 40);
    expect(w.support[1]).toBe(muted ? 0 : 8);
    expect(w.totals.denied).toBe(+muted);
    expect(w.rest[1]).toBe(REST);
    expect(w.light[4 * at(1, -1) + 3]).toBe(MARK + 1);
  }
});

test("the control can rescue same-colour receivers on the last tick", () => {
  for (const control of [false, true]) {
    const w = empty();
    w.initial = w.count = w.integrity[0] = 1;
    w.rule[0] = 4;
    w.light[0] = 1;
    step(w, { ...settings, control });
    expect(w.integrity[0]).toBe(control ? 23 : 0);
    expect(w.loose[0]).toBe(control ? 0 : 1);
    expect(w.repairs).toBe(+control);
  }
});

test("two charges bind at most one grain, with no immediate interception", () => {
  const w = empty();
  w.initial = w.loose[0] = 2;
  w.light[0] = BUD + 1;
  w.light[1] = BUD + MARK + 1;
  step(w, { ...settings, mutate: false });
  expect([4, 5]).toContain(w.rule[0]);
  expect(w.integrity[0]).toBe(20);
  expect(w.flashes).toBe(2);
  expect(w.light.filter((k) => k & BUD).length).toBe(1);
  expect(w.totals.hits).toBe(0);
  expect(w.loose.reduce((a, b) => a + b)).toBe(1);
});

test("finite travel and wear can leave the world dark", () => {
  const w = empty();
  w.initial = w.count = 1;
  w.integrity[0] = CAP;
  w.rule[0] = 4;
  w.light[4] = 1;
  for (let t = 1; t <= CAP; t++) {
    step(w, settings);
    expect(w.flashes).toBe(+(t < RANGE));
  }
  expect(w.count).toBe(0);
  expect(w.residual).toBe(0);
});

test("the sample replays with exact counts and edits preserve material", () => {
  const w = create(experiment.seed);
  for (let t = 0; t < experiment.sample; t++) step(w, settings);
  expect([w.count, w.flashes, w.totals.formed, w.totals.lost, w.totals.mutations]).toEqual([
    604,
    1000,
    862,
    977,
    46,
  ]);
  const copy = structuredClone(w);
  for (const fork of [w, copy]) {
    const i = fork.rule.findIndex((g) => !!g);
    edit(fork, 3, i % SIDE, Math.floor(i / SIDE));
    expect(fork.count).toBeLessThan(604);
    expect(fork.count + fork.loose.reduce((a, b) => a + b)).toBe(fork.initial);
    edit(fork, 1, 47, 48);
    for (let t = 0; t < 64; t++) step(fork, { ...settings, mutate: false });
    expect(fork.totals.mutations).toBe(46);
    expect(fork.flashes).toEqual(fork.light.filter(Boolean).length);
    expect(fork.residual).toBe(0);
  }
  expect(w).toEqual(copy);
});
