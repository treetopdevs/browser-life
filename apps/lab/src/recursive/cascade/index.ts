import type { Experiment } from "../contract.ts";
import {
  BLANK,
  COST,
  create,
  edit,
  FADE,
  index,
  label,
  names,
  donors,
  SIDE,
  SIZE,
  step,
  type World,
} from "./kernel.ts";

const hues = [[252, 143, 47], [37, 216, 148], [175, 115, 254], [65, 191, 250]];
const colours = ["#ffbd70", "#5effba", "#cf9dff", "#92e4ff"];
const layers = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

// Decode at an interior site to avoid wrapped coordinate differences.
const forks = Array.from({ length: 16 }, (_, key) => {
  const packed = donors(index(1, 1), key);
  const cardinal = packed >>> 16, diagonal = packed & 65535;
  return {
    x1: cardinal % SIDE - 1,
    y1: Math.floor(cardinal / SIDE) - 1,
    x2: diagonal % SIDE - 1,
    y2: Math.floor(diagonal / SIDE) - 1,
  };
});

function draw(ctx: CanvasRenderingContext2D, w: World, view: number) {
  const side = ctx.canvas.width, scale = side / SIDE;
  let layer = layers.get(ctx.canvas);
  if (!layer) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    layer = canvas.getContext("2d")!;
    layers.set(ctx.canvas, layer);
  }
  const pixels = layer.createImageData(SIDE, SIDE);
  const { table, age, origin, entry } = w.current;
  for (let i = 0; i < SIZE; i++) {
    const a = table[i];
    const glow = Math.max(0, 1 - age[i] / 9) ** 2;
    const fade = 1 - 0.63 * age[i] / FADE;
    for (let h = 0; h < 3; h++) {
      let c = [4, 11, 23][h];
      if (a !== BLANK) {
        const from = hues[a >> 2][h], to = hues[a & 3][h];
        if (view === 0) c += fade * (from * 0.38 + to * 0.15) + glow * (37 + to * 0.65);
        if (view === 1) c += fade * from * 0.23;
        if (view === 2) {
          c += origin[i] === 2
            ? [255, 199, 49][h]
            : origin[i] === 1
            ? [20, 162, 178][h]
            : fade * to * 0.13;
        }
      }
      pixels.data[i * 4 + h] = c;
    }
    pixels.data[i * 4 + 3] = 255;
  }
  layer.putImageData(pixels, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = view === 0;
  ctx.drawImage(layer.canvas, 0, 0, side, side);
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  for (let i = 0; i < SIZE; i++) {
    const a = table[i];
    if (a === BLANK) continue;
    const x = i % SIDE + 0.5, y = Math.floor(i / SIDE) + 0.5;
    if (view === 1) {
      ctx.fillStyle = colours[a >> 2];
      ctx.fillRect(x - 0.42, y - 0.25, 0.34, 0.5);
      ctx.fillStyle = colours[a & 3];
      ctx.fillRect(x + 0.04, y - 0.25, 0.34, 0.5);
    } else if (view === 0 && age[i] < 4 && entry[i] < 16) {
      // Two arms indicate the supplying side and diagonal.
      const { x1, y1, x2, y2 } = forks[entry[i]];
      ctx.strokeStyle = age[i] === 0 ? "#fff9d4" : colours[a & 3];
      ctx.globalAlpha = 1 - age[i] / 4;
      ctx.lineWidth = 0.25;
      ctx.beginPath();
      ctx.moveTo(x + x1 * 0.82, y + y1 * 0.82);
      ctx.lineTo(x, y);
      ctx.lineTo(x + 0.68 * x2, y + 0.68 * y2);
      ctx.stroke();
    } else if (origin[i] === 2 && view === 2) {
      ctx.strokeStyle = "#ffdc80";
      ctx.lineWidth = 0.16;
      ctx.beginPath();
      ctx.arc(x, y, 1.2, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export const experiment: Experiment<World> = {
  name: "Cascade",
  pattern: w => w.current.table,
  question: "Can a route become a shortcut that other routes use?",
  principle:
    "A tile can learn two neighbours’ combined operation. Amber to jade followed by jade to ice becomes amber to ice, ready to join another route.",
  controls: [
    {
      label: "Same-side donors",
      hint: "Keep the same operation but take both inputs from one side. Watch the share of tiles that pass a colour through unchanged.",
      advance: (w, mutate) => step(w, { control: false, sameSide: true, mutate }),
    },
    {
      label: "Balanced angles",
      followUp: true,
      hint: "Keep the wide and narrow angles. Let both occur clockwise or anticlockwise.",
      advance: (w, mutate) => step(w, { control: false, balanced: true, mutate }),
    },
    {
      label: "Copy one donor",
      hint: "Spend the same charge on a matching pair and keep one input rule. B cannot add reuse events.",
      advance: (w, mutate) => step(w, { control: true, mutate }),
    },
    {
      label: "Random output",
      hint: "Keep the first input and choose a random output colour. A chance match can count as reuse.",
      advance: (w, mutate) => step(w, { control: false, randomOutput: true, mutate }),
    },
  ],
  seed: 1,
  speed: 45,
  sample: 560,
  side: SIDE,
  views: [
    {
      label: "Signals",
      hint: "Colours mark domains. Light forks show recent writes and their two donor directions.",
    },
    {
      label: "Routes",
      hint: "Read each tile left to right. Its input and output are amber, jade, iris or ice.",
    },
    {
      label: "Reuse",
      hint:
        "Teal marks changed products distinct from both donors. Gold marks another such product that used one.",
    },
  ],
  tools: [
    {
      label: "Erase",
      hint: "Clear markings without disturbing charge. Watch what neighbouring tiles rebuild.",
    },
    { label: "Excite", hint: "Discharge ready marked tiles. Their neighbours can pick up the pulse." },
    { label: "Pass through", hint: "Set each marked tile’s output equal to its input." },
  ],
  create,
  step,
  edit,
  draw,
  read(w) {
    const types = new Uint8Array(16);
    let pass = 0;
    for (const a of w.current.table) {
      if (a === BLANK) continue;
      types[a] = 1;
      if ((a >> 2) === (a & 3)) pass++;
    }
    return [
      ["Changes this tick", w.last.changes],
      ["Marked tiles", w.marked],
      ["Distinct rules", types.reduce((n, x) => n + x, 0)],
      ["Pass-through", w.marked ? Math.round(100 * pass / w.marked) + "%" : "—"],
      ["Total reuses", w.totals.reused],
    ];
  },
  probe(w, x, y) {
    const i = index(x, y), a = w.current.table[i];
    const ways = a === BLANK ? [] : names.filter((_, k) => w.via[a] & (1 << k));
    return [
      ["Rule", label(a)],
      ["Last imprint", ["Other", "Distinct product", "Used product"][w.current.origin[i]]],
      ["Ever built via", ways.join(", ") || "—"],
      ["Charge", Math.min(w.current.age[i], COST) + " / " + COST],
    ];
  },
};
