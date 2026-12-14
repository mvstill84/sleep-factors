import Dexie, { type EntityTable } from 'dexie';
import type { Activity, NightLog, Settings, SleepRecord } from '../model/types';

export class SleepDB extends Dexie {
  sleep!: EntityTable<SleepRecord, 'night'>;
  activities!: EntityTable<Activity, 'id'>;
  logs!: EntityTable<NightLog, 'night'>;
  settings!: EntityTable<Settings, 'id'>;

  constructor(name = 'sleep-factors') {
    super(name);
    this.version(1).stores({
      sleep: 'night, source',
      activities: 'id, date, source',
      logs: 'night, source',
      settings: 'id',
    });
  }
}

export const db = new SleepDB();
