// Shared browser contract. Kernels and observers stay independently runnable.
// A world is plain structured-cloneable data. Only step and edit may mutate it.
export interface State { tick: number }
export interface Switches { control: boolean; mutate: boolean }
export interface Option { label: string; hint: string }
export type Readout = [label: string, value: number | string];
export interface Experiment<W extends State> {
  name: string;
  question: string; // one sentence
  principle: string; // one or two sentences about what can happen
  controls: (Option & { followUp?: boolean; advance(w: W, mutate: boolean): void })[];
  views: Option[]; // first is the default
  tools: Option[]; // lab supplies Inspect separately
  seed: number;
  speed: number; // preferred ticks per second
  sample: number; // interesting tick reached by replay from the default seed (<1s preferred)
  side: number; // width in probe sites of the square world
  create(seed: number): W;
  step(w: W, switches: Switches): void; // increment w.tick exactly once
  edit(w: W, tool: number, x: number, y: number): void; // zero-based tool, local brush, no tick advance
  pattern(w: W): Uint8Array; // one structural value per site, read-only by convention
  read(w: W): Readout[]; // first value numeric for the live history chart, 4-6 metrics total
  probe(w: W, x: number, y: number): Readout[]; // 2-4 local readouts
  draw(ctx: CanvasRenderingContext2D, w: W, view: number): void; // fill square, native ctx.canvas.width
}
