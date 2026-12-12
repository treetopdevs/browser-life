import "../theme-core.ts";
import type { Experiment, Readout, State } from "./contract.ts";
import { experiment as paths } from "./paths/index.ts";
import { experiment as imprint } from "./imprint/index.ts";
import { experiment as cascade } from "./cascade/index.ts";
import { brush, compare, start, step, type Run } from "./session.ts";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (x: number | string) => x.toLocaleString("en-US");
function show(id: string, value: number | string) {
  const node = el(id);
  if (node.textContent !== fmt(value)) node.textContent = fmt(value);
}
const play = el<HTMLButtonElement>("play"), speed = el<HTMLSelectElement>("speed");
const seed = el<HTMLInputElement>("seed"), mutate = el<HTMLInputElement>("mutate");
const condition = el<HTMLSelectElement>("condition");
const view = el<HTMLSelectElement>("view"), both = el<HTMLInputElement>("both");
const guide = el<HTMLDialogElement>("guide");
const canvases = [el<HTMLCanvasElement>("world"), el<HTMLCanvasElement>("other")];
const layer = document.createElement("canvas").getContext("2d")!;
const links = Array.from(el("worlds").querySelectorAll("a"));
const ids = ["paths", "imprint", "cascade"] as const;
type Id = typeof ids[number];
const models: Record<Id, Experiment<State>> = { paths, imprint, cascade };
const auto = !matchMedia("(prefers-reduced-motion: reduce)").matches;

function prepare(model: Experiment<State>, link: HTMLAnchorElement) {
  const sample = start(model, model.seed);
  while (sample.a.tick < model.sample) step(model, sample);
  layer.canvas.width = layer.canvas.height = model.side * 6;
  model.draw(layer, sample.a, 0);
  const thumb = link.querySelector("canvas")!;
  thumb.getContext("2d")!.drawImage(layer.canvas, 0, 0, thumb.width, thumb.height);
  return {
    sample, run: structuredClone(sample), kept: undefined as Run | undefined,
    rate: model.speed, playing: auto, view: 0,
    x: model.side / 2, y: model.side / 2, zoom: 1, left: 0, top: 0,
  };
}
const sessions = new Map<Id, ReturnType<typeof prepare>>();
let model: Experiment<State>, session: ReturnType<typeof prepare>, run: Run;
let tool = -1, skipTo = 0, credit = 0, last = 0;
let drag: { pointer: number; site: number } | undefined;

function changeWorld(trialSeed = 0) {
  const name = new URL(location.href).searchParams.get("world");
  const id = ids.find(k => k === name) ?? "paths";
  links.forEach((a, i) => {
    if (id === ids[i]) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  session = sessions.get(id)!;
  model = models[id];
  document.title = model.name + " · Recursive dynamics · Cadence Garden";
  for (const c of [...canvases, layer.canvas]) c.width = c.height = model.side * 10;
  show("question", model.question);
  show("principle", model.principle);
  condition.replaceChildren(...model.controls.map((c, i) => new Option(c.label, String(i))), new Option("Same rules", "-1"));
  const rates = Array.from(new Set([4, 12, 24, 45, 120, 480, model.speed])).sort((a,b) => a-b);
  speed.replaceChildren(...rates.map(v => new Option(v + " t/s", String(v))));
  speed.value = String(session.rate);
  view.replaceChildren(...model.views.map((v,i) => new Option(v.label, String(i))));
  view.selectedIndex = session.view;
  show("legend", model.views[session.view].hint);
  el("tools").replaceChildren(...["Inspect", ...model.tools.map(t => t.label)].map((label, i) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => selectTool(i-1);
    return b;
  }));
  selectTool(-1);
  show("sample", "Sample · tick " + fmt(model.sample));
  const trial = el<HTMLAnchorElement>("trial");
  const target = id === "imprint" ? 16384 : 8192;
  trial.href = "?world=" + id + "&trial=11";
  trial.textContent = "Replay trial · seed 11 · " + fmt(target) + " ticks";
  const angles = el<HTMLAnchorElement>("angles");
  const followUp = model.controls.findIndex(c => c.followUp);
  angles.hidden = followUp < 0;
  for (const link of [trial, angles]) link.onclick = event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    history.replaceState(null, "", link.href);
    changeWorld(link === trial ? 11 : 41);
    el("bench").scrollIntoView({ block: "start" });
  };
  const extra = followUp >= 0 && [41,53,67,79,83,97].includes(trialSeed);
  if (extra || [11,23,37].includes(trialSeed)) {
    session.view = view.selectedIndex = 0;
    session.zoom = 1;
    session.left = session.top = 0;
    session.x = session.y = model.side / 2;
    show("legend", model.views[0].hint);
    const next = start(model, trialSeed);
    if (extra) next.primary = followUp;
    compare(model, next);
    load(next);
    transport(false, target);
  } else {
    load(session.run);
  }
}
links.forEach(a => a.onclick = event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  if (!a.hasAttribute("aria-current")) {
    history.pushState(null, "", a.href);
    changeWorld();
  }
});
window.onpopstate = () => changeWorld();

function selectTool(index: number) {
  tool = index;
  Array.from(el("tools").children).forEach((b,i) => b.setAttribute("aria-pressed", String(i === tool+1)));
  for (const c of canvases) c.classList.toggle("paint", tool >= 0);
  show("hint", model.tools[index]?.hint ?? "Pick a site to inspect it. Zoom in around the probe for a closer look.");
}

function load(next: Run) {
  drag = undefined;
  run = session.run = next;
  seed.value = String(run.seed);
  mutate.checked = run.mutate;
  show("seedNow", "Seed " + fmt(run.seed));
  both.checked = run.fork?.control !== -1;
  updateSaved();
  transport(session.playing);
  layout();
}

function describe() {
  const control = model.controls[Number(condition.value)];
  show("controlHint", control?.hint ?? "Make a change on one canvas. The other world continues with identical rules.");
  show("controlName", "B · " + (control?.label ?? "Same rules"));
}
condition.onchange = describe;

function layout() {
  el("originalName").classList.toggle("paired", run.primary === undefined);
  show("originalName", run.primary === undefined ? "A · Original" : "A · " + model.controls[run.primary].label);
  condition.disabled = !!run.fork;
  if (run.fork) condition.value = String(run.fork.control);
  describe();
  el("bench").classList.toggle("comparing", !!run.fork);
  show("fork", run.fork ? "End comparison · keep A" : "Compare from here");
  show("since", run.fork ? "Split at tick " + fmt(run.fork.tick) : "");
  render();
}

function transport(playing: boolean, target = 0) {
  session.playing = playing;
  skipTo = target;
  credit = last = 0;
  showTick();
  play.textContent = target ? "Stop" : playing ? "Pause" : "Play";
  play.classList.toggle("running", playing || !!target);
  el<HTMLButtonElement>("skip").disabled = !!target;
}

play.onclick = () => transport(!skipTo && !session.playing);
el("step").onclick = () => { transport(false); step(model, run); render(); };
el("skip").onclick = () => transport(false, run.a.tick + 1000);
el("fork").onclick = () => {
  compare(model, run, Number(condition.value));
  both.checked = run.fork?.control !== -1;
  layout();
};
speed.onchange = () => { session.rate = Number(speed.value); };
mutate.onchange = () => { run.mutate = mutate.checked; };
view.onchange = () => {
  session.view = view.selectedIndex;
  show("legend", model.views[session.view].hint);
  render();
};
el("setup").onsubmit = e => {
  e.preventDefault();
  const next = start(model, seed.valueAsNumber, mutate.checked);
  next.primary = run.primary;
  if (run.fork) compare(model, next, run.fork.control);
  transport(false);
  load(next);
};
el("sample").onclick = () => { transport(false); load(structuredClone(session.sample)); };
el("notes").onclick = () => { transport(false); guide.showModal(); };
function updateSaved() {
  const saved = session.kept;
  el<HTMLButtonElement>("restore").disabled = !saved;
  show("saved", saved ? "Saved tick " + fmt(saved.a.tick) + (saved.fork ? " · both worlds" : "") + " in this tab."
    : "Restart pauses at tick 0. Save one moment per experiment in this tab.");
}
el("keep").onclick = () => { session.kept = structuredClone(run); updateSaved(); };
el("restore").onclick = () => {
  if (!session.kept) return;
  transport(false);
  load(structuredClone(session.kept));
};

function table(id: string, a: Readout[], b?: Readout[]) {
  const t = el<HTMLTableElement>(id);
  const n = b ? 3 : 2;
  if (t.rows.length !== a.length + Number(!!b) || t.rows[0]?.cells.length !== n) {
    t.replaceChildren();
    if (b) {
      const head = t.createTHead().insertRow();
      for (const label of ["", "A", "B"]) {
        const th = document.createElement("th");
        th.textContent = label;
        th.className = label === "A" ? "original" : "control";
        head.append(th);
      }
    }
    const body = t.createTBody();
    for (const _ of a) {
      const row = body.insertRow();
      row.append(document.createElement("th"));
      row.insertCell();
      if (b) row.insertCell();
    }
  }
  a.forEach(([label,value], i) => {
    const cells = t.tBodies[0].rows[i].cells;
    const data = b ? [label, value, b[i][1]] : [label, value];
    data.forEach((v,j) => { if (cells[j].textContent !== fmt(v)) cells[j].textContent = fmt(v); });
  });
}

function chart(now: number, other?: number) {
  const end = run.a.tick;
  const history = [...run.history.filter(p => end - p.tick <= 512 && p.tick < end), { tick: end, a: now, b: other }];
  const peak = Math.max(1, ...history.map(p => Math.max(p.a, p.b ?? 0)));
  const span = Math.max(1, end - history[0].tick);
  for (const k of ["a", "b"] as const) {
    if (k === "b" && !run.fork) continue;
    const points = history.filter(p => p[k] !== undefined).map(p => {
      const x = 320 - (end - p.tick) * 320 / span;
      return x.toFixed(1) + "," + (102 - p[k]! * 98 / peak).toFixed(1);
    });
    el(k === "a" ? "trace" : "against").setAttribute("points", points.join(" "));
  }
  show("scale", "0 – " + fmt(peak));
  show("span", fmt(end - history[0].tick) + " ticks");
}

function draw(c: HTMLCanvasElement, w: State) {
  const { x, y, top, left, zoom, view } = session;
  const ctx = c.getContext("2d")!;
  const unit = c.width / model.side;
  model.draw(layer, w, view);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(layer.canvas, left*unit, top*unit, c.width/zoom, c.height/zoom, 0, 0, c.width, c.height);
  const u = unit * zoom;
  for (const [width, color] of [[5, "#102330"], [2, "white"]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.strokeRect((x-left)*u-2, (y-top)*u-2, u+4, u+4);
  }
}

function showTick() {
  show("tick", fmt(run.a.tick) + (skipTo ? " / " + fmt(skipTo) : ""));
}
function render() {
  const { x,y,zoom } = session;
  const b = run.fork?.b;
  draw(canvases[0], run.a);
  if (b) {
    draw(canvases[1], b);
    const left = model.pattern(run.a), right = model.pattern(b);
    let distance = 0;
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) distance++;
    show("different", fmt(distance) + " sites differ");
  }
  show("position", "(" + x + ", " + y + ")");
  showTick();
  const first = model.read(run.a), second = b && model.read(b);
  show("metric", first[0][0]);
  show("a", (b ? "A " : "") + fmt(first[0][1]));
  if (second) show("b", "B " + fmt(second[0][1]));
  chart(Number(first[0][1]), second && Number(second[0][1]));
  table("metrics", first.slice(1), second?.slice(1));
  table("probe", model.probe(run.a,x,y), b && model.probe(b,x,y));
  zooms.forEach((button,i) => button.setAttribute("aria-pressed", String(zoom === 2**i)));
}

function zoomTo(z: number) {
  session.zoom = Math.max(1, Math.min(4,z));
  const span = model.side / session.zoom;
  const origin = (v: number) => Math.max(0, Math.min(model.side - span, v - span / 2));
  session.left = origin(session.x);
  session.top = origin(session.y);
  render();
}
const zooms = Array.from(el("zoom").querySelectorAll("button"));
zooms.forEach((b,i) => b.onclick = () => zoomTo(2**i));

canvases.forEach((c, index) => {
  function apply() {
    if (tool >= 0) brush(model, run, tool, session.x, session.y, both.checked ? "both" : index ? "b" : "a");
    render();
  }
  function point(e: PointerEvent) {
    if (drag?.pointer !== e.pointerId) return;
    const rect = c.getBoundingClientRect();
    const span = model.side / session.zoom;
    const dx = Math.floor((e.clientX - rect.left) * span / rect.width);
    const dy = Math.floor((e.clientY - rect.top) * span / rect.height);
    if (dx < 0 || dy < 0 || dx >= span || dy >= span) return;
    const site = dx + span * dy;
    if (site === drag.site) return;
    drag.site = site;
    session.x = session.left + dx;
    session.y = session.top + dy;
    apply();
  }
  c.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    c.setPointerCapture(e.pointerId);
    drag = { pointer: e.pointerId, site: -1 };
    point(e);
  };
  c.onpointermove = point;
  c.onlostpointercapture = () => { drag = undefined; };
  c.onkeydown = e => {
    const clamp = (n: number) => Math.max(0, Math.min(model.side - 1,n));
    switch (e.key) {
      case "ArrowLeft": session.x = clamp(session.x-1); break;
      case "ArrowRight": session.x = clamp(session.x+1); break;
      case "ArrowUp": session.y = clamp(session.y-1); break;
      case "ArrowDown": session.y = clamp(session.y+1); break;
      case "Enter": apply(); break;
      case "+": case "=": zoomTo(session.zoom*2); break;
      case "-": zoomTo(session.zoom/2); break;
      default: return;
    }
    e.preventDefault();
    if (e.key.startsWith("Arrow")) zoomTo(session.zoom);
  };
});

function frame(time: number) {
  requestAnimationFrame(frame);
  const elapsed = last ? Math.min(100,time-last) : 0;
  last = time;
  if (!document.hidden && (session.playing || skipTo)) {
    credit += elapsed * session.rate / 1000;
    const deadline = performance.now() + 10;
    const before = run.a.tick;
    while ((skipTo ? run.a.tick < skipTo : credit >= 1) && performance.now() < deadline) {
      step(model, run);
      credit--;
    }
    credit = Math.min(credit, 48);
    if (skipTo && run.a.tick === skipTo) transport(false);
    if (run.a.tick !== before) render();
  }
}

window.addEventListener("error", e => {
  const message = el("failure");
  message.hidden = false;
  message.textContent = "Simulation stopped. " + e.message;
  if (session) {
    transport(false);
    // A kernel invariant could fail after A advanced and before B did.
    // Discard that entire pair. Never let it run again or be saved.
    message.textContent += " Returned to the original sample.";
    load(structuredClone(session.sample));
  }
});
for (const [i, id] of ids.entries()) sessions.set(id, prepare(models[id], links[i]));
requestAnimationFrame(frame);
changeWorld(Number(new URL(location.href).searchParams.get("trial")));
