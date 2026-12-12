# Resonance · first runs

12 December 2026 · [Plan and amendments](PLAN.md) · [All 24 paired runs](runs.jsonl) · [Rules](../../apps/lab/src/resonance/kernel.ts)

**A pulse can cross a gap, trigger a distant site and change what grows there.** In the small deterministic fixture, an impulse at the left seam reaches a ready site two steps away through water. That site spends 9 of its 13 reserve units and grows a neighbour. With field reception switched off, the same site keeps all 13. At tick 4,096, local reception had more living sites than contact alone in 8 of 8 pairs and more than shifted reception in 7 of 8. Seed 71 went the other way by five sites.

**The original homeostasis problem is still open.** Seed 1 eventually fluctuated around 7,700 living sites while replacing them rapidly. Long-lived turnover is compatible with a stationary ecology. These trials have yet to establish a larger self-maintaining unit, a hierarchy of rhythms, or inheritance of collective behaviour.

## Try it

```sh
pnpm install --frozen-lockfile
pnpm --filter @bl/lab dev --host 127.0.0.1 --port 5318 --strictPort
```

Open [Resonance](http://127.0.0.1:5318/resonance/) on the dev server. This standalone CPU experiment uses the same engine in the browser and Deno. The production site and existing physics stay unchanged.

- Watch seed 1 until about tick 2,400. Switch between living tissue, signed signal and recent pulses. Lower the speed to 15 ticks/s to follow a single front. Inspect a site and zoom in. Its last three intervals survive beyond the 256-tick chart and can span replacement of the tissue there.
- Pause and paint **Insulate** across a path. The violet sites reflect signal at their edges and block contact. Food and waste still diffuse. Shifted reception continues to read the remote sensor. **Unblock** reopens the path. **Cut tissue** converts its body, reserve and polymer to waste. **Spark** asks living sites to fire once, subject to readiness. A targeted site might have fired anyway.
- Restart with the same seed and switch only field reception. For a sparse world try food 4. With reduced motion enabled the viewer starts paused. Arrow keys move the probe, plus and minus zoom, and Enter applies the selected tool.

## What is paid for

The 160 × 160 periodic world starts with 18 food units per site plus 12 seeded patches. Overlapping patches share space. Each site holds integer food, waste, reserve, body and pinned polymer. Their sum across the lattice is checked after every tick. The field carries information. Light drives the conversion of one waste unit to food with probability 12/256 in unpinned water with no living cardinal neighbours. With zero initial waste, cumulative waste production including cuts equals current waste plus recycling. These are material fluxes. The model has no thermodynamic energy or entropy measurement.

A living site recharges from its local food, faster with polymer and a higher uptake trait. Recharge slows above readiness. A ready site can fire from a spark, a full reserve, contact with a previous firing, or a rising field at or above its inherited threshold, in that priority order. Each pulse emits +1,024. Over the next 16 ticks the site contributes −64 per tick even after loss. Before each contribution the field retains 31/64 of its local value and receives 8/64 from each cardinal neighbour, truncating the sum toward zero. Damping and rounding mean the field itself need not sum to zero.

Each firing moves 1 + uptake units of reserve to waste and up to the investment trait into polymer, limited by free space. A winning expansion costs 6 more reserve units for new body and can transfer one unit of polymer from the donor. Bidding requires room in the budget for the full investment. Unused reserve stays. Polymer decays into waste. It protects tissue and speeds uptake. A site that fires escapes the ordinary loss draw that tick. Exposed unpinned sites can also fail before firing. At synthesis the donor's three local traits copy with a 1/32 chance of a single step change in one trait.

## Comparison at tick 4,096

Treat this endpoint as an early spread comparison. The default world was still growing rapidly at this point. A lead here cannot establish greater long-term capacity or persistence.

Each seed has three matching start fingerprints. All 24 runs had zero residual throughout. Each field trigger needed the rising signal at that instant. Field-led growth counts successful expansions funded by these triggers. It cannot be interpreted as net extra growth. A site could otherwise have fired later.

All arms compute the field. Contact ignores it. Shifted reads the signal 80 rows away. The shift preserves the histogram of a given field, though the arms develop different fields after they diverge. Recent firings cover the final 512 ticks here. The viewer uses a shorter live window.

| Seeds | Reception | Mean living sites | Mean recent firings | Field-led growth / all growth |
|---|---|---:|---:|---:|
| 11, 23, 37, 58 | Local | 5,288.50 | 18,770.50 | 14,292 / 77,914 |
| | Contact | 4,953.25 | 17,133.00 | 0 / 73,115 |
| | Shifted | 5,033.75 | 19,479.25 | 8,767 / 75,014 |
| 71, 83, 97, 109 | Local | 5,186.75 | 18,886.25 | 14,066 / 76,824 |
| | Contact | 4,897.50 | 17,890.50 | 0 / 71,427 |
| | Shifted | 5,006.00 | 19,423.50 | 4,919 / 72,661 |

Shifted reception had more firings in the last 512 ticks on average in both groups. Over the full run the local arm fired more often in 5 of the 8 pairs. The cumulative totals below pool each group of four seeds. The last column divides field-led growth by field triggers.

| Seeds | Reception | All firings | Field triggers | Growth per field trigger |
|---|---|---:|---:|---:|
| 11, 23, 37, 58 | Local | 502,729 | 67,196 | 0.213 |
| | Contact | 465,081 | 0 | — |
| | Shifted | 501,527 | 44,182 | 0.198 |
| 71, 83, 97, 109 | Local | 492,647 | 61,788 | 0.228 |
| | Contact | 461,812 | 0 | — |
| | Shifted | 480,594 | 24,351 | 0.202 |

**The controls do not equalise trigger rates.** Local reception had 1.45 to 3.60 times as many field triggers as shifted reception across the eight seeds. An extended form of contact could explain the advantage. To isolate the effect of timing we would need a control matched for the number of effective triggers. The [JSON lines](runs.jsonl) include each seed, stock totals, deaths, mutations, field triggers and fingerprints.

### Tuning history

Early versions on seeds 1 and 2 filled reserves quickly and let full-charge firing dominate. I slowed recharge above readiness, changed exposed loss and recycling, and tested polymer transfer at growing edges. The final rule shades recycling out to one neighbour and uses signal thresholds 12, 32, 52 and 72. Settings were explored visually and with short runs. No global periodic drive or rescue rule runs after seeding.

Under an earlier rule that emptied reserve on every firing, mean living sites on the first four seeds were 5,213 local, 4,631.5 contact and 5,097 shifted. Review identified that additional polymer displaced waste without reducing retained reserve. The table uses explicit debits after that correction. The second four seeds were added before evaluating the corrected rule. All comparisons are exploratory.

### Longer run and scarcity

On the default seed 1, occupied sites at successive 4,096-tick intervals were 5,166, 7,531, 8,096, 7,829, 7,753, 7,691, 7,598 and 7,693. From tick 16,384 to 32,768 there were 171,593 expansions and 171,729 natural losses. Final fingerprint was `db47398e`. Over the last 512 ticks the system fired 15,181 times.

After seeing the plateau I replayed that seed to check whether the same places stayed occupied. Of the 7,829 living sites at tick 16,384, only 88 stayed continuously occupied through tick 20,480, one through 24,576 and none through 28,672. At tick 32,768, 2,333 of the original locations were occupied again. This rules out a permanently occupied core in this interval. A moving pattern could still persist across those replacements.

For local feedback at tick 4,096 the following pairs give living sites and recent firings. The first seed at food 1 fell silent over that window with one living site left. This small sweep only locates a region of low activity at this horizon.

| Food per site | Seed 1 | Seed 2 |
|---:|---:|---:|
| 1 | 1 / 0 | 3 / 5 |
| 2 | 35 / 46 | 57 / 77 |
| 4 | 443 / 917 | 483 / 1,036 |
| 6 | 1,014 / 2,688 | 1,005 / 2,787 |

## Replay

```sh
deno run --no-lock tools/resonance.ts --seeds 11,23,37,58,71,83,97,109 --ticks 4096
deno run --no-lock docs/resonance-2026-12-12/turnover.ts
for f in 1 2 4 6; do deno run --no-lock tools/resonance.ts --seeds 1,2 --food "$f"; done
pnpm vitest run apps/lab/test/resonance.test.ts
playwright-cli open http://127.0.0.1:5318/resonance/
playwright-cli run-code --filename=docs/resonance-2026-12-12/viewer.js
```

The main CLI emits all three arms. The [turnover observer](turnover.ts) prints the default world every 4,096 ticks, with changes relative to tick 16,384 thereafter. The long and scarcity observations above use local reception only. Seed 11 local agreed across Chromium, Node and Deno for the entire output record. The fingerprint covers physical channels and pending stimuli, excluding settings, tick and counters. Pair it with the run settings and tick for replay.

## What would change the conclusion?

Find two separately active regions. Test a connection between them against a nearby barrier matched for length and prior activity. Look for a slower pattern that disappears while the fast paths continue. Then test whether interrupting its return signal changes recharge or survival of one of those fast paths. Check against a recorded signal replay, vary the recovery duration and world size, and test whether separated pieces reconstruct the response. A fixed recovery interval, periodic boundaries and a single driving front could all produce misleading rhythms.
