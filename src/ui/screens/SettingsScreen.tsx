import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { BackupError, exportBackup, importBackup } from '../../data/backup';
import { loadDemoData } from '../../data/demo';
import { clearAll, clearDemo, countDemo, saveSettings } from '../../data/repo';
import { defaultLogNight, toISODate } from '../../model/dates';
import { STANDARD_DRINK_OPTIONS } from '../../model/drinks';
import { Field, Segmented } from '../components';
import { useSettings } from '../hooks';
import { ImportModal } from './ImportModal';
import { InstallSteps } from '../InstallHelp';
import { isStoragePersisted, requestPersistentStorage } from '../../pwa';

export function SettingsScreen() {
  const settings = useSettings();
  const demoCount = useLiveQuery(() => countDemo(), [], 0);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const persisted = useLiveQuery(() => isStoragePersisted(), [], undefined);

  const doExport = async () => {
    const backup = await exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sleep-factors-backup-${toISODate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage({ text: `Exported ${backup.sleep.length} nights of sleep, ${backup.activities.length} workouts, ${backup.logs.length} logs.` });
  };

  const doImport = async (file: File) => {
    try {
      if (importMode === 'replace' && !confirm('Replace ALL current data with this backup?')) return;
      const res = await importBackup(JSON.parse(await file.text()), importMode);
      setMessage({ text: `Imported ${res.sleep} sleep records, ${res.activities} workouts, ${res.logs} logs.` });
    } catch (e) {
      setMessage({ text: e instanceof BackupError ? e.message : 'Could not read that file.', error: true });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const customGrams = !STANDARD_DRINK_OPTIONS.some((o) => o.grams === settings.standardDrinkGrams);

  return (
    <div className="screen">
      {message && <div className={`notice ${message.error ? 'error' : ''}`} role="status">{message.text}</div>}

      <section className="card">
        <h2>Install on your phone</h2>
        <InstallSteps />
      </section>

      <section className="card">
        <h2>Garmin data</h2>
        <p className="muted small">Import your sleep and workouts from a Garmin data export or an activities CSV. Re-import any time to add new nights.</p>
        <div className="detail-actions">
          <button className="primary" onClick={() => setImporting(true)}>Import from Garmin</button>
        </div>
      </section>
      {importing && <ImportModal onClose={() => setImporting(false)} />}

      <section className="card">
        <h2>Units</h2>
        <Field label="Drink sizes in">
          <Segmented ariaLabel="Volume unit" value={settings.volumeUnit} onChange={(v) => v && saveSettings({ volumeUnit: v })}
            options={[{ value: 'oz', label: 'US fl oz' }, { value: 'ml', label: 'ml' }]} />
        </Field>
        <Field label="One standard drink =" hint="Grams of pure alcohol. A 12 oz 5% beer is about 14 g.">
          <select
            value={customGrams ? 'custom' : String(settings.standardDrinkGrams)}
            onChange={(e) => e.target.value !== 'custom' && saveSettings({ standardDrinkGrams: Number(e.target.value) })}
          >
            {STANDARD_DRINK_OPTIONS.map((o) => <option key={o.grams} value={o.grams}>{o.label}</option>)}
            {customGrams && <option value="custom">{settings.standardDrinkGrams} g</option>}
          </select>
        </Field>
      </section>

      <section className="card">
        <h2>Demo data</h2>
        <p className="muted small">90 nights of made-up data so you can try the app. Demo data never overwrites your own entries and can be removed any time.</p>
        <div className="detail-actions">
          <button className="secondary" onClick={async () => { const n = await loadDemoData(defaultLogNight()); setMessage({ text: `Loaded ${n} demo nights.` }); }}>
            Load demo data
          </button>
          <button className="secondary" disabled={!demoCount} onClick={async () => { await clearDemo(); setMessage({ text: 'Demo data removed.' }); }}>
            Remove demo data{demoCount ? ` (${demoCount})` : ''}
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Backup</h2>
        <p className="muted small">Your data lives only on this device. Export a backup to keep it safe or move it to another phone.</p>
        <p className="small">
          {persisted
            ? <span className="from-garmin">✓ Storage protected: the browser won't clear it to save space.</span>
            : <>
                <span className="muted">Storage not protected yet. Installing the app usually fixes this. </span>
                <button className="link-btn" onClick={async () => setMessage({ text: (await requestPersistentStorage()) ? 'Storage is now protected.' : 'The browser said no. Install the app, or export backups now and then.' })}>Ask again</button>
              </>}
        </p>
        <div className="detail-actions">
          <button className="secondary" onClick={doExport}>Export backup</button>
        </div>
        <Field label="When importing">
          <Segmented ariaLabel="Import mode" value={importMode} onChange={(v) => v && setImportMode(v)}
            options={[{ value: 'merge', label: 'Merge with current' }, { value: 'replace', label: 'Replace everything' }]} />
        </Field>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
      </section>

      <section className="card">
        <h2>Danger zone</h2>
        <button className="danger" onClick={async () => {
          if (confirm('Delete all sleep, workout and drink data from this browser? This cannot be undone.')) {
            await clearAll();
            setMessage({ text: 'All data deleted.' });
          }
        }}>Delete all data</button>
      </section>

      <p className="muted small center">Sleep Factors v0.1 · Nothing leaves your device.</p>
    </div>
  );
}
