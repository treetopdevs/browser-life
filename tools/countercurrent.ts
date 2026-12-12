// deno run --no-lock tools/countercurrent.ts
// deno run --no-lock tools/countercurrent.ts --seeds 1 --arms coupled --ticks 4096,16384,32768,65536,131072,262144,524288,594372
import { parseArgs } from "node:util";
import { create, defaults, type Steering } from "../apps/lab/src/countercurrent/kernel.ts";
import { survey } from "../apps/lab/src/countercurrent/observe.ts";

const { values } = parseArgs({ args: Deno.args, options: {
  seeds: { type: "string", default: "11,23,37" },
  arms: { type: "string", default: "coupled,trail,wake,drift" },
  ticks: { type: "string", default: "4096,8192,12288,16384" },
  units: { type: "string", default: String(defaults.units) },
  centre: { type: "boolean" }, "no-mutation": { type: "boolean" }, "no-bridge": { type: "boolean" },
} });
function integers(s: string) {
  if (!/^\d+(,\d+)*$/.test(s)) throw new Error("Supply comma-separated integer values");
  return s.split(",").map(Number);
}
const ticks = integers(values.ticks);
for (const seed of integers(values.seeds)) for (const arm of values.arms.split(",")) {
  const w = create({ seed, steering: arm as Steering, units: Number(values.units),
    start: values.centre ? "centre" : "cloud", mutate: !values["no-mutation"], bridge: !values["no-bridge"] });
  for (const row of survey(w,ticks)) console.log(JSON.stringify(row));
}
