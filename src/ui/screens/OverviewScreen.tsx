import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../data/db';
import { Stat } from '../components';

/** Placeholder until the insights engine lands in phase 3: shows how much data there is to analyse. */
export function OverviewScreen() {
  const counts = useLiveQuery(async () => {
    const [sleep, logs, activities] = await Promise.all([db.sleep.toArray(), db.logs.toArray(), db.activities.toArray()]);
    const logged = new Set(logs.map((l) => l.night));
    return {
      sleep: sleep.length,
      logs: logs.length,
      complete: sleep.filter((s) => logged.has(s.night)).length,
      drinkNights: logs.filter((l) => l.drinks.length > 0).length,
      workoutDays: new Set(activities.map((a) => a.date)).size,
    };
  });
  if (!counts) return null;
  const ready = counts.complete >= 21;
  return (
    <div className="screen">
      <section className="card">
        <h2>Your data so far</h2>
        <div className="stat-grid">
          <Stat label="Nights with sleep" value={counts.sleep} />
          <Stat label="Nights logged" value={counts.logs} />
          <Stat label="Workout days" value={counts.workoutDays} />
          <Stat label="Drinking nights" value={counts.drinkNights} />
        </div>
      </section>
      <section className="card">
        <h2>Insights</h2>
        <p className="muted">
          {ready
            ? `${counts.complete} nights have both sleep data and a drinks log — enough to start comparing. Charts and comparisons are coming next.`
            : `${counts.complete} of 21 nights needed with both sleep data and a drinks log. Keep logging each evening — comparisons unlock at 3 weeks.`}
        </p>
        <div className="progress" aria-hidden><div style={{ width: `${Math.min(100, (counts.complete / 21) * 100)}%` }} /></div>
      </section>
    </div>
  );
}
