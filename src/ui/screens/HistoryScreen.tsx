import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db } from '../../data/db';
import { defaultLogNight, formatNight, minutesToHm } from '../../model/dates';
import { INTENSITY_LABEL, activityIntensity } from '../../model/intensity';
import { buildNightRows, type NightRow } from '../../model/join';
import type { Activity, ISODate, SleepRecord } from '../../model/types';
import { useSettings } from '../hooks';
import { ActivityForm, SleepForm } from './forms';
import { ImportModal } from './ImportModal';

type Editing =
  | { kind: 'sleep'; night: ISODate; rec?: SleepRecord }
  | { kind: 'activity'; date: ISODate; rec?: Activity }
  | { kind: 'import' }
  | null;

const PAGE = 30;

export function HistoryScreen({ onOpenLog }: { onOpenLog: (night: ISODate) => void }) {
  const settings = useSettings();
  const data = useLiveQuery(async () => ({
    sleep: await db.sleep.toArray(),
    activities: await db.activities.toArray(),
    logs: await db.logs.toArray(),
  }));
  const rows = useMemo(
    () => (data ? buildNightRows(data.sleep, data.activities, data.logs, settings.standardDrinkGrams) : []),
    [data, settings.standardDrinkGrams],
  );
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<ISODate | null>(null);
  const [editing, setEditing] = useState<Editing>(null);

  return (
    <div className="screen">
      <button className="primary wide" onClick={() => setEditing({ kind: 'import' })}>Import from Garmin</button>
      <div className="toolbar">
        <button className="secondary" onClick={() => setEditing({ kind: 'sleep', night: defaultLogNight() })}>+ Sleep</button>
        <button className="secondary" onClick={() => setEditing({ kind: 'activity', date: defaultLogNight() })}>+ Workout</button>
      </div>

      {data && rows.length === 0 && (
        <div className="card empty">
          <h2>No nights yet</h2>
          <p className="muted">Import your Garmin history above, log tonight's drinks on the Log tab, or load demo data in Settings to look around.</p>
        </div>
      )}

      <ul className="night-list">
        {rows.slice(0, shown).map((r) => (
          <NightCard
            key={r.night}
            row={r}
            expanded={open === r.night}
            onToggle={() => setOpen(open === r.night ? null : r.night)}
            onEditLog={() => onOpenLog(r.night)}
            onEditSleep={() => setEditing({ kind: 'sleep', night: r.night, rec: r.sleep })}
            onEditActivity={(a) => setEditing({ kind: 'activity', date: r.night, rec: a })}
          />
        ))}
      </ul>
      {rows.length > shown && <button className="secondary wide" onClick={() => setShown(shown + PAGE)}>Show more</button>}

      {editing?.kind === 'sleep' && <SleepForm night={editing.night} initial={editing.rec} onClose={() => setEditing(null)} />}
      {editing?.kind === 'import' && <ImportModal onClose={() => setEditing(null)} />}
      {editing?.kind === 'activity' && <ActivityForm date={editing.date} initial={editing.rec} onClose={() => setEditing(null)} />}
    </div>
  );
}

function NightCard({
  row, expanded, onToggle, onEditLog, onEditSleep, onEditActivity,
}: {
  row: NightRow;
  expanded: boolean;
  onToggle: () => void;
  onEditLog: () => void;
  onEditSleep: () => void;
  onEditActivity: (a?: Activity) => void;
}) {
  const s = row.sleep;
  const l = row.log;
  return (
    <li className={`card night-card ${expanded ? 'expanded' : ''}`}>
      <button className="night-summary" onClick={onToggle} aria-expanded={expanded}>
        <div className="night-title">
          <strong>{formatNight(row.night)}</strong>
          <span className="tags">
            {row.workoutKnown
              ? <span className={`badge ${row.intensity}`}>{INTENSITY_LABEL[row.intensity]}</span>
              : <span className="badge unknown">Workout ?</span>}
            {row.standardDrinks == null
              ? <span className="badge unknown">Drinks ?</span>
              : <span className={`badge ${row.standardDrinks > 0 ? 'drinks' : 'dry'}`}>{row.standardDrinks > 0 ? `${row.standardDrinks} drinks` : 'No alcohol'}</span>}
            {l?.lateCaffeine && <span className="badge tag">Caffeine</span>}
            {l?.sick && <span className="badge tag">Sick</span>}
            {l?.stress && l.stress >= 4 && <span className="badge tag">Stress {l.stress}</span>}
          </span>
        </div>
        <div className="night-metrics">
          {s ? (
            <>
              <span className="score">{s.sleepScore ?? '–'}</span>
              <span className="muted small">{minutesToHm(s.totalSleepMin)}<br />HRV {s.hrvMs ?? '–'}</span>
            </>
          ) : <span className="muted small">No sleep data</span>}
        </div>
      </button>

      {expanded && (
        <div className="night-detail">
          {s && (
            <p className="small">
              Deep {s.deepMin ?? '–'}m · REM {s.remMin ?? '–'}m · Awake {s.awakeMin ?? '–'}m · RHR {s.restingHr ?? '–'}
              {s.bedtime && <> · {s.bedtime}–{s.wakeTime ?? '?'}</>}
              <span className="muted"> ({s.source})</span>
            </p>
          )}
          {row.activities.map((a) => (
            <button key={a.id} className="activity-line" onClick={() => onEditActivity(a)}>
              <span className={`badge ${activityIntensity(a)}`}>{activityIntensity(a)}</span>
              {a.startTime && <span className="muted">{a.startTime}</span>} {a.type} · {a.durationMin} min
              {a.aerobicTE != null && <span className="muted"> · TE {a.aerobicTE}</span>}
              {a.trainingLoad != null && <span className="muted"> · load {a.trainingLoad}</span>}
            </button>
          ))}
          {l && l.drinks.length > 0 && (
            <p className="small">{l.drinks.map((d) => `${d.count}× ${d.label}`).join(', ')}{l.lastDrinkTime && ` · last at ${l.lastDrinkTime}`}</p>
          )}
          {l?.notes && <p className="small muted">“{l.notes}”</p>}
          <div className="detail-actions">
            <button className="secondary" onClick={onEditLog}>{l ? 'Edit drinks' : 'Log drinks'}</button>
            <button className="secondary" onClick={onEditSleep}>{s ? 'Edit sleep' : 'Add sleep'}</button>
            <button className="secondary" onClick={() => onEditActivity()}>Add workout</button>
          </div>
        </div>
      )}
    </li>
  );
}
