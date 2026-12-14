import { useEffect, useState } from 'react';
import { canPromptInstall, detectPlatform, isStandalone, onInstallAvailabilityChange, promptInstall } from '../pwa';

const DISMISS_KEY = 'sleep-factors:install-dismissed';

function useCanPrompt() {
  const [can, setCan] = useState(canPromptInstall());
  useEffect(() => onInstallAvailabilityChange(() => setCan(canPromptInstall())), []);
  return can;
}

/** Step-by-step instructions for adding the app to the home screen. */
export function InstallSteps() {
  const platform = detectPlatform();
  const canPrompt = useCanPrompt();
  if (isStandalone()) return <p className="small from-garmin">✓ Installed. You're using the home-screen app.</p>;
  return (
    <div className="install-steps small">
      {canPrompt && <button className="primary" onClick={() => promptInstall()}>Install app</button>}
      {platform === 'ios' ? (
        <ol>
          <li>Open this page in <b>Safari</b>.</li>
          <li>Tap the <b>Share</b> button <span aria-hidden>(square with ↑)</span>.</li>
          <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        </ol>
      ) : (
        <ol>
          <li>Open this page in <b>Chrome</b>{platform === 'other' && ' or Edge'}.</li>
          <li>Tap the <b>⋮</b> menu, then <b>Add to Home screen</b> or <b>Install app</b>.</li>
        </ol>
      )}
      <p className="muted">It then opens full-screen from its own icon, works offline, and keeps your data on this device.</p>
    </div>
  );
}

/** Dismissible banner shown in the browser (not once installed). */
export function InstallBanner() {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === '1');
  const [open, setOpen] = useState(false);
  const canPrompt = useCanPrompt();
  if (dismissed || isStandalone()) return null;
  const dismiss = () => { localStorage.setItem(DISMISS_KEY, '1'); setDismissed(true); };
  return (
    <section className="card install-banner">
      <div className="install-head">
        <img src="./icons/icon-192.png" alt="" width={40} height={40} />
        <div>
          <strong>Add to your home screen</strong>
          <p className="small muted">One tap each morning, like a normal app.</p>
        </div>
        <button className="icon-btn small-x" onClick={dismiss} aria-label="Dismiss">✕</button>
      </div>
      {canPrompt && !open ? (
        <button className="primary" onClick={() => promptInstall()}>Install app</button>
      ) : open ? (
        <InstallSteps />
      ) : (
        <button className="secondary" onClick={() => setOpen(true)}>Show me how</button>
      )}
    </section>
  );
}
