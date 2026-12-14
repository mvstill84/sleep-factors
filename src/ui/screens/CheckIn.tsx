import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import {
  LAST_DRINK_CHOICES, loadCheckinContext, saveCheckin, simpleDrinkCount,
  type CheckinAnswers, type CheckinContext,
} from '../../data/checkin';
import { saveSettings } from '../../data/repo';
import { minutesToHm } from '../../model/dates';
import { DRINK_PRESETS, describeDrink, totalStandardDrinks } from '../../model/drinks';
import type { ISODate, Intensity, Settings, WorkoutTime } from '../../model/types';
import { Chips, NumberInput, TagChip } from '../components';
import { useSettings } from '../hooks';

const HOURS = [4, 5, 6, 7, 8, 9, 10];
const QUARTERS = [0, 15, 30, 45];

function initialAnswers(ctx: CheckinContext, settings: Settings): CheckinAnswers {
  const s = ctx.sleep?.source === 'manual' ? ctx.sleep : undefined;
  const log = ctx.log;
  const simple = log ? simpleDrinkCount(log.drinks) : undefined;
  return {
    sleepScore: s?.sleepScore,
    totalSleepMin: s?.totalSleepMin,
    hrvMs: s?.hrvMs,
    restingHr: s?.restingHr,
    workout: log?.workout,
    workoutTime: log?.workoutTime,
    drinks: !log ? undefined : simple ? { mode: 'count', count: simple.count, presetId: simple.presetId ?? settings.defaultDrinkPreset } : { mode: 'keep' },
    lastDrinkTime: log?.lastDrinkTime,
    lateCaffeine: log?.lateCaffeine ?? false,
    stressed: (log?.stress ?? 0) >= 4,
    sick: log?.sick ?? false,
  };
}

export function CheckIn({ night, onSaved, onOpenDrinkDetails }: {
  night: ISODate;
  onSaved: () => void;
  onOpenDrinkDetails: () => void;
}) {
  const settings = useSettings();
  const ctx = useLiveQuery(() => loadCheckinContext(night), [night]);
  const [a, setA] = useState<CheckinAnswers | null>(null);
  const [saving, setSaving] = useState(false);
  const initFor = useRef<ISODate | null>(null);

  // Fill answers from stored data once per night (not on every live update, which would wipe taps).
  useEffect(() => {
    if (ctx && initFor.current !== night) {
      initFor.current = night;
      setA(initialAnswers(ctx, settings));
    }
  }, [ctx, night, settings]);

  // If the drinks editor turned the list into mixed drinks, show the summary instead of counts.
  const detailed = ctx?.log && !simpleDrinkCount(ctx.log.drinks);
  useEffect(() => {
    if (detailed) setA((x) => (x ? { ...x, drinks: { mode: 'keep' } } : x));
  }, [detailed]);

  if (!ctx || !a) return null;
  const set = (patch: Partial<CheckinAnswers>) => setA({ ...a, ...patch });

  const imported = ctx.sleep && ctx.sleep.source !== 'manual' && ctx.sleep.source !== 'demo' ? ctx.sleep : undefined;
  const garminWorkouts = ctx.garminWorkouts > 0;
  const hours = a.totalSleepMin != null ? Math.floor(a.totalSleepMin / 60) : undefined;
  const quarter = a.totalSleepMin != null ? a.totalSleepMin % 60 : undefined;
  const count = a.drinks?.mode === 'count' ? a.drinks.count : undefined;
  const presetId = a.drinks?.mode === 'count' ? a.drinks.presetId : settings.defaultDrinkPreset;
  const preset = DRINK_PRESETS.find((p) => p.id === presetId) ?? DRINK_PRESETS[0];
  const scoreInvalid = a.sleepScore != null && (a.sleepScore < 0 || a.sleepScore > 100);

  const needWorkout = !garminWorkouts && a.workout == null;
  const needDrinks = a.drinks == null || (a.drinks.mode === 'keep' && !ctx.log);
  const missing = [needDrinks && 'drinks', needWorkout && 'workout'].filter(Boolean) as string[];

  const setCount = (c: number | undefined) =>
    set({ drinks: c == null ? undefined : { mode: 'count', count: c, presetId } });

  const done = async () => {
    if (missing.length || scoreInvalid) return;
    setSaving(true);
    try {
      await saveCheckin(night, a);
      if (a.drinks?.mode === 'count' && a.drinks.count > 0 && a.drinks.presetId !== settings.defaultDrinkPreset) {
        await saveSettings({ defaultDrinkPreset: a.drinks.presetId });
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="checkin">
      {/* 1. Sleep: the only part that needs Garmin, kept together so it's one glance */}
      <section className="card">
        <h2>😴 Sleep</h2>
        {imported ? (
          <p className="from-garmin">✓ From Garmin: score {imported.sleepScore ?? '–'} · {minutesToHm(imported.totalSleepMin)}</p>
        ) : (
          <>
            <p className="muted small hint">Glance at your watch's Morning Report, or the Garmin Connect app.</p>
            <div className="score-row">
              <label className="score-input">
                <span>Sleep score</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={3}
                  placeholder="––"
                  aria-invalid={scoreInvalid}
                  value={a.sleepScore ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '');
                    set({ sleepScore: v === '' ? undefined : Number(v) });
                  }}
                />
              </label>
              <div className="sleep-time">
                <span className="field-label">Time asleep {a.totalSleepMin != null && <b>{minutesToHm(a.totalSleepMin)}</b>}</span>
                <Chips
                  ariaLabel="Hours asleep"
                  value={hours}
                  onChange={(h) => set({ totalSleepMin: h == null ? undefined : h * 60 + (quarter ?? 0) })}
                  options={HOURS.map((h) => ({ value: h, label: `${h}h` }))}
                />
                <Chips
                  ariaLabel="Extra minutes"
                  value={hours != null ? quarter : undefined}
                  allowClear={false}
                  onChange={(q) => set({ totalSleepMin: (hours ?? 7) * 60 + (q ?? 0) })}
                  options={QUARTERS.map((q) => ({ value: q, label: `+${q}m` }))}
                />
              </div>
            </div>
            {settings.showGarminExtras ? (
              <div className="row2 extras">
                <label className="field"><span className="field-label">Overnight HRV (ms)</span><NumberInput value={a.hrvMs} onChange={(v) => set({ hrvMs: v })} min={0} /></label>
                <label className="field"><span className="field-label">Resting HR</span><NumberInput value={a.restingHr} onChange={(v) => set({ restingHr: v })} min={20} /></label>
              </div>
            ) : (
              <button className="link-btn" onClick={() => saveSettings({ showGarminExtras: true })}>+ Also track HRV & resting HR (optional)</button>
            )}
            {scoreInvalid && <p className="error-text small">Sleep score is 0–100.</p>}
          </>
        )}
      </section>

      {/* 2. Workout */}
      <section className="card">
        <h2>🏃 Yesterday's workout</h2>
        {garminWorkouts ? (
          <p className="from-garmin">✓ {ctx.garminWorkouts} workout{ctx.garminWorkouts > 1 ? 's' : ''} from Garmin</p>
        ) : (
          <>
            <Chips<Intensity>
              ariaLabel="Workout"
              size="lg"
              value={a.workout}
              onChange={(w) => set({ workout: w, workoutTime: w && w !== 'rest' ? a.workoutTime : undefined })}
              options={[
                { value: 'rest', label: 'None', sub: 'rest day' },
                { value: 'easy', label: 'Easy', sub: 'could chat' },
                { value: 'moderate', label: 'Moderate', sub: 'steady effort' },
                { value: 'hard', label: 'Hard', sub: 'intervals, race, long' },
              ]}
            />
            {a.workout && a.workout !== 'rest' && (
              <Chips<WorkoutTime>
                ariaLabel="Workout time"
                value={a.workoutTime}
                onChange={(t) => set({ workoutTime: t })}
                options={[{ value: 'morning', label: 'Morning' }, { value: 'midday', label: 'Midday' }, { value: 'evening', label: 'Evening' }]}
              />
            )}
          </>
        )}
      </section>

      {/* 3. Drinks */}
      <section className="card">
        <h2>🍺 Drinks last night</h2>
        {a.drinks?.mode === 'keep' && ctx.log ? (
          <div className="mixed-drinks">
            <span>{ctx.log.drinks.map((d) => `${d.count}× ${d.label}`).join(', ')} · <b>{totalStandardDrinks(ctx.log.drinks, settings.standardDrinkGrams)} std</b></span>
            <button className="secondary" onClick={onOpenDrinkDetails}>Edit</button>
          </div>
        ) : (
          <>
            <Chips<number>
              ariaLabel="Number of drinks"
              size="lg"
              value={count != null && count <= 5 ? count : count != null ? 6 : undefined}
              onChange={(c) => setCount(c)}
              options={[
                { value: 0, label: 'None' },
                ...[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) })),
                { value: 6, label: count != null && count > 6 ? String(count) : '6+' },
              ]}
            />
            {count != null && count >= 6 && (
              <div className="stepper inline">
                <button onClick={() => setCount(Math.max(6, count - 1))} aria-label="One fewer">−</button>
                <span>{count}</span>
                <button onClick={() => setCount(count + 1)} aria-label="One more">+</button>
              </div>
            )}
            {count != null && count > 0 && (
              <>
                <label className="drink-type">
                  <span className="muted small">of</span>
                  <select
                    value={preset.id}
                    onChange={(e) => set({ drinks: { mode: 'count', count, presetId: e.target.value } })}
                  >
                    {DRINK_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label} ({describeDrink(p, settings.volumeUnit)})</option>)}
                  </select>
                </label>
                <span className="field-label">Last drink</span>
                <Chips
                  ariaLabel="Time of last drink"
                  value={LAST_DRINK_CHOICES.find((c) => c.time === a.lastDrinkTime)?.id}
                  onChange={(id) => set({ lastDrinkTime: LAST_DRINK_CHOICES.find((c) => c.id === id)?.time })}
                  options={LAST_DRINK_CHOICES.map((c) => ({ value: c.id, label: c.label }))}
                />
              </>
            )}
            <button className="link-btn" onClick={() => { set({ drinks: { mode: 'keep' } }); onOpenDrinkDetails(); }}>
              Different kinds of drinks? Add each one
            </button>
          </>
        )}
      </section>

      {/* 4. Optional tags */}
      <section className="card">
        <h2>Anything else? <span className="muted small">optional</span></h2>
        <div className="chips">
          <TagChip on={a.lateCaffeine} onChange={(v) => set({ lateCaffeine: v })}>☕ Caffeine after 2pm</TagChip>
          <TagChip on={a.stressed} onChange={(v) => set({ stressed: v })}>😣 Stressful day</TagChip>
          <TagChip on={a.sick} onChange={(v) => set({ sick: v })}>🤒 Sick</TagChip>
        </div>
      </section>

      <div className="sticky-actions">
        <button className="primary" onClick={done} disabled={saving || missing.length > 0 || scoreInvalid}>
          {missing.length ? `Pick ${missing.join(' & ')} to finish` : saving ? 'Saving…' : 'Done ✓'}
        </button>
      </div>
    </div>
  );
}
