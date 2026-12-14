import { describe, expect, it } from 'vitest';
import { generateDemoData } from '../data/demo';
import { buildNightRows } from '../model/join';
import {
  allElseEqual, byDrinks, byIntensity, drinkBucket, grid, outcomeById, simpleComparisons, toPoints, verdictOf,
} from './insights';
import { diffCI, invert, meanCI, ols, t975 } from './stats';

describe('stats', () => {
  it('t critical values match published tables', () => {
    expect(t975(5)).toBeCloseTo(2.571, 1);
    expect(t975(10)).toBeCloseTo(2.228, 2);
    expect(t975(30)).toBeCloseTo(2.042, 2);
    expect(t975(1000)).toBeCloseTo(1.962, 2);
  });
  it('mean interval for a textbook sample', () => {
    const e = meanCI([2, 4, 4, 4, 5, 5, 7, 9]); // mean 5, sd 2.138
    expect(e.value).toBe(5);
    expect(e.hi - e.value).toBeCloseTo(2.365 * 2.138 / Math.sqrt(8), 1);
  });
  it('Welch difference is centred on the difference of means', () => {
    const d = diffCI([10, 11, 12, 13], [1, 2, 3, 4, 5]);
    expect(d.value).toBeCloseTo(8.5);
    expect(d.lo).toBeGreaterThan(0);
  });
  it('inverts a matrix and fits an exact line', () => {
    expect(invert([[2, 0], [0, 4]])).toEqual([[0.5, 0], [0, 0.25]]);
    expect(invert([[1, 2], [2, 4]])).toBeNull();
    const X = [0, 1, 2, 3, 4, 5].map((x) => [1, x]);
    const fit = ols(X, [0, 1, 2, 3, 4, 5].map((x) => 3 + 2 * x + (x % 2 ? 0.01 : -0.01)))!;
    expect(fit.coef[0]).toBeCloseTo(3, 1);
    expect(fit.coef[1]).toBeCloseTo(2, 1);
    expect(fit.r2).toBeGreaterThan(0.99);
  });
});

describe('insights on demo data (effects are built in, so the analysis should find them)', () => {
  const demo = generateDemoData('2026-12-13', 365, 7);
  const rows = buildNightRows(demo.sleep, demo.activities, demo.logs, 14);
  const score = outcomeById('score');
  const points = toPoints(rows, score);

  it('builds one point per night with sleep data and known factors', () => {
    expect(points).toHaveLength(365);
    expect(points.every((p) => p.drinks != null && p.intensity != null)).toBe(true);
  });

  it('buckets drinks sensibly', () => {
    expect([0, 0.4, 1.4, 2.6, 3.6, 7].map(drinkBucket)).toEqual(['0', '1', '1', '3', '4+', '4+']);
  });

  it('average score falls as drinks rise', () => {
    const g = byDrinks(points);
    expect(g[0].est!.value).toBeGreaterThan(g[2].est!.value);
    expect(g[2].est!.value).toBeGreaterThan(g[4].est!.value);
    expect(byIntensity(points).every((x) => x.est)).toBe(true);
  });

  it('simple comparisons flag heavy drinking as clearly worse', () => {
    const { alcohol } = simpleComparisons(points, score);
    const heavy = alcohol.find((f) => f.id === 'heavy')!;
    expect(heavy.verdict).toBe('clear');
    expect(heavy.direction).toBe('worse');
    expect(heavy.effect.value).toBeLessThan(-8);
  });

  it('all-else-equal recovers the per-drink effect (~−3.6) and the other big factors', () => {
    const m = allElseEqual(points, score)!;
    const get = (id: string) => m.findings.find((f) => f.id === id)!;
    expect(get('drinks').effect.value).toBeGreaterThan(-5);
    expect(get('drinks').effect.value).toBeLessThan(-2.5);
    expect(get('drinks')).toMatchObject({ verdict: 'clear', direction: 'worse' });
    expect(get('caffeine')).toMatchObject({ verdict: 'clear', direction: 'worse' });
    expect(get('sick')).toMatchObject({ verdict: 'clear', direction: 'worse' });
    expect(m.findings[0].verdict).toBe('clear');
  });

  it('treats a lower resting heart rate as better', () => {
    const rhr = outcomeById('rhr');
    const m = allElseEqual(toPoints(rows, rhr), rhr)!;
    expect(m.findings.find((f) => f.id === 'drinks')).toMatchObject({ direction: 'worse' });
    expect(m.findings.find((f) => f.id === 'drinks')!.effect.value).toBeGreaterThan(0);
  });

  it('grid deltas are relative to the overall average', () => {
    const g = grid(points);
    const restNone = g.cells.find((c) => c.intensity === 'rest' && c.drinks === 'none')!;
    expect(restNone.n).toBeGreaterThan(10);
    expect(restNone.delta!).toBeGreaterThan(0);
  });
});

describe('small data', () => {
  it('holds back until there is enough to say anything', () => {
    const score = outcomeById('score');
    const pts = Array.from({ length: 8 }, (_, i) => ({
      night: `2026-12-0${i + 1}`, y: 70 + i, drinks: i % 2, intensity: 'rest' as const,
      eveningWorkout: false, lateDrink: false, lateCaffeine: false, stressed: false, sick: false, weekend: false,
    }));
    expect(allElseEqual(pts, score)).toBeUndefined();
    expect(simpleComparisons(pts, score).alcohol).toEqual([]);
    expect(byDrinks(pts)[1].est).toBeDefined();
    expect(verdictOf({ value: 1, lo: NaN, hi: NaN, n: 1 })).toBe('unclear');
  });
});
