import type { Switches } from "../contract.ts";

export const SIDE = 96;
export const SIZE = SIDE * SIDE;
export const BLANK = 16;
export const COST = 10;
export const FADE = 180;
export const names = ["Amber", "Jade", "Iris", "Ice"];
export const code = (a: number, b: number) => (a << 2) | b;
export const label = (a: number) => a === BLANK ? "Blank" : names[a >> 2] + " → " + names[a & 3];

// A table has exactly one defined input. Its serial product is representable
// by the same four bits. BLANK also denotes a blocked transfer.
export function compose(a: number, b: number) {
  return a === BLANK || b === BLANK || (a & 3) !== (b >> 2) ? BLANK : (a & 12) | (b & 3);
}

export function mix(k: number) {
  k = Math.imul(k ^ (k >>> 16), 0x7feb352d);
  k = Math.imul(k ^ (k >>> 15), 0x846ca68b);
  return (k ^ (k >>> 16)) >>> 0;
}

export function index(x: number, y: number) {
  return ((y + SIDE) % SIDE) * SIDE + (x + SIDE) % SIDE;
}

const geometry = new Uint16Array(SIZE * 8);
for (let i = 0; i < SIZE; i++) {
  const x = i % SIDE, y = Math.floor(i / SIDE);
  geometry.set([
    index(x - 1, y),
    index(x, y - 1),
    index(x + 1, y),
    index(x, y + 1),
    index(x - 1, y - 1),
    index(x + 1, y - 1),
    index(x + 1, y + 1),
    index(x - 1, y + 1),
  ], 8 * i);
}

function layer() {
  return {
    table: new Uint8Array(SIZE).fill(BLANK),
    // Age doubles as charge. No stored energy is material.
    age: new Uint8Array(SIZE).fill(FADE),
    // Provenance for the observer only. 1 is a distinct product, 2 used
    // at least one previously made distinct product in this very position.
    origin: new Uint8Array(SIZE),
    // Which cardinal side and diagonal supplied the last transfer.
    entry: new Uint8Array(SIZE).fill(16),
  };
}

export function create(seed: number) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new Error("A Cascade seed must be an unsigned 32-bit integer");
  }
  const current = layer();
  // Sparse starter patches. Pass-through cores have a few different
  // conversions at their edges. No later reseeding or scheduled input.
  let marked = 0;
  for (let p = 0; p < 16; p++) {
    const k = mix(mix(seed) ^ Math.imul(p + 1, 0x5474581d));
    const cx = 12 + 24 * (p % 4) + ((k >> 8) & 7) - 4;
    const cy = 12 + 24 * (p >> 2) + ((k >> 12) & 7) - 4;
    for (let y = -6; y <= 6; y++) {
      for (let x = -6; x <= 6; x++) {
        const r = x * x + y * y;
        if (r > 36) continue;
        const i = index(cx + x, cy + y);
        const key = mix(i ^ k);
        const a = r < 25 ? k & 3 : key & 3;
        current.table[i] = code(a, r < 25 ? a : (a + 1) & 3);
        current.age[i] = (key >>> 16) % 24;
        marked++;
      }
    }
  }
  return {
    seed,
    tick: 0,
    current,
    next: layer(),
    marked,
    // Each bit denotes a different input-pair witness for a given product.
    via: new Uint8Array(16),
    last: { writes: 0, changes: 0, products: 0, reused: 0 },
    totals: { writes: 0, changes: 0, products: 0, reused: 0, mutations: 0, fades: 0 },
  };
}
export type World = ReturnType<typeof create>;
export type Conditions = Switches & { randomOutput?: boolean; sameSide?: boolean; balanced?: boolean };

// Select exactly one pair before inspecting their marks. The proposal schedule
// is identical across experimental arms even after histories diverge.
// Encode the supplying cardinal and diagonal in four bits for the observer.
// The extra direction draw for balanced comes from outside the light gate.
function forkCode(key: number, sameSide = false, balanced = false) {
  const d = key & 3, turn = (key >>> 2) & 1;
  const offset = sameSide ? -turn : balanced && (key & 0x10000) ? -1 - turn : turn;
  return d | (((d + offset) & 3) << 2);
}

export function donors(i: number, entry: number, reversed = false) {
  const cardinal = geometry[8 * i + (entry & 3)];
  const diagonal = geometry[8 * i + 4 + (entry >> 2)];
  return reversed ? (diagonal << 16) | cardinal : (cardinal << 16) | diagonal;
}

export function pair(i: number, key: number, sameSide = false, balanced = false) {
  return donors(i, forkCode(key, sameSide, balanced), !!(key & 8));
}

export function clockKey(seed: number, tick: number) {
  return mix(mix(seed) ^ Math.imul(tick, 0x9e3779b9));
}

export function step(w: World, switches: Conditions) {
  const { table, age, origin, entry } = w.current;
  const next = w.next;
  const clock = clockKey(w.seed, w.tick + 1);
  let marked = 0, writes = 0, changes = 0, products = 0, reused = 0;
  for (let i = 0; i < SIZE; i++) {
    const k = mix(clock ^ i);
    const fork = forkCode(k, switches.sameSide, switches.balanced);
    const parents = donors(i, fork, !!(k & 8));
    const p = parents >>> 16, q = parents & 65535;
    const a = table[p], b = table[q];
    const result = compose(a, b);
    if (result === BLANK || age[i] < COST || (age[p] >= 3 && age[q] >= 3 && (k & 0x1ff0))) {
      const fade = age[i] >= FADE;
      if (fade && table[i] !== BLANK) w.totals.fades++;
      next.table[i] = fade ? BLANK : table[i];
      next.age[i] = Math.min(FADE, age[i] + 1);
      next.origin[i] = fade ? 0 : origin[i];
      next.entry[i] = fade ? 16 : entry[i];
      if (next.table[i] !== BLANK) marked++;
      continue;
    }
    const draw = mix(k ^ 0x94d049bb);
    let out = switches.control
      ? (draw & 1 ? a : b)
      : switches.randomOutput
      ? ((a & 12) | (draw & 3))
      : result;
    const mutated = switches.mutate && (draw & 0xff00) === 0;
    if (mutated) {
      out ^= (1 + (draw >>> 16) % 3) << (draw & 4 ? 2 : 0);
      w.totals.mutations++;
    }
    const changed = out !== table[i];
    const distinct = changed && !mutated && out !== a && out !== b;
    let witness = 0;
    if (distinct) {
      products++;
      witness = 1;
      if (origin[p] || origin[q]) {
        reused++;
        witness = 2;
      }
      if (!switches.randomOutput && !switches.control) w.via[out] |= 1 << (a & 3);
    }
    next.table[i] = out;
    next.age[i] = 0;
    next.origin[i] = witness;
    // Keep the geometry of this particular write across a later fork.
    // Donor order has no effect on the two arms drawn by the observer.
    next.entry[i] = fork;
    marked++;
    writes++;
    if (changed) changes++;
  }
  w.next = w.current;
  w.current = next;
  w.marked = marked;
  w.tick++;
  w.last = { writes, changes, products, reused };
  w.totals.writes += writes;
  w.totals.changes += changes;
  w.totals.products += products;
  w.totals.reused += reused;
}

export function erase(w: World, i: number) {
  if (w.current.table[i] !== BLANK) w.marked--;
  w.current.table[i] = BLANK;
  w.current.origin[i] = 0;
  w.current.entry[i] = 16;
}

// Erase marks, stimulate charged routes, or turn a region into pass-through
// tiles. A blank tile still occupies its site. There is no matter reservoir.
export function edit(w: World, tool: number, x: number, y: number) {
  if (
    !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= SIDE || y >= SIDE ||
    ![0, 1, 2].includes(tool)
  ) throw new Error("Invalid edit");
  const c = w.current;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (dx * dx + dy * dy > 9) continue;
      const i = index(x + dx, y + dy);
      if (!tool) erase(w, i);
      else if (tool === 1 && c.table[i] !== BLANK && c.age[i] >= COST) {
        c.age[i] = 0;
        c.entry[i] = 16;
      } else if (tool === 2 && c.table[i] !== BLANK) {
        const a = c.table[i] >> 2;
        c.table[i] = code(a, a);
        c.origin[i] = 0;
        c.entry[i] = 16;
      }
    }
  }
}
