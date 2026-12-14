import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_ACTIVITIES_CSV, sampleEntries } from '../../fixtures/garmin-sample.mjs';
import { SleepDB } from '../data/db';
import { loadDemoData } from '../data/demo';
import { saveActivity, saveSleep } from '../data/repo';
import { applyImport, findConflicts } from './apply';
import { parseGarminFiles } from './garmin';
import { readZip } from './read';
import { clockToHHMM, durationToMin, parseCsv, prettyType, wallClock } from './util';

describe('util', () => {
  it('parses durations in every format Garmin uses', () => {
    expect(durationToMin('7h 32min')).toBe(452);
    expect(durationToMin('7h 32m')).toBe(452);
    expect(durationToMin('45m')).toBe(45);
    expect(durationToMin('01:02:30')).toBe(62.5);
    expect(durationToMin('45:30')).toBe(45.5);
    expect(durationToMin('--')).toBeUndefined();
  });
  it('parses clock times', () => {
    expect(clockToHHMM('10:45 PM')).toBe('22:45');
    expect(clockToHHMM('12:10 am')).toBe('00:10');
    expect(clockToHHMM('06:31:59')).toBe('06:31');
    expect(clockToHHMM('nope')).toBeUndefined();
  });
  it('reads wall-clock local times without shifting time zones', () => {
    expect(wallClock(Date.UTC(2026, 10, 30, 6, 30))).toEqual({ date: '2026-11-30', time: '06:30' });
    expect(wallClock('2026-11-30 23:05:00')).toEqual({ date: '2026-11-30', time: '23:05' });
  });
  it('parses quoted CSV and names activity types', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
    expect(prettyType('strength_training')).toBe('Strength Training');
    expect(prettyType({ typeKey: 'trail_running' })).toBe('Trail Running');
  });
});

describe('parseGarminFiles', () => {
  const batch = parseGarminFiles(sampleEntries());

  it('keys sleep by the evening before Garmin’s calendar date and skips empty nights', () => {
    expect(batch.sleep.map((s) => s.night)).toEqual(['2026-11-30', '2026-12-01']);
    const first = batch.sleep[0];
    expect(first).toMatchObject({ sleepScore: 82, deepMin: 90, remMin: 105, lightMin: 240, awakeMin: 30, totalSleepMin: 435 });
    expect(first.bedtime).toBe('04:45'); // GMT shown in local time; tests run in UTC
  });
  it('fills HRV and resting HR from the other wellness files', () => {
    expect(batch.sleep[0]).toMatchObject({ hrvMs: 52, restingHr: 48 });
    expect(batch.sleep[1]).toMatchObject({ restingHr: 53 });
    expect(batch.sleep[1].hrvMs).toBeUndefined();
  });
  it('reads activities: ms durations, local start time, Training Effect; drops accidental starts', () => {
    expect(batch.activities).toHaveLength(1);
    expect(batch.activities[0]).toMatchObject({
      id: 'garmin-2026-11-30T06:30', date: '2026-11-30', startTime: '06:30', type: 'Running',
      durationMin: 45, aerobicTE: 3.2, anaerobicTE: 1.1, trainingLoad: 120, avgHr: 150,
    });
  });
  it('reports which files it used', () => {
    expect(batch.files.map((f) => f.kinds).flat().sort()).toEqual(['activities', 'daily-summary', 'hrv', 'sleep']);
    expect(batch.ignored).toEqual(['DI_CONNECT/DI-Connect-User/user-profile.json']);
    expect(batch.stats).toMatchObject({ nights: 2, nightsWithHrv: 1, nightsWithRhr: 2, workouts: 1, firstNight: '2026-11-30', lastNight: '2026-12-01' });
  });
  it('does not duplicate a workout that is in both the zip and the CSV', () => {
    const both = parseGarminFiles([...sampleEntries(), { name: 'Activities.csv', text: SAMPLE_ACTIVITIES_CSV }]);
    expect(both.activities.map((a) => a.id)).toEqual(['garmin-2026-11-30T06:30', 'garmin-2026-12-01T18:05']);
    expect(both.activities[1]).toMatchObject({ type: 'Strength Training', durationMin: 50, aerobicTE: 2.1, avgHr: 120 });
  });
  it('reads a sleep CSV with wake-up dates', () => {
    const csv = 'Date,Score,Duration,Bedtime,Wake Time,Resting Heart Rate\n2026-12-05,77,7h 10min,10:50 PM,6:15 AM,50\n';
    const b = parseGarminFiles([{ name: 'Sleep.csv', text: csv }]);
    expect(b.sleep[0]).toMatchObject({ night: '2026-12-04', sleepScore: 77, totalSleepMin: 430, bedtime: '22:50', wakeTime: '06:15', restingHr: 50 });
  });
  it('explains what is missing', () => {
    const onlyCsv = parseGarminFiles([{ name: 'Activities.csv', text: SAMPLE_ACTIVITIES_CSV }]);
    expect(onlyCsv.warnings.join(' ')).toMatch(/No sleep data/);
    const bad = parseGarminFiles([{ name: 'x.json', text: '{oops' }]);
    expect(bad.warnings[0]).toMatch(/not valid JSON/);
  });
});

describe('readZip', () => {
  it('extracts JSON/CSV entries and skips FIT files and nested zips', async () => {
    const files: Record<string, Uint8Array> = Object.fromEntries(sampleEntries().map((e) => [e.name, strToU8(e.text)]));
    files['DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip'] = new Uint8Array(30);
    files['DI_CONNECT/DI-Connect-Uploaded-Files/1_HRV_STATUS.fit'] = new Uint8Array(64);
    const blob = new Blob([zipSync(files)]);
    let progress = 0;
    const entries = await readZip(blob, (p) => { progress = p; });
    expect(entries.map((e) => e.name).sort()).toEqual(sampleEntries().map((e) => e.name).sort());
    expect(progress).toBe(1);
    expect(parseGarminFiles(entries).stats.nights).toBe(2);
  });
});

describe('applyImport', () => {
  let db: SleepDB;
  let n = 0;
  beforeEach(() => { db = new SleepDB(`import-${++n}`); });
  const batch = () => parseGarminFiles([...sampleEntries(), { name: 'Activities.csv', text: SAMPLE_ACTIVITIES_CSV }]);
  const opts = { removeDemo: false, overwriteManual: false };

  it('is safe to run twice', async () => {
    const first = await applyImport(batch(), opts, db);
    expect(first).toMatchObject({ sleepAdded: 2, activitiesAdded: 2 });
    const second = await applyImport(batch(), opts, db);
    expect(second).toMatchObject({ sleepAdded: 0, sleepUpdated: 2, activitiesAdded: 0, activitiesUpdated: 2 });
    expect(await db.sleep.count()).toBe(2);
    expect(await db.activities.count()).toBe(2);
  });

  it('keeps hand-entered data unless told otherwise', async () => {
    await saveSleep({ night: '2026-11-30', source: 'manual', sleepScore: 99 }, db);
    await saveActivity({ id: 'm1', date: '2026-11-30', source: 'manual', type: 'Running', durationMin: 40, perceivedIntensity: 'easy' }, db);
    expect(await findConflicts(batch(), db)).toMatchObject({ manualSleepNights: 1, manualWorkoutDays: 1 });

    const kept = await applyImport(batch(), opts, db);
    expect(kept.sleepKeptManual).toBe(1);
    expect((await db.sleep.get('2026-11-30'))!.sleepScore).toBe(99);
    expect(await db.activities.get('m1')).toBeDefined();

    const replaced = await applyImport(batch(), { ...opts, overwriteManual: true }, db);
    expect(replaced.manualWorkoutsReplaced).toBe(1);
    expect((await db.sleep.get('2026-11-30'))!.sleepScore).toBe(82);
    expect(await db.activities.get('m1')).toBeUndefined();
  });

  it('never lets a later import erase fields an earlier one had, and keeps the user’s intensity rating', async () => {
    await applyImport(batch(), opts, db);
    await db.activities.update('garmin-2026-11-30T06:30', { perceivedIntensity: 'hard' });
    const withoutHrv = parseGarminFiles(sampleEntries().filter((e) => !e.name.includes('healthStatus')));
    await applyImport(withoutHrv, opts, db);
    expect((await db.sleep.get('2026-11-30'))!.hrvMs).toBe(52);
    expect((await db.activities.get('garmin-2026-11-30T06:30'))!.perceivedIntensity).toBe('hard');
  });

  it('replaces demo data on covered dates, or removes it all when asked', async () => {
    await loadDemoData('2026-12-05', db);
    await applyImport(batch(), opts, db);
    expect((await db.sleep.get('2026-11-30'))!.source).toBe('garmin-export');
    expect(await db.activities.where('date').equals('2026-11-30').and((a) => a.source === 'demo').count()).toBe(0);
    expect(await db.sleep.where('source').equals('demo').count()).toBeGreaterThan(0);

    await applyImport(batch(), { ...opts, removeDemo: true }, db);
    expect(await db.sleep.where('source').equals('demo').count()).toBe(0);
    expect(await db.logs.where('source').equals('demo').count()).toBe(0);
  });
});
