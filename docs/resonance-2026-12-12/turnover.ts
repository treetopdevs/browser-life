// deno run --no-lock docs/resonance-2026-12-12/turnover.ts
// Exploratory spatial check after observing the plateau on the default run.
import { create, step } from "../../apps/lab/src/resonance/kernel.ts";
import { census, fingerprint } from "../../apps/lab/src/resonance/observe.ts";

const w = create();
const start = 16_384;
while (w.tick < start) {
  step(w);
  if (w.tick % 4096 === 0)
    console.log(JSON.stringify({ tick: w.tick, occupied: census(w).occupied, end: fingerprint(w) }));
}
const baseline = w.body.slice();
const retained = baseline.slice();
const initial = census(w).occupied;
const { growth, deaths } = w.totals;

for (let dt = 1; dt <= start; dt++) {
  step(w);
  // New tissue can only arrive in a previously vacant position.
  for (let i = 0; i < retained.length; i++) if (!w.body[i]) retained[i] = 0;
  if (dt % 4096 !== 0) continue;
  const occupied = census(w).occupied;
  const overlap = baseline.reduce((n, b, i) => n + Number(b && w.body[i] > 0), 0);
  console.log(JSON.stringify({
    tick: w.tick, initial, occupied, overlap,
    continuouslyOccupied: retained.filter(Boolean).length,
    growth: w.totals.growth - growth, deaths: w.totals.deaths - deaths,
    end: fingerprint(w), residual: w.residual,
  }));
}
