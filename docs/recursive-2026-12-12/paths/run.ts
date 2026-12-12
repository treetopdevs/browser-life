// deno run --no-lock docs/recursive-2026-12-12/paths/run.ts
import {
  at,
  CAP,
  create,
  edit,
  REPAIR,
  SIDE,
  step,
  type World,
} from "../../../apps/lab/src/recursive/paths/kernel.ts";

const selective = { control: false, mutate: true };
const center = 47;

function fork(source: World, x: number, arms: number) {
  const w = structuredClone(source);
  if (arms & 1) edit(w, 0, x, 48);
  if (arms & 2) edit(w, 1, x, 48);
  const sites: number[] = [];
  for (let a = -7; a <= 8; a++) for (let y = 42; y <= 54; y++) sites.push(at(x + a, y));
  const lives = sites.map((i) => w.integrity[i] > 0);
  function follow() {
    const paid = [0, 0], bound = [0, 0], original = [0, 0];
    const denied = w.totals.denied;
    for (let t = 0; t < 384; t++) {
      step(w, selective);
      for (let j = 0; j < sites.length; j++) {
        const i = sites[j];
        if (!w.integrity[i]) lives[j] = false;
        if (w.support[i]) paid[Number(j >= 104)]++;
      }
    }
    for (let j = 0; j < sites.length; j++) {
      const side = Number(j >= 104);
      if (w.integrity[sites[j]]) bound[side]++;
      if (lives[j]) original[side]++;
    }
    return { paid, bound, original, denied: w.totals.denied - denied };
  }
  const cut = follow();
  edit(w, 2, x, 48);
  return { cut, reconnected: follow() };
}

function intervention(w: World, traffic: number[][]) {
  const gap = (x: number) =>
    Math.abs(traffic[x][0] - traffic[center][0]) + Math.abs(traffic[x][1] - traffic[center][1]);
  const choices = traffic.map((_, i) => i).filter((i) =>
    Math.abs(i - center) >= 9 && Math.abs(i - center) <= 16
  );
  const match = choices.sort((a, b) => gap(a) - gap(b))[0];
  for (const x of [center, match]) {
    const arms = [0, 1, 2, 3].map((k) => fork(w, x, k));
    console.log(JSON.stringify({ seed: w.seed, x, traffic: traffic[x], arms }));
  }
}

function run(seed: number, control: boolean, end = 8192, lottery = false) {
  const w = create(seed);
  const traffic = Array.from({ length: SIDE }, () => [0, 0, 0, 0]);
  const first = w.count;
  let begin = { ...w.totals };
  while (w.tick < end) {
    if (w.tick === end - 1024) begin = { ...w.totals };
    const track = !control && !lottery && seed !== 1 && w.tick >= 1792 && w.tick < 2048;
    const old = track ? w.integrity.slice() : null;
    step(w, { ...selective, control, lottery });
    if (old) {
      for (let i = 42 * SIDE; i < 55 * SIDE; i++) {
        const p = w.support[i], d = p & 3;
        if (!p || d & 1) continue;
        for (let j = 0; j < (p >> 2); j++) {
          const x = (i + SIDE + (d === 0 ? -1 - j : j)) % SIDE;
          traffic[x][d >> 1]++;
          traffic[x][2 + (d >> 1)] += Math.min(CAP - old[i] + 1, REPAIR);
        }
      }
      if (w.tick === 2048) intervention(w, traffic);
    }
  }
  const late = { ...w.totals };
  for (const k of Object.keys(late) as (keyof typeof late)[]) late[k] -= begin[k];
  console.log(
    JSON.stringify({
      seed,
      control,
      lottery,
      end,
      first,
      count: w.count,
      flashes: w.flashes,
      residual: w.residual,
      late,
    }),
  );
}

for (const seed of [11, 23, 37]) for (const control of [false, true]) run(seed, control);
for (const seed of [11, 23, 37]) run(seed, false, 8192, true);
run(1, false, 32768);
