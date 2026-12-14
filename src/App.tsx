import { useState } from 'react';
import type { ISODate } from './model/types';
import { HistoryScreen } from './ui/screens/HistoryScreen';
import { LogScreen } from './ui/screens/LogScreen';
import { OverviewScreen } from './ui/screens/OverviewScreen';
import { SettingsScreen } from './ui/screens/SettingsScreen';
import { TodayScreen } from './ui/screens/TodayScreen';

type Tab = 'today' | 'history' | 'insights' | 'settings';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'Today', icon: '☀️' },
  { id: 'history', label: 'History', icon: '📅' },
  { id: 'insights', label: 'Insights', icon: '📈' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('today');
  /** When set, the detailed drinks editor is open for this night. */
  const [drinksNight, setDrinksNight] = useState<ISODate | null>(null);

  if (drinksNight) {
    return (
      <div className="app">
        <header className="app-header">
          <button className="link-btn back" onClick={() => setDrinksNight(null)}>‹ Back</button>
          <span className="muted small">Drinks & details</span>
        </header>
        <main><LogScreen night={drinksNight} onNightChange={setDrinksNight} onSaved={() => setDrinksNight(null)} /></main>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Sleep Factors</h1>
        <span className="muted small">{TABS.find((t) => t.id === tab)?.label}</span>
      </header>
      <main>
        {tab === 'today' && <TodayScreen onOpenDrinks={setDrinksNight} />}
        {tab === 'history' && <HistoryScreen onOpenLog={setDrinksNight} />}
        {tab === 'insights' && <OverviewScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <span aria-hidden>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
