import { describe, expect, it } from 'vitest';
import { addDays, defaultLogNight, isISODate, minutesToHm, minutesToTime, nightFromWakeDate, timeToMinutes } from './dates';
import { DRINK_PRESETS, entryFromPreset, ethanolGrams, fromMl, toMl, totalStandardDrinks } from './drinks';
import { activityIntensity, dayIntensity } from './intensity';
import { buildNightRows } from './join';
import type { Activity } from './types';

const preset = (id: string) => DRINK_PRESETS.find((p) => p.id === id)!;
const act = (p: Partial<Activity>): Activity => ({ id: 'a', date: '2026-12-01', source: 'manual', type: 'Running', durationMin: 45, updatedAt: 0, ...p });

describe('dates', () => {
  it('maps Garmin wake date to the evening before, across month/year boundaries', () => {
    expect(nightFromWakeDate('2026-12-14')).toBe('2026-12-13');
    expect(nightFromWakeDate('2026-03-01')).toBe('2026-02-28');
    expect(nightFromWakeDate('2027-01-01')).toBe('2026-12-31');
  });
  it('handles DST changes without skipping days', () => {
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });
  it('opens the logger on last night in the morning and tonight in the evening', () => {
    expect(defaultLogNight(new Date(2026, 11, 14, 7, 30))).toBe('2026-12-13');
    expect(defaultLogNight(new Date(2026, 11, 14, 21, 0))).toBe('2026-12-14');
    expect(defaultLogNight(new Date(2026, 11, 14, 0, 30))).toBe('2026-12-13');
  });
  it('validates and formats', () => {
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-02-28')).toBe(true);
    expect(minutesToHm(452)).toBe('7h 32m');
    expect(timeToMinutes('23:15')).toBe(1395);
    expect(minutesToTime(1500)).toBe('01:00');
  });
});

describe('drinks', () => {
  it('a 12 oz 5% beer is ~1 US standard drink', () => {
    expect(ethanolGrams(355, 5)).toBeCloseTo(14, 0);
    expect(totalStandardDrinks([entryFromPreset(preset('beer'))], 14)).toBe(1);
  });
  it('sums counts and mixed drinks', () => {
    const drinks = [entryFromPreset(preset('ipa'), 3), entryFromPreset(preset('wine'), 1)];
    // 3 × 19.6 g + 14.0 g = 72.8 g → 5.2 std
    expect(totalStandardDrinks(drinks, 14)).toBe(5.2);
  });
  it('respects other countries’ definitions', () => {
    expect(totalStandardDrinks([entryFromPreset(preset('beer'))], 8)).toBe(1.8);
  });
  it('round-trips units', () => {
    expect(fromMl(toMl(12, 'oz'), 'oz')).toBeCloseTo(12);
    expect(toMl(330, 'ml')).toBe(330);
  });
});

describe('intensity', () => {
  it('uses Training Effect first', () => {
    expect(activityIntensity(act({ aerobicTE: 1.5 }))).toBe('easy');
    expect(activityIntensity(act({ aerobicTE: 2.8 }))).toBe('moderate');
    expect(activityIntensity(act({ aerobicTE: 2.1, anaerobicTE: 3.6 }))).toBe('hard');
  });
  it('falls back to load, then duration', () => {
    expect(activityIntensity(act({ trainingLoad: 200 }))).toBe('hard');
    expect(activityIntensity(act({ durationMin: 30 }))).toBe('easy');
  });
  it('user rating overrides Garmin', () => {
    expect(activityIntensity(act({ aerobicTE: 4.5, perceivedIntensity: 'easy' }))).toBe('easy');
  });
  it('rates the day by its hardest session or high combined load', () => {
    expect(dayIntensity([])).toBe('rest');
    expect(dayIntensity([act({ aerobicTE: 1.2 }), act({ aerobicTE: 3.0 })])).toBe('moderate');
    expect(dayIntensity([act({ aerobicTE: 2.5, trainingLoad: 100 }), act({ aerobicTE: 2.5, trainingLoad: 90 })])).toBe('hard');
  });
});

describe('buildNightRows', () => {
  it('joins by night, newest first, and separates unlogged from zero drinks', () => {
    const rows = buildNightRows(
      [{ night: '2026-12-02', source: 'manual', sleepScore: 80, updatedAt: 0 }],
      [act({ date: '2026-12-01', aerobicTE: 3.8 })],
      [{ night: '2026-12-02', drinks: [], lateCaffeine: false, sick: false, source: 'manual', updatedAt: 0 }],
      14,
    );
    expect(rows.map((r) => r.night)).toEqual(['2026-12-02', '2026-12-01']);
    expect(rows[0].standardDrinks).toBe(0);
    expect(rows[0].intensity).toBe('rest');
    expect(rows[1].standardDrinks).toBeUndefined();
    expect(rows[1].intensity).toBe('hard');
  });
});
