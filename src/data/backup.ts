import { isISODate } from '../model/dates';
import type { Activity, NightLog, Settings, SleepRecord } from '../model/types';
import { db as defaultDb, type SleepDB } from './db';

export const BACKUP_APP = 'sleep-factors';
export const BACKUP_VERSION = 1;

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  sleep: SleepRecord[];
  activities: Activity[];
  logs: NightLog[];
  settings?: Settings;
}

export async function exportBackup(db: SleepDB = defaultDb): Promise<Backup> {
  const [sleep, activities, logs, settings] = await Promise.all([
    db.sleep.toArray(),
    db.activities.toArray(),
    db.logs.toArray(),
    db.settings.get('settings'),
  ]);
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), sleep, activities, logs, settings };
}

export class BackupError extends Error {}

/** Checks the shape of an untrusted backup file and returns it typed. */
export function validateBackup(raw: unknown): Backup {
  if (!raw || typeof raw !== 'object') throw new BackupError('Not a backup file.');
  const b = raw as Record<string, unknown>;
  if (b.app !== BACKUP_APP) throw new BackupError('This file is not a Sleep Factors backup.');
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) {
    throw new BackupError('This backup was made by a newer version of the app.');
  }
  for (const key of ['sleep', 'activities', 'logs'] as const) {
    if (!Array.isArray(b[key])) throw new BackupError(`Backup is missing "${key}".`);
  }
  const sleep = b.sleep as SleepRecord[];
  const activities = b.activities as Activity[];
  const logs = b.logs as NightLog[];
  if (!sleep.every((s) => s && isISODate(s.night))) throw new BackupError('Backup has a sleep record with a bad date.');
  if (!activities.every((a) => a && typeof a.id === 'string' && isISODate(a.date) && typeof a.durationMin === 'number')) {
    throw new BackupError('Backup has a malformed workout.');
  }
  if (!logs.every((l) => l && isISODate(l.night) && Array.isArray(l.drinks))) {
    throw new BackupError('Backup has a malformed nightly log.');
  }
  return raw as Backup;
}

/** `replace` wipes existing data first; `merge` keeps existing records unless the backup has the same night/id. */
export async function importBackup(raw: unknown, mode: 'merge' | 'replace', db: SleepDB = defaultDb) {
  const backup = validateBackup(raw);
  await db.transaction('rw', [db.sleep, db.activities, db.logs, db.settings], async () => {
    if (mode === 'replace') {
      await Promise.all([db.sleep.clear(), db.activities.clear(), db.logs.clear()]);
    }
    await db.sleep.bulkPut(backup.sleep);
    await db.activities.bulkPut(backup.activities);
    await db.logs.bulkPut(backup.logs);
    if (backup.settings) await db.settings.put({ ...backup.settings, id: 'settings' });
  });
  return { sleep: backup.sleep.length, activities: backup.activities.length, logs: backup.logs.length };
}
