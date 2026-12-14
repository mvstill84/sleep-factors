import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

/** Lists every file in public/ so the service worker can cache it. */
function publicFiles(dir = 'public'): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? publicFiles(full) : [relative('public', full).replace(/\\/g, '/')];
  });
}

/** Writes dist/sw.js with the list of built files to keep offline. */
function serviceWorker(): Plugin {
  return {
    name: 'sleep-factors-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = ['./', ...publicFiles(), ...Object.keys(bundle)]
        .filter((f) => f !== 'index.html' && !f.endsWith('.map'))
        .map((f) => (f === './' ? f : `./${f}`));
      const version = createHash('sha256').update(files.join('|')).digest('hex').slice(0, 10);
      const source = readFileSync('sw-template.js', 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(files, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  base: './',
  test: {
    environment: 'node',
    setupFiles: ['./src/test-setup.ts'],
    env: { TZ: 'UTC' },
  },
});
