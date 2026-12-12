// deno run --no-lock --allow-read=apps/lab/countercurrent/late.json.gz docs/countercurrent-2026-12-12/baseline.ts
import { create } from "../../apps/lab/src/countercurrent/kernel.ts";
import { histogram } from "../../apps/lab/src/countercurrent/observe.ts";
import { compare, tiles } from "../../apps/lab/src/countercurrent/space.ts";
import { replaySample } from "../../apps/lab/src/countercurrent/sample.ts";

// An additional counting-noise check. Draw independent pairs of unstepped
// clouds with the same budget and geometry. No field or trait is consulted.
const pairs = 512;
for (const width of [16,32]) {
  let c = 0, d = 0;
  for (let i = 0; i < pairs; i++) {
    const a = create({ seed: 10000+2*i }), b = create({ seed: 10001+2*i });
    const result = compare(tiles(a.mass,160,width),tiles(b.mass,160,width));
    c += result.contrast!;
    d += result.change!;
  }
  console.log({ width, meanContrast:c/pairs, meanRedistribution:d/pairs });
}

const { w } = await replaySample(await Deno.readFile("apps/lab/countercurrent/late.json.gz"));
console.log({ initial: [...histogram(create())], late: [...histogram(w)] });
