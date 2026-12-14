// A small fake Garmin "Export Your Data" archive, shaped like the real one as far as
// public reports describe it. Used by tests and by build-sample-zip.mjs for manual testing.
const W = 'DI_CONNECT/DI-Connect-Wellness/';

const sleepNight = (wake, startGmt, endGmt, deep, light, rem, awake, score) => ({
  sleepStartTimestampGMT: startGmt,
  sleepEndTimestampGMT: endGmt,
  calendarDate: wake,
  sleepWindowConfirmationType: 'ENHANCED_CONFIRMED_FINAL',
  deepSleepSeconds: deep * 60,
  lightSleepSeconds: light * 60,
  remSleepSeconds: rem * 60,
  awakeSleepSeconds: awake * 60,
  unmeasurableSeconds: 0,
  averageRespiration: 14,
  restlessMomentCount: 30,
  sleepScores: { overallScore: score, qualityScore: score - 2, durationScore: 85, recoveryScore: 80, deepScore: 90, remScore: 88 },
});

export const SAMPLE_SLEEP = [
  sleepNight('2026-12-01', '2026-12-01T04:45:00.0', '2026-12-01T12:30:00.0', 90, 240, 105, 30, 82),
  sleepNight('2026-12-02', '2026-12-02T05:10:00.0', '2026-12-02T12:20:00.0', 60, 250, 70, 50, 64),
  // Unconfirmed night with no data: must be skipped.
  { calendarDate: '2026-12-03', sleepWindowConfirmationType: 'UNCONFIRMED', deepSleepSeconds: 0, lightSleepSeconds: 0, remSleepSeconds: 0, awakeSleepSeconds: 0 },
];

export const SAMPLE_UDS = [
  { calendarDate: '2026-12-01', restingHeartRate: 48, minHeartRate: 45, totalSteps: 10234 },
  { calendarDate: '2026-12-02', restingHeartRate: 53, minHeartRate: 49, totalSteps: 8000 },
];

export const SAMPLE_HEALTH = [
  { calendarDate: '2026-12-01', metrics: [{ type: 'HRV', value: 52 }, { type: 'HR', value: 47 }] },
];

const localMs = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h, mi);

export const SAMPLE_ACTIVITIES = [{
  summarizedActivitiesExport: [
    {
      activityId: 111, name: 'Morning Run', activityType: 'running', sportType: 'RUNNING',
      startTimeLocal: localMs(2026, 11, 30, 6, 30), startTimeGmt: localMs(2026, 11, 30, 12, 30),
      duration: 2_700_000, elapsedDuration: 2_760_000, distance: 900000,
      avgHr: 150, maxHr: 172, aerobicTrainingEffect: 3.2, anaerobicTrainingEffect: 1.1, activityTrainingLoad: 120,
    },
    {
      activityId: 112, name: 'Oops', activityType: 'walking',
      startTimeLocal: localMs(2026, 11, 30, 12, 0), duration: 90_000,
    },
  ],
}];

export const SAMPLE_ACTIVITIES_CSV = [
  'Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR,Aerobic TE,Avg Run Cadence',
  'Running,2026-11-30 06:30:12,false,"Morning Run, easy",9.00,650,00:45:00,150,172,3.2,170',
  'Strength Training,2026-12-01 18:05:00,false,Gym,0.00,300,00:50:00,120,150,2.1,--',
].join('\r\n');

/** name → JSON/CSV text, as they'd appear inside the zip */
export function sampleEntries() {
  return [
    { name: `${W}2026-09-01_2026-12-10_12345678_sleepData.json`, text: JSON.stringify(SAMPLE_SLEEP) },
    { name: `${W}2026-09-01_2026-12-10_12345678_healthStatusData.json`, text: JSON.stringify(SAMPLE_HEALTH) },
    { name: 'DI_CONNECT/DI-Connect-Aggregator/UDSFile_2026-09-01_2026-12-10.json', text: JSON.stringify(SAMPLE_UDS) },
    { name: 'DI_CONNECT/DI-Connect-Fitness/user@example.com_0_summarizedActivities.json', text: JSON.stringify(SAMPLE_ACTIVITIES) },
    { name: 'DI_CONNECT/DI-Connect-User/user-profile.json', text: JSON.stringify({ userName: 'x', gender: 'MALE' }) },
  ];
}
