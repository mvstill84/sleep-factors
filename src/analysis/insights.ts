import { parseISODate, timeToMinutes, minutesToHm } from '../model/dates';
import type { NightRow } from '../model/join';
import type { ISODate, Intensity, SleepRecord } from '../model/types';
import { diffCI, meanCI, ols, type Estimate } from './stats';

// ---------- outcomes ----------

export type OutcomeId = 'score' | 'time' | 'hrv' | 'rhr';

export interface Outcome {
  id: OutcomeId;
  label: string;
  short: string;
  higherIsBetter: boolean;
  get: (s: SleepRecord) => number | undefined;
  /** Formats a level, e.g. 78 / 7h 12m / 52 ms */
  format: (v: number) => string;
  /** Formats a signed difference, e.g. +3 / −14 min / −4 ms */
  formatDelta: (v: number) => string;
  /** Compact axis tick, e.g. 80 / 7.5h */
  tick: (v: number) => string;
  /** Smallest difference worth full colour in the heatmap */
  meaningful: number;
}

const sign = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '±');
const signed = (v: number, dp: number, unit = '') => `${sign(v)}${Math.abs(v).toFixed(dp)}${unit}`;

export const OUTCOMES: Outcome[] = [
  { id: 'score', label: 'Sleep score', short: 'score', higherIsBetter: true, get: (s) => s.sleepScore, format: (v) => v.toFixed(0), formatDelta: (v) => signed(v, Math.abs(v) < 10 ? 1 : 0, ' pts'), tick: (v) => v.toFixed(0), meaningful: 8 },
  { id: 'time', label: 'Time asleep', short: 'sleep', higherIsBetter: true, get: (s) => s.totalSleepMin, format: (v) => minutesToHm(v), formatDelta: (v) => signed(v, 0, ' min'), tick: (v) => `${+(v / 60).toFixed(1)}h`, meaningful: 30 },
  { id: 'hrv', label: 'Overnight HRV', short: 'HRV', higherIsBetter: true, get: (s) => s.hrvMs, format: (v) => `${v.toFixed(0)} ms`, formatDelta: (v) => signed(v, 1, ' ms'), tick: (v) => v.toFixed(0), meaningful: 8 },
  { id: 'rhr', label: 'Resting heart rate', short: 'resting HR', higherIsBetter: false, get: (s) => s.restingHr, format: (v) => `${v.toFixed(0)} bpm`, formatDelta: (v) => signed(v, 1, ' bpm'), tick: (v) => v.toFixed(0), meaningful: 3 },
];

export const outcomeById = (id: OutcomeId) => OUTCOMES.find((o) => o.id === id)!;

// ---------- analysis rows ----------

export interface Point {
  night: ISODate;
  y: number;
  /** Standard drinks; undefined = not logged */
  drinks?: number;
  /** undefined = unknown */
  intensity?: Intensity;
  eveningWorkout: boolean;
  lateDrink: boolean;
  lateCaffeine: boolean;
  stressed: boolean;
  sick: boolean;
  weekend: boolean;
}

const LATE_DRINK_MIN = 22 * 60;
const EVENING_MIN = 17 * 60;

export function toPoints(rows: NightRow[], outcome: Outcome): Point[] {
  const out: Point[] = [];
  for (const r of rows) {
    const y = r.sleep ? outcome.get(r.sleep) : undefined;
    if (y == null || !Number.isFinite(y)) continue;
    const last = timeToMinutes(r.log?.lastDrinkTime);
    const dow = parseISODate(r.night).getDay();
    out.push({
      night: r.night,
      y,
      drinks: r.standardDrinks,
      intensity: r.workoutKnown ? r.intensity : undefined,
      eveningWorkout:
        r.log?.workoutTime === 'evening' || r.activities.some((a) => (timeToMinutes(a.startTime) ?? 0) >= EVENING_MIN),
      // After 10pm, or after midnight (small hours count as late too).
      lateDrink: (r.standardDrinks ?? 0) > 0 && last != null && (last >= LATE_DRINK_MIN || last < 5 * 60),
      lateCaffeine: r.log?.lateCaffeine ?? false,
      stressed: (r.log?.stress ?? 0) >= 4,
      sick: r.log?.sick ?? false,
      weekend: dow === 5 || dow === 6,
    });
  }
  return out;
}

// ---------- groups ----------

export interface Group { key: string; label: string; values: number[]; est?: Estimate }

/** Fewer nights than this and a group's average isn't shown. */
export const MIN_GROUP = 3;
/** Fewer nights than this in either group and a comparison isn't made. */
export const MIN_COMPARE = 5;

export const DRINK_BUCKETS = [
  { key: '0', label: 'None' },
  { key: '1', label: '1' },
  { key: '2', label: '2' },
  { key: '3', label: '3' },
  { key: '4+', label: '4+' },
];

/** Any alcohol counts as at least one drink; 3.6 standard drinks → "4+". */
export function drinkBucket(std: number): string {
  if (std <= 0) return '0';
  const n = Math.max(1, Math.round(std));
  return n >= 4 ? '4+' : String(n);
}

export const INTENSITY_ORDER: { key: Intensity; label: string }[] = [
  { key: 'rest', label: 'Rest' },
  { key: 'easy', label: 'Easy' },
  { key: 'moderate', label: 'Moderate' },
  { key: 'hard', label: 'Hard' },
];

function groupBy(points: Point[], keyOf: (p: Point) => string | undefined, order: { key: string; label: string }[]): Group[] {
  return order.map(({ key, label }) => {
    const values = points.filter((p) => keyOf(p) === key).map((p) => p.y);
    return { key, label, values, est: values.length >= MIN_GROUP ? meanCI(values) : undefined };
  });
}

export const byDrinks = (points: Point[]) => groupBy(points, (p) => (p.drinks == null ? undefined : drinkBucket(p.drinks)), DRINK_BUCKETS);
export const byIntensity = (points: Point[]) => groupBy(points, (p) => p.intensity, INTENSITY_ORDER);

// ---------- comparisons & verdicts ----------

export type Verdict = 'clear' | 'possible' | 'unclear';
export type Direction = 'better' | 'worse' | 'none';

export interface Finding {
  id: string;
  label: string;
  /** Signed effect on the outcome */
  effect: Estimate;
  verdict: Verdict;
  direction: Direction;
  /** Nights with the factor present (for regression) or in the group being compared */
  nights: number;
}

/** "clear" = 95% interval excludes zero; "possible" = estimate at least one standard error from zero. */
export function verdictOf(e: Estimate): Verdict {
  if (!Number.isFinite(e.lo)) return 'unclear';
  if (e.lo > 0 || e.hi < 0) return 'clear';
  const se = (e.hi - e.lo) / (2 * 1.96);
  return Math.abs(e.value) >= se ? 'possible' : 'unclear';
}

export function directionOf(e: Estimate, outcome: Outcome, verdict: Verdict): Direction {
  if (verdict === 'unclear' || e.value === 0) return 'none';
  return (e.value > 0) === outcome.higherIsBetter ? 'better' : 'worse';
}

function compare(id: string, label: string, a: number[], b: number[], outcome: Outcome): Finding | undefined {
  if (a.length < MIN_COMPARE || b.length < MIN_COMPARE) return undefined;
  const effect = diffCI(a, b);
  const verdict = verdictOf(effect);
  return { id, label, effect, verdict, direction: directionOf(effect, outcome, verdict), nights: a.length };
}

/** Simple before/after-style comparisons against alcohol-free nights and rest days. */
export function simpleComparisons(points: Point[], outcome: Outcome) {
  const known = points.filter((p) => p.drinks != null);
  const none = known.filter((p) => p.drinks === 0).map((p) => p.y);
  const light = known.filter((p) => p.drinks! > 0 && p.drinks! < 2.5).map((p) => p.y);
  const heavy = known.filter((p) => p.drinks! >= 2.5).map((p) => p.y);
  const anyDrinks = known.filter((p) => p.drinks! > 0).map((p) => p.y);

  const alcohol = [
    compare('heavy', '3+ drinks', heavy, none, outcome),
    compare('light', '1–2 drinks', light, none, outcome),
  ].filter(Boolean) as Finding[];
  if (!alcohol.length) {
    const any = compare('any', 'Any alcohol', anyDrinks, none, outcome);
    if (any) alcohol.push(any);
  }

  const rest = points.filter((p) => p.intensity === 'rest').map((p) => p.y);
  const workouts = (['hard', 'moderate', 'easy'] as const)
    .map((k) => compare(k, `${k[0].toUpperCase()}${k.slice(1)} workout`, points.filter((p) => p.intensity === k).map((p) => p.y), rest, outcome))
    .filter(Boolean) as Finding[];

  return { alcohol, workouts, alcoholFreeMean: none.length ? meanCI(none) : undefined, restMean: rest.length ? meanCI(rest) : undefined };
}

// ---------- workouts × drinks grid ----------

export const GRID_DRINKS = [
  { key: 'none', label: 'None', test: (d: number) => d === 0 },
  { key: 'light', label: '1–2', test: (d: number) => d > 0 && d < 2.5 },
  { key: 'heavy', label: '3+', test: (d: number) => d >= 2.5 },
];

export interface GridCell { intensity: Intensity; drinks: string; n: number; mean?: number; delta?: number }

/** Average outcome per workout × drinks combination, as a difference from the overall average. */
export function grid(points: Point[]): { cells: GridCell[]; overall?: number } {
  const usable = points.filter((p) => p.drinks != null && p.intensity != null);
  if (!usable.length) return { cells: [] };
  const overall = usable.reduce((s, p) => s + p.y, 0) / usable.length;
  const cells: GridCell[] = [];
  for (const { key: intensity } of INTENSITY_ORDER) {
    for (const d of GRID_DRINKS) {
      const ys = usable.filter((p) => p.intensity === intensity && d.test(p.drinks!)).map((p) => p.y);
      const m = ys.length >= MIN_GROUP ? ys.reduce((a, b) => a + b, 0) / ys.length : undefined;
      cells.push({ intensity, drinks: d.key, n: ys.length, mean: m, delta: m == null ? undefined : m - overall });
    }
  }
  return { cells, overall };
}

// ---------- "all else equal" ----------

interface Factor { id: string; label: string; value: (p: Point) => number; binary: boolean }

export const FACTORS: Factor[] = [
  { id: 'drinks', label: 'Each drink', value: (p) => p.drinks!, binary: false },
  { id: 'lateDrink', label: 'Last drink after 10pm', value: (p) => +p.lateDrink, binary: true },
  { id: 'easy', label: 'Easy workout', value: (p) => +(p.intensity === 'easy'), binary: true },
  { id: 'moderate', label: 'Moderate workout', value: (p) => +(p.intensity === 'moderate'), binary: true },
  { id: 'hard', label: 'Hard workout', value: (p) => +(p.intensity === 'hard'), binary: true },
  { id: 'evening', label: 'Evening workout', value: (p) => +p.eveningWorkout, binary: true },
  { id: 'caffeine', label: 'Caffeine after 2pm', value: (p) => +p.lateCaffeine, binary: true },
  { id: 'stressed', label: 'Stressful day', value: (p) => +p.stressed, binary: true },
  { id: 'sick', label: 'Sick', value: (p) => +p.sick, binary: true },
  { id: 'weekend', label: 'Fri/Sat night', value: (p) => +p.weekend, binary: true },
];

/** Minimum nights for the combined model. */
export const MIN_MODEL_NIGHTS = 21;
/** A yes/no factor needs at least this many nights both with and without it. */
const MIN_FACTOR_NIGHTS = 3;

export interface ModelResult {
  findings: Finding[];
  /** Factors left out because there weren't enough nights with/without them */
  skipped: string[];
  n: number;
  r2: number;
}

/**
 * Estimates each factor's effect while holding the others fixed (multiple regression).
 * This untangles things that tend to happen together, like drinking on Saturdays after a long run.
 */
export function allElseEqual(points: Point[], outcome: Outcome): ModelResult | undefined {
  const usable = points.filter((p) => p.drinks != null && p.intensity != null);
  if (usable.length < MIN_MODEL_NIGHTS) return undefined;

  const skipped: string[] = [];
  let factors = FACTORS.filter((f) => {
    const vals = usable.map(f.value);
    const on = vals.filter((v) => v !== 0).length;
    const ok = f.binary ? on >= MIN_FACTOR_NIGHTS && usable.length - on >= MIN_FACTOR_NIGHTS : new Set(vals).size > 1;
    if (!ok) skipped.push(f.label);
    return ok;
  });
  // Keep roughly 3+ nights per estimated number; drop the rarest yes/no factors first.
  while (factors.length && usable.length < 3 * (factors.length + 1)) {
    const rarest = factors.filter((f) => f.binary).sort((a, b) => usable.filter((p) => a.value(p)).length - usable.filter((p) => b.value(p)).length)[0];
    if (!rarest) break;
    skipped.push(rarest.label);
    factors = factors.filter((f) => f !== rarest);
  }

  const X = usable.map((p) => [1, ...factors.map((f) => f.value(p))]);
  const fit = ols(X, usable.map((p) => p.y));
  if (!fit) return undefined;

  const findings: Finding[] = factors.map((f, i) => {
    const effect: Estimate = { value: fit.coef[i + 1], lo: fit.lo[i + 1], hi: fit.hi[i + 1], n: fit.n };
    const verdict = verdictOf(effect);
    return {
      id: f.id,
      label: f.label,
      effect,
      verdict,
      direction: directionOf(effect, outcome, verdict),
      nights: f.binary ? usable.filter((p) => f.value(p)).length : usable.filter((p) => (p.drinks ?? 0) > 0).length,
    };
  });
  const rank: Record<Verdict, number> = { clear: 0, possible: 1, unclear: 2 };
  findings.sort((a, b) => rank[a.verdict] - rank[b.verdict] || Math.abs(b.effect.value) - Math.abs(a.effect.value));
  return { findings, skipped, n: fit.n, r2: fit.r2 };
}

/** Plain-English sentence for a finding. */
export function describe(f: Finding, outcome: Outcome, versus: string): string {
  const amount = outcome.formatDelta(f.effect.value);
  if (f.verdict === 'unclear') return `${f.label}: no clear difference yet ${versus}.`;
  const hedge = f.verdict === 'possible' ? 'probably ' : '';
  return `${f.label}: ${hedge}${amount} ${outcome.short} ${versus}.`;
}
