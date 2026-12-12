import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { create, FREE, paint, REST, steering, step, type World } from "../src/countercurrent/kernel.ts";
import { fingerprint, histogram, measure, snapshot, survey } from "../src/countercurrent/observe.ts";
import { afterTranslation, compare, tiles } from "../src/countercurrent/space.ts";
import { replaySample } from "../src/countercurrent/sample.ts";

function isolated(units = 1, seed = 1) {
  const w = create({ side: 32, seed, units });
  w.x.fill(16*64);
  w.y.fill(16*64);
  w.heading.fill(0);
  w.rule.fill(0);
  w.charge.fill(0);
  return w;
}

function checkMatter(w: World) {
  const mass = new Uint16Array(w.mass.length);
  const bound = new Uint16Array(w.mass.length);
  for (let p = 0; p < w.rule.length; p++) {
    const i = (w.y[p] >> 6)*w.config.side + (w.x[p] >> 6);
    mass[i]++;
    if (w.rule[p] !== FREE) bound[i]++;
  }
  expect(w.mass.every((v,i) => mass[i] === v && bound[i] === w.bound[i])).toBe(true);
  expect(w.mass.reduce((s,n) => s+n,0)).toBe(w.config.units);
  expect(w.active).toBe(bound.reduce((s,n) => s+n,0));
  expect(histogram(w).reduce((a,b) => a+b)).toBe(w.active);
  expect(w.residual).toBe(0);
}

describe("Countercurrent", () => {
  it("replays deterministically through observation and a forked state", () => {
    const cfg = { seed: 2, side: 64, units: 512 };
    const a = create(cfg), b = create(cfg);
    const [first, last] = [...survey(a,[512,1024])];
    expect(first.initialHash).toBe("e7404727");
    expect(first.end).toBe("e51c35d0");
    expect(last.end).toBe("d4f7db78");
    expect(last.fires).toBe(22845);
    expect(last.changes).toBe(16);
    expect(last.peak).toBe(8);
    expect(last.maxPile).toBe(18);
    for (let t = 0; t < 512; t++) step(b);
    const c = structuredClone(b);
    for (let t = 0; t < 512; t++) {
      step(c);
      if (t%32 === 0) checkMatter(c);
    }
    expect(fingerprint(c)).toBe(last.end);
    expect(c.totals).toEqual(a.totals);
  });

  it("couples the same initial matter to independent attraction and avoidance switches", () => {
    const initial = new Set(), final = new Set();
    for (const follow of [false,true]) for (const avoid of [false,true]) {
      const w = create({ side: 64, units: 512, start: "centre", mutate: false });
      steering(w,follow,avoid);
      initial.add(fingerprint(w));
      const [end] = survey(w,[512]);
      expect(end.changes).toBe(0);
      expect(end.fires).toBeGreaterThan(0);
      final.add(end.end);
      checkMatter(w);
    }
    expect(initial.size).toBe(1);
    expect(final.size).toBe(4);
  });

  it("turns toward a guide and away from wake before the fields diffuse", () => {
    const turn = (guide: boolean, avoid: boolean, tool: "trail" | "wake") => {
      const w = isolated();
      steering(w,guide,avoid);
      // Five pixels at +45° from a packet facing east.
      paint(w,19*32+19,tool);
      if (tool === "wake") paint(w,16*32+21,tool);
      step(w);
      return w.heading[0];
    };
    const drift = turn(false,false,"trail");
    expect(turn(true,true,"trail")).toBe((drift+2)&31);
    expect(turn(true,true,"wake")).toBe((drift+30)&31);
    expect(turn(true,false,"wake")).toBe(drift);
    expect(turn(false,true,"trail")).toBe(drift);
  });

  it("propagates exactly one site per tick at the seam and respects the gap control", () => {
    for (const bridge of [false,true]) {
      const w = create({ side: 32, units: 1, bridge });
      w.rule[0] = FREE;
      w.charge.fill(0);
      w.charge[31] = w.charge[0] = w.charge[1] = 60;
      paint(w,31,"spark");
      step(w);
      expect(w.pulse[31]).toBe(bridge ? REST : 0);
      expect(w.wake[31]).toBe(bridge ? 420 : 0);
      expect(w.pulse[0]).toBe(0);
      expect(w.spark[31]).toBe(0);
      step(w);
      expect(w.pulse[0]).toBe(bridge ? REST : 0);
      expect(w.pulse[1]).toBe(0);
      step(w);
      expect(w.pulse[1]).toBe(bridge ? REST : 0);
      expect(w.totals.fires).toBe(bridge ? 3 : 0);
      expect(w.totals.empty).toBe(w.totals.fires);
      checkMatter(w);
    }
  });

  it("discharges only with charge and a completed recovery", () => {
    const w = isolated();
    paint(w,0,"spark");
    step(w);
    expect(w.pulse[0]).toBe(0);
    for (let t = 0; t <= REST+1; t++) {
      w.charge[0] = 100;
      paint(w,0,"spark");
      step(w);
      expect(w.pulse[0]).toBe(t <= REST ? REST-t : REST);
    }
  });

  it("copies an incoming rule through contact, including when its donor releases", () => {
    const w = isolated(1024);
    for (let p = 0; p < w.rule.length; p++) w.rule[p] = p%2 ? FREE : 6;
    w.y.fill(16*64+32);
    paint(w,16*32+16,"spark");
    step(w);
    expect(w.totals.releases).toBeGreaterThan(0);
    expect(w.totals.captures).toBeGreaterThan(0);
    expect(w.active).toBe(512+w.totals.captures-w.totals.releases);
    expect(w.rule.every(g => g === FREE || [2,5,6,7,10].includes(g))).toBe(true);
    checkMatter(w);
  });

  it("handles the entire budget in one pixel and caps fields before storing them", () => {
    const w = isolated(32768,0xffffffff);
    w.y.fill(16*64+32);
    w.trail.fill(65535);
    w.wake.fill(65535);
    step(w);
    expect(w.peak).toBe(w.config.units);
    expect(w.trail[16*32+16]).toBe(65535);
    expect(w.wake[0]).toBe(65279);
    checkMatter(w);
  });

  it("field tools preserve all material and clearing removes even a pending spark", () => {
    const w = create();
    const mass = w.mass.slice();
    for (const tool of ["wake","trail","spark","erase"] as const) paint(w,0,tool);
    expect([w.wake[0],w.trail[0],w.spark[0],w.pulse[0],w.charge[0]]).toEqual([0,0,0,0,0]);
    expect(w.mass.every((m,i) => m === mass[i])).toBe(true);
    checkMatter(w);
    expect(() => paint(w,-1,"trail")).toThrow();
  });

  it("detects a uniform field and discounts translation of a concentrated one", () => {
    const a = new Uint16Array(64*64).fill(1);
    const flat = tiles(a,64,16);
    expect(compare(flat,flat)).toEqual({contrast:0,change:0});
    a.fill(0); a[2] = 100;
    const b = tiles(a,64,16);
    a[2] = 0; a[18] = 100;
    const c = tiles(a,64,16);
    expect(compare(b,c).change).toBe(1);
    expect(afterTranslation(b,c)).toBe(0);
    expect(afterTranslation(b,flat)).toBeCloseTo(15/16);
    expect(compare(tiles(a.fill(0),64,16),c).contrast).toBeNull();
  });

  it("rejects invalid world and observation parameters before stepping", () => {
    for (const cfg of [{side:33},{side:0},{side:288},{seed:-1},{seed:2**32},{units:0},{units:32769}])
      expect(() => create(cfg)).toThrow();
    const w = create();
    expect(() => [...survey(w,[100])]).toThrow();
    expect(() => measure(w,snapshot(w))).toThrow();
    expect(w.tick).toBe(0);
  });

  it("opens the saved late world and replays its two density maps", async () => {
    const bytes = readFileSync(new URL("../countercurrent/late.json.gz",import.meta.url));
    const {w,maps} = await replaySample(new Uint8Array(bytes));
    const plain = await replaySample(new Uint8Array(gunzipSync(bytes)));
    expect(fingerprint(plain.w)).toBe(fingerprint(w));
    expect(w.tick).toBe(594372);
    expect(w.active).toBe(4109);
    expect(maps.length).toBe(513);
    expect(compare(maps[512],maps[0]).change).toBeCloseTo(0.75453125,8);
    checkMatter(w);
  });
});
