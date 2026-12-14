import type { Finding, Outcome } from '../../analysis/insights';
import { linear } from './scale';

const VERDICT: Record<Finding['verdict'], string> = { clear: 'Clear', possible: 'Possible', unclear: 'Not clear yet' };

/**
 * One row per factor: its estimated effect (dot) and 95% range (line) around zero.
 * Colour says better/worse; the same thing is written in words and numbers beside it.
 */
export function ForestPlot({ findings, outcome }: { findings: Finding[]; outcome: Outcome }) {
  const extent = Math.max(...findings.flatMap((f) => [Math.abs(f.effect.lo), Math.abs(f.effect.hi), Math.abs(f.effect.value)]).filter(Number.isFinite), 1);
  const pct = linear(-extent, extent, 4, 96);
  return (
    <figure className="viz forest">
      <div className="viz-legend" aria-hidden>
        <span><i className="key better" /> Better {outcome.short}</span>
        <span><i className="key worse" /> Worse {outcome.short}</span>
        <span><i className="key none" /> Not clear yet</span>
      </div>
      <ul className="forest-rows">
        {findings.map((f) => {
          const finite = Number.isFinite(f.effect.lo);
          return (
            <li key={f.id} className={`forest-row ${f.direction}`}>
              <div className="forest-label">
                <span>{f.label}</span>
                <small>{VERDICT[f.verdict]} · {f.nights} nights</small>
              </div>
              <div className="forest-track" aria-hidden>
                <span className="forest-zero" style={{ left: `${pct(0)}%` }} />
                {finite && <span className={`forest-ci ${f.direction}`} style={{ left: `${pct(f.effect.lo)}%`, width: `${pct(f.effect.hi) - pct(f.effect.lo)}%` }} />}
                <span className={`forest-dot ${f.direction}`} style={{ left: `${pct(f.effect.value)}%` }} />
              </div>
              <div className="forest-value">
                <strong>{outcome.formatDelta(f.effect.value)}</strong>
                {finite && <small>{outcome.formatDelta(f.effect.lo).replace(/ \w+$/, '')} to {outcome.formatDelta(f.effect.hi).replace(/ \w+$/, '')}</small>}
              </div>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
