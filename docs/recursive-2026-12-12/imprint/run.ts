// deno run --no-lock docs/recursive-2026-12-12/imprint/run.ts
import {
  blank,
  census,
  COOL,
  create,
  setMark,
  step,
  wrap,
} from "../../../apps/lab/src/recursive/imprint/kernel.ts";

const rows = ["123454321656", "123456543216"];
function signature(row: string) {
  const starts = [...row].slice(0, -1).map((_, i) => row.slice(i, i + 2));
  return JSON.stringify([
    [...row].sort(),
    row[0],
    row.at(-1),
    starts.filter((_, i) => !(i % 2)).sort(),
    starts.sort(),
    [...row].slice(3).map((_, i) => new Set(row.slice(i, i + 4)).size >= 3),
  ]);
}
if (signature(rows[0]) !== signature(rows[1])) throw Error("Unmatched rows");

function assay(seed: number, row: string) {
  const w = blank(seed);
  const switches = { mutate: false, control: false };
  for (let x = 42; x < 54; x++) {
    setMark(w, wrap(x, 48), Number(row[x - 42]));
    w.cool[wrap(x, 47)] = COOL;
  }
  step(w, switches);
  const first = w.pairs;
  for (let x = 42; x < 54; x++) {
    const i = wrap(x, 48);
    setMark(w, i, 0);
    w.cool[i] = COOL;
  }
  census(w);
  step(w, switches);
  const { spans, detached } = w;
  while (w.tick < 32) step(w, switches);
  return { first, spans, detached, later: w.pairs - first };
}

const totals = rows.map((row) => ({ row, first: 0, spans: 0, detached: 0, later: 0 }));
let ahead = 0, behind = 0;
for (let seed = 101; seed <= 228; seed++) {
  const results = rows.map((row) => assay(seed, row));
  if (results[0].first !== results[1].first) throw Error("First contacts differ");
  ahead += Number(results[0].later > results[1].later);
  behind += Number(results[0].later < results[1].later);
  results.forEach((r, i) => {
    for (const k of ["first", "spans", "detached", "later"] as const) totals[i][k] += r[k];
  });
}
console.log(JSON.stringify({ totals, ahead, behind }));

for (const seed of [11, 23, 37, 1]) {
  for (const control of [false, true]) {
    const w = create(seed);
    const advance = (until: number) => {
      while (w.tick < until) step(w, { control, mutate: true });
    };
    for (const tick of seed === 1 ? [65536] : [1024, 4096, 16384]) {
      advance(tick - 512);
      const { pairs, spans, detached, flips, changes } = w;
      advance(tick);
      console.log(
        JSON.stringify({
          seed,
          control,
          tick,
          live: w.live,
          recovering: w.recovering,
          pairs: w.pairs - pairs,
          flips: w.flips - flips,
          changes: w.changes - changes,
          spans: w.spans - spans,
          detached: w.detached - detached,
          residual: w.residual,
        }),
      );
    }
  }
}
