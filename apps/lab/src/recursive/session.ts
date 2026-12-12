import type { Experiment, State } from "./contract.ts";

type Point = { tick: number; a: number; b?: number };
export interface Run {
  seed: number;
  mutate: boolean;
  a: State;
  primary?: number; // Optional alternative for A in follow-up trials.
  fork?: { tick: number; b: State; control: number };
  history: Point[];
}

export function start(model: Experiment<State>, seed: number, mutate = true): Run {
  const run: Run = { seed, mutate, a: model.create(seed), history: [] };
  record(model, run);
  return run;
}

export function compare(model: Experiment<State>, run: Run, control = 0) {
  if (run.fork) {
    delete run.fork;
    for (const p of run.history) delete p.b;
  } else {
    run.fork = { tick: run.a.tick, b: structuredClone(run.a), control };
  }
  record(model, run);
}

// Budget observations independently of animation frames, with a point at the
// split even if it falls between samples. Keep only the last 512 ticks.
export function record(model: Experiment<State>, run: Run) {
  const { tick } = run.a;
  const p: Point = { tick, a: Number(model.read(run.a)[0][1]) };
  if (run.fork) p.b = Number(model.read(run.fork.b)[0][1]);
  if (run.history.at(-1)?.tick === tick) run.history.pop();
  run.history.push(p);
  while (run.history[0].tick < tick - 512) run.history.shift();
}

export function step(model: Experiment<State>, run: Run) {
  const advance = (w: State, index?: number) => {
    if (index === undefined) model.step(w, { control: false, mutate: run.mutate });
    else model.controls[index].advance(w, run.mutate);
  };
  advance(run.a, run.primary);
  if (run.fork) {
    const { b, control } = run.fork;
    advance(b, control === -1 ? run.primary : control);
  }
  if (run.a.tick % 4 === 0) record(model, run);
}

export function brush(model: Experiment<State>, run: Run, tool: number, x: number, y: number,
                      target: "a" | "b" | "both") {
  if (target !== "b") model.edit(run.a, tool, x, y);
  if (run.fork && target !== "a") model.edit(run.fork.b, tool, x, y);
  record(model, run);
}
