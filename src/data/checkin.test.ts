import { beforeEach, describe, expect, it } from 'vitest';
import { checkinNight } from '../model/dates';
import { DRINK_PRESETS, entryFromPreset } from '../model/drinks';
import { buildNightRows } from '../model/join';
import { checkinStatus, missedNights, saveCheckin, simpleDrinkCount, streak, type CheckinAnswers } from './checkin';
import { SleepDB } from './db';
import { saveActivity, saveLog, saveSleep } from './repo';

let db: SleepDB;
let n = 0;
beforeEach(() => { db = new SleepDB(`checkin-${++n}`); });

const base: CheckinAnswers = { lateCaffeine: false, stressed: false, sick: false };
const N = '2026-12-13';

describe('checkinNight', () => {
  it('is last night, except before 4am when you have not slept yet', () => {
    expect(checkinNight(new Date(2026, 11, 14, 7))).toBe('2026-12-13');
    expect(checkinNight(new Date(2026, 11, 14, 22))).toBe('2026-12-13');
    expect(checkinNight(new Date(2026, 11, 14, 1))).toBe('2026-12-12');
  });
});

describe('saveCheckin', () => {
  it('stores sleep, workout and a drink count in one go', async () => {
    await saveCheckin(N, { ...base, sleepScore: 74, totalSleepMin: 435, workout: 'hard', workoutTime: 'evening', drinks: { mode: 'count', count: 3, presetId: 'ipa' }, lastDrinkTime: '23:00' }, db);
    expect(await db.sleep.get(N)).toMatchObject({ sleepScore: 74, totalSleepMin: 435, source: 'manual' });
    const log = (await db.logs.get(N))!;
    expect(log).toMatchObject({ workout: 'hard', workoutTime: 'evening', lastDrinkTime: '23:00' });
    expect(log.drinks).toHaveLength(1);
    expect(log.drinks[0]).toMatchObject({ presetId: 'ipa', count: 3 });
    expect(log.checkedInAt).toBeTypeOf('number');
  });

  it('records "no alcohol" as an empty list and drops the last-drink time', async () => {
    await saveCheckin(N, { ...base, drinks: { mode: 'count', count: 0, presetId: 'beer' }, lastDrinkTime: '23:00', workout: 'rest' }, db);
    const log = (await db.logs.get(N))!;
    expect(log.drinks).toEqual([]);
    expect(log.lastDrinkTime).toBeUndefined();
    expect(log.workoutTime).toBeUndefined();
  });

  it('keeps a detailed drink list and notes from the drinks editor', async () => {
    const drinks = [entryFromPreset(DRINK_PRESETS[2], 2), entryFromPreset(DRINK_PRESETS[5], 1)];
    await saveLog({ night: N, drinks, lateCaffeine: false, sick: false, notes: 'wedding', source: 'manual' }, db);
    await saveCheckin(N, { ...base, drinks: { mode: 'keep' }, workout: 'easy' }, db);
    const log = (await db.logs.get(N))!;
    expect(log.drinks).toEqual(drinks);
    expect(log.notes).toBe('wedding');
  });

  it('never overwrites imported Garmin sleep', async () => {
    await saveSleep({ night: N, source: 'garmin-export', sleepScore: 81, deepMin: 90 }, db);
    await saveCheckin(N, { ...base, sleepScore: 50, drinks: { mode: 'count', count: 0, presetId: 'beer' } }, db);
    expect(await db.sleep.get(N)).toMatchObject({ sleepScore: 81, source: 'garmin-export' });
  });

  it('updates a manual sleep record without losing fields the check-in does not ask for', async () => {
    await saveSleep({ night: N, source: 'manual', sleepScore: 60, deepMin: 70 }, db);
    await saveCheckin(N, { ...base, sleepScore: 65, drinks: { mode: 'count', count: 0, presetId: 'beer' } }, db);
    expect(await db.sleep.get(N)).toMatchObject({ sleepScore: 65, deepMin: 70 });
  });

  it('maps the stressed tag onto the 1–5 scale without clobbering a precise rating', async () => {
    await saveLog({ night: N, drinks: [], lateCaffeine: false, sick: false, stress: 5, source: 'manual' }, db);
    await saveCheckin(N, { ...base, stressed: true, drinks: { mode: 'keep' } }, db);
    expect((await db.logs.get(N))!.stress).toBe(5);
    await saveCheckin(N, { ...base, stressed: false, drinks: { mode: 'keep' } }, db);
    expect((await db.logs.get(N))!.stress).toBeUndefined();
    await saveCheckin(N, { ...base, stressed: true, drinks: { mode: 'keep' } }, db);
    expect((await db.logs.get(N))!.stress).toBe(4);
  });
});

describe('simpleDrinkCount', () => {
  it('recognises "N of one kind" so the count buttons can show it', () => {
    expect(simpleDrinkCount([])).toEqual({ count: 0 });
    expect(simpleDrinkCount([entryFromPreset(DRINK_PRESETS[0], 3)])).toEqual({ count: 3, presetId: 'beer' });
    expect(simpleDrinkCount([entryFromPreset(DRINK_PRESETS[0]), entryFromPreset(DRINK_PRESETS[5])])).toBeUndefined();
  });
});

describe('streak and missed nights', () => {
  const done = new Set(['2026-12-10', '2026-12-11', '2026-12-12']);
  it('does not break the streak until a morning is actually missed', () => {
    expect(streak(done, '2026-12-13')).toBe(3);
    expect(streak(new Set([...done, '2026-12-13']), '2026-12-13')).toBe(4);
    expect(streak(done, '2026-12-14')).toBe(0);
  });
  it('lists recent gaps but nothing before the first entry', () => {
    expect(missedNights(new Set(['2026-12-10', '2026-12-12']), '2026-12-13', '2026-12-09')).toEqual(['2026-12-11', '2026-12-09']);
    expect(missedNights(new Set(), '2026-12-13', undefined)).toEqual([]);
  });
  it('ignores demo data when working out status', async () => {
    await saveLog({ night: '2026-12-12', drinks: [], lateCaffeine: false, sick: false, source: 'demo' }, db);
    await saveCheckin('2026-12-11', { ...base, drinks: { mode: 'count', count: 0, presetId: 'beer' }, workout: 'rest' }, db);
    const s = await checkinStatus('2026-12-13', db);
    expect([...s.done]).toEqual(['2026-12-11']);
    expect(s.missed).toEqual(['2026-12-12']);
  });
});

describe('workout answers in the night view', () => {
  it('uses the check-in answer when there are no workout records, and flags unknown days', async () => {
    await saveCheckin('2026-12-12', { ...base, workout: 'moderate', drinks: { mode: 'keep' } }, db);
    await saveLog({ night: '2026-12-11', drinks: [], lateCaffeine: false, sick: false, source: 'manual' }, db);
    const rows = buildNightRows(await db.sleep.toArray(), await db.activities.toArray(), await db.logs.toArray(), 14);
    expect(rows.find((r) => r.night === '2026-12-12')).toMatchObject({ intensity: 'moderate', workoutKnown: true });
    expect(rows.find((r) => r.night === '2026-12-11')).toMatchObject({ intensity: 'rest', workoutKnown: false });
  });
  it('treats empty days inside an imported range as rest days', async () => {
    await saveActivity({ id: 'g1', date: '2026-12-01', source: 'garmin-export', type: 'Running', durationMin: 40 }, db);
    await saveActivity({ id: 'g2', date: '2026-12-05', source: 'garmin-export', type: 'Running', durationMin: 40 }, db);
    await saveSleep({ night: '2026-12-03', source: 'garmin-export', sleepScore: 80 }, db);
    await saveSleep({ night: '2026-12-08', source: 'garmin-export', sleepScore: 80 }, db);
    const rows = buildNightRows(await db.sleep.toArray(), await db.activities.toArray(), await db.logs.toArray(), 14);
    expect(rows.find((r) => r.night === '2026-12-03')!.workoutKnown).toBe(true);
    expect(rows.find((r) => r.night === '2026-12-08')!.workoutKnown).toBe(false);
  });
});
