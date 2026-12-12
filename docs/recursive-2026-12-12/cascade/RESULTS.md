# Cascade · reusable operations, limited reconstruction

**The routes really do compose. Recovery of a larger unit remains unproven.** An amber → jade route and a jade → ice route can imprint amber → ice. That exact imprint can contribute to a later new route while it survives. The sixteen possible routes set a hard ceiling. A changing pattern of combinations can still settle into a statistical steady state.

## Observations

See the [design](PLAN.md), [seed records](runs.jsonl) and [script](survey.ts). Reproduce from the repository root with `deno run --no-lock docs/recursive-2026-12-12/cascade/survey.ts`. Composition, copying and random output ran on seeds 11, 23 and 37 with and without mutations. We added the snapshot at 512 after observing loss of all random-output marks by 2,048. Treat all comparisons as exploratory.

At tick 8,192 the table shows mean marked sites out of 9,216, distinct routes per seed, and pooled percentages of marked routes that pass their input through and of occupied edge-neighbours that agree. Changes and clean reuse events are pooled totals over the trailing 512 ticks. Changes count writes that alter the rule, including writes to a blank. Fading is tracked separately.

| Rule | Mutations | Marked | Types | Pass | Agree | Changes | Reuse |
|---|---|---:|---|---:|---:|---:|---:|
| Compose | on | 6,553 | 16, 16, 16 | 48% | 61% | 118,318 | 673 |
| Compose, same side | on | 9,216 | 10, 12, 13 | 94% | 91% | 90,837 | 11 |
| Copy | on | 9,216 | 8, 16, 7 | 99% | 97% | 24,929 | 0 |
| Random output | on | 0 | 0, 0, 0 | — | — | 0 | 0 |
| Compose | off | 6,214 | 3, 3, 2 | 64% | 80% | 79,849 | 0 |
| Copy | off | 9,216 | 3, 4, 1 | 100% | 98% | 11,742 | 0 |
| Random output | off | 0 | 0, 0, 0 | — | — | 0 | 0 |

**The donor angles mattered.** See the [plan amendment](PLAN.md#post-comparison-amendment--donor-angle). Restricting donors to adjacent pairs on the same side of their target produced 94% pass-through routes. Keeping the original 45° and 135° angles gave 48%. We chose the latter for the viewer after seeing these results. The contrast also changes handedness, so it does not isolate angular separation.

A clean product must change the target, differ from both donors and avoid mutation on that write. A reuse event requires at least one donor whose last write was such a product. The random arm applies the same test to arbitrary outputs. Copying alone cannot pass it. Copy controls the cost of an individual opportunity, and cannot isolate reuse from the ability to generate new maps. Uniform output draws preserve one supported channel per mark but rapidly lose compatibility. In the first 512 ticks with mutation the random arm produced 1,840 reuse events versus 439 under composition, despite ending that window with only 13, 1 and 0 marked sites. A high reuse count on its own is a poor proxy for durable organisation. No arm can evolve broader maps. Every marked tile blocks 75% of inputs and every blank blocks all inputs. The fraction blocked across the world is 1 − marked / 36,864.

On the longer mutating seed 1 run, 7,091 tiles remained marked at tick 65,536. All 16 routes were present, all had been built through multiple intermediate colours, and 219 of the last 3,592 clean products involved reuse in the final 512 ticks. The cumulative count of routes built two ways can saturate and remain high after collapse.

## Does a local pattern rebuild?

At tick 2,048 we removed marks on a central disc, preserving timers. After 128 ticks the mutating composition runs had restored 81 of 322 formerly marked positions to their prior rule. The surrounding shuffle yielded 55 and leaving everything alone yielded 136. Summing within-seed expected matches from marginal frequencies gave 75.7, 41.8 and 74.4 respectively. The shuffle also reduced recolonisation from 170 to 110 sites, so raw recovery gives weak evidence for any memory of spatial layout. Only one restored match in the erased branch still bore clean provenance. Across those three erased discs, zero further clean products used a clean restored match during the observation window. Mutating copy restored 435 of 591 exact matches after erasure. Empty random runs had no eligible sites. The JSON includes all forks, including those with few eligible sites.

As an additional check, we searched the following 128 ticks for the first reuse with a nearby same-rule comparison donor of equal available charge. Selectively erasing the actual donor prevented that write in each mutating composition run. Erasing its nearby counterpart left the write intact. After 32 ticks local mismatches against the untouched branch were 0, 38 and 5 for the targeted edit versus 1, 0 and 1 for the nearby edit. Selection on a known successful event makes the immediate effect expected. One intervention per seed cannot establish a persistent collective. The unmutated results suggest the mechanism depends on a supply of new variation to escape repeated simple routes.

The observer moves provenance with shuffled marks but leaves timers fixed. “Further” counts events in which a formerly marked position currently carrying its original rule as a clean product is used by a new clean product. For the intact branch this can include survivors. All state updates are simultaneous integer operations on permanent tiles. Light changes energy availability and erasure changes only the markings, leaving all material slots in place.

## Follow-up

[Balancing the turns across six new seeds](ANGLES.md) reproduced the lower pass-through fraction when wide angles were available. The earlier choice of default stays fixed.
