# Sleep Factors

**Live app:** https://mvstill84.github.io/sleep-factors/ (open on your phone, then Add to Home Screen)

See how workouts, alcohol, late caffeine and stress affect your Garmin sleep.
Installable web app; all data stays in your browser (IndexedDB). No accounts, no server.

## Run
    npm install
    npm run dev      # http://localhost:5173
    npm test         # unit tests
    npm run build    # static site in dist/ (host anywhere, e.g. GitHub Pages)

## How nights line up
Every record is keyed by the **evening** the night began (`night`, YYYY-MM-DD).
Day N's workout + evening N's drinks → sleep of night N→N+1.
Garmin labels sleep by wake-up date; importers must use `nightFromWakeDate()`.

A nightly log with no drinks = "logged, no alcohol". No log = unknown (excluded from comparisons).

## Layout
- `src/model/`  types, drink → standard-drink math, dates, workout intensity, night join (pure, tested)
- `src/data/`   Dexie database, repository, backup import/export, demo data generator
- `src/import/` Garmin import: zip streaming (`read.ts`), record detection + parsing (`garmin.ts`), merge rules (`apply.ts`)
- `src/analysis/` stats (t intervals, Welch, OLS) and insight logic, tested against the demo data's built-in effects
- `src/ui/`     screens: Log, History (+ manual sleep/workout forms), Insights (placeholder), Settings

## Roadmap
Goal: anyone opens a URL, adds it to their home screen, and it just works. No accounts, no installs.
1. ✅ Core: data model, drinks editor, manual entry, local storage, backup, demo data
2. ✅ Garmin import (export zip / activities CSV), optional, for backfilling history
3. ✅ Morning check-in (Today tab): sleep score + time, workout intensity, drinks, tags, all taps
4. ✅ Installable web app: manifest, icons, offline service worker, persistent storage, install prompt
   ✅ Hosted on GitHub Pages (see Deploy)
5. ✅ Insights: "all else equal" regression (forest plot), alcohol and workout dose-response with 95% ranges,
   workout × drinks heatmap; switchable measure (score / time / HRV / resting HR) and period
6. Shareable result cards, onboarding
Later / optional: personal Python sync helper (python-garminconnect) for detailed data;
official "Connect with Garmin" if Garmin approves a developer application.

## Garmin import notes
Garmin doesn't document its export format, so the importer recognises records by their
fields (`calendarDate` + `deepSleepSeconds`, `activityId` + `duration`, …) rather than by
file name, and the preview lists which files it used. Rules:
- Sleep `calendarDate` (wake date) → night before. Daily RHR/HRV for date D → night D-1.
- Workout ids are `garmin-<date>T<HH:MM>`, so zip, CSV and the future sync helper never duplicate.
- Export durations are milliseconds; values > 50,000 are treated as ms, else seconds.
- Hand-entered data is kept unless "Replace my hand-entered entries" is on; demo data on covered dates is replaced.
- Overnight HRV is often missing from the export (reportedly only in FIT files). The sync helper will fill it.

Sample files for manual testing: `node fixtures/build-sample-zip.mjs`, then drop
`fixtures/sample-garmin-export.zip` / `fixtures/sample-activities.csv` into the import dialog.

## Deploy
`npm run build` produces a static site in `dist/` that works from any HTTPS host, at the
domain root or a sub-path (all paths are relative). HTTPS is required for install/offline.

- **GitHub Pages (recommended, free, auto-updates):** push this folder to a GitHub repo,
  then Settings → Pages → Source: *GitHub Actions*. `.github/workflows/deploy.yml` tests,
  builds and publishes on every push to `main`. URL: `https://<user>.github.io/<repo>/`.
- **Netlify / Cloudflare Pages:** build command `npm run build`, publish directory `dist`.
  Netlify Drop (app.netlify.com/drop) also accepts the `dist` folder dragged in.

Updating: users get the new version the next time they open the app online
(pages are network-first; the service worker caches assets for offline use).

Icons: `python scripts/make-icons.py` regenerates `public/icons/`.
