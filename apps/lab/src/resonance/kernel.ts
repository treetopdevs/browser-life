// Resonance, an independent integer world. All five material pools use the same
// units. A firing site must pay from existing reserve, including for expansion.
export type Feedback = "local" | "contact" | "shifted";
export interface Settings {
  seed: number;
  size: number;
  food: number;
  feedback: Feedback;
  mutate: boolean;
  founders: number;
}

export const defaults: Settings = {
  seed: 1, size: 160, food: 18, feedback: "local", mutate: true, founders: 12,
};
export const BODY = 6;
export const CAPACITY = 16;
export const RECOVERY = 16;
export const OUTPUT = 1024;
export const MAX_PIN = 16;
const NO_BID = -1;
const EXPOSED_LOSS = -2; // only assigned to occupied sites, which cannot receive bids

function mix(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

// Four cardinal directions take contiguous slots in a wheel of eight.
// Random rotation splits the remainder without overdrawing even a stock of 1.
function spread(a: Uint32Array, out: Uint32Array, edges: Int32Array, key: number) {
  out.fill(0);
  for (let i = 0; i < a.length; i++) {
    const stock = a[i];
    if (!stock) continue;
    const base = stock >>> 3, r = stock & 7, phase = mix(key ^ i) & 7;
    let keep = stock;
    for (let d = 0; d < 4; d++) {
      const share = base + Number(((phase + d) & 7) < r);
      out[edges[i * 4 + d]] += share;
      keep -= share;
    }
    out[i] += keep;
  }
}

export const uptake = (g: number) => 1 + (g & 3);
export const threshold = (g: number) => 12 + ((g >> 2) & 3) * 20;
export const investment = (g: number) => 1 + ((g >> 4) & 3);

function vary(g: number, key: number) {
  // One of three two-bit traits moves a single step. Reflect at an endpoint.
  const shift = 2 * (key % 3), old = (g >> shift) & 3;
  return g + ((old === 0 || (old < 3 && (key & 256))) ? 1 : -1) * (1 << shift);
}

export function create(settings: Partial<Settings> = {}) {
  const config = Object.freeze({ ...defaults, ...settings });
  const { size, food, seed, founders, feedback } = config;
  if (!Number.isInteger(size) || size < 16 || size > 256 || size % 2 ||
    !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
    !Number.isInteger(food) || food < 1 || food > 64 ||
    !Number.isInteger(founders) || founders < 1 || founders > 32 ||
    !["local", "contact", "shifted"].includes(feedback) || typeof config.mutate !== "boolean")
    throw new Error("Invalid Resonance settings");
  const n = size * size;
  const bytes = () => new Uint8Array(n);
  const w = {
    config, tick: 0, initial: 0, residual: 0,
    food: new Uint32Array(n).fill(food), waste: new Uint32Array(n),
    body: bytes(), pin: bytes(), charge: bytes(), genes: bytes(),
    signal: new Int32Array(n), debt: bytes(), fired: bytes(), stimulus: bytes(), block: bytes(),
    // Workspace is overwritten each step. Neighbour indices are fixed by geometry.
    edges: new Int32Array(4 * n), scratch: new Uint32Array(n), wave: new Int32Array(n),
    firing: bytes(), winner: new Int32Array(n), priority: new Uint32Array(n),
    totals: { pulses: 0, contact: 0, field: 0, growth: 0, fieldGrowth: 0, deaths: 0, cutDeaths: 0, cutMass: 0, mutations: 0, recycled: 0, sparks: 0, sparkHits: 0 },
  };
  const index = (x: number, y: number) => ((y + size) % size) * size + (x + size) % size;
  for (let i = 0; i < n; i++) {
    const x = i % size, y = Math.floor(i / size);
    w.edges.set([index(x+1,y), index(x,y+1), index(x-1,y), index(x,y-1)], i * 4);
  }
  for (let k = 0; k < founders; k++) {
    const key = mix(seed ^ Math.imul(k + 1, 0x93accd49));
    const cx = k ? key % size : size / 2, cy = k ? (key >>> 16) % size : size / 2;
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
      const i = index(cx + x, cy + y);
      if (x*x + y*y > 9 || w.body[i]) continue;
      w.body[i] = BODY;
      w.pin[i] = 4;
      w.genes[i] = mix(key) & 63;
      w.charge[i] = 10 + (mix(key ^ i) % 6);
      if (x === 0 && y === 0) w.stimulus[i] = 1;
    }
  }
  w.initial = matter(w);
  return w;
}
export type World = ReturnType<typeof create>;

type Stocks = Pick<World, "food" | "waste" | "charge" | "body" | "pin">;
export function matter(w: Stocks) {
  let mass = 0;
  for (let i = 0; i < w.food.length; i++)
    mass += w.food[i] + w.waste[i] + w.body[i] + w.pin[i] + w.charge[i];
  return mass;
}

export function intervene(w: World, i: number, tool: "spark" | "cut" | "block" | "unblock") {
  if (!Number.isInteger(i) || i < 0 || i >= w.body.length) throw new Error("Invalid site");
  if (tool === "spark" && w.body[i] && w.stimulus[i] !== 2) {
    w.stimulus[i] = 2;
    w.totals.sparks++;
  }
  if (tool === "block" || tool === "unblock") w.block[i] = Number(tool === "block");
  if (tool === "cut") {
    const removed = w.body[i] + w.charge[i] + w.pin[i];
    w.totals.cutDeaths += Number(w.body[i] !== 0);
    w.totals.cutMass += removed;
    w.waste[i] += removed;
    w.body[i] = w.charge[i] = w.pin[i] = w.genes[i] = w.stimulus[i] = w.fired[i] = 0;
    // A site still owes its negative source after a cut or loss of tissue.
  }
}

// One full synchronous update. A block insulates a site from its four neighbours
// for signal and contact only. The local store, drive and resource transport remain.
export function step(w: World) {
  const { seed, mutate, feedback } = w.config;
  const { body, pin, charge, genes, signal, wave, debt, edges, block, winner, priority, firing, fired, totals } = w;
  const n = body.length, clock = mix(seed ^ Math.imul(w.tick + 1, 0x9e3779b9));
  spread(w.food, w.scratch, edges, clock ^ 0x1863da59);
  [w.food, w.scratch] = [w.scratch, w.food];
  spread(w.waste, w.scratch, edges, clock ^ 0xc90f889a);
  [w.waste, w.scratch] = [w.scratch, w.waste];
  const { food, waste } = w;
  winner.fill(NO_BID);
  firing.fill(0);

  for (let i = 0; i < n; i++) {
    // Coefficients sum to 63/64. From zero, |signal| <= 64 * OUTPUT,
    // so the signed numerator never exceeds 4,128,768 in magnitude.
    let sum = 31 * signal[i];
    for (let d = 0; d < 4; d++) {
      const j = edges[i * 4 + d];
      sum += 8 * (block[i] || block[j] ? signal[i] : signal[j]);
    }
    wave[i] = Math.trunc(sum / 64);
    if (debt[i]) {
      wave[i] -= OUTPUT / RECOVERY;
      debt[i]--;
    }
  }

  // Rank by post-diffusion food plus jitter of under eight food units. A target is
  // already shaded by the bidder, but snapshot it independently of that rule.
  w.scratch.set(food);
  // Decide all events before writing new discharges, births or losses.
  for (let i = 0; i < n; i++) {
    const key = clock ^ Math.imul(i + 1, 0x85ebca6b);
    // Only exposed water can recycle. Growth casts a one-site shadow.
    if (waste[i] && !body[i] && !pin[i] && (mix(key ^ 11) & 255) < 12 &&
        !body[edges[4*i]] && !body[edges[4*i+1]] && !body[edges[4*i+2]] && !body[edges[4*i+3]]) {
      waste[i]--; food[i]++; totals.recycled++;
    }
    if (pin[i] && (mix(key ^ 23) & 511) < pin[i]) {
      pin[i]--; waste[i]++;
    }
    if (!body[i]) continue;
    const g = genes[i];
    // Fast uptake costs extra reserve to fire. Pinning also accelerates uptake.
    const ready = 8 + uptake(g);
    // After reaching the excitable range, filling the last few slots is slow.
    const mask = charge[i] < ready ? 255 : 2047;
    if (charge[i] < CAPACITY && food[i] && (mix(key ^ 37) & mask) < food[i] * (4 + uptake(g) + pin[i])) {
      food[i]--; charge[i]++;
    }
    if (!pin[i] && (mix(key ^ 57) & 1023) < 24) {
      let support = 0;
      for (let d = 0; d < 4; d++) support += body[edges[i * 4 + d]];
      if (support < BODY * 2) {
        winner[i] = EXPOSED_LOSS;
        continue;
      }
    }
    if (debt[i] || charge[i] < ready) continue;
    let contact = false, target = -1, best = -1, neighbours = 0;
    for (let d = 0; d < 4; d++) {
      const j = edges[i * 4 + d];
      if (body[j]) {
        neighbours++;
        if (fired[j] && !block[i] && !block[j]) contact = true;
      } else {
        const score = w.scratch[j] * 1024 + (mix(key ^ (71+d)) & 8191);
        if (score > best) { best = score; target = j; }
      }
    }
    const sensor = feedback === "shifted" ? (i + n/2) % n : i;
    const rising = feedback !== "contact" && wave[sensor] > signal[sensor] && wave[sensor] >= threshold(g);
    const driven = contact || w.stimulus[i] || charge[i] === CAPACITY;
    if (!driven && !rising) continue;
    firing[i] = driven ? 1 : 2;
    if (w.stimulus[i] === 2) totals.sparkHits++;
    if (contact && !w.stimulus[i] && charge[i] < CAPACITY) totals.contact++;
    // Prioritise growth at exposed ends. Bids cost nothing until accepted.
    if (target < 0 || charge[i] < BODY + investment(g) + 1 + uptake(g) ||
        (mix(key ^ 99) & 255) >= 260 - neighbours * 65) continue;
    const bid = mix(key ^ 101);
    if (winner[target] < 0 || bid > priority[target]) {
      winner[target] = i;
      priority[target] = bid;
    }
  }
  w.stimulus.fill(0);

  // Debit winning growth into previously empty sites. New tissue cannot
  // fire, lose material or win a second target on its first step.
  for (let j = 0; j < n; j++) {
    const i = winner[j];
    if (i < 0) continue;
    charge[i] -= BODY;
    if (pin[i] && pin[j] < MAX_PIN) {
      pin[i]--;
      pin[j]++;
    }
    body[j] = BODY;
    const key = mix(clock ^ j ^ 0x5938e22b);
    const change = mutate && (key & 31) === 0;
    genes[j] = change ? vary(genes[i], mix(key)) : genes[i];
    totals.growth++;
    if (change) totals.mutations++;
    if (firing[i] === 2) totals.fieldGrowth++;
  }

  let mass = 0;
  for (let i = 0; i < n; i++) {
    if (firing[i]) {
      const p = Math.min(MAX_PIN - pin[i], investment(genes[i]));
      pin[i] += p;
      const spent = 1 + uptake(genes[i]);
      waste[i] += spent;
      charge[i] -= spent + p;
      wave[i] += OUTPUT;
      debt[i] = RECOVERY;
      totals.pulses++;
      if (firing[i] === 2) totals.field++;
    } else if (body[i] && winner[i] < 0 &&
        (winner[i] === EXPOSED_LOSS || (mix(clock ^ i ^ 0x8ac2dbe3) & 1023) < (pin[i] ? 1 : 5))) {
      waste[i] += body[i] + charge[i];
      body[i] = charge[i] = genes[i] = 0;
      totals.deaths++;
    }
    mass += food[i] + waste[i] + body[i] + pin[i] + charge[i];
  }
  w.signal = wave; w.wave = signal;
  w.fired = firing; w.firing = fired;
  w.tick++;
  w.residual = mass - w.initial;
  if (w.residual !== 0) throw new Error("Matter imbalance at tick " + w.tick + " (" + w.residual + ")");
}
