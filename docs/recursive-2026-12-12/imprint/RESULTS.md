# Imprint · what survived two transfers?

The order of four marks sometimes travelled twice while all eight previous positions cleared. **The stronger claim remains open.** A pair of independent dimers could produce the observation. Even removing the source and varying order at matched adjacent pair counts gave identical immediate transmission totals. This world may also approach a steady distribution.

## Matched rows, original erased

[Plan and local rules](PLAN.md) · [Raw observations](runs.jsonl) · [Headless script](run.ts)

Across 128 paired seeds, each input produced 557 winning first contacts. Clearing the source before tick two left these outcomes.

| Input | Ordered spans at tick 2 | Both rows clear | Pairs printed at ticks 2–32 |
| --- | ---: | ---: | ---: |
| 123454321656 | 95 | 12 | 13,172 |
| 123456543216 | 95 | 12 | 12,897 |

Both produced 0.171 spans per initial winning contact. This tie follows from the geometry. Each adjacent pair was eligible in both rows, every four-site window qualified and complementation preserved those relations. With all source positions erased, competition through tick two therefore used the same bids. The first input led in subsequent pair count on 61 seeds, trailed on 39 and tied on 28. The modest difference could follow from where particular colours meet in later contacts. For instance, 1 and 6 can contact their own complements while 2 and 5 cannot. There is no evidence here of selection for longer strings. The rows match on directed pairs, including the nonoverlapping pairs starting at the left edge. Later competition can separate them in space.

## Ongoing worlds

Each row covers only the last 512 ticks of the indicated run. Marks are an end snapshot. Exact spans can overlap and require two aligned transfers of each of two complete adjacent pairs. The final column counts the subset with all eight earlier positions unmarked immediately after that tick, regardless of connections elsewhere.

| Seed | Tick | Order | Marks | Pairs printed | Pairs reversed | Spans | Both rows clear |
| ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 11 | 16,384 | Kept | 744 | 27,322 | 0 | 129 | 5 |
| 11 | 16,384 | Toss | 505 | 19,784 | 9,644 | 7 | 0 |
| 23 | 16,384 | Kept | 787 | 27,147 | 0 | 143 | 4 |
| 23 | 16,384 | Toss | 477 | 19,961 | 9,894 | 3 | 0 |
| 37 | 16,384 | Kept | 886 | 27,284 | 0 | 145 | 3 |
| 37 | 16,384 | Toss | 587 | 18,987 | 9,558 | 5 | 0 |
| 1 | 65,536 | Kept | 787 | 27,739 | 0 | 209 | 5 |
| 1 | 65,536 | Toss | 597 | 19,298 | 9,719 | 4 | 1 |

Across the three comparison seeds at 16,384 ticks, **29,096 of 58,732** pairs reversed (49.5%). Every reversal changes two positions since every eligible pair is mixed. The control preserves the current charge cost, competition and colour counts. Exact spans per 10,000 printed pairs fell from 51.0 to 2.6, and cleared spans from 1.47 to 0. But the observer itself disqualifies a reversal on any of four contacts. Even if contacts were fixed, four independent coin tosses would already leave 1/16 of the opportunities. The separate reduction in total contacts and marked sites shows a consequence for continued activity.

A review prompted a direct check. We ran two isolated dimers twenty columns apart, resetting each source row to cooling after transfer. Each dimer printed twice on the same edges, with no errors and no interaction. The test placed their records side by side solely for measurement and covered all 16 patterns of reversal on the four contacts. Only the case with no reversals passed. This confirms both the observer bias and the possibility of apparent spans from spatially isolated dimers. Mask coverage alone says nothing about the statistical independence of the tosses.

Earlier samples at 1,024 and 4,096 ticks had broadly comparable event rates. A living front, even at 65,536 ticks, supplies no evidence of an increasing scale of organisation. All runs preserved one material unit per site by construction. The residual checks for overlap of marked and cooling states each tick.

## Reproduce

From the repository root run

```sh
deno run --no-lock docs/recursive-2026-12-12/imprint/run.ts
pnpm vitest run apps/lab/test/recursive-imprint.test.ts
pnpm typecheck
```

The browser totals start at planting. Its shuffle brush preserves colour counts and geometry but can change adjacent pairs. Use the headless assay for matched adjacency. The tests include a periodic seam, removal of the original, a repeated dimer, different birth times, payment under reversal, charge timing, material edits, and deterministic replay with reversed bidding order.
