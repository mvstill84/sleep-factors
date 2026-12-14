import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db } from '../../data/db';
import { saveLog } from '../../data/repo';
import { addDays, defaultLogNight, formatNight, minutesToHm, relativeNightLabel, toISODate } from '../../model/dates';
import {
  DRINK_PRESETS, describeDrink, entryFromPreset, entryStandardDrinks, fromMl, newId, toMl, totalStandardDrinks,
  type DrinkPreset,
} from '../../model/drinks';
import { INTENSITY_LABEL, dayIntensity } from '../../model/intensity';
import type { DrinkEntry, ISODate, NightLog } from '../../model/types';
import { Field, NumberInput, Segmented, Toggle } from '../components';
import { useSettings } from '../hooks';

type Draft = Pick<NightLog, 'drinks' | 'lastDrinkTime' | 'lateCaffeine' | 'stress' | 'sick' | 'notes'>;
const EMPTY: Draft = { drinks: [], lateCaffeine: false, sick: false };

export function LogScreen({ night, onNightChange, onSaved }: { night: ISODate; onNightChange: (n: ISODate) => void; onSaved?: () => void }) {
  const settings = useSettings();
  const loaded = useLiveQuery(async () => ({ log: (await db.logs.get(night)) ?? null }), [night]);
  const context = useLiveQuery(
    async () => ({ sleep: await db.sleep.get(night), acts: await db.activities.where('date').equals(night).toArray() }),
    [night],
  );

  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [showCustom, setShowCustom] = useState(false);

  // Reset the draft whenever the night changes or a different saved version arrives.
  const loadedKey = loaded ? `${night}:${loaded.log?.updatedAt ?? 'none'}` : null;
  useEffect(() => {
    if (!loaded) return;
    const l = loaded.log;
    setDraft(l ? { drinks: l.drinks, lastDrinkTime: l.lastDrinkTime, lateCaffeine: l.lateCaffeine, stress: l.stress, sick: l.sick, notes: l.notes } : EMPTY);
    setDirty(false);
  }, [loadedKey]);

  useEffect(() => setSavedAt(null), [night]);

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setSavedAt(null);
  };

  const addPreset = (p: DrinkPreset) => {
    const existing = draft.drinks.find((d) => d.presetId === p.id && d.volumeMl === p.volumeMl && d.abvPct === p.abvPct);
    update({
      drinks: existing
        ? draft.drinks.map((d) => (d === existing ? { ...d, count: d.count + 1 } : d))
        : [...draft.drinks, entryFromPreset(p)],
    });
  };
  const changeCount = (id: string, delta: number) =>
    update({ drinks: draft.drinks.map((d) => (d.id === id ? { ...d, count: d.count + delta } : d)).filter((d) => d.count > 0) });

  const total = totalStandardDrinks(draft.drinks, settings.standardDrinkGrams);
  const today = toISODate(new Date());
  const logged = loaded?.log != null;

  const save = async () => {
    // Keep check-in answers (workout, check-in time) that this editor doesn't show.
    await saveLog({ ...loaded?.log, night, source: 'manual', ...draft, lastDrinkTime: draft.drinks.length ? draft.lastDrinkTime : undefined });
    setSavedAt(Date.now());
    onSaved?.();
  };

  return (
    <div className="screen">
      <div className="night-picker">
        <button className="icon-btn" onClick={() => onNightChange(addDays(night, -1))} aria-label="Previous night">‹</button>
        <div className="night-picker-label">
          <strong>{relativeNightLabel(night)}</strong>
          <input
            type="date"
            value={night}
            max={today}
            onChange={(e) => e.target.value && onNightChange(e.target.value)}
            aria-label="Choose night"
          />
        </div>
        <button className="icon-btn" onClick={() => onNightChange(addDays(night, 1))} disabled={night >= today} aria-label="Next night">›</button>
      </div>
      {night !== defaultLogNight() && (
        <button className="link-btn center" onClick={() => onNightChange(defaultLogNight())}>Jump to {relativeNightLabel(defaultLogNight()).toLowerCase()}</button>
      )}
      <p className="muted center small">{formatNight(night)} · {logged ? (dirty ? 'Unsaved changes' : 'Logged') : 'Not logged yet'}</p>

      {context && (context.sleep || context.acts.length > 0) && (
        <div className="card context-card">
          {context.acts.length > 0 && (
            <div><span className={`badge ${dayIntensity(context.acts)}`}>{INTENSITY_LABEL[dayIntensity(context.acts)]}</span> {context.acts.map((a) => `${a.type} ${a.durationMin}m`).join(', ')}</div>
          )}
          {context.sleep && (
            <div className="muted small">Sleep: score {context.sleep.sleepScore ?? '–'} · {minutesToHm(context.sleep.totalSleepMin)} · HRV {context.sleep.hrvMs ?? '–'} ms</div>
          )}
        </div>
      )}

      <section className="card">
        <div className="section-head">
          <h2>Drinks</h2>
          <div className="std-total" aria-live="polite">
            <span>{total}</span>
            <small>standard drink{total === 1 ? '' : 's'}</small>
          </div>
        </div>
        {draft.drinks.length === 0 && <p className="muted small">No drinks. Tap below to add, or just save to log an alcohol-free night.</p>}
        <ul className="drink-list">
          {draft.drinks.map((d) => (
            <li key={d.id}>
              <div>
                <strong>{d.label}</strong>
                <span className="muted small"> {describeDrink(d, settings.volumeUnit)} · {(Math.round(entryStandardDrinks(d, settings.standardDrinkGrams) * 10) / 10)} std</span>
              </div>
              <div className="stepper">
                <button onClick={() => changeCount(d.id, -1)} aria-label={`One fewer ${d.label}`}>−</button>
                <span>{d.count}</span>
                <button onClick={() => changeCount(d.id, 1)} aria-label={`One more ${d.label}`}>+</button>
              </div>
            </li>
          ))}
        </ul>
        <div className="preset-grid">
          {DRINK_PRESETS.map((p) => (
            <button key={p.id} className="preset" onClick={() => addPreset(p)}>
              <span>+ {p.label}</span>
              <small>{describeDrink(p, settings.volumeUnit)}</small>
            </button>
          ))}
          <button className="preset ghost" onClick={() => setShowCustom((s) => !s)}>
            <span>{showCustom ? 'Close custom' : '+ Custom drink'}</span>
            <small>any size or strength</small>
          </button>
        </div>
        {showCustom && (
          <CustomDrinkForm
            unit={settings.volumeUnit}
            onAdd={(e) => { update({ drinks: [...draft.drinks, e] }); setShowCustom(false); }}
          />
        )}
        {draft.drinks.length > 0 && (
          <Field label="Last drink finished at" hint="Drinking close to bedtime usually matters as much as the amount.">
            <input type="time" value={draft.lastDrinkTime ?? ''} onChange={(e) => update({ lastDrinkTime: e.target.value || undefined })} />
          </Field>
        )}
      </section>

      <section className="card">
        <h2>Other factors</h2>
        <Toggle label="Caffeine after 2pm" checked={draft.lateCaffeine} onChange={(v) => update({ lateCaffeine: v })} />
        <Toggle label="Sick or run down" checked={draft.sick} onChange={(v) => update({ sick: v })} />
        <Field label="Stress today">
          <Segmented
            ariaLabel="Stress level"
            value={draft.stress}
            onChange={(v) => update({ stress: v })}
            options={[
              { value: 1, label: '1 calm' }, { value: 2, label: '2' }, { value: 3, label: '3' }, { value: 4, label: '4' }, { value: 5, label: '5 high' },
            ]}
          />
        </Field>
        <Field label="Notes (optional)">
          <textarea rows={2} value={draft.notes ?? ''} onChange={(e) => update({ notes: e.target.value || undefined })} placeholder="Late dinner, travel, new mattress…" />
        </Field>
      </section>

      <div className="sticky-actions">
        <button className="primary" onClick={save} disabled={!dirty && logged}>
          {savedAt ? 'Saved ✓' : logged ? (dirty ? 'Save changes' : 'Saved') : total === 0 ? 'Save (no alcohol)' : `Save ${total} drink${total === 1 ? '' : 's'}`}
        </button>
      </div>
    </div>
  );
}

function CustomDrinkForm({ unit, onAdd }: { unit: 'oz' | 'ml'; onAdd: (e: DrinkEntry) => void }) {
  const [label, setLabel] = useState('');
  const [volume, setVolume] = useState<number | undefined>(Math.round(fromMl(355, unit)));
  const [abv, setAbv] = useState<number | undefined>(5);
  const [count, setCount] = useState<number | undefined>(1);
  const valid = volume != null && volume > 0 && abv != null && abv > 0 && abv <= 100 && count != null && count >= 1;
  return (
    <div className="custom-drink">
      <Field label="Name"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Hazy IPA" /></Field>
      <div className="row3">
        <Field label={`Size (${unit})`}><NumberInput value={volume} onChange={setVolume} min={1} step={unit === 'oz' ? 0.5 : 10} /></Field>
        <Field label="ABV %"><NumberInput value={abv} onChange={setAbv} min={0.5} max={100} step={0.1} /></Field>
        <Field label="How many"><NumberInput value={count} onChange={setCount} min={1} step={1} /></Field>
      </div>
      <button
        className="secondary"
        disabled={!valid}
        onClick={() => valid && onAdd({ id: newId('drink'), presetId: 'custom', label: label.trim() || 'Custom drink', volumeMl: Math.round(toMl(volume, unit)), abvPct: abv, count: Math.round(count) })}
      >
        Add drink
      </button>
    </div>
  );
}
