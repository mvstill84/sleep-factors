/** Linear scale helpers for the hand-drawn SVG charts. */

export function niceTicks(min: number, max: number, target = 4): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

export function linear(d0: number, d1: number, r0: number, r1: number) {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v: number) => r0 + (v - d0) * k;
}

/** Padded domain covering all values, snapped outward to tick steps. */
export function domainOf(values: number[], pad = 0.12): [number, number] {
  const finite = values.filter(Number.isFinite);
  if (!finite.length) return [0, 1];
  let lo = Math.min(...finite);
  let hi = Math.max(...finite);
  if (lo === hi) { lo -= 1; hi += 1; }
  const p = (hi - lo) * pad;
  const ticks = niceTicks(lo - p, hi + p);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  return [Math.floor((lo - p) / step) * step, Math.ceil((hi + p) / step) * step];
}
