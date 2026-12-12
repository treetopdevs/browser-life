/// <reference lib="dom" />
// deno run --no-lock docs/recursive-2026-12-12/cascade/angles.ts
import { BLANK, create, step } from "../../../apps/lab/src/recursive/cascade/kernel.ts";

for (const seed of [41, 53, 67, 79, 83, 97]) {
  for (const arm of ["narrow", "clockwise", "balanced"]) {
    const w = create(seed);
    const settings = {
      mutate: true,
      control: false,
      sameSide: arm === "narrow",
      balanced: arm === "balanced",
    };
    let reused = 0;
    while (w.tick < 8192) {
      step(w, settings);
      if (w.tick > 8192 - 512) reused += w.last.reused;
    }
    const routes = new Set<number>();
    let pass = 0, marked = 0;
    for (const code of w.current.table) {
      if (code === BLANK) continue;
      marked++;
      if ((code & 3) === (code >> 2)) pass++;
      routes.add(code);
    }
    if (marked !== w.marked) throw new Error("Inconsistent occupancy");
    console.log(JSON.stringify({
      seed, arm, tick: w.tick, marked, pass, fraction: marked ? pass / marked : null,
      types: routes.size, reused,
    }));
  }
}
