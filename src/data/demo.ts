import { DRINK_PRESETS, entryFromPreset, totalStandardDrinks } from '../model/drinks';
import { addDays, minutesToTime, timeToMinutes } from '../model/dates';
import type { Activity, DrinkEntry, ISODate, NightLog, SleepRecord } from '../model/types';
import { db as defaultDb, type SleepDB } from './db';

/** Small deterministic PRNG so demo data is the same every time. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface DemoData {
  sleep: SleepRecord[];
  activities: Activity[];
  logs: NightLog[];
}

/**
 * Fake but plausible data: alcohol lowers sleep score/HRV/REM and raises resting HR,
 * moderate workouts help a little, late hard workouts / caffeine / stress / illness hurt.
 * The effects are baked in so the insights screens have something real to find.
 */
export function generateDemoData(lastNight: ISODate, nights = 90, seed = 42): DemoData {
  const rand = mulberry32(seed);
  const noise = (sd: number) => (rand() + rand() + rand() - 1.5) * sd * 1.15;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const now = Date.now();

  const sleep: SleepRecord[] = [];
  const activities: Activity[] = [];
  const logs: NightLog[] = [];

  for (let i = nights - 1; i >= 0; i--) {
    const night = addDays(lastNight, -i);
    const dow = new Date(`${night}T12:00:00`).getDay(); // 5 = Fri, 6 = Sat
    const weekend = dow === 5 || dow === 6;

    // Workout
    let te = 0;
    let eveningWorkout = false;
    if (rand() < (dow === 0 ? 0.8 : 0.62)) {
      const type = pick(['Running', 'Running', 'Cycling', 'Strength', 'Swimming']);
      te = clamp(1.4 + rand() * 3.3, 1, 5);
      eveningWorkout = rand() < 0.3;
      const start = eveningWorkout ? 17 * 60 + 30 + rand() * 120 : 6 * 60 + rand() * 120;
      const duration = Math.round(25 + te * 15 + noise(10));
      activities.push({
        id: `demo-${night}`,
        date: night,
        source: 'demo',
        type,
        startTime: minutesToTime(start),
        durationMin: duration,
        avgHr: Math.round(115 + te * 9 + noise(5)),
        maxHr: Math.round(140 + te * 10 + noise(6)),
        aerobicTE: Math.round(te * 10) / 10,
        anaerobicTE: Math.round(clamp(te - 1.5 + noise(0.6), 0, 5) * 10) / 10,
        trainingLoad: Math.round(te * 38 + noise(12)),
        updatedAt: now,
      });
    }

    // Evening log
    const drinks: DrinkEntry[] = [];
    if (rand() < (weekend ? 0.65 : 0.2)) {
      const count = 1 + Math.floor(rand() * rand() * (weekend ? 5 : 3));
      const preset = pick(DRINK_PRESETS.filter((p) => ['beer', 'ipa', 'pint', 'wine'].includes(p.id)));
      drinks.push(entryFromPreset(preset, count));
      if (rand() < 0.2) drinks.push(entryFromPreset(DRINK_PRESETS.find((p) => p.id === 'spirit')!, 1));
    }
    const std = totalStandardDrinks(drinks, 14);
    const lastDrinkTime = drinks.length ? minutesToTime(19 * 60 + rand() * 240) : undefined;
    const lateCaffeine = rand() < 0.15;
    const sick = rand() < 0.03;
    const stress = clamp(Math.round(2.2 + noise(1.1)), 1, 5) as 1 | 2 | 3 | 4 | 5;
    logs.push({ night, drinks, lastDrinkTime, lateCaffeine, stress, sick, source: 'demo', updatedAt: now });

    // Sleep, with effects baked in
    const bedMin = 22 * 60 + 30 + (std > 0 ? 25 + std * 8 : 0) + (weekend ? 20 : 0) + noise(25);
    const lateDrink = lastDrinkTime != null && bedMin - (timeToMinutes(lastDrinkTime) ?? 0) < 120;
    const moderateWorkout = te >= 2 && te < 3.5;
    const hardEvening = te >= 3.5 && eveningWorkout;
    const stressDelta = stress - 2;

    const score = clamp(
      Math.round(81 - 3.6 * std - (lateDrink ? 3 : 0) + (moderateWorkout ? 2.5 : 0) + (te >= 3.5 && !eveningWorkout ? 1.5 : 0)
        - (hardEvening ? 4 : 0) - (lateCaffeine ? 5 : 0) - 2.5 * stressDelta - (sick ? 12 : 0) + noise(5)),
      25, 100);
    const total = Math.round(clamp(452 - 6 * std + (te > 0 ? 6 : 0) - (lateCaffeine ? 18 : 0) - 8 * stressDelta - (weekend ? -10 : 0) + noise(30), 240, 600));
    const deep = Math.round(clamp(82 + (te >= 2 ? 7 : 0) - 4 * std - (sick ? 10 : 0) + noise(10), 15, 160));
    const rem = Math.round(clamp(102 - 7.5 * std - (lateDrink ? 6 : 0) + noise(12), 20, 180));
    const awake = Math.round(clamp(18 + 5 * std + (lateCaffeine ? 8 : 0) + noise(7), 0, 120));
    const hrv = Math.round(clamp(56 - 4.2 * std - (hardEvening ? 5 : 0) + (moderateWorkout ? 2 : 0) - 2.5 * stressDelta - (sick ? 10 : 0) + noise(4), 15, 120));
    const rhr = Math.round(clamp(49 + 1.4 * std + (te >= 3.5 ? 1 : 0) + (sick ? 5 : 0) + 0.7 * stressDelta + noise(1.5), 38, 80));

    sleep.push({
      night,
      source: 'demo',
      sleepScore: score,
      totalSleepMin: total,
      deepMin: deep,
      remMin: rem,
      awakeMin: awake,
      lightMin: Math.max(0, total - deep - rem),
      bedtime: minutesToTime(bedMin),
      wakeTime: minutesToTime(bedMin + total + awake),
      hrvMs: hrv,
      restingHr: rhr,
      bodyBatteryGain: Math.round(clamp(score * 0.75 + noise(8), 5, 100)),
      updatedAt: now,
    });
  }
  return { sleep, activities, logs };
}

/** Writes demo data, never overwriting nights the user already has real data for. */
export async function loadDemoData(lastNight: ISODate, db: SleepDB = defaultDb): Promise<number> {
  const demo = generateDemoData(lastNight);
  return db.transaction('rw', [db.sleep, db.activities, db.logs], async () => {
    const realSleep = new Set((await db.sleep.where('source').notEqual('demo').toArray()).map((s) => s.night));
    const realLogs = new Set((await db.logs.where('source').notEqual('demo').toArray()).map((l) => l.night));
    const realActDays = new Set((await db.activities.where('source').notEqual('demo').toArray()).map((a) => a.date));
    await db.sleep.bulkPut(demo.sleep.filter((s) => !realSleep.has(s.night)));
    await db.logs.bulkPut(demo.logs.filter((l) => !realLogs.has(l.night)));
    await db.activities.bulkPut(demo.activities.filter((a) => !realActDays.has(a.date)));
    return demo.sleep.length;
  });
}
