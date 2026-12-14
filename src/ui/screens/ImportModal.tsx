import { useState, type DragEvent } from 'react';
import { applyImport, findConflicts, type ImportConflicts, type ImportOutcome } from '../../import/apply';
import { parseGarminFiles, type FileKind, type ImportBatch } from '../../import/garmin';
import { readImportFiles } from '../../import/read';
import { formatRange } from '../../model/dates';
import { Modal, Toggle } from '../components';

type Step =
  | { name: 'pick' }
  | { name: 'reading'; label: string; fraction: number }
  | { name: 'preview'; batch: ImportBatch; conflicts: ImportConflicts; unsupported: string[] }
  | { name: 'done'; outcome: ImportOutcome };

const KIND_LABEL: Record<FileKind, string> = {
  sleep: 'Sleep',
  activities: 'Workouts',
  'daily-summary': 'Resting HR',
  hrv: 'HRV',
  'activities-csv': 'Workouts (CSV)',
  'sleep-csv': 'Sleep (CSV)',
};

export function ImportModal({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<Step>({ name: 'pick' });
  const [error, setError] = useState<string | null>(null);
  const [removeDemo, setRemoveDemo] = useState(true);
  const [overwriteManual, setOverwriteManual] = useState(false);
  const [dragging, setDragging] = useState(false);

  const handleFiles = async (list: FileList | File[] | null) => {
    const files = list ? [...list] : [];
    if (!files.length) return;
    setError(null);
    setStep({ name: 'reading', label: files[0].name, fraction: 0 });
    try {
      const { entries, unsupported } = await readImportFiles(files, (label, fraction) => setStep({ name: 'reading', label, fraction }));
      const batch = parseGarminFiles(entries);
      if (!batch.sleep.length && !batch.activities.length) {
        setError(`Nothing usable found in ${files.map((f) => f.name).join(', ')}. ${batch.warnings.join(' ')}`.trim());
        setStep({ name: 'pick' });
        return;
      }
      setStep({ name: 'preview', batch, conflicts: await findConflicts(batch), unsupported });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read those files.');
      setStep({ name: 'pick' });
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void handleFiles(e.dataTransfer.files);
  };

  return (
    <Modal title="Import from Garmin" onClose={onClose}>
      {error && <div className="notice error" role="alert">{error}</div>}

      {step.name === 'pick' && (
        <>
          <label
            className={`dropzone ${dragging ? 'over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <strong>Choose files or drop them here</strong>
            <span className="muted small">Garmin export .zip, activities .csv, or .json files from the export</span>
            <input type="file" multiple accept=".zip,.json,.csv,application/zip,application/json,text/csv" onChange={(e) => handleFiles(e.target.files)} />
          </label>
          <p className="muted small">Files are read on this device and never uploaded anywhere.</p>

          <details className="howto" open>
            <summary>Full history: Garmin data export (best)</summary>
            <ol className="small">
              <li>On a computer, sign in at connect.garmin.com.</li>
              <li>Profile picture → <b>Account Settings</b> → <b>Account Information</b> / <b>Data Management</b> → <b>Export Your Data</b> → <b>Request Data Export</b>.</li>
              <li>Garmin emails a download link, usually within a day or two.</li>
              <li>Download the .zip and drop it here as-is. No need to unzip it.</li>
            </ol>
          </details>
          <details className="howto">
            <summary>Quick: workouts CSV (takes a minute)</summary>
            <ol className="small">
              <li>At connect.garmin.com go to <b>Activities</b> → <b>All Activities</b>.</li>
              <li>Scroll down until every workout you want has loaded (the CSV only includes loaded rows).</li>
              <li>Click <b>Export CSV</b> (top right) and drop the file here.</li>
            </ol>
            <p className="small muted">This adds workouts only. Sleep still comes from the full export, or add it by hand in History.</p>
          </details>
        </>
      )}

      {step.name === 'reading' && (
        <div className="reading">
          <p>Reading {step.label}…</p>
          <div className="progress"><div style={{ width: `${Math.round(step.fraction * 100)}%` }} /></div>
          <p className="muted small">Big exports can take a minute. Only sleep, health and workout summaries are extracted.</p>
        </div>
      )}

      {step.name === 'preview' && (
        <Preview
          {...step}
          removeDemo={removeDemo}
          setRemoveDemo={setRemoveDemo}
          overwriteManual={overwriteManual}
          setOverwriteManual={setOverwriteManual}
          onBack={() => setStep({ name: 'pick' })}
          onImport={async () => {
            const outcome = await applyImport(step.batch, { removeDemo: removeDemo && step.conflicts.demoNights > 0, overwriteManual });
            setStep({ name: 'done', outcome });
          }}
        />
      )}

      {step.name === 'done' && (
        <div>
          <div className="notice" role="status">Import complete.</div>
          <ul className="small result-list">
            <li>{step.outcome.sleepAdded} nights of sleep added, {step.outcome.sleepUpdated} updated</li>
            {step.outcome.sleepKeptManual > 0 && <li>{step.outcome.sleepKeptManual} hand-entered nights kept as they were</li>}
            <li>{step.outcome.activitiesAdded} workouts added, {step.outcome.activitiesUpdated} updated</li>
            {step.outcome.manualWorkoutsReplaced > 0 && <li>{step.outcome.manualWorkoutsReplaced} hand-entered workouts replaced</li>}
          </ul>
          <p className="muted small">Re-importing later is safe: nothing gets duplicated. Next, log your drinks for each night on the Log tab.</p>
          <div className="modal-actions"><button className="primary" onClick={onClose}>Done</button></div>
        </div>
      )}
    </Modal>
  );
}

function Preview({
  batch, conflicts, unsupported, removeDemo, setRemoveDemo, overwriteManual, setOverwriteManual, onBack, onImport,
}: {
  batch: ImportBatch;
  conflicts: ImportConflicts;
  unsupported: string[];
  removeDemo: boolean;
  setRemoveDemo: (v: boolean) => void;
  overwriteManual: boolean;
  setOverwriteManual: (v: boolean) => void;
  onBack: () => void;
  onImport: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const s = batch.stats;
  return (
    <div>
      {s.firstNight && s.lastNight && (
        <p className="small muted">Covers {formatRange(s.firstNight, s.lastNight)}</p>
      )}
      <div className="stat-grid">
        <div className="stat"><span className="stat-value">{s.nights}</span><span className="stat-label">nights of sleep</span></div>
        <div className="stat"><span className="stat-value">{s.workouts}</span><span className="stat-label">workouts</span></div>
      </div>
      <ul className="coverage small">
        <Coverage label="Sleep score" have={s.nightsWithScore} of={s.nights} />
        <Coverage label="Overnight HRV" have={s.nightsWithHrv} of={s.nights} />
        <Coverage label="Resting heart rate" have={s.nightsWithRhr} of={s.nights} />
        <Coverage label="Training Effect on workouts" have={s.workoutsWithTE} of={s.workouts} />
      </ul>

      {batch.warnings.length > 0 && (
        <ul className="warnings small">{batch.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      )}

      {conflicts.demoNights > 0 && (
        <Toggle label="Remove demo data" hint={`${conflicts.demoNights} demo nights would mix with your real data`} checked={removeDemo} onChange={setRemoveDemo} />
      )}
      {(conflicts.manualSleepNights > 0 || conflicts.manualWorkoutDays > 0) && (
        <Toggle
          label="Replace my hand-entered entries"
          hint={`Garmin also has ${conflicts.manualSleepNights} night(s) of sleep and ${conflicts.manualWorkoutDays} workout day(s) you typed in yourself`}
          checked={overwriteManual}
          onChange={setOverwriteManual}
        />
      )}

      <details className="howto">
        <summary>Files used ({batch.files.length}) · ignored ({batch.ignored.length + unsupported.length})</summary>
        <ul className="small file-list">
          {batch.files.map((f) => (
            <li key={f.name}><span className="file-name">{f.name.split('/').pop()}</span> <span className="muted">{f.kinds.map((k) => KIND_LABEL[k]).join(', ')} · {f.records}</span></li>
          ))}
          {unsupported.map((n) => <li key={n} className="muted">{n}: not a supported file type</li>)}
        </ul>
        {batch.ignored.length > 0 && <p className="muted small">{batch.ignored.length} other export files had nothing this app uses.</p>}
      </details>

      <div className="modal-actions">
        <button className="secondary" onClick={onBack} disabled={busy}>Back</button>
        <button className="primary" disabled={busy} onClick={async () => { setBusy(true); try { await onImport(); } finally { setBusy(false); } }}>
          {busy ? 'Importing…' : `Import ${s.nights} nights, ${s.workouts} workouts`}
        </button>
      </div>
    </div>
  );
}

function Coverage({ label, have, of }: { label: string; have: number; of: number }) {
  if (!of) return null;
  const pct = Math.round((have / of) * 100);
  return (
    <li>
      <span>{label}</span>
      <span className={pct >= 80 ? 'ok' : pct > 0 ? 'partial' : 'missing'}>{have ? `${pct}%` : 'not found'}</span>
    </li>
  );
}
