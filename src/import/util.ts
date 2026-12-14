import { toISODate } from '../model/dates';
import type { ISODate } from '../model/types';

const pad = (n: number) => String(n).padStart(2, '0');

/** Number from a JSON value or CSV cell ("1,234", "--", "" → undefined). */
export function num(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string') return undefined;
  const s = v.trim().replace(/,/g, '');
  if (s === '' || s === '--' || s.toLowerCase() === 'null') return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

export const round = (v: number | undefined, dp = 0) => (v == null ? undefined : Math.round(v * 10 ** dp) / 10 ** dp);

/**
 * Duration text → minutes. Handles "7h 32min", "7h 32m", "1:02:03", "45:12", "45:12.3".
 * A bare number is taken as minutes.
 */
export function durationToMin(v: unknown): number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return undefined;
  const s = v.trim().toLowerCase();
  const hm = /^(?:(\d+)\s*h(?:rs?|ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?$/.exec(s);
  if (hm && (hm[1] || hm[2])) return Number(hm[1] ?? 0) * 60 + Number(hm[2] ?? 0);
  const parts = s.split(':').map(Number);
  if (parts.length >= 2 && parts.every((p) => Number.isFinite(p))) {
    const [a, b, c] = parts;
    return parts.length === 3 ? a * 60 + b + c / 60 : a + b / 60; // h:m:s or m:s
  }
  return num(s);
}

/** "10:45 PM", "22:45", "22:45:10" → "22:45" */
export function clockToHHMM(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i.exec(v.trim());
  if (!m) return undefined;
  let h = Number(m[1]);
  const ap = m[3]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  return h < 24 ? `${pad(h)}:${m[2]}` : undefined;
}

/**
 * A timestamp Garmin calls GMT: epoch ms, or "2024-01-01T22:51:00.0" with no zone → treated as UTC.
 * Returned as a Date (real instant).
 */
export function gmtToDate(v: unknown): Date | undefined {
  if (typeof v === 'number') return new Date(v);
  if (typeof v !== 'string' || !v.trim()) return undefined;
  let s = v.trim().replace(' ', 'T');
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/**
 * Garmin "local" timestamps are wall-clock time stored as if it were UTC
 * (epoch ms, or a zone-less string). Returns local date + HH:MM without shifting.
 */
export function wallClock(v: unknown): { date: ISODate; time: string } | undefined {
  if (typeof v === 'number') {
    const d = new Date(v);
    return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
  }
  if (typeof v !== 'string') return undefined;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})/.exec(v.trim());
  if (m) return { date: m[1], time: `${pad(Number(m[2]))}:${m[3]}` };
  return undefined;
}

/** Instant → this device's local date + HH:MM. */
export function toLocal(d: Date): { date: ISODate; time: string } {
  return { date: toISODate(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** "running" / "strength_training" / {typeKey: "trail_running"} → "Running" / "Strength Training" / "Trail Running" */
export function prettyType(v: unknown): string {
  const raw = typeof v === 'object' && v ? (v as Record<string, unknown>).typeKey : v;
  if (typeof raw !== 'string' || !raw.trim()) return 'Workout';
  return raw.trim().replace(/[_-]+/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

/** CSV rows → objects keyed by lower-cased, trimmed header. */
export function csvObjects(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const [head, ...body] = parseCsv(text);
  if (!head) return { headers: [], rows: [] };
  const headers = head.map((h) => h.trim().toLowerCase());
  return { headers, rows: body.map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()]))) };
}

/** First present column among aliases. */
export function pick(row: Record<string, string>, aliases: string[]): string | undefined {
  for (const a of aliases) if (row[a] != null && row[a] !== '') return row[a];
  return undefined;
}

/** Accepts "2024-05-01", "2024-05-01 06:30:12", "5/1/2024", "May 1, 2024". */
export function looseDate(v: string | undefined): ISODate | undefined {
  if (!v) return undefined;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
  if (us) return `${us[3]}-${pad(Number(us[1]))}-${pad(Number(us[2]))}`;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : toISODate(d);
}
