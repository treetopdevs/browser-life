// Countercurrent. The integer units in flight are the entire matter budget.
// Light powers their motion and charging. Guide, wake and charge are fields.
export type Steering = "coupled" | "trail" | "wake" | "drift";
export interface Settings {
  seed: number;
  side: number;
  units: number;
  steering: Steering;
  mutate: boolean;
  start: "cloud" | "centre";
  bridge: boolean;
}
export const defaults: Settings = {
  seed: 1, side: 160, units: 4800, steering: "coupled", mutate: true, start: "cloud", bridge: true,
};
export const REST = 24;
export const FREE = 255;
export const range = (g: number) => 5 + 3*(g & 3);
export const aversion = (g: number) => 3 + ((g >> 2) & 3);

function mix(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

const quarter = [0,12,24,36,45,53,59,63,64];
function sin(h: number) {
  const a = h & 15;
  return quarter[a > 8 ? 16-a : a] * (h & 16 ? -1 : 1);
}
// Angles in 32nds of a turn, coordinates in 64ths of a pixel.
const dx = Int16Array.from({length: 32}, (_, i) => Math.round(3*sin(i+8)/4));
const dy = Int16Array.from({length: 32}, (_, i) => Math.round(3*sin(i)/4));
const sx = Int16Array.from({length: 128}, (_, i) => range(i >> 5)*sin(i+8));
const sy = Int16Array.from({length: 128}, (_, i) => range(i >> 5)*sin(i));

function wrap(x: number, size: number) {
  return x < 0 ? x + size : x >= size ? x - size : x;
}

export function create(settings: Partial<Settings> = {}) {
  const config = Object.freeze({ ...defaults, ...settings });
  const { seed, side, units, steering, mutate, start, bridge } = config;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
      !Number.isInteger(side) || side < 32 || side > 256 || side % 32 ||
      !Number.isInteger(units) || units < 1 || units > 32768 ||
      !["coupled", "trail", "wake", "drift"].includes(steering) ||
      !["cloud", "centre"].includes(start) || typeof mutate !== "boolean" || typeof bridge !== "boolean")
    throw new Error("Invalid Countercurrent settings");
  const n = side * side;
  const field = () => new Uint16Array(n);
  const w = {
    config, tick: 0, active: 0, residual: 0, peak: 0, maxPile: 0,
    x: new Uint16Array(units), y: new Uint16Array(units),
    heading: new Uint8Array(units), rule: new Uint8Array(units),
    mass: field(), bound: field(), trail: field(), wake: field(),
    charge: new Uint8Array(n), pulse: new Uint8Array(n), spark: new Uint8Array(n),
    // Geometry and scratch buffers never participate in inheritance.
    edges: new Int32Array(4*n), site: new Int32Array(units), donor: new Int16Array(n),
    priority: new Uint32Array(n), nextTrail: field(), nextWake: field(), nextPulse: new Uint8Array(n),
    totals: { fires: 0, empty: 0, captures: 0, releases: 0, changes: 0, crossings: 0 },
  };
  for (let i = 0; i < n; i++) {
    const x = i % side;
    w.edges[4*i] = x ? i-1 : i+side-1;
    w.edges[4*i+1] = x === side-1 ? i-side+1 : i+1;
    w.edges[4*i+2] = wrap(i-side,n);
    w.edges[4*i+3] = wrap(i+side,n);
  }
  const size = side*64;
  for (let p = 0; p < units; p++) {
    const key = mix(seed ^ Math.imul(p+1,0x9368e53d));
    const span = start === "centre" ? (side >> 2)*64 : size;
    w.x[p] = ((size-span)>>1) + mix(key ^ 17) % span;
    w.y[p] = ((size-span)>>1) + mix(key ^ 19) % span;
    w.heading[p] = key & 31;
    w.rule[p] = (key & 192) ? (key >>> 9) & 15 : FREE;
    const i = (w.y[p] >> 6)*side + (w.x[p] >> 6);
    w.site[p] = i;
    w.mass[i]++;
    if (w.rule[p] !== FREE) {
      w.bound[i]++;
      w.active++;
      w.charge[i] = 48;
    }
    w.peak = Math.max(w.peak, w.mass[i]);
  }
  w.maxPile = w.peak;
  return w;
}
export type World = ReturnType<typeof create>;

function siteAhead(x: number, y: number, k: number, size: number, side: number) {
  return (wrap(y + sy[k],size) >> 6)*side + (wrap(x + sx[k],size) >> 6);
}
function score(w: World, i: number, attract: boolean, repel: number) {
  return (attract ? Math.min(1800,w.trail[i])*4 : 0) - repel*w.wake[i];
}

function move(w: World, clock: number) {
  const { side, units, steering } = w.config;
  const { x,y,site,heading,rule,mass,bound,donor,priority } = w;
  const size = side*64;
  const attract = steering === "coupled" || steering === "trail";
  const avoid = steering === "coupled" || steering === "wake";
  mass.fill(0);
  bound.fill(0);
  donor.fill(-1);
  let crossed = 0;
  for (let p = 0; p < units; p++) {
    const key = mix(clock ^ Math.imul(p+1,0x85ebca6b));
    const g = rule[p];
    let h = heading[p];
    const sign = (key & 256) ? 1 : -1;
    if (g !== FREE && (attract || avoid)) {
      const base = (g & 3)*32;
      const repel = avoid ? aversion(g) : 0;
      const f = score(w,siteAhead(x[p],y[p],base+h,size,side),attract,repel);
      const l = score(w,siteAhead(x[p],y[p],base+((h+28)&31),size,side),attract,repel);
      const r = score(w,siteAhead(x[p],y[p],base+((h+4)&31),size,side),attract,repel);
      if (f < l || f < r) h += 2*(l === r ? sign : l > r ? -1 : 1);
    }
    if ((key & 31) < (g === FREE ? 12 : 3)) h += sign;
    h &= 31;
    heading[p] = h;
    x[p] = wrap(x[p] + dx[h], size);
    y[p] = wrap(y[p] + dy[h], size);
    const i = (y[p] >> 6)*side + (x[p] >> 6);
    if (site[p] !== i) crossed++;
    site[p] = i;
    mass[i]++;
    if (g === FREE) continue;
    bound[i]++;
    const bid = mix(key ^ 0x5e79db03);
    if (donor[i] < 0 || bid > priority[i]) {
      donor[i] = g; // snapshot the winning rule before any carrier can come loose
      priority[i] = bid;
    }
  }
  w.totals.crossings += crossed;
}

// Previous fields and pulse ages are immutable until the entire pass is done.
function conduct(w: World, clock: number) {
  const { bridge, units } = w.config;
  const { edges, mass, bound, trail, wake, charge, pulse, spark, nextTrail, nextWake, nextPulse } = w;
  let total = 0, peak = 0, fires = 0, empty = 0;
  for (let i = 0; i < mass.length; i++) {
    const l = edges[4*i], r = edges[4*i+1], u = edges[4*i+2], d = edges[4*i+3];
    const traffic = bound[i];
    let q = Math.min(255,Math.max(0,charge[i] - 2) + 24*traffic);
    let age = pulse[i] ? pulse[i]-1 : 0;
    if (!pulse[i] && q >= 16 && (bridge || traffic)) {
      if (spark[i] || pulse[l] === REST || pulse[r] === REST || pulse[u] === REST || pulse[d] === REST ||
          (q >= 115 && (mix(clock ^ i ^ 0x78df32e1) & 511) === 0)) {
        age = REST;
        q = Math.max(0,q-96);
        fires++;
        if (!mass[i]) empty++;
      }
    }
    nextPulse[i] = age;
    charge[i] = q;
    // Four neighbours and weight four at centre. Numerators fit signed i32,
    // even if all 32,768 units arrive in one pixel and fields saturate.
    const t = 4*trail[i]+trail[l]+trail[r]+trail[u]+trail[d];
    const a = 4*wake[i]+wake[l]+wake[r]+wake[u]+wake[d];
    nextTrail[i] = Math.min(65535, ((t*30) >> 8) + 80*traffic);
    nextWake[i] = Math.min(65535, ((a*255) >> 11) + (age === REST ? 420 : 0));
    total += mass[i];
    peak = Math.max(peak,mass[i]);
  }
  w.peak = peak;
  w.maxPile = Math.max(w.maxPile,peak);
  w.residual = total - units;
  if (w.residual) throw new Error("Matter imbalance at tick " + (w.tick+1));
  w.totals.fires += fires;
  w.totals.empty += empty;
  w.trail = nextTrail; w.nextTrail = trail;
  w.wake = nextWake; w.nextWake = wake;
  w.pulse = nextPulse; w.nextPulse = pulse;
  spark.fill(0);
}

function exchange(w: World, clock: number) {
  const { rule, site, bound, pulse, donor, totals } = w;
  let active = 0;
  for (let p = 0; p < rule.length; p++) {
    const i = site[p], key = mix(clock ^ p ^ 0x1fb731fd);
    if (rule[p] === FREE) {
      if (donor[i] < 0 || (key & 7)) continue;
      let g = donor[i];
      if (w.config.mutate && (key & 248) === 0) {
        const shift = (key & 256) ? 2 : 0;
        const old = (g >> shift) & 3;
        g += (old === 0 || (old !== 3 && (key & 512)) ? 1 : -1) * (1 << shift);
        totals.changes++;
      }
      rule[p] = g;
      bound[i]++;
      totals.captures++;
    } else if (pulse[i] === REST && (key & 15) === 0) {
      rule[p] = FREE;
      bound[i]--;
      totals.releases++;
      continue;
    }
    active++;
  }
  // Count conductors independently from their on-grid projection.
  let projected = 0;
  for (let i = 0; i < bound.length; i++) {
    if (bound[i] > w.mass[i]) throw new Error("Too many conductors at site " + i);
    projected += bound[i];
  }
  if (projected !== active) throw new Error("Conducting matter imbalance at tick " + (w.tick+1));
  w.active = active;
}

export function step(w: World) {
  const clock = mix(mix(w.config.seed) ^ Math.imul(w.tick+1,0x9e3779b9));
  move(w,clock);
  conduct(w,clock);
  exchange(w,clock);
  w.tick++;
}

export type Brush = "spark" | "trail" | "wake" | "erase";

// Edits affect only fields at a single site. Even a manual spark requires
// sufficient charge and a site outside its recovery interval.
export function paint(w: World, i: number, tool: Brush) {
  if (!Number.isInteger(i) || i < 0 || i >= w.mass.length) throw new Error("Invalid site");
  switch (tool) {
    case "trail": w.trail[i] = 3200; break;
    case "wake": w.wake[i] = 4800; break;
    case "spark": w.spark[i] = 1; break;
    case "erase": w.trail[i] = w.wake[i] = w.charge[i] = w.spark[i] = w.pulse[i] = 0; break;
  }
}

export function steering(w: World, trail: boolean, wake: boolean) {
  const steering: Steering = trail ? wake ? "coupled" : "trail" : wake ? "wake" : "drift";
  w.config = Object.freeze({ ...w.config, steering });
}
