import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import {
  MIN_COMPARE, MIN_MODEL_NIGHTS, OUTCOMES, allElseEqual, byDrinks, byIntensity, grid, outcomeById, simpleComparisons, toPoints,
  type Finding, type Outcome, type OutcomeId,
} from '../../analysis/insights';
import { db } from '../../data/db';
import { addDays, toISODate } from '../../model/dates';
import { buildNightRows } from '../../model/join';
import { DotIntervalChart } from '../charts/DotIntervalChart';
import { ForestPlot } from '../charts/ForestPlot';
import { Heatmap } from '../charts/Heatmap';
import { Chips } from '../components';
import { useSettings } from '../hooks';

const MIN_ANY = 10;
const CHIP_LABEL: Record<OutcomeId, string> = { score: 'Score', time: 'Time asleep', hrv: 'HRV', rhr: 'Resting HR' };
type Period = 'all' | '90' | '30';

export function InsightsScreen() {
  const settings = useSettings();
  const data = useLiveQuery(async () => ({
    sleep: await db.sleep.toArray(),
    activities: await db.activities.toArray(),
    logs: await db.logs.toArray(),
  }));
  const [outcomeId, setOutcomeId] = useState<OutcomeId>('score');
  const [period, setPeriod] = useState<Period>('all');

  const rows = useMemo(() => {
    if (!data) return [];
    const all = buildNightRows(data.sleep, data.activities, data.logs, settings.standardDrinkGrams);
    if (period === 'all') return all;
    const from = addDays(toISODate(new Date()), -Number(period));
    return all.filter((r) => r.night >= from);
  }, [data, settings.standardDrinkGrams, period]);

  const available = useMemo(
    () => OUTCOMES.filter((o) => rows.filter((r) => r.sleep && o.get(r.sleep) != null).length >= MIN_ANY),
    [rows],
  );
  const outcome = available.find((o) => o.id === outcomeId) ?? available[0] ?? outcomeById('score');
  const points = useMemo(() => toPoints(rows, outcome), [rows, outcome]);
  const usable = points.filter((p) => p.drinks != null);

  if (!data) return null;
  const demo = data.sleep.some((s) => s.source === 'demo');

  return (
    <div className="screen insights">
      {demo && <div className="notice small">Showing demo data. Remove it in Settings once you have your own nights.</div>}

      <div className="filters">
        {available.length > 1 && (
          <Chips<OutcomeId> ariaLabel="Measure" allowClear={false} value={outcome.id} onChange={(v) => v && setOutcomeId(v)}
            options={available.map((o) => ({ value: o.id, label: CHIP_LABEL[o.id] }))} />
        )}
        <Chips<Period> ariaLabel="Period" allowClear={false} value={period} onChange={(v) => v && setPeriod(v)}
          options={[{ value: 'all', label: 'All time' }, { value: '90', label: '90 days' }, { value: '30', label: '30 days' }]} />
      </div>

      {usable.length < MIN_ANY ? (
        <Progress have={usable.length} need={MIN_ANY} title="Insights start after 10 nights"
          text="Nights need sleep data and a drinks answer. Do the morning check-in each day and they'll add up quickly." />
      ) : (
        <Results points={points} outcome={outcome} />
      )}

      <details className="card howto-read">
        <summary>How to read this</summary>
        <ul className="small">
          <li><b>Ranges</b> are 95% intervals: the true effect is very likely somewhere inside. More nights make them narrower.</li>
          <li><b>Clear</b> means the whole range is on one side of zero. <b>Possible</b> means it leans one way but could still be chance. <b>Not clear yet</b> means there's no telling so far.</li>
          <li><b>All else equal</b> estimates each factor while holding the others fixed, so a big Saturday run isn't blamed for the beers that followed it.</li>
          <li>This shows patterns in your own data, not proof of cause, and it won't apply to anyone else.</li>
        </ul>
      </details>
    </div>
  );
}

function Results({ points, outcome }: { points: ReturnType<typeof toPoints>; outcome: Outcome }) {
  const model = useMemo(() => allElseEqual(points, outcome), [points, outcome]);
  const simple = useMemo(() => simpleComparisons(points, outcome), [points, outcome]);
  const drinkGroups = useMemo(() => byDrinks(points.filter((p) => p.drinks != null)), [points]);
  const workoutGroups = useMemo(() => byIntensity(points.filter((p) => p.intensity != null)), [points]);
  const g = useMemo(() => grid(points), [points]);
  const modelNights = points.filter((p) => p.drinks != null && p.intensity != null).length;

  return (
    <>
      <section className="card">
        <h2>What affects your {outcome.label.toLowerCase()}</h2>
        {model ? (
          <>
            <p className="muted small">Each factor's effect on a night's {outcome.short}, all else equal. Based on {model.n} nights.</p>
            <ForestPlot findings={model.findings} outcome={outcome} />
            {model.skipped.length > 0 && <p className="muted small">Not enough nights yet to judge: {model.skipped.join(', ').toLowerCase()}.</p>}
          </>
        ) : (
          <Progress have={modelNights} need={MIN_MODEL_NIGHTS} title="Unlocks at 3 weeks"
            text="Needs nights with sleep, drinks and workout all known. Until then, the simple comparisons below give a first look." />
        )}
      </section>

      <section className="card">
        <h2>🍺 Alcohol</h2>
        <Headlines findings={simple.alcohol} outcome={outcome} versus="alcohol-free nights" empty={`Needs ${MIN_COMPARE} alcohol-free nights and ${MIN_COMPARE} nights with drinks.`} />
        <DotIntervalChart
          title="Drinks the night before"
          groups={drinkGroups}
          outcome={outcome}
          reference={simple.alcoholFreeMean ? { label: 'Alcohol-free avg', value: simple.alcoholFreeMean.value } : undefined}
        />
      </section>

      <section className="card">
        <h2>🏃 Workouts</h2>
        <Headlines findings={simple.workouts} outcome={outcome} versus="rest days" empty={`Needs ${MIN_COMPARE} rest days and ${MIN_COMPARE} days of a workout type.`} />
        <DotIntervalChart
          title="Workout that day"
          groups={workoutGroups}
          outcome={outcome}
          reference={simple.restMean ? { label: 'Rest-day avg', value: simple.restMean.value } : undefined}
        />
      </section>

      {g.overall != null && (
        <section className="card">
          <h2>Workouts and drinks together</h2>
          <p className="muted small">Average {outcome.short} for each combination, compared with your overall average. Tap a square for details.</p>
          <Heatmap cells={g.cells} overall={g.overall} outcome={outcome} />
        </section>
      )}
    </>
  );
}

function Headlines({ findings, outcome, versus, empty }: { findings: Finding[]; outcome: Outcome; versus: string; empty: string }) {
  if (!findings.length) return <p className="muted small">{empty}</p>;
  return (
    <div className="headlines">
      {findings.map((f) => (
        <div key={f.id} className={`headline ${f.direction}`}>
          <span className="headline-value">{f.verdict === 'unclear' ? '≈' : outcome.formatDelta(f.effect.value)}</span>
          <span className="small">
            {f.label} vs {versus}
            <br />
            <span className="muted">{f.verdict === 'clear' ? 'Clear' : f.verdict === 'possible' ? 'Possible' : 'No clear difference yet'} · {f.nights} nights</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function Progress({ have, need, title, text }: { have: number; need: number; title: string; text: string }) {
  return (
    <div className="progress-card">
      <strong>{title}</strong>
      <p className="muted small">{text}</p>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={have}>
        <div style={{ width: `${Math.min(100, (have / need) * 100)}%` }} />
      </div>
      <p className="small">{have} of {need} nights</p>
    </div>
  );
}
