import { FREE, step, type World } from "./kernel.ts";
import { afterTranslation, compare, tiles } from "./space.ts";

export function fingerprint(w: World) {
  // Physical state only, so the different steering settings can share a start.
  let h = 2166136261;
  for (const a of [w.x, w.y, w.heading, w.rule, w.mass, w.bound, w.trail, w.wake, w.charge, w.pulse, w.spark])
    for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619);
  return (h >>> 0).toString(16).padStart(8,"0");
}

export function histogram(w: World) {
  const bins = new Uint32Array(16);
  for (let p = 0; p < w.rule.length; p++)
    if (w.rule[p] !== FREE) bins[w.rule[p]]++;
  return bins;
}

export function snapshot(w: World) {
  const { side } = w.config;
  return {
    tick: w.tick, fine: tiles(w.mass, side, 16), broad: tiles(w.mass, side, 32),
    carrying: tiles(w.bound, side, 32), totals: { ...w.totals },
  };
}

export function measure(w: World, before: ReturnType<typeof snapshot>) {
  const now = snapshot(w);
  const elapsed = w.tick - before.tick;
  if (elapsed <= 0) throw new Error("Measure over a positive interval");
  const t = before.totals;
  return {
    tick: w.tick, elapsed, active: w.active, peak: w.peak, maxPile: w.maxPile, residual: w.residual,
    fine: compare(now.fine,before.fine), broad: compare(now.broad,before.broad),
    carrying: compare(now.carrying,before.carrying),
    shifted: afterTranslation(now.broad,before.broad),
    fires: w.totals.fires-t.fires, empty: w.totals.empty-t.empty,
    captures: w.totals.captures-t.captures, releases: w.totals.releases-t.releases,
    changes: w.totals.changes-t.changes, crossings: w.totals.crossings-t.crossings,
  };
}

export function* survey(w: World, ticks: number[]) {
  const initialHash = fingerprint(w);
  for (const tick of ticks) {
    if (!Number.isSafeInteger(tick) || tick > 1_000_000 || tick - w.tick < 512)
      throw new Error("Observation ticks must be at least 512 apart and at most 1,000,000");
    while (w.tick < tick - 512) step(w);
    const before = snapshot(w);
    while (w.tick < tick) step(w);
    yield { ...w.config, initialHash, end: fingerprint(w), ...measure(w,before) };
  }
}
