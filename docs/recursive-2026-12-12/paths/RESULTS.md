# Return Paths · exploratory results

A pair of complementary marks gave active turnover in a localized patch. The forks show that a directional intervention can reduce renewal. They give weak evidence for mutual dependence. Some sites survive **better** after cutting an incoming connection.

## Rules

The world wraps at 96 sites on each axis. At planting three disks scatter stationary prisms, each with durability 64–95 and a random steering rule. One flash per prism starts one hop away. Loose material starts throughout the field. There are at most two units per tile initially, hence at most 18432 in any later loose pool. Every tick checks loose grains plus prisms against the initial total. Light is an external source of energy. All probability draws are integer comparisons with a keyed hash of seed, tick and site with separate keys or bit slices per use.

1. Move at most one loose grain per site to one cardinal neighbour, each direction with probability 1/8. Accumulate all moves before binding. Age prisms by one. A prism on the last tick of its life can still intercept and renew.
2. Flashes travel one edge per tick in four independent lanes and expire after 19 hops without interception. An empty site or a prism resting for four ticks after interception passes flashes straight through. A building charge may bind one grain at an empty site. Conflicts use the first eligible lane clockwise from a keyed starting direction. Only the winning charge is spent.
3. Ready prisms intercept one flash by the same type of tie break. Other arrivals dissipate. Turn left or right according to the prism, stamp the prism's mark and send a fresh flash. Also send one straight with probability 129/256. Routing happens even on a failed repair.
4. A qualifying unmuted arrival restores 23 durability up to 128. If it would exceed the cap, it instead destroys the prism with probability 3/256. A successful repair reaching at least 48 permits the prism to put a building charge on its turned flash with probability 30/256, spending 20 durability.
5. Bound grains start the next tick as prisms of durability 20 with the charging prism's mark and turn. A mutation flips one of these two bits with probability 1/32 when enabled. Dead prisms release their grain. An intervening gate always masks the next repair, even through resting sites. It leaves previously paid building charges intact.

Marks are binary. A closed chain of successful direct repairs among fixed prisms requires an even number of links because each link flips colour. The rule puts no explicit lower bound on circuit size beyond local geometry. A two-way pair would also need a reversal that the steering rule cannot make directly. Light can circulate through nonpaying turns. A path can connect two already recurrent paths by exactly the same repair rule. Nothing recognizes or replicates a whole path.

## Development

Early scattered starts with adjacent binding largely filled the available material and left little rearrangement. Lower splitting rates and shorter reach could lose all light. I tuned the three starting patches, split, charge, range and overload using pilot seeds 1 and 2. The final configuration can still go dark, and no restart occurs. The model allows just four inherited combinations, and a site can retain its prism through many repairs. Either fact could limit further change.

## Measurements

Run `deno run --no-lock docs/recursive-2026-12-12/paths/run.ts` from the repository root. Each JSON line is a full observation or a set of cloned forks. See the [plan](PLAN.md) for windows, controls and interface selection. As an additional exploratory comparison after the first run, I replaced the colour test with an independent keyed 50% acceptance draw. This approximately matches the observed payment fraction. I also measured actual durability transferred on pre-cut crossings to gauge match quality.

Counts of prisms and flashes are at 8192 except pilot 1, sampled at 32768. Remaining columns cover the last 1024 ticks. Span is the mean number of edges since the last interception for successful repairs. All material residuals were zero.

| Seed | Repair | Prisms | Flashes | Paid / hits | Span | Bound / lost | Mutations |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 11 | Opposite | 812 | 1500 | 64280 / 128649 | 5.11 | 1607 / 1617 | 49 |
| 23 | Opposite | 915 | 1633 | 71295 / 141291 | 5.27 | 1595 / 1556 | 49 |
| 37 | Opposite | 961 | 1865 | 77491 / 151686 | 5.33 | 1733 / 1752 | 46 |
| 11 | Either | 1366 | 2739 | 196064 / 197960 | 6.82 | 1900 / 1910 | 57 |
| 23 | Either | 1395 | 2801 | 199078 / 200997 | 6.79 | 1921 / 1936 | 63 |
| 37 | Either | 1391 | 2863 | 200525 / 202513 | 6.82 | 2004 / 2004 | 91 |
| 11 | Coin | 1312 | 2670 | 104421 / 208973 | 6.01 | 1055 / 1057 | 25 |
| 23 | Coin | 1372 | 2675 | 105828 / 213597 | 6.16 | 1008 / 1005 | 32 |
| 37 | Coin | 1330 | 2643 | 103224 / 207732 | 6.01 | 1095 / 1111 | 38 |
| 1 | Opposite | 942 | 1644 | 77160 / 153311 | 5.21 | 1680 / 1699 | 59 |

A coin and a complementary mark both paid on roughly half of interceptions. The coin produced denser populations and less turnover on all three seeds. Total repair traffic diverged because the geometry changed. These are exploratory comparisons. All modes approach similar numbers of births and losses within the late window. Sustained activity is compatible with a steady state.

### Original survivors west / east of each interface

The table follows the same prisms from tick 2048. The first four arms are at 2432. The last two columns compare intact and previously two-way muted at 2816. In the JSON, arms are intact, east, west, both. All paired outcomes list the western strip first. Traffic lists east and west crossing counts followed by the corresponding durability totals.

| Seed | Column | Intact | Mute east | Mute west | Both | Later intact | Reconnected |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 11 | 47 | 36/31 | 34/25 | 40/36 | 31/36 | 28/20 | 21/29 |
| 11 | 56 | 35/29 | 43/24 | 38/34 | 33/23 | 23/23 | 23/21 |
| 23 | 47 | 40/30 | 35/34 | 42/34 | 32/36 | 29/21 | 23/28 |
| 23 | 56 | 31/19 | 29/22 | 36/26 | 34/19 | 22/11 | 24/16 |
| 37 | 47 | 42/33 | 38/28 | 39/32 | 38/31 | 33/24 | 31/20 |
| 37 | 57 | 35/32 | 30/30 | 36/28 | 31/29 | 26/25 | 26/20 |

At column 47, muting both directions denied 552, 605 and 552 eligible flashes. An additional 5, 7 and 8 arrived after reopening because they were already in flight. Only seed 37 lost original survivors on both sides relative to intact. Its nearby comparison did too. Nearby matches were imperfect. For seed 11 the westward pre-cut totals were 211 versus 144 repairs carrying 3121 versus 2254 durability. These cuts can affect overload, future binding and subsequent routing. No repeated evidence yet identifies a jointly dependent pair of circuits, let alone larger inherited entities.
