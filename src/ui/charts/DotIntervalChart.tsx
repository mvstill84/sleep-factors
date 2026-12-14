import { useState } from 'react';
import type { Group, Outcome } from '../../analysis/insights';
import { domainOf, linear, niceTicks } from './scale';

const W = 340;
const H = 200;
const M = { l: 38, r: 10, t: 18, b: 40 };

/**
 * Average per group with its 95% range (dot + interval), against a dashed baseline.
 * One series, so no legend; the title says what is plotted. Tap a column for details.
 */
export function DotIntervalChart({ groups, outcome, reference, title }: {
  groups: Group[];
  outcome: Outcome;
  reference?: { label: string; value: number };
  title: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const [table, setTable] = useState(false);

  const values = groups.flatMap((g) => (g.est ? [g.est.value, g.est.lo, g.est.hi] : []));
  if (reference) values.push(reference.value);
  const [d0, d1] = domainOf(values);
  const y = linear(d0, d1, H - M.b, M.t);
  const band = (W - M.l - M.r) / groups.length;
  const cx = (i: number) => M.l + band * (i + 0.5);
  const ticks = niceTicks(d0, d1);

  // Direct-label only the group furthest from the baseline (selective labelling).
  const ref = reference?.value;
  const labelled = ref == null ? undefined : groups
    .filter((g) => g.est)
    .sort((a, b) => Math.abs(b.est!.value - ref) - Math.abs(a.est!.value - ref))[0]?.key;

  const activeGroup = groups.find((g) => g.key === active);
  const activeIdx = groups.findIndex((g) => g.key === active);

  return (
    <figure className="viz">
      <div className="viz-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} className="viz-grid" />
              <text x={M.l - 6} y={y(t)} className="viz-tick" textAnchor="end" dominantBaseline="middle">{outcome.tick(t)}</text>
            </g>
          ))}
          {activeIdx >= 0 && <rect x={M.l + band * activeIdx + 2} y={M.t - 8} width={band - 4} height={H - M.b - M.t + 8} rx={6} className="viz-hover" />}
          {reference && (
            <g>
              <line x1={M.l} x2={W - M.r} y1={y(reference.value)} y2={y(reference.value)} className="viz-ref" />
              <text x={W - M.r} y={y(reference.value) - 5} textAnchor="end" className="viz-ref-label">{reference.label} {outcome.format(reference.value)}</text>
            </g>
          )}
          {groups.map((g, i) => (
            <g key={g.key}>
              {g.est ? (
                <>
                  {Number.isFinite(g.est.lo) && <line x1={cx(i)} x2={cx(i)} y1={y(g.est.lo)} y2={y(g.est.hi)} className="viz-ci" />}
                  <circle cx={cx(i)} cy={y(g.est.value)} r={5} className="viz-dot" />
                  {g.key === labelled && (
                    <text x={cx(i) + 9} y={y(g.est.value)} dominantBaseline="middle" className="viz-value">{outcome.format(g.est.value)}</text>
                  )}
                </>
              ) : (
                <text x={cx(i)} y={(M.t + H - M.b) / 2} textAnchor="middle" className="viz-tick">{g.values.length ? 'few' : '–'}</text>
              )}
              <text x={cx(i)} y={H - M.b + 16} textAnchor="middle" className="viz-cat">{g.label}</text>
              <text x={cx(i)} y={H - M.b + 31} textAnchor="middle" className="viz-tick">{g.values.length} night{g.values.length === 1 ? '' : 's'}</text>
              <rect
                x={M.l + band * i} y={0} width={band} height={H} fill="transparent"
                tabIndex={0} role="button" aria-label={summary(g, outcome)}
                onPointerEnter={() => setActive(g.key)} onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(g.key)} onBlur={() => setActive(null)}
                onClick={() => setActive(g.key)}
              />
            </g>
          ))}
        </svg>
        {activeGroup && (
          <div className="viz-tooltip" style={{ left: `${Math.min(80, Math.max(20, (cx(activeIdx) / W) * 100))}%` }} role="status">
            <strong>{activeGroup.est ? outcome.format(activeGroup.est.value) : 'Not enough nights'}</strong>
            <span>{activeGroup.label}</span>
            {activeGroup.est && Number.isFinite(activeGroup.est.lo) && <span className="muted">range {outcome.format(activeGroup.est.lo)}–{outcome.format(activeGroup.est.hi)}</span>}
            <span className="muted">{activeGroup.values.length} nights</span>
          </div>
        )}
      </div>
      <button className="link-btn small" onClick={() => setTable(!table)}>{table ? 'Hide table' : 'Show as table'}</button>
      {table && (
        <table className="viz-table">
          <thead><tr><th>{title}</th><th>Average</th><th>95% range</th><th>Nights</th></tr></thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key}>
                <td>{g.label}</td>
                <td>{g.est ? outcome.format(g.est.value) : '–'}</td>
                <td>{g.est && Number.isFinite(g.est.lo) ? `${outcome.format(g.est.lo)}–${outcome.format(g.est.hi)}` : '–'}</td>
                <td>{g.values.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </figure>
  );
}

function summary(g: Group, o: Outcome) {
  return g.est ? `${g.label}: average ${o.format(g.est.value)} over ${g.values.length} nights` : `${g.label}: not enough nights`;
}
