import { useState } from 'react';
import { GRID_DRINKS, INTENSITY_ORDER, MIN_GROUP, type GridCell, type Outcome } from '../../analysis/insights';

/**
 * Workout × drinks grid. Each cell is the average for that combination, shown as a
 * difference from your overall average: blue = better, red = worse, gray = about the same.
 */
export function Heatmap({ cells, overall, outcome }: { cells: GridCell[]; overall: number; outcome: Outcome }) {
  const [active, setActive] = useState<GridCell | null>(null);
  const scale = Math.max(outcome.meaningful, ...cells.map((c) => Math.abs(c.delta ?? 0)));

  const fill = (c: GridCell) => {
    if (c.delta == null) return undefined;
    const better = (c.delta > 0) === outcome.higherIsBetter;
    const pct = Math.round(Math.min(1, Math.abs(c.delta) / scale) * 100);
    return { background: `color-mix(in oklab, var(${better ? '--viz-better' : '--viz-worse'}) ${pct}%, var(--viz-neutral))` };
  };

  return (
    <figure className="viz">
      <div className="heatmap" role="grid" aria-label={`${outcome.label} by workout and drinks, compared with your average`}>
        <div className="hm-corner" role="columnheader"><small>Workout ↓ / Drinks →</small></div>
        {GRID_DRINKS.map((d) => <div key={d.key} className="hm-col" role="columnheader">{d.label}</div>)}
        {INTENSITY_ORDER.map((row) => (
          <div key={row.key} className="hm-row" role="row">
            <div className="hm-rowhead" role="rowheader">{row.label}</div>
            {GRID_DRINKS.map((d) => {
              const c = cells.find((x) => x.intensity === row.key && x.drinks === d.key)!;
              const empty = c.mean == null;
              return (
                <button
                  key={d.key}
                  role="gridcell"
                  className={`hm-cell ${empty ? 'empty' : ''} ${active === c ? 'active' : ''}`}
                  style={fill(c)}
                  onClick={() => setActive(c)}
                  onFocus={() => setActive(c)}
                  aria-label={empty ? `${row.label}, ${d.label} drinks: ${c.n} nights, not enough` : `${row.label}, ${d.label} drinks: ${outcome.formatDelta(c.delta!)} versus your average, ${c.n} nights`}
                >
                  {empty ? <small>{c.n ? `${c.n} night${c.n > 1 ? 's' : ''}` : '–'}</small> : <>
                    <span>{outcome.formatDelta(c.delta!).replace(/ \w+$/, '')}</span>
                    <small>{c.n} nights</small>
                  </>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="viz-legend">
        <span><i className="key worse" /> Worse</span>
        <span><i className="key none" /> About your average ({outcome.format(overall)})</span>
        <span><i className="key better" /> Better</span>
      </div>
      {active && (
        <p className="small hm-detail" role="status">
          <strong>{active.mean != null ? outcome.format(active.mean) : 'Not enough nights'}</strong>{' '}
          {INTENSITY_ORDER.find((r) => r.key === active.intensity)!.label.toLowerCase()} day, {GRID_DRINKS.find((d) => d.key === active.drinks)!.label.toLowerCase()} drinks · {active.n} nights
          {active.mean == null && ` (needs ${MIN_GROUP})`}
        </p>
      )}
    </figure>
  );
}
