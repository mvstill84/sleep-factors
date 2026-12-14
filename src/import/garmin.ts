import { isISODate, nightFromWakeDate } from '../model/dates';
import type { Activity, DataSource, ISODate, SleepRecord } from '../model/types';
import {
  clockToHHMM, csvObjects, durationToMin, gmtToDate, looseDate, num, pick, prettyType, round, toLocal, wallClock,
} from './util';

export interface ImportEntry { name: string; text: string }

export type FileKind = 'sleep' | 'activities' | 'daily-summary' | 'hrv' | 'activities-csv' | 'sleep-csv';

export interface FileReport { name: string; kinds: FileKind[]; records: number }

export interface ImportBatch {
  sleep: SleepRecord[];
  activities: Activity[];
  files: FileReport[];
  /** Files we looked at but found nothing usable in. */
  ignored: string[];
  warnings: string[];
  stats: {
    nights: number;
    nightsWithScore: number;
    nightsWithHrv: number;
    nightsWithRhr: number;
    workouts: number;
    workoutsWithTE: number;
    firstNight?: ISODate;
    lastNight?: ISODate;
  };
}

/** Workouts shorter than this are usually accidental starts. */
const MIN_WORKOUT_MIN = 5;

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Same id for the same workout whether it came from the zip, the CSV or the sync helper. */
export const garminActivityId = (date: ISODate, time: string | undefined, fallback: string) =>
  time ? `garmin-${date}T${time}` : `garmin-${date}-${fallback}`;

// ---------- record detection ----------

const SLEEP_KEYS = ['deepSleepSeconds', 'lightSleepSeconds', 'remSleepSeconds', 'sleepTimeSeconds', 'sleepScores', 'sleepStartTimestampGMT'];

function isSleep(r: Rec) {
  return typeof r.calendarDate === 'string' && SLEEP_KEYS.some((k) => k in r);
}
function isActivity(r: Rec) {
  return r.activityId != null && ('activityType' in r || 'sportType' in r) && ('duration' in r || 'elapsedDuration' in r || 'movingDuration' in r);
}
function hrvValue(r: Rec): number | undefined {
  const summary = isObj(r.hrvSummary) ? r.hrvSummary : r;
  const direct = num(summary.lastNightAvg) ?? num(r.avgOvernightHrv);
  if (direct != null) return direct;
  if (Array.isArray(r.metrics)) {
    const m = r.metrics.find((x) => isObj(x) && typeof x.type === 'string' && x.type.toUpperCase() === 'HRV') as Rec | undefined;
    return m ? num(m.value) : undefined;
  }
  return undefined;
}
function isDailySummary(r: Rec) {
  return typeof r.calendarDate === 'string' && !isSleep(r) && num(r.restingHeartRate) != null;
}

/** Walks any JSON shape and yields objects that look like Garmin records. */
function* records(v: unknown, depth = 0): Generator<Rec> {
  if (depth > 6) return;
  if (Array.isArray(v)) {
    for (const x of v) yield* records(x, depth + 1);
  } else if (isObj(v)) {
    if (typeof v.calendarDate === 'string' || v.activityId != null) {
      yield v;
      // Sleep records from the API nest a DTO; look one level in for it.
      if (isObj(v.dailySleepDTO)) yield { ...v.dailySleepDTO, avgOvernightHrv: v.avgOvernightHrv, restingHeartRate: v.restingHeartRate };
    } else {
      for (const x of Object.values(v)) if (typeof x === 'object' && x) yield* records(x, depth + 1);
    }
  }
}

// ---------- converters ----------

function sleepFromJson(r: Rec, source: DataSource): SleepRecord | undefined {
  const wake = r.calendarDate as string;
  if (!isISODate(wake)) return undefined;
  const secs = (k: string) => num(r[k]);
  const deep = secs('deepSleepSeconds');
  const light = secs('lightSleepSeconds');
  const rem = secs('remSleepSeconds');
  const awake = secs('awakeSleepSeconds');
  const staged = [deep, light, rem].some((x) => x != null) ? (deep ?? 0) + (light ?? 0) + (rem ?? 0) : undefined;
  const totalSec = staged || secs('sleepTimeSeconds');

  const scores = isObj(r.sleepScores) ? r.sleepScores : undefined;
  const overall = scores && (isObj(scores.overall) ? num(scores.overall.value) : num(scores.overallScore));
  const score = overall ?? (isObj(r.overallSleepScore) ? num(r.overallSleepScore.value) : num(r.overallSleepScore));

  if (!totalSec && score == null) return undefined; // unconfirmed / empty night

  const bedLocal = wallClock(r.sleepStartTimestampLocal);
  const wakeLocal = wallClock(r.sleepEndTimestampLocal);
  const bedGmt = gmtToDate(r.sleepStartTimestampGMT);
  const wakeGmt = gmtToDate(r.sleepEndTimestampGMT);

  return {
    night: nightFromWakeDate(wake),
    source,
    sleepScore: score,
    totalSleepMin: round(totalSec != null ? totalSec / 60 : undefined),
    deepMin: round(deep != null ? deep / 60 : undefined),
    lightMin: round(light != null ? light / 60 : undefined),
    remMin: round(rem != null ? rem / 60 : undefined),
    awakeMin: round(awake != null ? awake / 60 : undefined),
    bedtime: bedLocal?.time ?? (bedGmt && toLocal(bedGmt).time),
    wakeTime: wakeLocal?.time ?? (wakeGmt && toLocal(wakeGmt).time),
    hrvMs: round(hrvValue(r)),
    restingHr: round(num(r.restingHeartRate)),
    bodyBatteryGain: round(num(r.bodyBatteryChange)),
    updatedAt: Date.now(),
  };
}

function activityFromJson(r: Rec, source: DataSource): Activity | undefined {
  const start = wallClock(r.startTimeLocal) ?? (gmtToDate(r.startTimeGmt ?? r.beginTimestamp) && toLocal(gmtToDate(r.startTimeGmt ?? r.beginTimestamp)!));
  if (!start) return undefined;
  const rawDur = num(r.duration) ?? num(r.movingDuration) ?? num(r.elapsedDuration);
  if (rawDur == null) return undefined;
  // The export stores milliseconds; the live API stores seconds. Nothing real lasts 50,000 s (14 h).
  const durationMin = rawDur > 50_000 ? rawDur / 60_000 : rawDur / 60;
  if (durationMin < MIN_WORKOUT_MIN) return undefined;
  return {
    id: garminActivityId(start.date, start.time, String(r.activityId)),
    date: start.date,
    source,
    type: prettyType(r.activityType ?? r.sportType),
    startTime: start.time,
    durationMin: Math.round(durationMin),
    avgHr: round(num(r.avgHr) ?? num(r.averageHR)),
    maxHr: round(num(r.maxHr) ?? num(r.maxHR)),
    trainingLoad: round(num(r.activityTrainingLoad) ?? num(r.trainingLoad)),
    aerobicTE: round(num(r.aerobicTrainingEffect), 1),
    anaerobicTE: round(num(r.anaerobicTrainingEffect), 1),
    updatedAt: Date.now(),
  };
}

/** Garmin Connect → Activities → Export CSV */
function activitiesFromCsv(rows: Record<string, string>[], source: DataSource): Activity[] {
  const out: Activity[] = [];
  for (const row of rows) {
    const when = wallClock(pick(row, ['date', 'start time', 'start']));
    const dur = durationToMin(pick(row, ['time', 'moving time', 'elapsed time', 'duration']));
    if (!when || dur == null || dur < MIN_WORKOUT_MIN) continue;
    const type = pick(row, ['activity type', 'type', 'sport']) ?? 'Workout';
    out.push({
      id: garminActivityId(when.date, when.time, type),
      date: when.date,
      source,
      type: prettyType(type),
      startTime: when.time,
      durationMin: Math.round(dur),
      avgHr: round(num(pick(row, ['avg hr', 'average heart rate', 'avg heart rate']))),
      maxHr: round(num(pick(row, ['max hr', 'max heart rate']))),
      aerobicTE: round(num(pick(row, ['aerobic te', 'aerobic training effect'])), 1),
      anaerobicTE: round(num(pick(row, ['anaerobic te', 'anaerobic training effect'])), 1),
      trainingLoad: round(num(pick(row, ['training load', 'activity training load', 'exercise load']))),
      updatedAt: Date.now(),
    });
  }
  return out;
}

const SLEEP_CSV_DATE = ['date', 'sleep date', 'calendar date', 'day'];
const SLEEP_CSV_SCORE = ['score', 'sleep score', 'overall score'];
const SLEEP_CSV_DURATION = ['duration', 'total sleep', 'sleep duration', 'sleep time', 'total sleep time'];

/** Sleep CSVs (Garmin Connect sleep reports, spreadsheets). Dates are Garmin's wake-up dates. */
function sleepFromCsv(rows: Record<string, string>[], source: DataSource): SleepRecord[] {
  const out: SleepRecord[] = [];
  for (const row of rows) {
    const wake = looseDate(pick(row, SLEEP_CSV_DATE));
    if (!wake) continue;
    const score = num(pick(row, SLEEP_CSV_SCORE));
    const total = durationToMin(pick(row, SLEEP_CSV_DURATION));
    if (score == null && total == null) continue;
    out.push({
      night: nightFromWakeDate(wake),
      source,
      sleepScore: round(score),
      totalSleepMin: round(total),
      deepMin: round(durationToMin(pick(row, ['deep', 'deep sleep']))),
      lightMin: round(durationToMin(pick(row, ['light', 'light sleep']))),
      remMin: round(durationToMin(pick(row, ['rem', 'rem sleep']))),
      awakeMin: round(durationToMin(pick(row, ['awake', 'awake time']))),
      bedtime: clockToHHMM(pick(row, ['bedtime', 'sleep start', 'start'])),
      wakeTime: clockToHHMM(pick(row, ['wake time', 'sleep end', 'end'])),
      hrvMs: round(num(pick(row, ['hrv', 'overnight hrv', 'avg overnight hrv', 'hrv status']))),
      restingHr: round(num(pick(row, ['resting heart rate', 'resting hr', 'rhr']))),
      bodyBatteryGain: round(num(pick(row, ['body battery', 'body battery change']))),
      updatedAt: Date.now(),
    });
  }
  return out;
}

// ---------- merge within a batch ----------

/** Copies only defined fields, so a later file can fill gaps without erasing earlier values. */
function mergeDefined<T extends object>(base: T, extra: Partial<T>): T {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) (out as Rec)[k] = v;
  return out;
}

export function parseGarminFiles(entries: ImportEntry[], source: DataSource = 'garmin-export'): ImportBatch {
  const sleep = new Map<ISODate, SleepRecord>();
  const activities = new Map<string, Activity>();
  const rhrByNight = new Map<ISODate, number>();
  const hrvByNight = new Map<ISODate, number>();
  const files: FileReport[] = [];
  const ignored: string[] = [];
  const warnings: string[] = [];

  const addSleep = (s: SleepRecord) => sleep.set(s.night, sleep.has(s.night) ? mergeDefined(sleep.get(s.night)!, s) : s);

  for (const { name, text } of entries) {
    const lower = name.toLowerCase();
    const kinds = new Set<FileKind>();
    let count = 0;

    if (lower.endsWith('.csv')) {
      const { headers, rows } = csvObjects(text);
      if (headers.includes('activity type') || (headers.includes('title') && headers.includes('time') && headers.includes('date'))) {
        const acts = activitiesFromCsv(rows, source);
        acts.forEach((a) => activities.set(a.id, mergeDefined(activities.get(a.id) ?? a, a)));
        if (acts.length) { kinds.add('activities-csv'); count += acts.length; }
        if (!acts.length && rows.length) warnings.push(`${name}: looked like an activities CSV but no rows could be read.`);
      } else if (SLEEP_CSV_DATE.some((h) => headers.includes(h)) && [...SLEEP_CSV_SCORE, ...SLEEP_CSV_DURATION].some((h) => headers.includes(h))) {
        const recs = sleepFromCsv(rows, source);
        recs.forEach(addSleep);
        if (recs.length) { kinds.add('sleep-csv'); count += recs.length; }
      }
    } else if (lower.endsWith('.json')) {
      let json: unknown;
      try { json = JSON.parse(text); } catch { warnings.push(`${name}: not valid JSON, skipped.`); continue; }
      if (isObj(json) && json.app === 'sleep-factors') {
        warnings.push(`${name} is a Sleep Factors backup. Restore it from Settings → Backup instead.`);
        continue;
      }
      for (const r of records(json)) {
        if (isActivity(r)) {
          const a = activityFromJson(r, source);
          if (a) { activities.set(a.id, mergeDefined(activities.get(a.id) ?? a, a)); kinds.add('activities'); count++; }
        } else if (isSleep(r)) {
          const s = sleepFromJson(r, source);
          if (s) { addSleep(s); kinds.add('sleep'); count++; }
        } else if (typeof r.calendarDate === 'string' && isISODate(r.calendarDate)) {
          // Daily values for calendarDate D are measured over the night ending on D.
          const night = nightFromWakeDate(r.calendarDate);
          const hrv = hrvValue(r);
          if (hrv != null) { hrvByNight.set(night, hrv); kinds.add('hrv'); count++; }
          if (isDailySummary(r)) { rhrByNight.set(night, num(r.restingHeartRate)!); kinds.add('daily-summary'); count++; }
        }
      }
    }

    if (kinds.size) files.push({ name, kinds: [...kinds], records: count });
    else ignored.push(name);
  }

  // Fill gaps in sleep records from daily summaries / HRV files.
  for (const [night, hrv] of hrvByNight) {
    const s = sleep.get(night);
    if (s) { if (s.hrvMs == null) s.hrvMs = Math.round(hrv); }
  }
  for (const [night, rhr] of rhrByNight) {
    const s = sleep.get(night);
    if (s && s.restingHr == null) s.restingHr = Math.round(rhr);
  }

  const sleepList = [...sleep.values()].sort((a, b) => a.night.localeCompare(b.night));
  const actList = [...activities.values()].sort((a, b) => a.id.localeCompare(b.id));

  if (!sleepList.length && actList.length) warnings.push('No sleep data found. In the Garmin export zip, sleep lives in DI_CONNECT/DI-Connect-Wellness.');
  if (sleepList.length && !actList.length) warnings.push('No workouts found. Add the activities CSV or the full export zip to include them.');
  if (sleepList.length && !sleepList.some((s) => s.hrvMs != null)) {
    warnings.push('No overnight HRV found. Garmin’s export often leaves it out; the sync helper (coming later) can fill it in.');
  }

  return {
    sleep: sleepList,
    activities: actList,
    files,
    ignored,
    warnings,
    stats: {
      nights: sleepList.length,
      nightsWithScore: sleepList.filter((s) => s.sleepScore != null).length,
      nightsWithHrv: sleepList.filter((s) => s.hrvMs != null).length,
      nightsWithRhr: sleepList.filter((s) => s.restingHr != null).length,
      workouts: actList.length,
      workoutsWithTE: actList.filter((a) => a.aerobicTE != null).length,
      firstNight: [sleepList[0]?.night, actList.map((a) => a.date).sort()[0]].filter(Boolean).sort()[0],
      lastNight: [sleepList.at(-1)?.night, actList.map((a) => a.date).sort().at(-1)].filter(Boolean).sort().at(-1),
    },
  };
}
