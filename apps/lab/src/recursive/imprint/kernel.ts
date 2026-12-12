type Switches = { control: boolean; mutate: boolean };

export const SIDE = 96;
const N = SIDE * SIDE;
export const COOL = 28;
export const LIFE = 12;
const NONE = 255;

// Continuous marks around a six-position wheel can share a charge.
export function compatible(a: number, b: number) {
  const d = Math.abs(a - b);
  return !!a && !!b && (d === 1 || d === 5);
}
export function wrap(x: number, y: number) {
  return ((y + SIDE) % SIDE) * SIDE + (x + SIDE) % SIDE;
}
function mix(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
function geometry() {
  const result = Array.from({ length: 4 }, () => new Uint16Array(N));
  for (let i = 0; i < N; i++) {
    const x = i % SIDE, y = Math.floor(i / SIDE);
    result[0][i] = wrap(x, y - 1);
    result[1][i] = wrap(x, y + 1);
    result[2][i] = wrap(x - 1, y);
    result[3][i] = wrap(x + 1, y);
  }
  return result;
}
const next = geometry();
const tangent = [next[3], next[3], next[1], next[1]];
const back = [next[2], next[2], next[0], next[0]];

export function blank(seed: number) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error("Invalid Imprint seed");
  const bytes = () => new Uint8Array(N);
  return {
    seed,
    tick: 0,
    mark: bytes(),
    echo: bytes(),
    cool: bytes(),
    age: bytes(),
    wait: bytes(),
    // Passive provenance only, indexed by site. A stamp gives a source row's
    // birth tick. Its exact four source positions follow from the direction.
    dir: bytes().fill(NONE),
    first: bytes(),
    sourceTick: new Float64Array(N),
    olderTick: new Float64Array(N),
    twice: bytes(),
    flash: bytes(),
    trace: bytes(),
    // Scratch, overwritten each step.
    choice: new Int32Array(N),
    rank: new Uint32Array(N),
    winners: new Uint16Array(N),
    pairs: 0,
    flips: 0,
    changes: 0,
    spans: 0,
    detached: 0,
    live: 0,
    recovering: 0,
    residual: 0,
  };
}
export type World = ReturnType<typeof blank>;

function clear(w: World, i: number, cool: number) {
  w.echo[i] = cool ? w.mark[i] : 0;
  w.cool[i] = cool;
  w.mark[i] =
    w.wait[i] =
    w.age[i] =
    w.first[i] =
    w.twice[i] =
      0;
  w.dir[i] = NONE;
  w.sourceTick[i] = w.olderTick[i] = 0;
  if (!cool) w.trace[i] = 0;
  w.flash[i] = 0;
}
export function setMark(w: World, i: number, mark: number) {
  if (!Number.isInteger(i) || i < 0 || i >= N || !Number.isInteger(mark) || mark < 0 || mark > 6) {
    throw Error("Invalid Imprint site or mark");
  }
  clear(w, i, 0);
  w.mark[i] = mark;
}

export function census(w: World) {
  let live = 0, recovering = 0, ready = 0;
  for (let i = 0; i < N; i++) {
    if (w.mark[i]) live++;
    if (w.cool[i]) recovering++;
    if (!w.cool[i] && !w.mark[i]) ready++;
  }
  w.live = live;
  w.recovering = recovering;
  w.residual = live + recovering + ready - N;
  if (w.residual) throw Error("Overlapping material states");
}

export function create(seed: number) {
  const w = blank(seed);
  for (let k = 0; k < 18; k++) {
    const h = mix(seed ^ Math.imul(k + 1, 0x81cb3403));
    let i = k ? h % N : wrap(SIDE / 2 - 4, SIDE / 2);
    let mark = h % 6 + 1;
    for (let j = 0; j < 8; j++) {
      setMark(w, i, mark);
      i = next[(h & 512) ? 1 : 3][i];
      mark = (mark + ((h >> (j + 16)) & 1 ? 4 : 0)) % 6 + 1;
    }
  }
  census(w);
  return w;
}

function bid(w: World, i: number, id: number, score: number) {
  if (w.choice[i] < 0 || score > w.rank[i] || (score === w.rank[i] && id < w.choice[i])) {
    w.rank[i] = score;
    w.choice[i] = id;
  }
}

// Canonical axis direction enumerates each donor edge once per side. A
// candidate must win both donors and both receiving sites before it can act.
function contests(w: World, clock: number, reverse: boolean) {
  const { mark, wait, cool, choice } = w;
  choice.fill(-1);
  for (let k = 0; k < N; k++) {
    const i = reverse ? N - 1 - k : k;
    if (!mark[i] || wait[i]) continue;
    for (let d = 0; d < 4; d++) {
      const j = tangent[d][i];
      if (wait[j] || !compatible(mark[i], mark[j])) continue;
      const a = next[d][i], b = next[d][j];
      if (mark[a] || mark[b] || cool[a] || cool[b]) continue;
      // Exposed ends with one supporting neighbour have first access.
      // Isolated dimers can still print once both have charged for two ticks.
      const support = Number(compatible(mark[back[d][i]], mark[i])) +
        Number(compatible(mark[j], mark[tangent[d][j]]));
      if (!support && (w.age[i] < 2 || w.age[j] < 2)) continue;
      const id = 4 * i + d;
      const rank = support === 1 ? 2 : support ? 1 : 0;
      const score = rank * 0x40000000 + (mix(clock ^ Math.imul(id + 1, 0x85ebca6b)) >>> 2);
      bid(w, i, id, score);
      bid(w, j, id, score);
      bid(w, a, id, score);
      bid(w, b, id, score);
    }
  }
  let count = 0;
  for (let i = 0; i < N; i++) {
    const id = choice[i];
    if ((id >> 2) !== i) continue;
    const d = id & 3, j = tangent[d][i];
    if (choice[j] === id && choice[next[d][i]] === id && choice[next[d][j]] === id) {
      w.winners[count++] = id;
    }
  }
  return count;
}

function transfer(w: World, from: number, to: number, d: number, first: boolean, value: number) {
  clear(w, to, 0);
  // A mark carries its complement across the edge. Two crossings restore it.
  w.mark[to] = 7 - value;
  if (value === w.mark[from]) {
    w.dir[to] = d;
    w.first[to] = Number(first);
    w.sourceTick[to] = w.tick - w.age[from];
    w.olderTick[to] = w.sourceTick[from];
    w.twice[to] = Number(w.dir[from] === d && w.first[from] === Number(first));
  }
  w.flash[to] = 4;
}

// Every qualifying window has two adjacent complete new pairs. Each pair
// came from the same positions one row back at each of two successive steps.
export function observe(w: World, i: number, d: number) {
  const t = tangent[d], prev = next[d ^ 1];
  let x = i, colours = 0, detached = true;
  for (let k = 0; k < 4; k++) {
    if (
      w.age[x] || !w.mark[x] || !w.twice[x] || w.dir[x] !== d || w.first[x] !== 1 - (k & 1) ||
      w.sourceTick[x] !== w.sourceTick[i] || w.olderTick[x] !== w.olderTick[i]
    ) return 0;
    colours |= 1 << w.mark[x];
    if (w.mark[prev[x]] || w.mark[prev[prev[x]]]) detached = false;
    x = t[x];
  }
  const two = colours & (colours - 1);
  if (!(two & (two - 1))) return 0;
  return detached ? 2 : 1;
}

export function step(w: World, switches: Switches, reverse = false) {
  const clock = mix(mix(w.seed) ^ Math.imul(w.tick + 1, 0x9e3779b9));
  const count = contests(w, clock, reverse);
  for (let k = 0; k < count; k++) {
    const id = w.winners[k], i = id >> 2, d = id & 3, j = tangent[d][i];
    const h = mix(clock ^ Math.imul(id + 1, 0x1fb731fd) ^ 0x3ab17405);
    const flip = switches.control && (h & 1) === 1;
    let a = w.mark[i], b = w.mark[j];
    if (switches.mutate && (h & 126) === 0) {
      if (h & 128) a = (2 * b - a + 5) % 6 + 1;
      else b = (2 * a - b + 5) % 6 + 1;
      w.changes += Number(a !== w.mark[i] || b !== w.mark[j]);
    }
    if (flip) w.flips++;
    transfer(w, i, next[d][i], d, true, flip ? b : a);
    transfer(w, j, next[d][j], d, false, flip ? a : b);
    w.wait[i] = (h & 1792) >= 768 ? 255 : 3;
    w.wait[j] = (h & 14336) >= 6144 ? 255 : 3;
  }
  // All contacts are disjoint. Newly printed sites were vacant and are
  // distinguished by the precomputed winner list from existing marks.
  for (let i = 0; i < N; i++) {
    if (w.cool[i] && --w.cool[i] === 0) w.echo[i] = 0;
    if (w.trace[i]) w.trace[i]--;
    if (w.flash[i]) w.flash[i]--;
    if (!w.mark[i]) continue;
    if (w.wait[i] === 255 || ++w.age[i] > LIFE) clear(w, i, COOL);
    else if (w.wait[i]) w.wait[i]--;
  }
  w.tick++;
  w.pairs += count;
  for (let k = 0; k < count; k++) {
    const id = w.winners[k], d = id & 3, a = next[d][id >> 2];
    w.age[a] = w.age[tangent[d][a]] = 0;
  }
  for (let k = 0; k < count; k++) {
    const id = w.winners[k], d = id & 3, a = next[d][id >> 2];
    const span = observe(w, a, d);
    if (!span) continue;
    w.spans++;
    if (span === 2) w.detached++;
    let x = a;
    for (let j = 0; j < 4; j++) {
      w.trace[x] = Math.max(w.trace[x], span === 2 ? 24 : 12);
      x = tangent[d][x];
    }
  }
  census(w);
}

// Brush changes operate only on local material. Reordering clears affected
// provenance because the new neighbourhood did not arise through transmission.
export function edit(w: World, tool: number, x: number, y: number) {
  if (!Number.isInteger(x) || x < 0 || x >= SIDE || !Number.isInteger(y) || y < 0 || y >= SIDE) {
    throw Error("Invalid Imprint brush position");
  }
  if (tool === 0) {
    for (let dx = -6; dx < 6; dx++) setMark(w, wrap(x + dx, y), 1 + (dx + 6) % 6);
  } else if (tool === 1 || tool === 2) {
    const affected: number[] = [];
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        if (dx * dx + dy * dy > 25) continue;
        const i = wrap(x + dx, y + dy);
        if (!w.mark[i]) continue;
        if (tool === 1) clear(w, i, COOL);
        else affected.push(i);
      }
    }
    for (let k = affected.length - 1; k >= 0; k--) {
      const i = affected[k], j = affected[mix(w.seed ^ w.tick ^ i) % (k + 1)];
      const mark = w.mark[i];
      w.mark[i] = w.mark[j];
      w.mark[j] = mark;
      w.dir[i] = NONE;
      w.twice[i] =
        w.trace[i] =
        w.first[i] =
        w.flash[i] =
          0;
      w.sourceTick[i] = w.olderTick[i] = 0;
    }
  } else throw Error("Unknown Imprint brush");
  census(w);
}
