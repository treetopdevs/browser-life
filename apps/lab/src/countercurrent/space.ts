// Count material in square tiles. Average four origins so a seam through a
// narrow path has less influence. Each origin wraps, just like the world.
export function tiles(mass: ArrayLike<number>, side: number, width: number) {
  if (side * side !== mass.length || side % width || width < 2 || width % 2)
    throw new Error("Choose an even tile width dividing the side");
  const n = side / width;
  const bins = Array.from({ length: 4 }, () => new Float64Array(n*n));
  for (let i = 0; i < mass.length; i++) {
    if (!mass[i]) continue;
    const x = i % side, y = Math.floor(i / side);
    const l = Math.floor(x / width), t = Math.floor(y / width);
    const r = Math.floor((x + width/2) / width) % n, b = Math.floor((y + width/2) / width) % n;
    bins[0][t*n+l] += mass[i];
    bins[1][t*n+r] += mass[i];
    bins[2][b*n+l] += mass[i];
    bins[3][b*n+r] += mass[i];
  }
  return bins;
}

export function compare(now: Float64Array[], before: Float64Array[]) {
  const total = now[0].reduce((s, a) => s+a, 0);
  const previous = before[0].reduce((s, a) => s+a, 0);
  let contrast = 0, change = 0;
  for (let k = 0; k < now.length; k++) {
    const n = now[k].length;
    let squares = 0;
    for (let i = 0; i < n; i++) {
      const m = now[k][i];
      squares += (m - total/n) ** 2;
      change += Math.abs(m/total - before[k][i]/previous);
    }
    contrast += Math.sqrt(squares/n) / (total/n);
  }
  return { contrast: total ? contrast / now.length : null,
    change: total && previous ? change / (2*now.length) : null };
}

// Try every rigid translation by whole tiles. Apply the same shift at all four
// origins. Retain sub-tile motion, rotations and deformations in the residual.
export function afterTranslation(now: Float64Array[], before: Float64Array[]) {
  const n = Math.sqrt(now[0].length);
  const total = now[0].reduce((s, a) => s+a, 0);
  const previous = before[0].reduce((s, a) => s+a, 0);
  if (!total || !previous) return null;
  let best = Infinity;
  for (let dx = 0; dx < n; dx++) for (let dy = 0; dy < n; dy++) {
    let distance = 0;
    for (let k = 0; k < now.length; k++)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const j = ((y + dy) % n)*n + (x + dx) % n;
        distance += Math.abs(now[k][y*n+x]/total - before[k][j]/previous);
      }
    best = Math.min(best, distance);
  }
  return best / (2*now.length);
}
