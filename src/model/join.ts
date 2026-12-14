import { totalStandardDrinks } from './drinks';
import { dayIntensity } from './intensity';
import type { Activity, ISODate, Intensity, NightLog, SleepRecord } from './types';

/** Everything known about one evening + the night that followed. */
export interface NightRow {
  night: ISODate;
  sleep?: SleepRecord;
  activities: Activity[];
  log?: NightLog;
  intensity: Intensity;
  /** False when we can't tell whether the day had a workout (no records, no check-in answer). */
  workoutKnown: boolean;
  /** undefined = drinks not logged for this night */
  standardDrinks?: number;
}

export function buildNightRows(
  sleep: SleepRecord[],
  activities: Activity[],
  logs: NightLog[],
  gramsPerStandard: number,
): NightRow[] {
  const nights = new Set<ISODate>();
  const sleepBy = new Map<ISODate, SleepRecord>();
  const logBy = new Map<ISODate, NightLog>();
  const actsBy = new Map<ISODate, Activity[]>();

  for (const s of sleep) { sleepBy.set(s.night, s); nights.add(s.night); }
  for (const l of logs) { logBy.set(l.night, l); nights.add(l.night); }
  for (const a of activities) {
    const list = actsBy.get(a.date) ?? [];
    list.push(a);
    actsBy.set(a.date, list);
    nights.add(a.date);
  }

  // Days inside the span of imported workouts with no workout recorded were rest days.
  const importedDates = activities.filter((a) => a.source !== 'manual').map((a) => a.date).sort();
  const spanStart = importedDates[0];
  const spanEnd = importedDates.at(-1);
  const inImportSpan = (d: ISODate) => spanStart != null && spanEnd != null && d >= spanStart && d <= spanEnd;

  return [...nights]
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map((night) => {
      const acts = (actsBy.get(night) ?? []).sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));
      const log = logBy.get(night);
      return {
        night,
        sleep: sleepBy.get(night),
        activities: acts,
        log,
        intensity: acts.length ? dayIntensity(acts) : (log?.workout ?? 'rest'),
        workoutKnown: acts.length > 0 || log?.workout != null || inImportSpan(night),
        standardDrinks: log ? totalStandardDrinks(log.drinks, gramsPerStandard) : undefined,
      };
    });
}
