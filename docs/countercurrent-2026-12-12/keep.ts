// From the workspace root, run
// deno run --no-lock --allow-write=apps/lab/countercurrent/late.json.gz docs/countercurrent-2026-12-12/keep.ts
import { create, step } from "../../apps/lab/src/countercurrent/kernel.ts";
import { replaySample } from "../../apps/lab/src/countercurrent/sample.ts";
import { fingerprint } from "../../apps/lab/src/countercurrent/observe.ts";

const w = create();
while (w.tick < 594372 - 512) step(w);
const sample = JSON.stringify({
  tick: w.tick, totals: w.totals, maxPile: w.maxPile,
  x: [...w.x], y: [...w.y], rule: [...w.rule], heading: [...w.heading],
  trail: [...w.trail], wake: [...w.wake], pulse: [...w.pulse], charge: [...w.charge],
});
const compressed = new Blob([sample]).stream().pipeThrough(new CompressionStream("gzip"));
const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
console.log("Stored tick",w.tick,"state",fingerprint(w),"bytes",bytes.length);
await replaySample(bytes);
await Deno.writeFile("apps/lab/countercurrent/late.json.gz",bytes);
