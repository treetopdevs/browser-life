# Pinned patterns in the jar (3 and 4 December 2026)

Exploratory. Seeds 1 and 2 only, one history each, judged by eye from stills and from the page. No bar was written
before any run. Nothing here is confirmed on unseen seeds, and nothing here counts toward a milestone.

## The question

Can a small change to the first jar's rules make a colony draw the same kind of form at more than one size, one inside
another (self-similar, as a fern is)?

Short answer: no. Polymer pinning makes the jar draw clear patterns, and which pattern depends on how food reaches the
colony. Every pattern has one width, set by the kernel radius. With an inherited kernel shape, neighbouring lineages
draw at different widths side by side. No run showed one width inside another.

## What was added

All keys are optional and absent from `defaultConfig()`, so every existing world hashes as before (`docs/rules.md`,
"Fern probe" and "Scales probe").

- `polyPinK`: in `flow`, each displacement component becomes `d·K / (K + min(P, 16383))`. Cells rich in polymer barely
  move. CPU and GPU, bit for bit (golden cases `fern`, `fern-extremes-1`, `fern-extremes-65535`).
- `abioShadeK`: light-driven recycling of waste to food is shaded under mass. CPU and GPU.
- `polyPinGene`: each cell carries its own offset to `polyPinK` in its genome, and it mutates. CPU and GPU (golden case
  `fern-pin-gene`).
- `scales`: the same growth response read at radii R, 2R and 4R with inherited weights. CPU only.
- `shapeReach` already existed: inherited weights for three rings of the kernel.

The harness can also stir the food: every N steps the tile's nutrient is spread evenly, conserving it exactly. Stirring
is a harness act, not a rule.

Runs: `tools/fern.ts` (`--gpu` for the GPU). One compact founder colony in the middle of one tile, uniform light.
Outputs under `runs/fern/` (gitignored): `fourway`, `scarce`, `pingene`, `reach`.

## What was seen

Every item below was the same on seeds 1 and 2 unless it says otherwise.

1. **Four-way** (tile 128, radius 9, 20,000 steps; shade 16 and pin 2 on or off; food stirred every 50 steps or left
   still; food diffusion slowed from 200 to 50, food 16 per cell). Stirred with the rules: a dense core, rings of spots
   round it and a comb of fingers on one side, each about one kernel-width wide. Stirred without the rules: an even
   lattice of separate spots. Food left still, rules on or off: a thin band that hollows and curls, with no spots.
2. **Which rule** (`runs/fern/scarce`, GPU, 20,000 steps). Pinning alone gives the core, rings and fingers. Shading
   alone gives the same spot lattice as no rules. A strong pin (K 1 to 4) gives fingers; a weak one (K 64) only rings
   of spots.
3. **Scarce stirred food** (tile 256, shade 16, pin 2). The pattern holds down to 3 food per cell. At 4 and 3 the core
   is gone and the whole body is spots and stripes. On a 512 tile at 4 and 8 food the body stays small and more room
   adds nothing.
4. **Food left to diffuse at the jar's own speed** (diffusion 200, no stirring, pin on). At 256 with pin 2 alone the
   colony grows blocks of parallel stripes; without pinning, or with shading alone, it grows loops with clusters of
   spots. On a 512 tile over 40,000 steps (shade 16, pin 2): at 16 food, blocks of stripes inside loops inside an outer
   ring, the most layered picture of the two days; at 24, a maze of stripe blocks with patches of spots that fills the
   tile; at 32, even spots and stripes. Below 16 food at 256 the picture gets simpler (a ring at 10 and 8, dumbbells at
   6 to 4). At diffusion 50 the colony mostly dies at 10 food or less.
5. **Growth response at several distances** (`scales`, CPU, 3,000 to 4,000 steps, run under heavy machine load). The
   wider octaves blurred the spots. A weak negative from short runs.
6. **Inherited pin strength** (`polyPinGene`, pin 8, tile 256, 30,000 steps, mutation up to 120 times the jar's rate).
   Pin strength spread from 1 to 48 and sat in patches of related cells; its mean stayed between 6 and 11. The width of
   stripes and spots did not follow it.
7. **Inherited kernel shape** (`shapeReach` 16, pin 8, tile 256, 30,000 steps, diffusing food at 16). At 12 times the
   jar's mutation rate the ring weights barely moved (64±1, 64±1, 0). At 120 times they spread a little. At 1,200 times
   (`mutRate` 500,000,000) they spread widely (seed 1: 66±22, 78±24, 7±10) and the stripe blocks broke into territories
   of different texture: spots, bullseye rings, thicker blobs and curving stripes. The same at radius 5 with reach 10.
   Controls: with no mutation, plain stripe blocks; without pinning at 120 times, loops with clusters of spots; with
   stirred food at 8, a small core with a rim whose form barely changed.

## What this does not say

- **Not self-similar.** No run showed a form repeated inside itself at a smaller size. The stripes inside loops inside a
  ring at 512 are three kinds of feature of one width, not one feature at three sizes.
- **Seen, not measured.** Every reading above is by eye. No statistic of width or nesting was computed, and no bar was
  set first.
- **Two seeds.** Seeds 1 and 2, one history each, and the settings were chosen while looking at those seeds.
- **The mutation rate in item 7 is not the jar's.** Different textures appeared only at 1,200 times the jar's rate. At
  the jar's rate, and at 12 times it, nothing of the kind was seen in 30,000 steps.
- **The stripes run along the grid's axes.** That may be an artifact of the square grid. It was not checked (a rolled
  or rotated start was not run for these settings).
- **Stirring is ours.** The stirred patterns need a hand that evens out the food every 50 steps.
- **One founder, one tile, uniform light.** None of this was tried in a populated jar.

## The Soft Roam half

The same question was put to Soft Roam with an authored positive control: a `sier` key that grows a Sierpinski lattice
by rule (`tools/sierpinski.ts`, dev page `/sierpinski/`, not public). A lone founder builds and holds 27 cells (81 at
k = 4 on one seed) only with healing, slow wear, half thrust and releases held back. In the garden the shape fails
because edge cells starve, and offspring regrow it only at k = 2. It is a designed shape, not a found one.

## Where it is left

On 4 December the owner decided to stop adding rules to the jar here. The page `/fern/` is public as a place to watch
the patterns. The keys stay in the kernel as optional probes.
