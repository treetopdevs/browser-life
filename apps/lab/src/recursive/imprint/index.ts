import type { Experiment } from "../contract.ts";
import { COOL, create, edit, SIDE, step, type World, wrap } from "./kernel.ts";

const inks = ["", "#ff786a", "#ffba55", "#ddf879", "#41f1be", "#50cffe", "#b69bff"];
const names = ["", "Coral", "Amber", "Citron", "Mint", "Azure", "Lilac"];
const directions = ["North", "South", "West", "East"];

function draw(ctx: CanvasRenderingContext2D, w: World, view: number) {
  const size = ctx.canvas.width / SIDE;
  ctx.save();
  ctx.fillStyle = "#070e1b";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.width);
  ctx.scale(size, size);
  for (let i = 0; i < w.mark.length; i++) {
    const x = i % SIDE, y = Math.floor(i / SIDE);
    const mark = w.mark[i], glow = w.trace[i], heat = w.cool[i] / COOL;
    if (!mark && !heat && !glow) continue;
    if (heat) {
      ctx.fillStyle = view === 2 ? "#fa6759" : inks[w.echo[i]] || "#616f89";
      ctx.globalAlpha = (view === 2 ? 0.93 : view === 1 ? 0.08 : 0.39) * heat;
      ctx.fillRect(x, y, 1, 1);
    }
    if (mark) {
      ctx.globalAlpha = view === 1 ? 0.4 : 1;
      ctx.fillStyle = view === 0 ? inks[mark] : "#7dbfe4";
      ctx.fillRect(x + 0.04, y + 0.04, 0.92, 0.92);
      if (w.flash[i] && view === 0) {
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = w.flash[i] / 3;
        ctx.fillRect(x + 0.22, y + 0.22, 0.56, 0.56);
      }
    }
    if (glow && view === 1) {
      ctx.fillStyle = "#ffd55b";
      ctx.globalAlpha = Math.min(1, glow / 8);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  if (view === 0) {
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = 0.92;
    for (let i = 0; i < w.mark.length; i++) {
      if (!w.first[i] || w.age[i]) continue;
      const x = i % SIDE, y = Math.floor(i / SIDE);
      const horizontal = w.dir[i] < 2;
      const j = horizontal ? wrap(x + 1, y) : wrap(x, y + 1);
      if (w.dir[j] !== w.dir[i] || w.age[j]) continue;
      if (horizontal) {
        ctx.fillRect(x + 0.5, y + 0.4, 1, 0.2);
        if (x === SIDE - 1) ctx.fillRect(0, y + 0.4, 0.5, 0.2);
      } else {
        ctx.fillRect(x + 0.4, y + 0.5, 0.2, 1);
        if (y === SIDE - 1) ctx.fillRect(x + 0.4, 0, 0.2, 0.5);
      }
    }
  }
  ctx.restore();
}

export const experiment: Experiment<World> = {
  name: "Imprint",
  pattern: w => w.mark,
  question: "Can a line of marks pass on its order when only two marks can copy at once?",
  principle:
    "Neighbours one step apart on the colour wheel print paired colours into a fresh row. Two steps in the same direction restore the original colours. A span needs four marks in order, including at least three colours.",
  controls: [
    {
      label: "Reverse half the pairs",
      hint: "Swap the two new marks on a coin toss after each contact wins. The current cost stays the same.",
      advance: (w, mutate) => step(w, { control: true, mutate }),
    },
  ],
  views: [
    {
      label: "Colour fronts",
      hint: "White centres show fresh marks. Bars join exact transfers. Spent marks leave fading trails.",
    },
    {
      label: "Ordered spans",
      hint:
        "Gold traces show four marks copied twice in order. They linger longer when both earlier rows have cleared.",
    },
    {
      label: "Recovery",
      hint: "Coral sites are cooling. Blue sites hold marks. Dark sites can receive a copy.",
    },
  ],
  tools: [
    { label: "Draw a line", hint: "Inscribe a row of twelve marks and watch both edges." },
    {
      label: "Quench",
      hint: "Discharge a patch. Its material must recover before it can take a new mark.",
    },
    { label: "Shuffle", hint: "Rearrange the colours in a patch. Keep positions and ages fixed." },
  ],
  seed: 1,
  speed: 12,
  sample: 512,
  side: SIDE,
  create,
  step,
  edit,
  draw,
  read: (w) => [
    ["Marked sites", w.live],
    ["Cooling sites", w.recovering],
    ["Pairs printed", w.pairs],
    ["Pairs reversed", w.flips],
    ["Four-mark spans", w.spans],
    ["Both rows clear", w.detached],
  ],
  probe(w, x, y) {
    const i = wrap(x, y);
    return [
      ["Material", names[w.mark[i]] || (w.cool[i] ? "Cooling" : "Receptive")],
      ["Ticks to charge", w.cool[i] || w.wait[i]],
      ["Age of mark", w.mark[i] ? w.age[i] : "—"],
      ["Exact copy", directions[w.dir[i]] ?? "—"],
    ];
  },
};
