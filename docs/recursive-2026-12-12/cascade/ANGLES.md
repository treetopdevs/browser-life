# Cascade · separate angle from handedness

The comparison that led us to choose mixed angles also changed handedness. Before examining more seeds, keep the viewer default fixed and test the angle contrast again on seeds 41, 53, 67, 79, 83 and 97, all with mutations. Use three rules for selecting the diagonal relative to the cardinal neighbour.

1. **Narrow** chooses either +45° or −45° with equal probability. This is the original same-side plan.
2. **Clockwise** chooses +45° or +135°. This is the layout that led to the observation.
3. **Balanced** chooses all four angles ±45° and ±135° with equal probability. Use one extra bit from the existing site and tick draw, independent of donor order and the light gate.

Pair the cardinal direction, donor order, initial condition, gate rules, proposed mutation draws and cost constants. Realised writes, mutations and payments can diverge. Bit 2 chooses the narrow or wide separation. In the balanced rule, bit 16 mirrors it. The observer now encodes the cardinal and diagonal directly in two bits each with sentinel 16. This changes the scratch display codes, preserving the original donor pairs and measured trajectories. At tick 8,192 record the fraction of marked tiles with identical input and output, number marked, number of distinct routes and count of clean reuse events over the last 512 ticks. Report every seed including any extinction. Pass-through is undefined for an empty world. Report null and exclude that pair from fraction comparisons. The question is whether balanced also has fewer pass-through tiles as a fraction of occupied sites than narrow on the same seeds. If so, clockwise bias alone cannot explain the effect. This compares two local neighbourhoods. It cannot establish a larger individual or indefinite change.

## Outcome

[Script](angles.ts) · [All observations](angles.jsonl)

The balanced rule had a smaller pass-through fraction than the narrow rule on all six seeds. Pooling marked sites gave 48.5% balanced, 44.2% clockwise and 94.5% narrow. All arms remained active. The last two columns use the same order as the three percentages. Reuse counts cover the final 512 ticks.

| Seed | Narrow | Clockwise | Balanced | Marked sites | Reuses |
|---|---:|---:|---:|---|---|
| 41 | 93.5% | 45.7% | 45.8% | 9216 / 6218 / 7576 | 10 / 265 / 241 |
| 53 | 93.8% | 40.7% | 46.4% | 9216 / 6111 / 5830 | 10 / 237 / 212 |
| 67 | 94.1% | 46.7% | 52.1% | 9216 / 6728 / 7109 | 2 / 147 / 192 |
| 79 | 95.3% | 41.3% | 45.1% | 9216 / 6839 / 6599 | 0 / 256 / 158 |
| 83 | 94.4% | 49.3% | 44.6% | 9216 / 6821 / 6346 | 3 / 289 / 276 |
| 97 | 95.8% | 41.4% | 58.6% | 9216 / 7128 / 5380 | 6 / 226 / 199 |

A wider choice of inputs changes who can work together. At 45° the two donors are direct neighbours. At 135° the squared distance between donors is five sites squared. Wider turns can bring together inputs that seldom copy directly between themselves. The balanced run suggests that a preferred direction of turn is unnecessary for the observed contrast. It also changes the number of potential pairs per target. These runs cannot separate donor distance from that change in choice.

All six balanced worlds retained all sixteen routes at this snapshot. The space of possible routes is still fixed. The result concerns which of those routes remain in use. It gives no evidence that the repertoire can expand indefinitely.
