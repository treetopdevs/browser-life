import { create, FREE, step } from "./kernel.ts";
import { fingerprint } from "./observe.ts";
import { tiles } from "./space.ts";

// A single bundled sample of the default world. Only persistent fields are
// stored. Rebuild all position indices and the full 512-tick display history.
export async function replaySample(bytes: Uint8Array<ArrayBuffer>) {
  // Vite serves .json.gz with Content-Encoding, so fetch may already have
  // decompressed the response. Local file reads still include the gzip header.
  const stream = new Blob([bytes]).stream();
  const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const data = await new Response(gzip ? stream.pipeThrough(new DecompressionStream("gzip")) : stream).json();
  const w = create();
  if (data.tick !== 593860) throw new Error("Unexpected sample tick");
  for (const k of ["x","y","rule","heading","trail","wake","pulse","charge"] as const) {
    if (data[k].length !== w[k].length) throw new Error("Incomplete sample");
    w[k].set(data[k]);
  }
  w.tick = data.tick;
  w.totals = data.totals;
  w.maxPile = data.maxPile;
  w.mass.fill(0);
  w.bound.fill(0);
  w.active = w.peak = 0;
  const side = w.config.side;
  for (let p = 0; p < w.x.length; p++) {
    const i = (w.y[p] >> 6)*side + (w.x[p] >> 6);
    w.site[p] = i;
    w.mass[i]++;
    w.peak = Math.max(w.peak,w.mass[i]);
    if (w.rule[p] !== FREE) {
      w.active++;
      w.bound[i]++;
    }
  }
  if (fingerprint(w) !== "e776f992") throw new Error("Sample state mismatch");
  const maps = [tiles(w.mass,side,16)];
  for (let k = 0; k < 512; k++) {
    step(w);
    maps.push(tiles(w.mass,side,16));
  }
  if (fingerprint(w) !== "9ce41848") throw new Error("Sample replay mismatch");
  return { w, maps };
}
