import { describe, expect, it } from 'vitest';
import { softSierLegal, SoftRoamWorld } from '../src/softroam/kernel.ts';
import { foundSoftRoam } from '../src/softroam/view.ts';
import { foundSierLone, sierAddress, sierBodies, sierLoneConfig, sierPlaces } from '../src/sierpinski/sier.ts';

// The triangle probe (`sier`, see the kernel header): a growth rule written by hand, a test of whether a body can build and hold a nested shape.

/** Every live cell of every body on a legal place, and no two cells of one body on the same place. */
function allLegal(w: SoftRoamWorld, k: number): boolean {
  const seen = new Set<string>();
  for (let c = 0; c < w.cap; c++) {
    if (!w.alive[c]) continue;
    if (!softSierLegal(k, w.gx[c], w.gy[c])) return false;
    const key = `${w.body[c]}:${w.gx[c]},${w.gy[c]}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

describe('triangle probe: the old path is untouched', () => {
  it('without sier the garden makes the pinned history (seed 1, 64 tiles, 600 steps), also with the key given as undefined', () => {
    const a = foundSoftRoam({ seed: 1, size: 64, start: 'garden' });
    a.advance(600);
    expect(a.digest()).toBe(2936453350);
    const b = foundSoftRoam({ seed: 1, size: 64, start: 'garden', overrides: { sier: undefined } });
    b.advance(600);
    expect(b.digest()).toBe(2936453350);
  });

  it('refuses a depth that is not a whole number from 1 to 4', () => {
    for (const k of [0, 5, 1.5, -1]) expect(() => new SoftRoamWorld(sierLoneConfig(k, 1))).toThrow(/sier/);
  });
});

describe('triangle probe: the legal places', () => {
  it('are the Sierpinski triangle: 3^k places across 2^k, three copies of the one a size smaller', () => {
    for (let k = 1; k <= 4; k++) {
      const n = 1 << k;
      let count = 0;
      for (let x = -2; x < n + 2; x++) for (let y = -2; y < n + 2; y++) if (softSierLegal(k, x, y)) count++;
      expect(count).toBe(3 ** k);
      // S_k = S_(k-1) and its copies moved by 2^(k-1) along x and along y.
      const h = n >> 1;
      for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
        const smaller = k > 1 ? (x < h && y < h ? softSierLegal(k - 1, x, y) : x >= h && y < h ? softSierLegal(k - 1, x - h, y) : x < h ? softSierLegal(k - 1, x, y - h) : false) : x + y < 2;
        expect(softSierLegal(k, x, y), `k ${k} (${x}, ${y})`).toBe(smaller);
      }
    }
    expect(softSierLegal(2, 1, 1)).toBe(false);
    expect(softSierLegal(3, -1, 0)).toBe(false);
    expect(softSierLegal(3, 0, 8)).toBe(false);
    expect(softSierLegal(3, 4, 3)).toBe(true);
  });

  it('give every place its own address, the coarsest copy first', () => {
    const k = 3;
    const seen = new Set<number>();
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) if (softSierLegal(k, x, y)) seen.add(sierAddress(k, x, y));
    expect(seen.size).toBe(27);
    expect(Math.floor(sierAddress(k, 5, 2) / 9)).toBe(1);
    expect(Math.floor(sierAddress(k, 2, 5) / 9)).toBe(2);
    expect(Math.floor(sierAddress(k, 2, 1) / 9)).toBe(0);
  });
});

describe('triangle probe: a lone founder on ample food', () => {
  for (const k of [1, 2]) {
    it(`grows exactly ${3 ** k} cells at k = ${k}, every one on a legal place, matter closed every step, then releases bodies that start at the origin`, () => {
      // No wear, braces hold the body, and releases wait for a complete body.
      const w = foundSierLone(k, 1, { life: undefined, heal: true, releaseMin: sierPlaces(k) });
      let complete = -1;
      let most = 0;
      for (let s = 0; s < 3000; s++) {
        w.stepOnce();
        expect(w.census().residual).toBe(0);
        expect(allLegal(w, k)).toBe(true);
        const top = sierBodies(w, k)[0];
        expect(top.off).toBe(0);
        most = Math.max(most, top.cells);
        if (complete < 0 && top.filled === sierPlaces(k)) complete = s;
        if (complete >= 0 && s > complete + 300) break;
      }
      expect(complete).toBeGreaterThan(0);
      expect(most).toBe(sierPlaces(k));
      const c = w.census();
      expect(c.releases).toBeGreaterThan(0);
      w.checkInvariants();
      // Every released body grew from (0, 0): each body holds the origin while it is whole (no wear and no starving here).
      expect(c.cellDeaths).toBe(0);
      for (const b of sierBodies(w, k)) expect(b.slots.some((q) => w.gx[q] === 0 && w.gy[q] === 0)).toBe(true);
    });
  }
});

describe('triangle probe: the rule alone', () => {
  // No braces and no hold on releases, only no wear: the bare rule reaches 3 and 9 on seed 1 (on seed 2 at k = 2 early releases leave it at 6).
  for (const k of [1, 2]) {
    it(`reaches exactly ${3 ** k} cells at k = ${k} on seed 1, all on legal places`, () => {
      const w = foundSierLone(k, 1, { life: undefined });
      let most = 0;
      for (let s = 0; s < 2000; s++) {
        w.stepOnce();
        expect(w.census().residual).toBe(0);
        expect(allLegal(w, k)).toBe(true);
        most = Math.max(most, sierBodies(w, k)[0].filled);
      }
      expect(most).toBe(sierPlaces(k));
    });
  }
});

describe('triangle probe: one seed, one history', () => {
  it('the same seed gives the same digest, and the rule changes the history', () => {
    const run = (over: object) => {
      const w = foundSierLone(2, 3, over);
      w.advance(1500);
      w.checkInvariants();
      return w.digest();
    };
    expect(run({})).toBe(run({}));
    const g = (sier?: number) => {
      const w = foundSoftRoam({ seed: 2, size: 64, start: 'garden', overrides: sier === undefined ? {} : { sier } });
      w.advance(400);
      w.checkInvariants();
      return w.digest();
    };
    expect(g(3)).toBe(g(3));
    expect(g(3)).not.toBe(g());
  });
});
