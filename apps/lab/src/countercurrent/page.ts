import "../theme-core.ts";
import { create, defaults, paint, steering, step, type Brush, type Settings } from "./kernel.ts";
import { histogram } from "./observe.ts";
import { replaySample } from "./sample.ts";
import { compare, tiles } from "./space.ts";
import { drawMap, legends, renderer, type View } from "./render.ts";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const text = (id: string, v: number | string) => {
  const node = el(id);
  const value = typeof v === "number" ? v.toLocaleString("en-US") : v;
  if (node.textContent !== value) node.textContent = value;
};
const canvas = el<HTMLCanvasElement>("world");
const form = el<HTMLFormElement>("setup");
const play = el<HTMLButtonElement>("play");
const view = el<HTMLSelectElement>("view");
const speed = el<HTMLSelectElement>("speed");
const trail = el<HTMLInputElement>("trail"), wake = el<HTMLInputElement>("wake");
const side = defaults.side;
const draw = renderer(canvas,side);
const centre = side/2 * (side+1);
const hints = {
  inspect: "Pick a site to see its fields. Arrow keys move the probe. Enter applies the selected tool.",
  spark: "Ask charged sites to fire on the next tick. Recovering sites must wait.",
  trail: "Paint a temporary route for conductors following trails.",
  wake: "Push wake-sensitive conductors away from a region.",
  erase: "Clear trails, wake and electrical activity. All matter stays in place.",
};
const modes = { coupled: "Both forces", trail: "Trail only", wake: "Wake only", drift: "Free drift" };
let w = create();
let maps = [tiles(w.mass,side,16)];
let tool: "inspect" | Brush = "inspect";
let edited = false;
let probe = centre;
let box = { x: 0, y: 0, span: side };
let kept: { w: typeof w; maps: typeof maps; edited: boolean } | undefined;
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let failed = false, credit = 0, last = performance.now();

function render() {
  const layer = view.value as View;
  text("fires", draw(w,layer,box,probe));
  text("legend",legends[layer]);
  text("tick",w.tick);
  const now = maps[maps.length-1], past = maps[0];
  const { contrast, change } = compare(now,past);
  const max = Math.max(...now[0], ...past[0]);
  drawMap(el("now"),now[0],max);
  drawMap(el("past"),past[0],max);
  text("ago", w.tick < 512 ? "Start" : "512 ticks ago");
  text("contrast",contrast?.toFixed(2) ?? "—");
  text("change",change === null ? "—" : (100*change).toFixed(1) + "%");
  text("active",w.active);
  text("rules",histogram(w).filter(Boolean).length + " / 16");
  text("free",w.config.units - w.active);
  text("balance",w.residual);
  text("captures",w.totals.captures);
  text("changes",w.totals.changes);
  text("position","(" + probe % side + ", " + Math.floor(probe/side) + ")");
  text("stock",w.mass[probe] + " / " + w.bound[probe]);
  text("fields",w.trail[probe] + " / " + w.wake[probe]);
  text("electric",w.charge[probe] + " / " + w.pulse[probe]);
}
function transport(run: boolean) {
  playing = run && !failed;
  credit = 0;
  last = performance.now();
  play.classList.toggle("running",playing);
  text("play",playing ? "Pause" : "Play");
  for (const id of ["play","step","skip","keep"]) el<HTMLButtonElement>(id).disabled = failed;
  el("failure").hidden = !failed;
}
function advance(n: number) {
  if (failed) return;
  try {
    for (let k = 0; k < n; k++) {
      step(w);
      maps.push(tiles(w.mass, side, 16));
      if (maps.length > 513) maps.shift();
    }
  } catch (error) {
    failed = true;
    text("failure", String(error) + ". Restart or restore to continue.");
    transport(false);
  }
  render();
}
function frame(now: number) {
  if (playing && !document.hidden) {
    credit += Math.max(0,Math.min(50,now-last))*Number(speed.value)/1000;
    const steps = Math.min(12, Math.floor(credit));
    credit = Math.min(1,credit-steps);
    if (steps) advance(steps);
  }
  last = now;
  requestAnimationFrame(frame);
}
play.onclick = () => transport(!playing);
for (const [id,n] of [["step",1],["skip",512]] as const)
  el(id).onclick = () => { transport(false); advance(n); };
view.onchange = render;

function settings() {
  const data = new FormData(form);
  return {
    seed: Number(data.get("seed")), units: Number(data.get("units")),
    start: data.get("start") as Settings["start"], mutate: data.has("mutate"), bridge: data.has("bridge"),
  };
}
function describe() {
  const next = settings(), cfg = w.config;
  const pending = (Object.keys(next) as (keyof typeof next)[]).some(k => next[k] !== cfg[k]);
  el("restart").classList.toggle("pending",pending);
  text("restart",pending ? "Apply and restart" : "Restart world");
  text("current", [
    "Seed " + cfg.seed, cfg.units.toLocaleString("en-US") + " units",
    cfg.start === "cloud" ? "Scattered" : "Central patch", modes[cfg.steering],
    cfg.mutate ? "Mutating" : "Fixed traits", cfg.bridge ? "Gaps on" : "Gaps off",
  ].join(" · ") + (edited ? " · Edited" : ""));
}
function syncSetup() {
  for (const name of ["seed","units","start"] as const)
    (form.elements.namedItem(name) as HTMLInputElement).value = String(w.config[name]);
  for (const name of ["mutate","bridge"] as const)
    (form.elements.namedItem(name) as HTMLInputElement).checked = w.config[name];
  trail.checked = w.config.steering === "coupled" || w.config.steering === "trail";
  wake.checked = w.config.steering === "coupled" || w.config.steering === "wake";
  describe();
}
trail.onchange = wake.onchange = () => {
  steering(w,trail.checked,wake.checked);
  if (w.tick) edited = true;
  describe();
};
form.oninput = describe;
form.onsubmit = event => {
  event.preventDefault();
  w = create({ ...settings(), steering: w.config.steering });
  maps = [tiles(w.mass,side,16)];
  probe = centre;
  failed = edited = false;
  text("action","");
  text("loading","");
  describe();
  zoom(1);
  transport(playing);
};
el("keep").onclick = () => {
  transport(false);
  kept = structuredClone({w,maps,edited});
  el<HTMLButtonElement>("restore").disabled = false;
  text("saved","Kept tick " + w.tick.toLocaleString("en-US") + " · " + modes[w.config.steering] + ". Saved here until reload.");
};
el("restore").onclick = () => {
  if (!kept) return;
  ({w,maps,edited} = structuredClone(kept));
  Object.freeze(w.config);
  failed = false;
  transport(false);
  syncSetup();
  text("loading","");
  text("action","Restored tick " + w.tick.toLocaleString("en-US"));
  render();
};

function select(group: string, value: string) {
  for (const b of el(group).querySelectorAll("button"))
    b.setAttribute("aria-pressed",String(b.value === value));
}
function zoom(level: number) {
  const span = side/level;
  const origin = (x: number) => Math.max(0,Math.min(side-span,x-span/2));
  box = { x: origin(probe%side), y: origin(Math.floor(probe/side)), span };
  select("zoom",String(level));
  render();
}
for (const b of el("zoom").querySelectorAll("button")) b.onclick = () => zoom(Number(b.value));
for (const b of el("tools").querySelectorAll("button")) b.onclick = () => {
  tool = b.value as typeof tool;
  select("tools",tool);
  canvas.classList.toggle("paint",tool !== "inspect");
  text("hint",hints[tool]);
  text("action","");
};
function apply(x: number, y: number) {
  probe = y*side+x;
  if (tool === "inspect" || failed) return;
  const radius = tool === "spark" ? 3 : 5;
  for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) {
    if (i*i+j*j > radius*radius) continue;
    paint(w, ((y+j+side)%side)*side + (x+i+side)%side, tool);
  }
  edited = true;
}
function acted() {
  if (tool !== "inspect" && !failed) {
    const labels = { spark: "Spark requested", wake: "Wake drawn", trail: "Trail drawn", erase: "Fields cleared" };
    text("action",labels[tool] + " at tick " + w.tick.toLocaleString("en-US"));
    describe();
  }
  render();
}
let pointer: number | null = null;
function stroke(e: PointerEvent, first: boolean) {
  const rect = canvas.getBoundingClientRect();
  const local = (v: number) => Math.min(box.span-1, Math.max(0,Math.floor(v*box.span)));
  const x = box.x + local((e.clientX-rect.left)/rect.width);
  const y = box.y + local((e.clientY-rect.top)/rect.height);
  const x0 = probe%side, y0 = Math.floor(probe/side);
  const n = first ? 1 : Math.max(Math.abs(x-x0),Math.abs(y-y0));
  if (!n) return;
  for (let k = 1; k <= n; k++)
    apply(Math.round(x0+(x-x0)*k/n),Math.round(y0+(y-y0)*k/n));
  acted();
}
canvas.onpointerdown = e => {
  if (pointer !== null || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  pointer = e.pointerId;
  stroke(e,true);
};
canvas.onpointermove = e => { if (pointer === e.pointerId) stroke(e,false); };
canvas.onlostpointercapture = e => { if (pointer === e.pointerId) pointer = null; };
canvas.onkeydown = e => {
  const x = probe%side, y = Math.floor(probe/side), level = side/box.span;
  switch (e.key) {
    case "ArrowLeft": probe = y*side + (x+side-1)%side; break;
    case "ArrowRight": probe = y*side + (x+1)%side; break;
    case "ArrowUp": probe = (probe+side*side-side)%(side*side); break;
    case "ArrowDown": probe = (probe+side)%(side*side); break;
    case "Enter": apply(x,y); acted(); break;
    case "+": case "=": zoom(Math.min(4,level*2)); break;
    case "-": zoom(Math.max(1,level/2)); break;
    default: return;
  }
  e.preventDefault();
  if (e.key.startsWith("Arrow")) zoom(level);
};
syncSetup();
text("hint",hints[tool]);
transport(playing);
render();
requestAnimationFrame(frame);

async function openSample() {
  const bench = document.querySelector<HTMLElement>(".bench")!;
  const wasPlaying = playing;
  transport(false);
  bench.inert = true;
  text("loading","Replaying the last 512 ticks…");
  try {
    const response = await fetch(new URL("late.json.gz", document.baseURI));
    if (!response.ok || !response.body) throw new Error("Sample unavailable");
    ({w,maps} = await replaySample(new Uint8Array(await response.arrayBuffer())));
    edited = failed = false;
    probe = centre;
    text("action","");
    text("loading","");
    syncSetup();
    zoom(1);
    transport(false);
  } catch (error) {
    text("loading","Could not open the sample. " + String(error));
    transport(wasPlaying);
  } finally {
    bench.inert = false;
  }
}
el("late").onclick = openSample;
if (new URLSearchParams(location.search).has("late")) void openSample();
