import { step, type World } from "./kernel.ts";

// State only. Exclude counters, transient workspace and settings so controls
// with the same starting material can be compared. A replay check, not identity.
export function fingerprint(w: World) {
  let h = 2166136261;
  for (const field of [w.food, w.waste, w.body, w.pin, w.charge, w.genes,
    w.signal, w.debt, w.fired, w.stimulus, w.block]) {
    for (let i = 0; i < field.length; i++) h = Math.imul(h ^ field[i], 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function census(w: World) {
  let occupied = 0, food = 0, waste = 0, reserve = 0, polymer = 0;
  const variants = new Set<number>();
  for (let i = 0; i < w.body.length; i++) {
    food += w.food[i];
    waste += w.waste[i];
    reserve += w.charge[i];
    polymer += w.pin[i];
    if (w.body[i]) {
      occupied++;
      variants.add(w.genes[i]);
    }
  }
  return { occupied, variants: variants.size, availableFood: food, waste, reserve, polymer };
}

export function trial(w: World, ticks: number) {
  if (!Number.isSafeInteger(ticks) || ticks < 1 || ticks > 1_000_000)
    throw new Error("Choose 1–1,000,000 ticks");
  const start = fingerprint(w);
  let before = w.totals.pulses;
  for (let t = 0; t < ticks; t++) {
    if (t === ticks - 512) before = w.totals.pulses;
    step(w);
  }
  return {
    ...w.config, tick: w.tick, start, end: fingerprint(w), ...census(w), ...w.totals,
    window: Math.min(512, ticks), recentPulses: w.totals.pulses - before, residual: w.residual,
  };
}
