/** Small, dependency-free statistics for the insights screen. */

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function variance(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1);
}

/**
 * Two-sided 95% critical value of Student's t (the 0.975 quantile),
 * via the Cornish-Fisher expansion. Accurate to ~0.01 for df >= 3.
 */
export function t975(df: number): number {
  if (!Number.isFinite(df) || df <= 0) return NaN;
  if (df === 1) return 12.706;
  if (df === 2) return 4.303;
  const z = 1.959964;
  const z3 = z ** 3, z5 = z ** 5, z7 = z ** 7;
  return z + (z3 + z) / (4 * df) + (5 * z5 + 16 * z3 + 3 * z) / (96 * df ** 2) + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df ** 3);
}

export interface Estimate {
  /** Point estimate */
  value: number;
  /** 95% interval */
  lo: number;
  hi: number;
  n: number;
}

/** Mean with a 95% confidence interval (interval is NaN with fewer than 2 values). */
export function meanCI(xs: number[]): Estimate {
  const m = mean(xs);
  const half = xs.length >= 2 ? t975(xs.length - 1) * Math.sqrt(variance(xs) / xs.length) : NaN;
  return { value: m, lo: m - half, hi: m + half, n: xs.length };
}

/** Difference of means a − b with a Welch 95% interval. */
export function diffCI(a: number[], b: number[]): Estimate & { df: number } {
  const va = variance(a) / a.length;
  const vb = variance(b) / b.length;
  const se = Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / ((va ** 2) / (a.length - 1) + (vb ** 2) / (b.length - 1));
  const d = mean(a) - mean(b);
  const half = t975(df) * se;
  return { value: d, lo: d - half, hi: d + half, n: a.length + b.length, df };
}

/** Inverts a symmetric positive-definite-ish matrix by Gauss-Jordan; null if singular. */
export function invert(m: number[][]): number[][] | null {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-10) return null;
    [a[c], a[p]] = [a[p], a[c]];
    const piv = a[c][c];
    for (let j = 0; j < 2 * n; j++) a[c][j] /= piv;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c];
      if (f !== 0) for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j];
    }
  }
  return a.map((row) => row.slice(n));
}

export interface OlsResult {
  coef: number[];
  se: number[];
  lo: number[];
  hi: number[];
  df: number;
  n: number;
  r2: number;
}

/** Ordinary least squares. `X` rows must already include a leading 1 for the intercept. */
export function ols(X: number[][], y: number[]): OlsResult | null {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  if (n <= p) return null;
  const xtx = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0)));
  const inv = invert(xtx);
  if (!inv) return null;
  const xty = Array.from({ length: p }, (_, i) => X.reduce((s, r, k) => s + r[i] * y[k], 0));
  const coef = inv.map((row) => row.reduce((s, v, j) => s + v * xty[j], 0));
  const resid = y.map((yi, k) => yi - X[k].reduce((s, v, j) => s + v * coef[j], 0));
  const sse = resid.reduce((s, r) => s + r * r, 0);
  const df = n - p;
  const sigma2 = sse / df;
  const se = inv.map((row, i) => Math.sqrt(Math.max(0, row[i] * sigma2)));
  const t = t975(df);
  const ym = mean(y);
  const sst = y.reduce((s, v) => s + (v - ym) ** 2, 0);
  return {
    coef,
    se,
    lo: coef.map((c, i) => c - t * se[i]),
    hi: coef.map((c, i) => c + t * se[i]),
    df,
    n,
    r2: sst > 0 ? 1 - sse / sst : 0,
  };
}
