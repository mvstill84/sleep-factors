import { useState } from 'react';
import { deleteActivity, deleteSleep, saveActivity, saveSleep } from '../../data/repo';
import { newId } from '../../model/drinks';
import { activityIntensity } from '../../model/intensity';
import { isISODate } from '../../model/dates';
import type { Activity, ISODate, SleepRecord, WorkoutIntensity } from '../../model/types';
import { Field, Modal, NumberInput, Segmented } from '../components';

export function SleepForm({ initial, night, onClose }: { initial?: SleepRecord; night: ISODate; onClose: () => void }) {
  const [rec, setRec] = useState<Partial<SleepRecord>>(initial ?? { night });
  const [hours, setHours] = useState<number | undefined>(initial?.totalSleepMin != null ? Math.floor(initial.totalSleepMin / 60) : undefined);
  const [mins, setMins] = useState<number | undefined>(initial?.totalSleepMin != null ? initial.totalSleepMin % 60 : undefined);
  const set = (patch: Partial<SleepRecord>) => setRec((r) => ({ ...r, ...patch }));

  const total = hours != null || mins != null ? (hours ?? 0) * 60 + (mins ?? 0) : undefined;
  const valid = isISODate(rec.night) && (rec.sleepScore != null || total != null);

  const save = async () => {
    if (!valid) return;
    if (initial && initial.night !== rec.night) await deleteSleep(initial.night);
    await saveSleep({ ...(rec as SleepRecord), totalSleepMin: total, source: 'manual' });
    onClose();
  };

  return (
    <Modal title={initial ? 'Edit sleep' : 'Add sleep'} onClose={onClose}>
      <Field label="Night of" hint="The evening you went to bed (e.g. Saturday for Sat → Sun).">
        <input type="date" value={rec.night ?? ''} onChange={(e) => set({ night: e.target.value })} />
      </Field>
      <div className="row2">
        <Field label="Sleep score"><NumberInput value={rec.sleepScore} onChange={(v) => set({ sleepScore: v })} min={0} max={100} /></Field>
        <Field label="Total sleep">
          <div className="inline-inputs">
            <NumberInput value={hours} onChange={setHours} min={0} max={16} placeholder="h" />
            <NumberInput value={mins} onChange={setMins} min={0} max={59} placeholder="m" />
          </div>
        </Field>
      </div>
      <div className="row3">
        <Field label="Deep (min)"><NumberInput value={rec.deepMin} onChange={(v) => set({ deepMin: v })} min={0} /></Field>
        <Field label="REM (min)"><NumberInput value={rec.remMin} onChange={(v) => set({ remMin: v })} min={0} /></Field>
        <Field label="Awake (min)"><NumberInput value={rec.awakeMin} onChange={(v) => set({ awakeMin: v })} min={0} /></Field>
      </div>
      <div className="row2">
        <Field label="Overnight HRV (ms)"><NumberInput value={rec.hrvMs} onChange={(v) => set({ hrvMs: v })} min={0} /></Field>
        <Field label="Resting HR (bpm)"><NumberInput value={rec.restingHr} onChange={(v) => set({ restingHr: v })} min={20} max={150} /></Field>
      </div>
      <div className="row2">
        <Field label="Bedtime"><input type="time" value={rec.bedtime ?? ''} onChange={(e) => set({ bedtime: e.target.value || undefined })} /></Field>
        <Field label="Wake time"><input type="time" value={rec.wakeTime ?? ''} onChange={(e) => set({ wakeTime: e.target.value || undefined })} /></Field>
      </div>
      <p className="muted small">Find these in Garmin Connect → Sleep. Only a score or total time is required.</p>
      <div className="modal-actions">
        {initial && (
          <button className="danger" onClick={async () => { await deleteSleep(initial.night); onClose(); }}>Delete</button>
        )}
        <button className="primary" disabled={!valid} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}

const ACTIVITY_TYPES = ['Running', 'Cycling', 'Strength', 'Swimming', 'Walking', 'Hiking', 'Yoga', 'HIIT', 'Rowing', 'Other'];

export function ActivityForm({ initial, date, onClose }: { initial?: Activity; date: ISODate; onClose: () => void }) {
  const [a, setA] = useState<Partial<Activity>>(initial ?? { date, type: 'Running', durationMin: undefined });
  const set = (patch: Partial<Activity>) => setA((x) => ({ ...x, ...patch }));
  const hasGarminIntensity = a.aerobicTE != null || a.trainingLoad != null;
  const valid = isISODate(a.date) && !!a.type && a.durationMin != null && a.durationMin > 0 && (hasGarminIntensity || !!a.perceivedIntensity);
  const derived = valid ? activityIntensity(a as Activity) : undefined;

  const save = async () => {
    if (!valid) return;
    await saveActivity({ ...(a as Activity), id: a.id ?? newId('act'), source: initial?.source ?? 'manual' });
    onClose();
  };

  return (
    <Modal title={initial ? 'Edit workout' : 'Add workout'} onClose={onClose}>
      <div className="row2">
        <Field label="Date"><input type="date" value={a.date ?? ''} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Field label="Start time"><input type="time" value={a.startTime ?? ''} onChange={(e) => set({ startTime: e.target.value || undefined })} /></Field>
      </div>
      <div className="row2">
        <Field label="Type">
          <input list="activity-types" value={a.type ?? ''} onChange={(e) => set({ type: e.target.value })} />
          <datalist id="activity-types">{ACTIVITY_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
        <Field label="Duration (min)"><NumberInput value={a.durationMin} onChange={(v) => set({ durationMin: v })} min={1} /></Field>
      </div>
      <Field label="How hard was it?" hint={hasGarminIntensity ? 'Optional: overrides the value worked out from Garmin numbers.' : 'Required unless you enter Garmin Training Effect or Load below.'}>
        <Segmented<WorkoutIntensity>
          ariaLabel="Workout intensity"
          value={a.perceivedIntensity}
          onChange={(v) => set({ perceivedIntensity: v })}
          options={[{ value: 'easy', label: 'Easy' }, { value: 'moderate', label: 'Moderate' }, { value: 'hard', label: 'Hard' }]}
        />
      </Field>
      <details className="garmin-details" open={hasGarminIntensity}>
        <summary>Garmin numbers (optional, more accurate)</summary>
        <div className="row3">
          <Field label="Aerobic TE"><NumberInput value={a.aerobicTE} onChange={(v) => set({ aerobicTE: v })} min={0} max={5} step={0.1} /></Field>
          <Field label="Training Load"><NumberInput value={a.trainingLoad} onChange={(v) => set({ trainingLoad: v })} min={0} /></Field>
          <Field label="Avg HR"><NumberInput value={a.avgHr} onChange={(v) => set({ avgHr: v })} min={30} max={230} /></Field>
        </div>
      </details>
      {derived && <p className="muted small">Counts as: <span className={`badge ${derived}`}>{derived}</span></p>}
      <div className="modal-actions">
        {initial && (
          <button className="danger" onClick={async () => { await deleteActivity(initial.id); onClose(); }}>Delete</button>
        )}
        <button className="primary" disabled={!valid} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}
