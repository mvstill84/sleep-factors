/** Calendar date in local time, formatted YYYY-MM-DD. */
export type ISODate = string;

export type DataSource = 'garmin-sync' | 'garmin-export' | 'manual' | 'demo';

/**
 * One night of sleep. `night` is the date of the EVENING the sleep began,
 * so it lines up with that day's workout and that evening's drinks.
 * (Garmin labels sleep by the wake-up date; importers convert with nightFromWakeDate.)
 */
export interface SleepRecord {
  night: ISODate;
  source: DataSource;
  sleepScore?: number;
  totalSleepMin?: number;
  deepMin?: number;
  lightMin?: number;
  remMin?: number;
  awakeMin?: number;
  /** Local time HH:MM */
  bedtime?: string;
  /** Local time HH:MM */
  wakeTime?: string;
  /** Overnight average HRV in ms */
  hrvMs?: number;
  restingHr?: number;
  bodyBatteryGain?: number;
  updatedAt: number;
}

export type Intensity = 'rest' | 'easy' | 'moderate' | 'hard';
export type WorkoutIntensity = Exclude<Intensity, 'rest'>;

export interface Activity {
  id: string;
  /** Local date the activity started */
  date: ISODate;
  source: DataSource;
  type: string;
  /** Local time HH:MM */
  startTime?: string;
  durationMin: number;
  avgHr?: number;
  maxHr?: number;
  /** Garmin Training Load (EPOC-based) */
  trainingLoad?: number;
  /** Garmin Aerobic Training Effect, 0–5 */
  aerobicTE?: number;
  /** Garmin Anaerobic Training Effect, 0–5 */
  anaerobicTE?: number;
  /** User-chosen intensity; overrides the Garmin-derived value when set */
  perceivedIntensity?: WorkoutIntensity;
  updatedAt: number;
}

export type WorkoutTime = 'morning' | 'midday' | 'evening';

export interface DrinkEntry {
  id: string;
  presetId: string;
  label: string;
  volumeMl: number;
  abvPct: number;
  count: number;
}

/**
 * The user's own log for an evening. A log with an empty `drinks` array means
 * "logged: no alcohol", which is different from having no log at all (unknown).
 */
export interface NightLog {
  night: ISODate;
  drinks: DrinkEntry[];
  /** Local time HH:MM of the last drink */
  lastDrinkTime?: string;
  lateCaffeine: boolean;
  /** 1 = very calm … 5 = very stressed */
  stress?: 1 | 2 | 3 | 4 | 5;
  sick: boolean;
  notes?: string;
  /**
   * Quick answer from the morning check-in, used when there are no workout records
   * for the day. 'rest' means the user said they didn't work out.
   */
  workout?: Intensity;
  workoutTime?: WorkoutTime;
  /** Set when the morning check-in for this night was completed. */
  checkedInAt?: number;
  source: DataSource;
  updatedAt: number;
}

export type VolumeUnit = 'oz' | 'ml';

export interface Settings {
  id: 'settings';
  volumeUnit: VolumeUnit;
  /** Grams of pure alcohol in one standard drink (US 14, UK 8, AU 10) */
  standardDrinkGrams: number;
  /** Drink type the check-in's count buttons use. */
  defaultDrinkPreset: string;
  /** Show the optional HRV / resting HR fields in the check-in. */
  showGarminExtras: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  volumeUnit: 'oz',
  standardDrinkGrams: 14,
  defaultDrinkPreset: 'beer',
  showGarminExtras: false,
};
