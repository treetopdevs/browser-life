# Exploring recursive evolutionary dynamics

**An effect becomes interesting when it helps make the conditions for its own return.** That was the simplest idea the three workflows could share. One asks whether a route can pay for its own maintenance, one whether a small contact can carry a larger order, and one whether a result can be reused in the next operation.

[Research, original sources and six candidate mechanisms](PLAN.md) · [Earlier Resonance runs](../resonance-2026-12-12/RESULTS.md) · [Countercurrent runs](../countercurrent-2026-12-12/RESULTS.md)

## See the difference

Run `pnpm install --frozen-lockfile` and `pnpm dev` from this branch. Open [the lab](http://localhost:5173/recursive/) or use one of the trial links below. These are separate dev pages. The production build, main simulator, registration and golden hashes stay unchanged. The live simulations use the same CPU kernels as the headless scripts.

[Replay the balanced angle test](http://localhost:5173/recursive/?world=cascade&trial=41) first. The two worlds start from the same tile arrangement, with mutations on. They pause together at tick 8,192. A can take two inputs from further apart. B always takes them from adjacent sites. Use **Routes** to see the two colours on each tile. A pass-through tile has two identical colours.

![Balanced and same-side inputs in Cascade on seed 41](cascade/seed-41.jpg)

| World | Intervention | What happened | What it leaves open |
|---|---|---|---|
| [Return Paths](http://localhost:5173/recursive/?world=paths&trial=11) | Replace complementary repair with a coin toss | At similar acceptance rates, complementary repair sustained fewer prisms and more turnover on seeds 11, 23 and 37. | Muting a busy boundary failed to show reliable mutual dependence. [Cut and reconnect results](paths/RESULTS.md) |
| [Imprint](http://localhost:5173/recursive/?world=imprint&trial=11) | Reverse half of the winning pairs | Reversing pairs reduced activity. On two rows matched for neighbouring pairs, both gave 95 ordered spans and 12 with both prior rows clear. | Two independent pairs can pass the detector. [Matched rows and counterexample](imprint/RESULTS.md) |
| [Cascade](http://localhost:5173/recursive/?world=cascade&trial=11) | Keep the operation and change the donor geometry | After choosing mixed angles in the first comparison, we tested a balanced version on six new seeds. Pass-through fell from 94.5% to 48.5% of marked tiles pooled across those seeds. | The local repertoire has only 16 possible routes. A larger structure rarely rebuilt with reusable provenance after erasure. [Recovery](cascade/RESULTS.md) · [Angle follow-up](cascade/ANGLES.md) |

**What I would carry forward.** Wider contacts let operations meet across a region whose neighbours mostly agree. With balanced angles there were 1,278 clean reuse events across six final 512-tick windows, versus 31 with narrow angles. Both can reach a stationary distribution. In the original composition runs without mutation, reuse stopped in the measured late window. This is evidence that the geometry of contact matters for continued reuse. It does not establish open-ended growth.

The missing step is for a pattern to change which parts can work together next, and for that change to be rebuilt after those parts turn over. A follow-up could let a successful local transformation pay to maintain a wider contact. A matched test would keep the same number, lengths and costs of contacts while shuffling their endpoints. Look for recovery of *the working relations* after erasure before claiming a new level of organisation.

## Try a local test

1. Choose **Sample** or restart on your own seed. Pause and save a moment. Switching experiments preserves each run until the tab reloads.
2. Select **Same rules** in world B, then **Compare from here**. A and B share the same past, phase and keyed random draws. Without edits their patterns should stay identical.
3. In Return Paths choose **Repairs**. Mute a crossing in B. Light can pass the gate while repair is suppressed. Reconnect and look for recovery. Restore the same moment and repeat on a nearby crossing. In Cascade try erasing a small part of a boundary. In Imprint try shuffling colours.
4. The difference count compares the prism rule, printed colour or route at each of 9,216 sites. It excludes age, charge, gates and travelling signals. Differences can spread in a disordered system too. The plot samples the top reading every four ticks over the last 512 ticks. Browser totals include events before a split. The headless tables label their own measurement windows.

All worlds are finite and wrapped. Material stays on the grid and energy is supplied externally. The simulations contain no assigned collective identity, group fitness score, reseeding cycle or scheduled wipe. The three branches were developed independently, with read-only Sol reviews at plan and implementation boundaries and a separate Opus critique of the plans and integration.

## Reproduce

Run these commands from the repository root. The first four write newline-delimited records to standard output. Compare them with [paths](paths/runs.jsonl), [imprint](imprint/runs.jsonl), [cascade](cascade/runs.jsonl) and [angles](cascade/angles.jsonl), respectively.

```sh
deno run --no-lock docs/recursive-2026-12-12/paths/run.ts
deno run --no-lock docs/recursive-2026-12-12/imprint/run.ts
deno run --no-lock docs/recursive-2026-12-12/cascade/survey.ts
deno run --no-lock docs/recursive-2026-12-12/cascade/angles.ts
pnpm typecheck
pnpm vitest run apps/lab/test/recursive*.test.ts apps/lab/test/resonance.test.ts apps/lab/test/countercurrent.test.ts
pnpm build
```

The optional [browser check](viewer.js) runs against the dev server using Playwright CLI. It exercises mobile and desktop widths, controls, keyboard and pointer edits, saved state, paired replay and published trial counts.

```sh
playwright-cli open http://localhost:5173/recursive/
playwright-cli run-code --filename=docs/recursive-2026-12-12/viewer.js
playwright-cli close
```
