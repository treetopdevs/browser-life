// Keep the headless kernel independent of the canvas interface.
interface Switches {
  control: boolean;
  mutate: boolean;
  lottery?: boolean;
}

export const SIDE = 96;
const N = SIDE * SIDE;
export const RANGE = 19;
export const CAP = 128;
export const REST = 4;
export const REPAIR = 23;
const BRANCH = 48;
const PRICE = 20;
const SPLIT = 129;
const DENSITY = 96;
const LOOSE = 22;
const OVER = 3;
const SPROUT = 30;

// Four cardinal lanes. A travelling flash holds distance, mark and mute flag.
export const MARK = 32;
export const MUTE = 64;
export const DISTANCE = 31;
const RIGHT = 128;
export const BUD = 256;
export const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
export const at = (x: number, y: number) => (y + SIDE) % SIDE * SIDE + (x + SIDE) % SIDE;
const next = Int32Array.from(
  { length: 4 * N },
  (_, k) => at((k >> 2) % SIDE + DX[k & 3], Math.floor((k >> 2) / SIDE) + DY[k & 3]),
);
function mix(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function create(seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error("Invalid seed");
  const field = () => new Uint8Array(N);
  const w = {
    seed,
    tick: 0,
    initial: 0,
    residual: 0,
    count: 0,
    flashes: 0,
    repairs: 0,
    reach: 0,
    integrity: field(),
    rule: field(),
    rest: field(),
    mask: field(),
    glow: field(),
    support: field(),
    recent: field(),
    loose: new Uint16Array(N),
    light: new Uint16Array(4 * N),
    totals: { formed: 0, lost: 0, mutations: 0, hits: 0, paid: 0, distance: 0, denied: 0, overloads: 0 },
    // Scratch is overwritten each step. Only the observer reads glow, recent and support.
    mobile: new Uint16Array(N),
    out: new Uint16Array(4 * N),
    claimant: field(),
  };
  for (let i = 0; i < N; i++) {
    const key = mix(seed ^ Math.imul(i + 1, 0xcc9e2d51));
    const x = i % SIDE, y = Math.floor(i / SIDE);
    // These patch boundaries affect only the initial scattering of prisms.
    const lens = ((x - 48) ** 2 + (y - 48) ** 2 < 18 ** 2) ||
      ((x - 18) ** 2 + (y - 20) ** 2 < 10 ** 2) || ((x - 68) ** 2 + (y - 80) ** 2 < 14 ** 2);
    if (lens && (key & 255) < DENSITY) {
      w.rule[i] = 4 + ((key >>> 8) & 3);
      w.integrity[i] = 64 + ((key >>> 10) & 31);
      w.count++;
      const d = (key >>> 15) & 3;
      w.light[4 * next[4 * i + d] + d] = 1 + ((w.rule[i] & 1) * MARK);
      w.flashes++;
    }
    if ((key >>> 24) < LOOSE) w.loose[i] = 1;
    w.initial += w.loose[i];
  }
  w.initial += w.count;
  return w;
}

export type World = ReturnType<typeof create>;

export function step(w: World, switches: Switches) {
  const clock = mix(mix(w.seed) ^ Math.imul(w.tick + 1, 0x9e3779b9));
  const { light, out, integrity, rule, rest, loose, mobile, mask, glow, claimant, support, totals } = w;
  mobile.fill(0);
  out.fill(0);
  claimant.fill(0);
  support.fill(0);
  for (let i = 0; i < N; i++) {
    if (loose[i]) {
      const k = mix(clock ^ Math.imul(i + 1, 0x45d9f3b));
      const moved = Number((k & 7) < 4);
      mobile[i] += loose[i] - moved;
      if (moved) mobile[next[4 * i + (k & 3)]]++;
    }
  }
  let repairs = 0, reach = 0, flashes = 0;
  for (let i = 0; i < N; i++) {
    const a = 4 * i;
    if (glow[i]) glow[i]--;
    const present = integrity[i] > 0;
    const ready = present && !rest[i];
    if (rest[i]) rest[i]--;
    if (present) integrity[i]--;
    if (!(light[a] | light[a + 1] | light[a + 2] | light[a + 3])) continue;
    if (!ready) {
      const offset = mix(clock ^ i ^ 0xc2b2ae35) & 3;
      for (let k = 0; k < 4; k++) {
        const d = (offset + k) & 3;
        let beam = light[a + d];
        if (!beam) continue;
        if ((beam & BUD) && !present && mobile[i] && !claimant[i]) {
          claimant[i] = 4 + Number(Boolean(beam & MARK)) + 2 * Number(Boolean(beam & RIGHT));
          beam &= ~BUD;
        }
        if ((beam & DISTANCE) >= RANGE) continue;
        out[4 * next[a + d] + d] = (beam + 1) | ((mask[i] & (1 << d)) ? MUTE : 0);
        flashes++;
      }
      continue;
    }
    // One incoming beam wins the site. The others dissipate. All outputs
    // occupy distinct lanes with unique predecessors, even at a seam.
    const key = clock ^ Math.imul(i + 1, 0x85ebca6b);
    const r = mix(key ^ 17);
    let d = r & 3;
    while (!light[a + d]) d = (d + 1) & 3;
    const beam = light[a + d];
    const stamp = (rule[i] & 1) * MARK;
    const turn = (d + ((rule[i] & 2) ? 1 : 3)) & 3;
    out[4 * next[a + turn] + turn] = stamp + 1 + ((mask[i] & (1 << turn)) ? MUTE : 0);
    flashes++;
    if (((r >>> 8) & 255) < SPLIT) {
      out[4 * next[a + d] + d] = stamp + 1 + ((mask[i] & (1 << d)) ? MUTE : 0);
      flashes++;
    }
    totals.hits++;
    rest[i] = REST;
    // The additional headless comparison ignores the two marks and pays on a fair coin.
    if (
      !switches.control && (switches.lottery ? (mix(key ^ 0x5e862a75) & 1) === 0 : (beam & MARK) === stamp)
    ) continue;
    if (beam & MUTE) {
      totals.denied++;
      continue;
    }
    if (integrity[i] + REPAIR > CAP && ((r >>> 24) & 255) < OVER) {
      integrity[i] = 0;
      totals.overloads++;
      continue;
    }
    repairs++;
    reach += beam & DISTANCE;
    support[i] = ((beam & DISTANCE) << 2) + d;
    w.recent[i] = support[i];
    glow[i] = 12;
    integrity[i] = Math.min(CAP, integrity[i] + REPAIR);
    if (integrity[i] >= BRANCH && ((r >>> 16) & 255) < SPROUT) {
      out[4 * next[a + turn] + turn] |= BUD | ((rule[i] & 2) ? RIGHT : 0);
      integrity[i] -= PRICE;
    }
  }
  let count = 0, total = 0;
  for (let i = 0; i < N; i++) {
    const p = claimant[i];
    if (p) {
      const r = mix(clock ^ i ^ 0xe6546b64);
      const delta = switches.mutate && (r & 31) === 0 ? 1 << ((r >>> 5) & 1) : 0;
      rule[i] = p ^ delta;
      integrity[i] = PRICE;
      mobile[i]--;
      totals.formed++;
      if (delta) totals.mutations++;
    } else if ((rule[i] & 4) && !integrity[i]) {
      mobile[i]++;
      rule[i] = rest[i] = glow[i] = 0;
      totals.lost++;
    }
    if (integrity[i]) count++;
    total += mobile[i];
  }
  w.tick++;
  w.count = count;
  w.repairs = repairs;
  w.reach = reach;
  w.flashes = flashes;
  totals.paid += repairs;
  totals.distance += reach;
  w.loose = mobile;
  w.mobile = loose;
  w.light = out;
  w.out = light;
  w.residual = total + count - w.initial;
  if (w.residual) throw Error("Matter imbalance at tick " + w.tick);
}

// Directional gates strip a flash's power to renew, preserving its route.
// Erasing a prism returns the material immediately, leaving pulses in flight.
export function edit(w: World, tool: number, x: number, y: number) {
  if (
    ![tool, x, y].every(Number.isInteger) || x < 0 || x >= SIDE || y < 0 || y >= SIDE || tool < 0 || tool > 3
  ) {
    throw Error("Invalid Return Paths edit");
  }
  if (tool === 3) {
    for (let b = -2; b <= 2; b++) {
      for (let a = -2; a <= 2; a++) {
        if (a * a + b * b > 4) continue;
        const i = at(x + a, y + b);
        if (!w.integrity[i]) continue;
        w.loose[i]++;
        w.rule[i] =
          w.integrity[i] =
          w.rest[i] =
          w.glow[i] =
            0;
        w.count--;
      }
    }
    return;
  }
  for (let j = -6; j <= 6; j++) {
    // Both brushes act on the edge between column x and the one to its right.
    const i = at(x, y + j), r = at(x + 1, y + j);
    if (tool === 0) w.mask[i] |= 1;
    if (tool === 1) w.mask[r] |= 4;
    if (tool === 2) {
      w.mask[i] &= ~1;
      w.mask[r] &= ~4;
    }
  }
}
