import "../theme-core.ts";
import { create, defaults, intervene, investment, step, threshold, uptake, type Feedback } from "./kernel.ts";
import { census } from "./observe.ts";
import { drawTrace, drawWorld, History, legends, type View } from "./render.ts";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const text = (id: string, value: number | string) => {
  const node = el(id);
  const next = typeof value === "number" ? value.toLocaleString("en-US") : value;
  if (node.textContent !== next) node.textContent = next;
};
const form = el<HTMLFormElement>("setup");
const play = el<HTMLButtonElement>("play");
const speed = el<HTMLSelectElement>("speed");
const view = el<HTMLSelectElement>("view");
const canvas = el<HTMLCanvasElement>("world");
const ctx = canvas.getContext("2d")!;
const trace = el<HTMLCanvasElement>("trace").getContext("2d")!;
const size = defaults.size;
const buffer = document.createElement("canvas");
buffer.width = buffer.height = size;
const pixels = buffer.getContext("2d")!;
const image = pixels.createImageData(size, size);
const centre = size/2 * (size+1);
const hints = {
  inspect: "Select a site to follow its pulses. Arrow keys move the probe. Enter applies the tool.",
  spark: "Ask charged tissue to fire on the next tick. A spark supplies no food.",
  block: "Paint a violet barrier to insulate sites from neighbouring pulses and signal diffusion. Shifted reception still reads remotely.",
  unblock: "Brush over a violet barrier to restore communication.",
  cut: "Turn living tissue, reserve and polymer into waste. New growth can cross the gap.",
};
const modes = { local: "Local feedback", contact: "Contact only", shifted: "Shifted field" };
let w = create();
let history = new History(w.body.length);
let probe = centre;
let box = { x: 0, y: 0, span: size };
let tool: keyof typeof hints = "inspect";
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let failed = false;
let intervened = false;
let credit = 0;
let last = performance.now();

function render() {
  const layer = view.value as View;
  drawWorld(ctx, image, pixels, w, history, layer, box, probe);
  const activity = drawTrace(trace, history);
  text("legend", legends[layer]);
  text("tick", w.tick);
  text("peak", "Peak " + activity.peak);
  text("pulses", activity.events);
  text("window", history.events.length);
  const c = census(w);
  text("living", c.occupied);
  text("variants", c.variants);
  text("balance", w.residual);
  text("all-fires", w.totals.pulses);
  text("contacts", w.totals.contact);
  text("field-fires", w.totals.field);
  text("growth", w.totals.growth);
  text("cuts", w.totals.cutDeaths);
  const queued = w.stimulus.includes(2) ? w.stimulus.filter(value => value === 2).length : 0;
  text("sparks", w.totals.sparks ? "Spark targets " + w.totals.sparks + " · fired " +
    w.totals.sparkHits + " · queued " + queued : "");
  text("fGrowth", w.totals.fieldGrowth);
  text("loss", w.totals.deaths);
  text("changes", w.totals.mutations);
  text("recycled", w.totals.recycled);
  // The world starts without waste. The sole exit from this pool is recycling.
  text("produced", c.waste + w.totals.recycled);
  text("position", "(" + probe % size + ", " + Math.floor(probe / size) + ")");
  text("stocks", w.food[probe] + " / " + w.charge[probe]);
  text("pins", w.pin[probe] + " / " + w.waste[probe]);
  text("signal", w.signal[probe]);
  el("remote").hidden = w.config.feedback !== "shifted";
  text("sample", w.signal[(probe + w.signal.length / 2) % w.signal.length]);
  text("intervals", history.gaps(probe).join(" · ") || "—");
  const g = w.genes[probe];
  const tissue = w.body[probe]
    ? "Uptake " + uptake(g) + " · threshold " + threshold(g) + " · pin " + investment(g)
    : "Open water";
  text("tissue", (w.block[probe] ? "Insulated · " : "") + tissue);
}

function transport(run: boolean) {
  playing = run;
  credit = 0;
  last = performance.now();
  play.classList.toggle("running", playing);
  text("play", playing ? "Pause" : "Play");
  for (const id of ["play", "step", "skip"]) el<HTMLButtonElement>(id).disabled = failed;
  el("failure").hidden = !failed;
}

function advance(n: number) {
  if (failed) return;
  try {
    for (let i = 0; i < n; i++) {
      step(w);
      history.record(w);
    }
  } catch (err) {
    failed = true;
    text("failure", String(err) + ". Restart to try again.");
    transport(false);
  }
  render();
}

function frame(now: number) {
  if (playing && !document.hidden) {
    credit += Math.max(0, Math.min(50, now-last)) * Number(speed.value) / 1000;
    const ticks = Math.min(8, Math.floor(credit));
    credit = Math.min(1, credit-ticks);
    if (ticks) advance(ticks);
  }
  last = now;
  requestAnimationFrame(frame);
}
play.onclick = () => transport(!playing);
for (const [id, n] of [["step", 1], ["skip", 100]] as const) {
  el(id).onclick = () => { transport(false); advance(n); };
}
view.onchange = render;
window.addEventListener("browser-life-theme-change", render);

function settings() {
  const fields = new FormData(form);
  return {
    seed: Number(fields.get("seed")), food: Number(fields.get("food")), founders: Number(fields.get("founders")),
    feedback: fields.get("feedback") as Feedback, mutate: fields.has("mutate"),
  };
}
function describe() {
  const next = settings(), cfg = w.config;
  const pending = (Object.keys(next) as (keyof typeof next)[]).some(key => next[key] !== cfg[key]);
  el("restart").classList.toggle("pending", pending);
  text("restart", pending ? "Apply and restart" : "Restart world");
  text("current", [
    "Seed " + cfg.seed, cfg.food + " food", cfg.founders + (cfg.founders === 1 ? " patch" : " patches"),
    modes[cfg.feedback], cfg.mutate ? "mutating" : "fixed traits",
  ].join(" · ") + (intervened ? " · edited" : ""));
}
form.oninput = describe;
form.onsubmit = event => {
  event.preventDefault();
  w = create(settings());
  history = new History(w.body.length);
  probe = centre;
  failed = intervened = false;
  text("action", "");
  describe();
  zoom(1);
  transport(playing);
};

function select(group: string, value: string) {
  for (const b of el(group).querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.value === value));
}
function zoom(level: number) {
  const span = size / level;
  const origin = (coord: number) => Math.max(0, Math.min(size-span, coord - span/2));
  box = { span, x: origin(probe % size), y: origin(Math.floor(probe/size)) };
  select("zoom", String(level));
  render();
}
for (const b of el("zoom").querySelectorAll("button")) b.onclick = () => zoom(Number(b.value));
for (const b of el("tools").querySelectorAll("button")) b.onclick = () => {
  tool = b.value as keyof typeof hints;
  canvas.classList.toggle("paint", tool !== "inspect");
  select("tools", tool);
  text("hint", hints[tool]);
  text("action", "");
};

function apply(x: number, y: number) {
  probe = y * size + x;
  if (tool === "inspect" || failed) return 0;
  const radius = tool === "cut" || tool === "spark" ? 3 : 1;
  const before = w.totals.sparks;
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    if (dx*dx + dy*dy > radius*radius) continue;
    const i = ((y + dy + size) % size) * size + (x + dx + size) % size;
    intervene(w, i, tool);
  }
  const newSparks = w.totals.sparks - before;
  if (tool !== "spark" || newSparks) intervened = true;
  return newSparks;
}

function acted(newSparks: number) {
  if (tool !== "inspect" && !failed) {
    const labels = {
      spark: newSparks ? "Spark requested" : "No new living targets",
      cut: "Cut", block: "Insulated", unblock: "Unblocked",
    };
    text("action", labels[tool] + " at tick " + w.tick);
    describe();
  }
  render();
}
let pointer: number | null = null;
function paint(e: PointerEvent, first: boolean) {
  const rect = canvas.getBoundingClientRect();
  const local = (a: number) => Math.min(box.span-1, Math.max(0, Math.floor(a*box.span)));
  const x = box.x + local((e.clientX-rect.left)/rect.width);
  const y = box.y + local((e.clientY-rect.top)/rect.height);
  const x0 = probe % size, y0 = Math.floor(probe / size);
  const distance = first ? 1 : Math.max(Math.abs(x-x0), Math.abs(y-y0));
  if (!distance) return;
  let newSparks = 0;
  for (let t = 1; t <= distance; t++)
    newSparks += apply(Math.round(x0+(x-x0)*t/distance), Math.round(y0+(y-y0)*t/distance));
  acted(newSparks);
}
canvas.onpointerdown = e => {
  if (pointer !== null || e.button !== 0) return;
  pointer = e.pointerId;
  canvas.setPointerCapture(pointer);
  paint(e, true);
};
canvas.onpointermove = e => { if (e.pointerId === pointer) paint(e, false); };
canvas.onlostpointercapture = e => { if (pointer === e.pointerId) pointer = null; };
canvas.onkeydown = e => {
  const x = probe % size, y = Math.floor(probe / size);
  const level = size / box.span;
  switch (e.key) {
    case "ArrowLeft": probe = y * size + (x + size - 1) % size; break;
    case "ArrowRight": probe = y * size + (x + 1) % size; break;
    case "ArrowUp": probe = (probe - size + size*size) % (size*size); break;
    case "ArrowDown": probe = (probe + size) % (size*size); break;
    case "Enter": acted(apply(x, y)); break;
    case "+": case "=": zoom(Math.min(4, level*2)); break;
    case "-": zoom(Math.max(1, level/2)); break;
    default: return;
  }
  e.preventDefault();
  if (e.key.startsWith("Arrow")) zoom(level);
};

for (const name of ["seed", "food", "founders", "feedback"] as const) {
  const input = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  input.value = String(defaults[name]);
}
(form.elements.namedItem("mutate") as HTMLInputElement).checked = defaults.mutate;
text("hint", hints[tool]);
describe();
transport(playing);
render();
requestAnimationFrame(frame);
