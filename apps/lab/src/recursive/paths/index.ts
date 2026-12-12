import type { Experiment } from "../contract.ts";
import { BUD, CAP, create, DISTANCE, DX, DY, edit, MARK, MUTE, SIDE, step, type World } from "./kernel.ts";

const colour = ["#3de3bb", "#c798ff"];

function draw(ctx: CanvasRenderingContext2D, w: World, view: number) {
  const size = ctx.canvas.width;
  ctx.save();
  ctx.scale(size / SIDE, size / SIDE);
  ctx.fillStyle = "#071523";
  ctx.fillRect(0, 0, SIDE, SIDE);
  if (view === 1) {
    // Recent repair events, including both clipped halves of seam crossings.
    ctx.lineWidth = 0.26;
    ctx.strokeStyle = "#ffd87b";
    for (let i = 0; i < w.integrity.length; i++) {
      if (!w.glow[i]) continue;
      const k = w.recent[i], d = k & 3, length = k >> 2;
      const x = i % SIDE + 0.5, y = Math.floor(i / SIDE) + 0.5;
      const u = x - length * DX[d], v = y - length * DY[d];
      const a = u < 0 ? SIDE : u >= SIDE ? -SIDE : 0, b = v < 0 ? SIDE : v >= SIDE ? -SIDE : 0;
      ctx.globalAlpha = w.glow[i] / 12;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      if (a || b) {
        ctx.moveTo(x + a, y + b);
        ctx.lineTo(u + a, v + b);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  for (let i = 0; i < w.integrity.length; i++) {
    const x = i % SIDE + 0.5, y = Math.floor(i / SIDE) + 0.5;
    if (w.integrity[i]) {
      const c = colour[w.rule[i] & 1];
      if (w.glow[i] && view !== 2) {
        ctx.globalAlpha = w.glow[i] / 48;
        ctx.fillStyle = c;
        ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
      }
      ctx.fillStyle = c;
      ctx.globalAlpha = 0.4 + 0.6 * w.integrity[i] / CAP;
      const r = 0.45;
      ctx.beginPath();
      ctx.moveTo(x - r, y - r);
      if (w.rule[i] & 2) ctx.lineTo(x + r, y - r);
      else ctx.lineTo(x - r, y + r);
      ctx.lineTo(x + r, y + r);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (w.glow[i] > 9 && view !== 2) {
        ctx.fillStyle = "#fff3c1";
        ctx.fillRect(x - 0.27, y - 0.27, 0.54, 0.54);
      }
    }
    if (view === 2 && w.loose[i]) {
      ctx.fillStyle = "#99b4ce";
      ctx.fillRect(x - 0.2, y - 0.2, 0.4, 0.4);
    }
    if (view === 0) {
      for (let d = 0; d < 4; d++) {
        const beam = w.light[4 * i + d];
        if (!beam) continue;
        const dx = DX[d], dy = DY[d], r = (beam & BUD) ? 0.33 : 0.19;
        const len = Math.min(1.75, beam & DISTANCE);
        ctx.fillStyle = (beam & MUTE) ? "#90a6bc6e" : (beam & MARK) ? "#ce7eff6d" : "#33daca71";
        ctx.fillRect(
          x - Math.max(dx, 0) * len - 0.11,
          y - Math.max(dy, 0) * len - 0.11,
          Math.abs(dx) * len + 0.22,
          Math.abs(dy) * len + 0.22,
        );
        ctx.fillStyle = (beam & MUTE) ? "#8899aa" : (beam & BUD) ? "#fff6c1" : "#f6ac48";
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
  }
  for (let i = 0; i < w.mask.length; i++) {
    if (w.mask[i]) {
      const x = i % SIDE, y = Math.floor(i / SIDE);
      if (w.mask[i] & 1) {
        ctx.fillStyle = "#ff917d";
        ctx.fillRect(x + 0.65, y, 0.35, 1);
      }
      if (w.mask[i] & 4) {
        ctx.fillStyle = "#77bdff";
        ctx.fillRect(x, y, 0.35, 1);
      }
    }
  }
  ctx.restore();
}

export const experiment: Experiment<World> = {
  name: "Return Paths",
  pattern: w => w.rule,
  question: "Can two circuits keep each other in existence?",
  principle:
    "Prisms turn light and wear out. A flash bearing the other colour can repair a prism and carry its steering rule into loose matter.",
  controls: [
    {
      label: "Random repair",
      hint: "Ignore colours and pay on a coin toss. Can similar repair rates sustain different circuits?",
      advance: (w, mutate) => step(w, { control: false, lottery: true, mutate }),
    },
    {
      label: "Accept both colours",
      hint: "Allow any unmuted flash to repair. More repair can also cause overload.",
      advance: (w, mutate) => step(w, { control: true, mutate }),
    },
  ],
  seed: 1,
  speed: 24,
  sample: 640,
  side: SIDE,
  views: [
    {
      label: "Pulses",
      hint: "Mint and violet prisms bend amber light. Bright white sparks carry a building charge.",
    },
    {
      label: "Repairs",
      hint: "Gold lines show the last repair received by each surviving prism in the past 12 ticks.",
    },
    {
      label: "Material",
      hint: "Prisms and loose grey grains each cost one unit. Brighter prisms have more life left.",
    },
  ],
  tools: [
    {
      label: "Mute east",
      hint:
        "Draw a coral gate to the right of the probe. Eastbound flashes still turn but cannot pay at the next prism.",
    },
    {
      label: "Mute west",
      hint:
        "Draw a blue gate blocking westbound repair across the same edge. Combine both gates for a two-way test.",
    },
    {
      label: "Reconnect",
      hint: "Restore repair in both directions. Previously muted flashes stay muted until intercepted.",
    },
    { label: "Unbind", hint: "Release nearby prisms into loose matter. Existing flashes keep moving." },
  ],
  create,
  step,
  edit,
  draw,
  read: (w) => [
    ["Repairs this tick", w.repairs],
    ["Prisms", w.count],
    ["Flashes", w.flashes],
    ["Mean repair span", w.repairs ? (w.reach / w.repairs).toFixed(1) : "—"],
    ["Repairs denied", w.totals.denied],
    ["Matter residual", w.residual],
  ],
  probe: (w, x, y) => {
    const i = y * SIDE + x, g = w.rule[i];
    return [
      ["Prism", g ? ((g & 1 ? "Violet" : "Mint") + (g & 2 ? " · right" : " · left")) : "None"],
      ["Durability", w.integrity[i]],
      ["Loose grains", w.loose[i]],
      ["Flashes", [0, 1, 2, 3].filter((d) => w.light[4 * i + d]).length],
    ];
  },
};
