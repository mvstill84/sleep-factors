import { Unzip, UnzipInflate } from 'fflate';
import type { ImportEntry } from './garmin';

const MAX_TEXT_FILE = 300 * 1024 * 1024;

/** Only JSON/CSV can hold what we need; FIT files and nested zips are skipped without decompressing. */
export function wantedInZip(name: string): boolean {
  const n = name.toLowerCase();
  if (n.includes('__macosx/') || n.endsWith('/')) return false;
  return n.endsWith('.json') || n.endsWith('.csv');
}

/** Streams a zip (Garmin exports can be several GB) and decodes only the wanted entries. */
export async function readZip(file: Blob, onProgress?: (fraction: number) => void): Promise<ImportEntry[]> {
  const out: ImportEntry[] = [];
  const pending: Promise<void>[] = [];
  let failure: unknown;
  const uz = new Unzip();
  uz.register(UnzipInflate);
  uz.onfile = (f) => {
    if (!wantedInZip(f.name) || (f.originalSize ?? 0) > MAX_TEXT_FILE) return;
    const decoder = new TextDecoder();
    let text = '';
    pending.push(new Promise<void>((resolve) => {
      f.ondata = (err, data, final) => {
        if (err) { failure = err; resolve(); return; }
        text += decoder.decode(data, { stream: !final });
        if (final) { out.push({ name: f.name, text }); resolve(); }
      };
      f.start();
    }));
  };
  const reader = file.stream().getReader();
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) { uz.push(new Uint8Array(0), true); break; }
    read += value.length;
    uz.push(value);
    onProgress?.(file.size ? read / file.size : 0);
  }
  await Promise.all(pending);
  if (failure) throw failure instanceof Error ? failure : new Error(String(failure));
  return out;
}

export interface ReadResult { entries: ImportEntry[]; unsupported: string[] }

export async function readImportFiles(files: File[], onProgress?: (label: string, fraction: number) => void): Promise<ReadResult> {
  const entries: ImportEntry[] = [];
  const unsupported: string[] = [];
  for (const f of files) {
    const n = f.name.toLowerCase();
    if (n.endsWith('.zip')) {
      try {
        entries.push(...(await readZip(f, (p) => onProgress?.(f.name, p))));
      } catch {
        unsupported.push(`${f.name} (couldn't open this zip)`);
      }
    } else if (n.endsWith('.json') || n.endsWith('.csv')) {
      entries.push({ name: f.name, text: await f.text() });
    } else {
      unsupported.push(f.name);
    }
  }
  return { entries, unsupported };
}
