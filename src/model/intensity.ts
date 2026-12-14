import type { Activity, Intensity, WorkoutIntensity } from './types';

/**
 * Thresholds for turning Garmin metrics into a simple bucket.
 * Garmin Training Effect: <2 minor/recovery, 2–3.4 maintaining/improving, 3.5+ highly improving.
 * Training Load (EPOC) thresholds are rough population defaults; tune later per user.
 */
export const TE_MODERATE = 2.0;
export const TE_HARD = 3.5;
export const LOAD_MODERATE = 75;
export const LOAD_HARD = 175;

const RANK: Record<Intensity, number> = { rest: 0, easy: 1, moderate: 2, hard: 3 };

export function activityIntensity(a: Activity): WorkoutIntensity {
  if (a.perceivedIntensity) return a.perceivedIntensity;
  const te = Math.max(a.aerobicTE ?? -1, a.anaerobicTE ?? -1);
  if (te >= 0) return te >= TE_HARD ? 'hard' : te >= TE_MODERATE ? 'moderate' : 'easy';
  if (a.trainingLoad != null) {
    return a.trainingLoad >= LOAD_HARD ? 'hard' : a.trainingLoad >= LOAD_MODERATE ? 'moderate' : 'easy';
  }
  // Nothing to go on but duration.
  return a.durationMin >= 75 ? 'moderate' : 'easy';
}

/** The hardest session of the day; a day whose combined Training Load is high counts as hard. */
export function dayIntensity(activities: Activity[]): Intensity {
  if (activities.length === 0) return 'rest';
  let best: Intensity = 'easy';
  for (const a of activities) {
    const i = activityIntensity(a);
    if (RANK[i] > RANK[best]) best = i;
  }
  const totalLoad = activities.reduce((s, a) => s + (a.trainingLoad ?? 0), 0);
  if (totalLoad >= LOAD_HARD) best = 'hard';
  return best;
}

export const INTENSITY_LABEL: Record<Intensity, string> = {
  rest: 'Rest day',
  easy: 'Easy',
  moderate: 'Moderate',
  hard: 'Hard',
};
