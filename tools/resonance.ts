// Emit one JSON line per run. All three feedback arms share an initial state.
// deno run --no-lock tools/resonance.ts --seeds 11,23,37,58 --ticks 4096
// deno run --no-lock tools/resonance.ts --seeds 1,2 --food 6 --size 128 --founders 1 --no-mutation
import { parseArgs } from "node:util";
import { create, defaults } from "../apps/lab/src/resonance/kernel.ts";
import { trial } from "../apps/lab/src/resonance/observe.ts";

const { values } = parseArgs({
  args: Deno.args,
  options: {
    seeds: { type: "string", default: "1,2" },
    ticks: { type: "string", default: "4096" },
    food: { type: "string", default: String(defaults.food) },
    size: { type: "string", default: String(defaults.size) },
    founders: { type: "string", default: String(defaults.founders) },
    "no-mutation": { type: "boolean", default: false },
  },
});
if (!/^\d+(,\d+)*$/.test(values.seeds)) throw new Error("Supply comma-separated integer seeds");
for (const seed of values.seeds.split(",").map(Number)) {
  for (const feedback of ["local", "contact", "shifted"] as const) {
    const w = create({
      seed, feedback, food: Number(values.food), size: Number(values.size),
      founders: Number(values.founders), mutate: !values["no-mutation"],
    });
    console.log(JSON.stringify(trial(w, Number(values.ticks))));
  }
}
