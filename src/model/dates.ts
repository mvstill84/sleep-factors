import type { ISODate } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toISODate(parseISODate(value)) === value;
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

/** Garmin labels a sleep by the date you woke up; we key it by the evening before. */
export function nightFromWakeDate(wakeDate: ISODate): ISODate {
  return addDays(wakeDate, -1);
}

/**
 * Which evening the logger should open on. Before the cutoff hour (default 2pm)
 * you're most likely logging last night; after it, tonight.
 */
export function defaultLogNight(now: Date = new Date(), cutoffHour = 14): ISODate {
  const today = toISODate(now);
  return now.getHours() < cutoffHour ? addDays(today, -1) : today;
}

/**
 * The most recent night that has finished: normally last night, but between
 * midnight and 4am you haven't slept yet, so it's the night before that.
 */
export function checkinNight(now: Date = new Date()): ISODate {
  const today = toISODate(now);
  return addDays(today, now.getHours() < 4 ? -2 : -1);
}

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/** e.g. "Sat, Dec 13 → Sun" */
export function formatNight(night: ISODate): string {
  return `${dateFmt.format(parseISODate(night))} → ${dayFmt.format(parseISODate(addDays(night, 1)))}`;
}

/** Friendly label relative to today: "Tonight", "Last night", or the date. */
export function relativeNightLabel(night: ISODate, now: Date = new Date()): string {
  const today = toISODate(now);
  if (night === today) return 'Tonight';
  if (night === addDays(today, -1)) return 'Last night';
  return formatNight(night);
}

export function minutesToHm(min: number | undefined): string {
  if (min == null || Number.isNaN(min)) return '–';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}h ${pad(m)}m`;
}

/** Minutes after midnight for "HH:MM"; undefined if malformed. */
export function timeToMinutes(hhmm: string | undefined): number | undefined {
  if (!hhmm) return undefined;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return undefined;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToTime(total: number): string {
  const t = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

const shortFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** e.g. "Nov 30, 2026 – Dec 1, 2026" */
export function formatRange(from: ISODate, to: ISODate): string {
  return from === to ? shortFmt.format(parseISODate(from)) : `${shortFmt.format(parseISODate(from))} – ${shortFmt.format(parseISODate(to))}`;
}
