/// <reference lib="dom" />
// deno run --no-lock docs/recursive-2026-12-12/cascade/survey.ts
import {
  BLANK,
  clockKey,
  type Conditions,
  COST,
  create,
  erase,
  index,
  mix,
  pair,
  SIDE,
  SIZE,
  step,
  type World,
} from "../../../apps/lab/src/recursive/cascade/kernel.ts";

function disc(centre: number, min: number, max: number) {
  const sites: number[] = [];
  for (let dy = -max; dy <= max; dy++) {
    for (let dx = -max; dx <= max; dx++) {
      const r = dx * dx + dy * dy;
      if (r >= min && r <= max * max) {
        sites.push(index(centre % SIDE + dx, Math.floor(centre / SIDE) + dy));
      }
    }
  }
  return sites;
}

const centre = index(SIDE / 2, SIDE / 2);
const patch = disc(centre, 0, 8);
const ring = disc(centre, 65, 16);

function recovery(base: World, mode: Conditions, branch: string) {
  const before = base.current.table;
  const w = structuredClone(base);
  const eligible = patch.filter((i) => before[i] !== BLANK);
  if (branch !== "intact") { for (const i of patch) erase(w, i); }
  if (branch === "permuted") {
    const occupied = ring.filter((i) => before[i] !== BLANK);
    for (let j = occupied.length - 1; j > 0; j--) {
      const a = occupied[j], b = occupied[mix(w.seed ^ j ^ 0xfa3d0473) % (j + 1)];
      for (const f of [w.current.table, w.current.origin, w.current.entry]) {
        [f[a], f[b]] = [f[b], f[a]];
      }
    }
  }
  const mask = new Uint8Array(SIZE);
  for (const i of eligible) mask[i] = 1;
  let further = 0;
  for (let n = 0; n < 128; n++) {
    step(w, mode);
    if (!w.last.reused) continue;
    // Read actual pre-write witnesses, even if simultaneously overwritten.
    const old = w.next;
    const donor = (p: number) => mask[p] && old.origin[p] && old.table[p] === before[p];
    for (const i of disc(centre, 0, 10)) {
      if (w.current.age[i] || w.current.origin[i] !== 2) continue;
      const k = pair(i, mix(clockKey(w.seed, w.tick) ^ i), mode.sameSide);
      if (donor(k >>> 16) || donor(k & 65535)) further++;
    }
  }
  const original = new Uint32Array(16);
  const after = new Uint32Array(16);
  let exact = 0, built = 0, occupied = 0;
  for (const i of eligible) {
    const table = w.current.table[i];
    original[before[i]]++;
    if (table !== BLANK) {
      after[table]++;
      occupied++;
    }
    if (table === before[i]) {
      exact++;
      if (w.current.origin[i]) built++;
    }
  }
  const chance = eligible.length
    ? original.reduce((a, v, i) => a + v * after[i], 0) / eligible.length
    : 0;
  return { branch, n: eligible.length, occupied, exact, built, further, chance };
}

// An additional targeted test. Find one clean reuse event and compare removing
// its donor with removing a nearby copy of the same map at equal charge.
function bridge(base: World, mode: Conditions) {
  const a = structuredClone(base);
  for (let j = 0; j < 128; j++) {
    step(a, mode);
    if (!a.last.reused) continue;
    for (let i = 0; i < SIZE; i++) {
      if (a.current.age[i] || a.current.origin[i] !== 2) continue;
      const k = pair(i, mix(clockKey(a.seed, a.tick) ^ i), mode.sameSide);
      const old = a.next;
      const d = old.origin[k >>> 16] ? k >>> 16 : k & 65535;
      const nearby = disc(i, 5, 8).find((p) =>
        old.table[d] === old.table[p] &&
        Math.min(old.age[d], COST) === Math.min(old.age[p], COST)
      );
      if (nearby === undefined) continue;
      const lost = [d, nearby].map((site) => {
        const fork = structuredClone(base);
        for (let t = 0; t < j; t++) step(fork, mode);
        erase(fork, site);
        step(fork, mode);
        const missed = fork.current.table[i] !== a.current.table[i];
        for (let t = 0; t < 31; t++) step(fork, mode);
        return { missed, layer: fork.current.table };
      });
      const eventTick = a.tick;
      for (let t = 0; t < 31; t++) step(a, mode);
      return {
        eventTick,
        target: i,
        donor: d,
        nearby,
        effects: lost.map(({ missed, layer }) => ({
          missed,
          changed: disc(i, 0, 8).filter((p) => layer[p] !== a.current.table[p]).length,
        })),
      };
    }
  }
  return null;
}

function census(w: World) {
  const count = new Uint32Array(17);
  let equal = 0, pairs = 0, pass = 0;
  for (let i = 0; i < SIZE; i++) {
    const a = w.current.table[i];
    count[a]++;
    if (a === BLANK) continue;
    if ((a >> 2) === (a & 3)) pass++;
    const x = i % SIDE, y = Math.floor(i / SIDE);
    for (const j of [index(x + 1, y), index(x, y + 1)]) {
      const b = w.current.table[j];
      if (b !== BLANK) {
        pairs++;
        if (a === b) equal++;
      }
    }
  }
  if (w.marked + count[BLANK] !== SIZE) throw Error("mark count failed");
  return {
    tick: w.tick,
    marked: w.marked,
    pass,
    pairs,
    equal,
    types: count.slice(0, 16).filter((x) => x > 0).length,
    twoWays: w.via.filter((x) => x & (x - 1)).length,
  };
}

function run(seed: number, arm: string, mutate: boolean, ticks: number[]) {
  const w = create(seed);
  const mode = {
    sameSide: arm === "sameSide",
    control: arm === "copy",
    randomOutput: arm === "random",
    mutate,
  };
  for (const tick of ticks) {
    while (w.tick < tick - 512) step(w, mode);
    const start = { ...w.totals };
    while (w.tick < tick) step(w, mode);
    const recent = Object.fromEntries((Object.keys(start) as (keyof typeof start)[])
      .map((k) => [k, w.totals[k] - start[k]]));
    const forks = tick === 2048
      ? ["intact", "erased", "permuted"].map((k) => recovery(w, mode, k))
      : null;
    console.log(
      JSON.stringify({
        seed,
        arm,
        mutate,
        ...census(w),
        recent,
        forks,
        bridge: tick === 2048 ? bridge(w, mode) : null,
      }),
    );
  }
}

for (const mutate of [true, false]) {
  for (const arm of ["compose", "copy", "random"]) {
    for (const seed of [11, 23, 37]) run(seed, arm, mutate, [512, 2048, 8192]);
  }
}
run(1, "compose", true, [16384, 32768, 65536]);
for (const seed of [11, 23, 37]) run(seed, "sameSide", true, [512, 2048, 8192]);
