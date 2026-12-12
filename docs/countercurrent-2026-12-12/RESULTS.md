# Countercurrent · moving electrical paths

12 December 2026 · [Plan](PLAN.md) · [Kernel](../../apps/lab/src/countercurrent/kernel.ts) · [Viewer](http://127.0.0.1:5319/countercurrent/) · [Open tick 594,372](http://127.0.0.1:5319/countercurrent/?late)

**The late world still has large, moving concentrations of matter.** Switching off the wake can leave a dense band circulating in place. Switching off attraction while keeping the wake still produced moving concentrations. The strongest clue here is that traffic can leave a region temporarily unattractive to its own carriers.

This addresses the spatial uniformity visible in the earlier run. The new dynamics might still have stationary statistics. We have no evidence yet for an endless increase in complexity or a new level of individuality.

## Try the fork

1. Open the late world. It starts paused. Switch to **Matter only** to see the real positions with all the trails, wake and pulse colours removed.
2. **Keep moment** saves a single state and its maps in memory until reload. Turn off **Avoid the wake** and advance a few times with **+512**. Observe whether traffic settles into a few stable routes.
3. **Restore** and repeat with both switches on. Try only **Avoid the wake** next. Restore replays the same random draws from the same tick. The brush tools edit local fields without creating matter.

## At the tick in the original screenshot

I replayed Resonance at 78cc46c1 with seed 1, food 8, one central patch, local feedback, mutations on and no manual interventions. Its 6,080 living sites, 12,769,121 firings, 4,296,285 expansions, 4,290,234 losses and 134,077 mutations match the screenshot. Countercurrent used its own default of 4,800 units scattered across the same 160 × 160 area. These histories count different substrates. They illustrate spatial behaviour under two sets of rules.

| At tick 594,372 | 16 × 16 contrast | Redistribution | 32 × 32 contrast | Redistribution |
|---|---:|---:|---:|---:|
| [Resonance living tissue](resonance.jsonl) | 0.144 | 5.7% | 0.069 | 2.9% |
| [Countercurrent all matter](late.jsonl) | 1.822 | 75.5% | 1.224 | 67.5% |

**Contrast** is the standard deviation of mass per tile divided by its mean. **Redistribution** is half the sum of absolute differences between tile mass fractions 512 ticks apart. For fixed mass it is the minimum fraction that would need to change tiles to produce the observed difference. It does not track individual trajectories. For Resonance we normalise the two living populations separately. Both values average four offsets of the tile grid, including half-tile shifts on each axis.

Fitting the best single translation by whole 32-site tiles left 42.6% redistribution in the late Countercurrent comparison. Finer translations, deformations and rotation can still explain some of this. At the seven earlier observations between 4,096 and 524,288, 32-site contrast ranged from 0.97 to 1.31 and redistribution from 48.6% to 64.7%. The endpoint held 4,109 conductors and 691 free units. Peak occupancy was 24 units in one pixel at that instant and 254 over the entire run.

A separate [counting-noise check](baseline.ts) compared 512 pairs of freshly scattered clouds of 4,800 units without running the dynamics. Their mean contrast and redistribution were 0.144 and 8.1% at the fine scale, 0.070 and 4.0% at the broad scale. This is a reference for the new world's all-matter counts only.

At the saved endpoint, 14 of the 16 steering rules were present. The fraction of conductors with the longest sensing range rose from 907/3,616 at planting to 2,533/4,109. This single trajectory cannot separate selection from drift, copy bias and mutation.

## Which force matters?

The [paired runs](paired.jsonl) are exploratory. Seed 1 and a concentrated start on seed 2 were inspected first. Each of seeds 11, 23 and 37 then started from matching state fingerprints across all four settings. The figures below average observations at ticks 4,096, 8,192, 12,288 and 16,384 on each of three histories per arm. Copying and mutation remained enabled. The empty fraction pools all discharges in the sampled windows.

| Steering | 16 × 16 contrast | 32 × 32 contrast | 32 × 32 redistribution | After whole-tile shift | Mean conductors | Pulses on empty sites |
|---|---:|---:|---:|---:|---:|---:|
| Both | 1.99 | 1.29 | 55.8% | 41.8% | 4,163 | 67.2% |
| Trail only | 2.43 | 1.63 | 5.4% | 4.8% | 4,199 | 17.9% |
| Wake only | 2.45 | 1.47 | 66.7% | 45.6% | 4,119 | 71.5% |
| Free drift | 0.14 | 0.07 | 3.7% | 3.2% | 4,295 | 80.0% |

A similar fraction of grains crossed a pixel boundary each tick in every arm, about 77%. Trail-only motion could thus coexist with a nearly fixed map. Wake-only gave the largest mean redistribution and briefly piled as many as 433 of 4,800 units into one pixel. Without an exclusion rule, moving clumps are possible. No arm was selected as a winner on evolutionary grounds.

**Pulses can outrun matter.** A charged site stays excitable after its last conductor leaves. To check whether the effect relied entirely on this, I [required a present conductor](occupied-only.jsonl) for each discharge on seeds 1 and 2. Both still redistributed substantially over the final 512 ticks at 16,384 (64.2% and 50.4% on 32-site tiles), with zero empty-site firings.

## What moves

The entire conserved matter budget is an array of equal units. Fields have no mass. Each unit moves every tick on a periodic plane with 64 substeps per pixel and 32 headings. Units can overlap and pass through one another. Free units drift. Conductors compare three probes ahead and 45 degrees to either side, at a distance of 5, 8, 11 or 14 pixels. They turn toward strong trail and away from strong wake according to their two local traits and the live switches. All four settings still compute the fields.

Motion reads the old fields. The new positions determine crowding and who can donate a rule. Conductors leave a fast diffusing trail and add charge supplied by the external drive. Charge leaks. A charged site can fire on its own at high charge, from a spark request or next to a previous firing. A pulse drains charge, forces 24 recovery ticks and deposits a slower diffusing wake. Fields dissipate with integer truncation.

At a firing site a conductor becomes free with probability 1/16. A previously free unit sharing a site with a conductor has a 1/8 chance of taking the winning local rule. The donor is chosen by seeded priority before any release. With mutations enabled a copy has a 1/32 chance of moving one trait one step, reflecting at an endpoint. The steering mechanism is designed. No collective entities or levels enter the physics.

## Reproduce

```sh
pnpm install --frozen-lockfile
pnpm --filter @bl/lab dev --host 127.0.0.1 --port 5319 --strictPort

deno run --no-lock tools/countercurrent.ts
deno run --no-lock tools/countercurrent.ts --seeds 1,2 --arms coupled --no-bridge
deno run --no-lock tools/countercurrent.ts --seeds 1 --arms coupled --ticks 4096,16384,32768,65536,131072,262144,524288,594372
deno run --no-lock docs/countercurrent-2026-12-12/reference.ts
deno run --no-lock --allow-read=apps/lab/countercurrent/late.json.gz docs/countercurrent-2026-12-12/baseline.ts
pnpm vitest run apps/lab/test/countercurrent.test.ts apps/lab/test/resonance.test.ts
playwright-cli open http://127.0.0.1:5319/countercurrent/
playwright-cli run-code --filename=docs/countercurrent-2026-12-12/viewer.js
```

The [sample builder](keep.ts) records the default world at tick 593,860. Opening the sample reconstructs the maps by running the next 512 steps and checking fingerprint `9ce41848`. This is a deterministic replay check. All headless output records include the material residual. Each tick checks the total across the grid. Endpoint pile size is `peak` and the cumulative maximum is `maxPile`.

A next test would track whether a branch can repeatedly change the paths of other branches and receive a return signal that sustains it. Neither repeated pulses nor persistent displacement establishes such a loop.
