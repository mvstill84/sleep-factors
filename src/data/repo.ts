import { DEFAULT_SETTINGS, type Activity, type ISODate, type NightLog, type Settings, type SleepRecord } from '../model/types';
import { db as defaultDb, type SleepDB } from './db';

export async function getSettings(db: SleepDB = defaultDb): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...((await db.settings.get('settings')) ?? {}) };
}

export async function saveSettings(patch: Partial<Omit<Settings, 'id'>>, db: SleepDB = defaultDb) {
  const current = await getSettings(db);
  await db.settings.put({ ...current, ...patch, id: 'settings' });
}

export async function saveLog(log: Omit<NightLog, 'updatedAt'>, db: SleepDB = defaultDb) {
  await db.logs.put({ ...log, updatedAt: Date.now() });
}

export async function deleteLog(night: ISODate, db: SleepDB = defaultDb) {
  await db.logs.delete(night);
}

export async function saveSleep(rec: Omit<SleepRecord, 'updatedAt'>, db: SleepDB = defaultDb) {
  await db.sleep.put({ ...rec, updatedAt: Date.now() });
}

export async function deleteSleep(night: ISODate, db: SleepDB = defaultDb) {
  await db.sleep.delete(night);
}

export async function saveActivity(a: Omit<Activity, 'updatedAt'>, db: SleepDB = defaultDb) {
  await db.activities.put({ ...a, updatedAt: Date.now() });
}

export async function deleteActivity(id: string, db: SleepDB = defaultDb) {
  await db.activities.delete(id);
}

export async function clearAll(db: SleepDB = defaultDb) {
  await db.transaction('rw', [db.sleep, db.activities, db.logs], async () => {
    await Promise.all([db.sleep.clear(), db.activities.clear(), db.logs.clear()]);
  });
}

export async function clearDemo(db: SleepDB = defaultDb) {
  await db.transaction('rw', [db.sleep, db.activities, db.logs], async () => {
    await db.sleep.where('source').equals('demo').delete();
    await db.activities.where('source').equals('demo').delete();
    await db.logs.where('source').equals('demo').delete();
  });
}

export async function countDemo(db: SleepDB = defaultDb): Promise<number> {
  return db.sleep.where('source').equals('demo').count();
}
