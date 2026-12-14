import { addDays } from '../model/dates';
import { DRINK_PRESETS, entryFromPreset } from '../model/drinks';
import type { DrinkEntry, ISODate, Intensity, NightLog, SleepRecord, WorkoutTime } from '../model/types';
import { db as defaultDb, type SleepDB } from './db';

/** Evening time saved for each "last drink" button. */
export const LAST_DRINK_CHOICES = [
  { id: 'early', label: 'Before 8pm', time: '19:00' },
  { id: 'mid', label: '8–10pm', time: '21:00' },
  { id: 'late', label: 'After 10pm', time: '23:00' },
] as const;

export type DrinksAnswer =
  /** N drinks of one preset type (0 = no alcohol) */
  | { mode: 'count'; count: number; presetId: string }
  /** Leave the detailed drink list as it is (logged in the drinks editor). */
  | { mode: 'keep' };

export interface CheckinAnswers {
  sleepScore?: number;
  totalSleepMin?: number;
  hrvMs?: number;
  restingHr?: number;
  workout?: Intensity;
  workoutTime?: WorkoutTime;
  drinks?: DrinksAnswer;
  lastDrinkTime?: string;
  lateCaffeine: boolean;
  stressed: boolean;
  sick: boolean;
}

/** Everything the check-in needs to know about a night before showing questions. */
export interface CheckinContext {
  sleep?: SleepRecord;
  log?: NightLog;
  garminWorkouts: number;
}

export async function loadCheckinContext(night: ISODate, db: SleepDB = defaultDb): Promise<CheckinContext> {
  const [sleep, log, acts] = await Promise.all([
    db.sleep.get(night),
    db.logs.get(night),
    db.activities.where('date').equals(night).toArray(),
  ]);
  return { sleep, log, garminWorkouts: acts.length };
}

/** Is the drink list exactly "N of one preset", so the count buttons can show it? */
export function simpleDrinkCount(drinks: DrinkEntry[]): { count: number; presetId?: string } | undefined {
  if (drinks.length === 0) return { count: 0 };
  if (drinks.length === 1 && drinks[0].presetId !== 'custom') {
    const p = DRINK_PRESETS.find((x) => x.id === drinks[0].presetId);
    if (p && p.volumeMl === drinks[0].volumeMl && p.abvPct === drinks[0].abvPct) return { count: drinks[0].count, presetId: p.id };
  }
  return undefined;
}

const STRESSED = 4;

/** Saves a check-in, merging with whatever is already stored for that night. */
export async function saveCheckin(night: ISODate, a: CheckinAnswers, db: SleepDB = defaultDb): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', [db.sleep, db.logs], async () => {
    const [sleep, log] = await Promise.all([db.sleep.get(night), db.logs.get(night)]);

    // Sleep: only when the user typed something, and never over imported Garmin data.
    const typed = a.sleepScore != null || a.totalSleepMin != null || a.hrvMs != null || a.restingHr != null;
    const imported = sleep && sleep.source !== 'manual' && sleep.source !== 'demo';
    if (typed && !imported) {
      const base: SleepRecord = sleep && sleep.source === 'manual' ? sleep : { night, source: 'manual', updatedAt: now };
      await db.sleep.put({
        ...base,
        sleepScore: a.sleepScore ?? base.sleepScore,
        totalSleepMin: a.totalSleepMin ?? base.totalSleepMin,
        hrvMs: a.hrvMs ?? base.hrvMs,
        restingHr: a.restingHr ?? base.restingHr,
        source: 'manual',
        updatedAt: now,
      });
    }

    let drinks: DrinkEntry[] = log?.drinks ?? [];
    const answer = a.drinks;
    if (answer?.mode === 'count') {
      const preset = DRINK_PRESETS.find((p) => p.id === answer.presetId) ?? DRINK_PRESETS[0];
      drinks = answer.count > 0 ? [entryFromPreset(preset, answer.count)] : [];
    }

    const oldStress = log?.stress;
    const stress = a.stressed
      ? (oldStress && oldStress >= STRESSED ? oldStress : STRESSED)
      : (oldStress && oldStress < STRESSED ? oldStress : undefined);

    const next: NightLog = {
      night,
      drinks,
      lastDrinkTime: drinks.length ? (a.lastDrinkTime ?? log?.lastDrinkTime) : undefined,
      lateCaffeine: a.lateCaffeine,
      sick: a.sick,
      stress,
      notes: log?.notes,
      workout: a.workout ?? log?.workout,
      workoutTime: a.workout && a.workout !== 'rest' ? a.workoutTime : undefined,
      checkedInAt: now,
      source: 'manual',
      updatedAt: now,
    };
    await db.logs.put(next);
  });
}

/** A night counts as done once it has a completed check-in, or both sleep data and a drinks log. */
export function isNightDone(log: NightLog | undefined, sleep: SleepRecord | undefined): boolean {
  return log?.checkedInAt != null || (log != null && sleep != null);
}

/**
 * Consecutive finished nights ending at `latest`. If `latest` isn't done yet the streak
 * counts from the night before, so it isn't "broken" until a morning is actually missed.
 */
export function streak(done: Set<ISODate>, latest: ISODate): number {
  let night = done.has(latest) ? latest : addDays(latest, -1);
  let n = 0;
  while (done.has(night)) { n++; night = addDays(night, -1); }
  return n;
}

/** Up to `days` recent nights not yet done, skipping anything before the user's first entry. */
export function missedNights(done: Set<ISODate>, latest: ISODate, firstEntry: ISODate | undefined, days = 7): ISODate[] {
  if (!firstEntry) return [];
  const out: ISODate[] = [];
  for (let i = 1; i <= days; i++) {
    const night = addDays(latest, -i);
    if (night < firstEntry) break;
    if (!done.has(night)) out.push(night);
  }
  return out;
}

export async function checkinStatus(latest: ISODate, db: SleepDB = defaultDb) {
  const [logs, sleep] = await Promise.all([
    db.logs.where('source').notEqual('demo').toArray(),
    db.sleep.where('source').notEqual('demo').toArray(),
  ]);
  const sleepBy = new Map(sleep.map((s) => [s.night, s]));
  const done = new Set(logs.filter((l) => isNightDone(l, sleepBy.get(l.night))).map((l) => l.night));
  const first = [...logs.map((l) => l.night)].sort()[0];
  return { done, streak: streak(done, latest), missed: missedNights(done, latest, first) };
}
