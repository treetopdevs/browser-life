// deno run --no-lock docs/countercurrent-2026-12-12/reference.ts
import { create, step } from "../../apps/lab/src/resonance/kernel.ts";
import { census } from "../../apps/lab/src/resonance/observe.ts";
import { compare, tiles } from "../../apps/lab/src/countercurrent/space.ts";

// No manual interventions. This is the exposed conducting tissue only.
const w = create({ seed: 1, food: 8, founders: 1 });
for (const tick of [4096, 16384, 32768, 65536, 131072, 262144, 524288, 594372]) {
  while (w.tick < tick - 512) step(w);
  const fine = tiles(w.body, 160, 16), broad = tiles(w.body, 160, 32);
  const baseline = w.totals.pulses;
  while (w.tick < tick) step(w);
  console.log(JSON.stringify({
    tick, occupied: census(w).occupied, pulses512: w.totals.pulses - baseline,
    fine: compare(tiles(w.body,160,16), fine), broad: compare(tiles(w.body,160,32), broad),
    ...w.totals, residual: w.residual,
  }));
}
