import { beforeEach, describe, expect, it } from 'vitest';
import { totalStandardDrinks } from '../model/drinks';
import { BackupError, exportBackup, importBackup } from './backup';
import { SleepDB } from './db';
import { generateDemoData, loadDemoData } from './demo';
import { clearDemo, getSettings, saveLog, saveSettings, saveSleep } from './repo';

let db: SleepDB;
let n = 0;
beforeEach(() => { db = new SleepDB(`test-${++n}`); });

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('demo data', () => {
  it('is deterministic and covers every night', () => {
    const a = generateDemoData('2026-12-13');
    const b = generateDemoData('2026-12-13');
    expect(a.sleep.length).toBe(90);
    expect(a.sleep[0].night).toBe('2026-09-15');
    expect(a.sleep.at(-1)!.night).toBe('2026-12-13');
    expect(a.sleep.map((s) => s.sleepScore)).toEqual(b.sleep.map((s) => s.sleepScore));
  });
  it('has a visible alcohol effect for the insights to find', () => {
    const d = generateDemoData('2026-12-13', 365);
    const std = new Map(d.logs.map((l) => [l.night, totalStandardDrinks(l.drinks, 14)]));
    const dry = d.sleep.filter((s) => std.get(s.night) === 0).map((s) => s.sleepScore!);
    const heavy = d.sleep.filter((s) => (std.get(s.night) ?? 0) >= 3).map((s) => s.sleepScore!);
    expect(heavy.length).toBeGreaterThan(10);
    expect(mean(dry) - mean(heavy)).toBeGreaterThan(8);
  });
  it('never overwrites real data and can be removed cleanly', async () => {
    await saveSleep({ night: '2026-12-13', source: 'manual', sleepScore: 99 }, db);
    await loadDemoData('2026-12-13', db);
    expect((await db.sleep.get('2026-12-13'))!.sleepScore).toBe(99);
    expect(await db.sleep.count()).toBe(90);
    await clearDemo(db);
    expect(await db.sleep.count()).toBe(1);
    expect(await db.logs.count()).toBe(0);
  });
});

describe('settings', () => {
  it('defaults then persists patches', async () => {
    expect((await getSettings(db)).standardDrinkGrams).toBe(14);
    await saveSettings({ volumeUnit: 'ml' }, db);
    const s = await getSettings(db);
    expect(s.volumeUnit).toBe('ml');
    expect(s.standardDrinkGrams).toBe(14);
  });
});

describe('backup', () => {
  it('round-trips through JSON in replace and merge modes', async () => {
    await saveLog({ night: '2026-12-10', drinks: [], lateCaffeine: true, sick: false, source: 'manual' }, db);
    await saveSleep({ night: '2026-12-10', source: 'manual', sleepScore: 70 }, db);
    const json = JSON.parse(JSON.stringify(await exportBackup(db)));

    const other = new SleepDB(`test-${++n}`);
    await saveSleep({ night: '2026-01-01', source: 'manual', sleepScore: 50 }, other);
    await importBackup(json, 'merge', other);
    expect(await other.sleep.count()).toBe(2);
    await importBackup(json, 'replace', other);
    expect(await other.sleep.count()).toBe(1);
    expect((await other.logs.get('2026-12-10'))!.lateCaffeine).toBe(true);
  });
  it('rejects files that are not backups', async () => {
    await expect(importBackup({ hello: 1 }, 'merge', db)).rejects.toBeInstanceOf(BackupError);
    await expect(importBackup({ app: 'sleep-factors', version: 1, sleep: [{ night: 'nope' }], activities: [], logs: [] }, 'merge', db))
      .rejects.toBeInstanceOf(BackupError);
  });
});
