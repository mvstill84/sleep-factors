import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { checkinStatus } from '../../data/checkin';
import { db } from '../../data/db';
import { checkinNight, formatNight, minutesToHm, toISODate } from '../../model/dates';
import { INTENSITY_LABEL, dayIntensity } from '../../model/intensity';
import { totalStandardDrinks } from '../../model/drinks';
import type { ISODate } from '../../model/types';
import { useSettings } from '../hooks';
import { InstallBanner } from '../InstallHelp';
import { CheckIn } from './CheckIn';

function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function TodayScreen({ onOpenDrinks }: { onOpenDrinks: (night: ISODate) => void }) {
  const latest = checkinNight();
  const [night, setNight] = useState<ISODate>(latest);
  const [editing, setEditing] = useState(false);
  const settings = useSettings();

  const status = useLiveQuery(() => checkinStatus(latest), [latest]);
  const current = useLiveQuery(async () => ({
    log: await db.logs.get(night),
    sleep: await db.sleep.get(night),
    acts: await db.activities.where('date').equals(night).toArray(),
  }), [night]);
  if (!status || !current) return null;

  const checkedIn = current.log?.checkedInAt != null;
  const showForm = !checkedIn || editing;
  const isLatest = night === latest;
  const intensity = current.acts.length ? dayIntensity(current.acts) : current.log?.workout;
  const std = current.log ? totalStandardDrinks(current.log.drinks, settings.standardDrinkGrams) : undefined;

  return (
    <div className="screen">
      <div className="today-head">
        <h2>{isLatest ? `${greeting()} 👋` : 'Catching up'}</h2>
        <p className="muted small">{isLatest ? 'Last night' : 'Night of'} · {formatNight(night)}</p>
        {!isLatest && <button className="link-btn" onClick={() => { setNight(latest); setEditing(false); }}>← Back to last night</button>}
      </div>

      {showForm ? (
        <CheckIn
          key={night}
          night={night}
          onSaved={() => {
            setEditing(false);
            // After catching up on an old night, go to the next missed one, else back to last night.
            const next = status.missed.find((n) => n !== night);
            if (!isLatest) setNight(next ?? latest);
          }}
          onOpenDrinkDetails={() => onOpenDrinks(night)}
        />
      ) : (
        <>
          <section className="card done-card">
            <div className="done-check" aria-hidden>✓</div>
            <div>
              <strong>All set for {isLatest ? 'last night' : formatNight(night)}</strong>
              <p className="small muted">
                Sleep {current.sleep?.sleepScore ?? '–'}{current.sleep?.totalSleepMin != null && ` · ${minutesToHm(current.sleep.totalSleepMin)}`}
                {' · '}{intensity ? INTENSITY_LABEL[intensity] : 'Workout ?'}
                {' · '}{std == null ? 'Drinks ?' : std === 0 ? 'No alcohol' : `${std} drinks`}
              </p>
            </div>
            <button className="secondary" onClick={() => setEditing(true)}>Edit</button>
          </section>
          {status.streak > 1 && <p className="streak">🔥 {status.streak} nights in a row</p>}
        </>
      )}

      {!showForm && status.missed.length > 0 && (
        <section className="card">
          <h2>Missed nights</h2>
          <p className="muted small">Fill these in while you still remember. Each one takes a few seconds.</p>
          <div className="chips">
            {status.missed.map((n) => (
              <button key={n} className="chip" onClick={() => setNight(n)}>{formatNight(n)}</button>
            ))}
          </div>
        </section>
      )}

      {!showForm && <InstallBanner />}

      {!showForm && (
        <section className="card">
          <h2>Drinking tonight?</h2>
          <p className="muted small">Optional: log as you go tonight, and tomorrow's check-in will already have it.</p>
          <button className="secondary" onClick={() => onOpenDrinks(toISODate(new Date()))}>Log tonight's drinks</button>
        </section>
      )}
    </div>
  );
}
