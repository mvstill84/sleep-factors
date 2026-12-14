import { db as defaultDb, type SleepDB } from '../data/db';
import type { Activity, SleepRecord } from '../model/types';
import type { ImportBatch } from './garmin';

export interface ImportOptions {
  /** Delete all demo records first (recommended when importing real data). */
  removeDemo: boolean;
  /** Replace hand-entered sleep and workouts on dates Garmin covers. */
  overwriteManual: boolean;
}

export interface ImportConflicts { manualSleepNights: number; manualWorkoutDays: number; demoNights: number }

export interface ImportOutcome {
  sleepAdded: number;
  sleepUpdated: number;
  sleepKeptManual: number;
  activitiesAdded: number;
  activitiesUpdated: number;
  manualWorkoutsReplaced: number;
}

function mergeDefined<T extends object>(base: T, extra: T): T {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

/** What the import would collide with, for the preview screen. */
export async function findConflicts(batch: ImportBatch, db: SleepDB = defaultDb): Promise<ImportConflicts> {
  const existing = (await db.sleep.bulkGet(batch.sleep.map((s) => s.night))).filter(Boolean) as SleepRecord[];
  const dates = [...new Set(batch.activities.map((a) => a.date))];
  const manualActs = dates.length ? await db.activities.where('date').anyOf(dates).and((a) => a.source === 'manual').toArray() : [];
  return {
    manualSleepNights: existing.filter((s) => s.source === 'manual').length,
    manualWorkoutDays: new Set(manualActs.map((a) => a.date)).size,
    demoNights: await db.sleep.where('source').equals('demo').count(),
  };
}

/**
 * Rules:
 * - Hand-entered sleep is kept unless overwriteManual.
 * - Demo records on covered dates are always replaced.
 * - Earlier Garmin records are merged field by field, so a new file can't erase HRV that an older one had.
 * - Re-importing the same file is harmless (workout ids are based on start time).
 */
export async function applyImport(batch: ImportBatch, opts: ImportOptions, db: SleepDB = defaultDb): Promise<ImportOutcome> {
  const outcome: ImportOutcome = { sleepAdded: 0, sleepUpdated: 0, sleepKeptManual: 0, activitiesAdded: 0, activitiesUpdated: 0, manualWorkoutsReplaced: 0 };

  await db.transaction('rw', [db.sleep, db.activities, db.logs], async () => {
    if (opts.removeDemo) {
      await db.sleep.where('source').equals('demo').delete();
      await db.activities.where('source').equals('demo').delete();
      await db.logs.where('source').equals('demo').delete();
    }

    // Sleep
    const existing = await db.sleep.bulkGet(batch.sleep.map((s) => s.night));
    const toPut: SleepRecord[] = [];
    batch.sleep.forEach((rec, i) => {
      const old = existing[i];
      if (!old) { toPut.push(rec); outcome.sleepAdded++; }
      else if (old.source === 'manual' && !opts.overwriteManual) outcome.sleepKeptManual++;
      else if (old.source === 'manual' || old.source === 'demo') { toPut.push(rec); outcome.sleepUpdated++; }
      else { toPut.push(mergeDefined(old, rec)); outcome.sleepUpdated++; }
    });
    await db.sleep.bulkPut(toPut);

    // Workouts: clear demo (and optionally manual) sessions on days Garmin now covers.
    const dates = [...new Set(batch.activities.map((a) => a.date))];
    if (dates.length) {
      await db.activities.where('date').anyOf(dates).and((a) => a.source === 'demo').delete();
      if (opts.overwriteManual) {
        outcome.manualWorkoutsReplaced = await db.activities.where('date').anyOf(dates).and((a) => a.source === 'manual').delete();
      }
    }
    const oldActs = await db.activities.bulkGet(batch.activities.map((a) => a.id));
    const acts: Activity[] = batch.activities.map((a, i) => {
      const old = oldActs[i];
      if (!old) { outcome.activitiesAdded++; return a; }
      outcome.activitiesUpdated++;
      // Keep the user's own intensity rating if they set one.
      return { ...mergeDefined(old, a), perceivedIntensity: old.perceivedIntensity };
    });
    await db.activities.bulkPut(acts);
  });

  return outcome;
}
