import { CAPACITY, RECOVERY, type World } from "./kernel.ts";

export const legends = {
  life: "Green tissue stores food. Gold fronts have just fired. Pale paths hold polymer.",
  field: "Amber is a positive signal. Blue shows the negative wake as a site recovers.",
  food: "Brighter blue means more available food. Tissue and reserve are hidden.",
  pin: "White shows polymer. Dim green shows living tissue without much support.",
  traits: "Redder colours mean faster uptake, greener means a higher threshold, bluer means more polymer investment.",
  rate: "Brighter amber means more pulses here in the last 256 ticks, including tissue since lost.",
};
export type View = keyof typeof legends;

export class History {
  events: number[][] = [];
  counts: Uint16Array;
  // Keep four timestamps per location even if a rhythm outlasts the heat map.
  private last: Float64Array;
  constructor(n: number) {
    this.counts = new Uint16Array(n);
    this.last = new Float64Array(4*n);
  }
  record(w: World) {
    const row: number[] = [];
    for (let i = 0; i < w.fired.length; i++) if (w.fired[i]) {
      row.push(i);
      this.counts[i]++;
      const k = 4*i;
      this.last[k] = this.last[k+1];
      this.last[k+1] = this.last[k+2];
      this.last[k+2] = this.last[k+3];
      this.last[k+3] = w.tick;
    }
    this.events.push(row);
    if (this.events.length > 256) for (const i of this.events.shift()!) this.counts[i]--;
  }
  gaps(i: number) {
    const out: number[] = [];
    for (let j = 4*i; j < 4*i + 3; j++)
      if (this.last[j]) out.push(this.last[j+1] - this.last[j]);
    return out;
  }
}

export function drawTrace(ctx: CanvasRenderingContext2D, h: History) {
  const { width, height } = ctx.canvas;
  const samples = h.events.map(row => row.length);
  const peak = Math.max(0, ...samples);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = getComputedStyle(ctx.canvas).color;
  ctx.globalAlpha = 0.16;
  for (const y of [2, height/2, height-2]) ctx.fillRect(0, y, width, 2);
  ctx.globalAlpha = 1;
  samples.forEach((count, i) => {
    const top = (height - 4) * count / Math.max(peak, 1);
    ctx.fillRect((256 - samples.length + i) * width / 256, height - 2 - top, width / 256, top);
  });
  return { peak, events: samples.reduce((a, b) => a + b, 0) };
}

export interface Viewport { x: number; y: number; span: number }

export function drawWorld(
  ctx: CanvasRenderingContext2D, image: ImageData, buffer: CanvasRenderingContext2D,
  w: World, h: History, view: View, box: Viewport, probe: number,
) {
  const { size } = w.config;
  const pixels = image.data;
  for (let i = 0; i < w.body.length; i++) {
    const live = w.body[i] > 0;
    const pin = w.pin[i] / 16, charge = w.charge[i] / CAPACITY;
    // Compress field magnitudes for display only. The simulation is integer.
    const positive = Math.min(1, Math.sqrt(Math.max(0, w.signal[i]) / 280));
    const negative = Math.min(1, Math.sqrt(Math.max(0, -w.signal[i]) / 140));
    let r = 9, g = 22, b = 26;
    switch (view) {
      case "life": {
        const glow = w.debt[i] / RECOVERY;
        const light = glow * glow;
        const water = Math.min(1, w.food[i] / 30);
        r += 80*positive + light*238;
        g += 45*positive + 19*negative + water*6;
        b += 60*negative + 10*water;
        if (live) {
          r += 9 + 128*pin + 26*charge;
          g += 70 + 71*pin + 88*charge + 128*light;
          b += 28 + 105*pin + 38*charge;
        } else if (pin) {
          r += 70*pin; g += 95*pin; b += 104*pin;
        }
        break;
      }
      case "field":
        r += 246*positive + 30*negative;
        g += 166*positive + 125*negative;
        b += 45*positive + 229*negative;
        break;
      case "food": {
        const f = Math.sqrt(w.food[i] / 36);
        r += 70*f; g += 153*f; b += 230*f;
        break;
      }
      case "pin":
        r += 235*pin; g += 181*pin + (live ? 44 : 0); b += 200*pin;
        break;
      case "traits":
        if (live) {
          const code = w.genes[i];
          r += 40 + 66*(code & 3);
          g += 40 + 60*((code >> 2) & 3);
          b += 40 + 60*((code >> 4) & 3);
        }
        break;
      case "rate":
        r += h.counts[i]*32; g += h.counts[i]*20; b += h.counts[i]*6;
        break;
    }
    const j = i * 4;
    pixels[j] = w.block[i] ? 226 : r;
    pixels[j+1] = w.block[i] ? 102 : g;
    pixels[j+2] = w.block[i] ? 249 : b;
    pixels[j+3] = 255;
  }
  buffer.putImageData(image, 0, 0);
  const side = ctx.canvas.width, scale = side / box.span;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(buffer.canvas, box.x, box.y, box.span, box.span, 0, 0, side, side);
  const x = (probe % size - box.x + 0.5) * scale;
  const y = (Math.floor(probe / size) - box.y + 0.5) * scale;
  const a = Math.max(8, scale / 2 + 1);
  ctx.strokeStyle = "#102025";
  ctx.lineWidth = 5;
  ctx.strokeRect(x-a, y-a, 2*a, 2*a);
  ctx.strokeStyle = "#fdf5d8";
  ctx.lineWidth = 2;
  ctx.strokeRect(x-a, y-a, 2*a, 2*a);
}
