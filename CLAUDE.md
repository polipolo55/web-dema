# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Website for the band **Demà** (demabcn.cat). A retro OS-style interactive site built with vanilla HTML/CSS/JS frontend and a Node.js/Express backend. All UI text and validation messages are in **Catalan**.

## Commands

- **Run dev server:** `npm run dev` (starts on port 3001 by default)
- **Run production:** `NODE_ENV=production npm start` (needs the env vars listed in `DEPLOY.md`)
- **Tests:** `npm test` — syntax check of all JS (`npm run check`) plus a smoke test that boots the server against a throwaway DB (`npm run smoke`). CI runs this on every PR.
- **DB backup:** `npm run backup` (writes to `backups/` next to the DB)
- **Migrate JSON to DB:** `npm run migrate-json-db`
- **Clean orphaned photos:** `npm run cleanup-photos`

No linter is configured. Requires Node.js >= 22.12.

## Architecture

### Backend (Node.js + Express)

- **Entry point:** `server.js` — sets up Express, static file serving, security headers, CSP, and mounts routes.
- **Config:** `src/config.js` — centralized config from env vars (via dotenv). Dev paths default to `./data/` and `./public/assets/`; production paths come from env vars pointing outside the deploy folder.
- **Database:** `src/db/` — SQLite via `better-sqlite3`. `index.js` exports a facade object with all DB operations. Schema in `schema.js`, migrations in `migrations/`. All migrations are additive (CREATE IF NOT EXISTS); data is never wiped.
- **Routes:**
  - `src/routes/api.js` — public read-only API mounted at `/api` (health, tours, countdown, band-info, releases, gallery, tracks).
  - `src/routes/adminApi.js` — admin CRUD mounted at `/admin/api`, protected by cookie-session auth.
  - `src/routes/admin.js` — serves the admin HTML page.
- **Middleware:** `src/middleware.js` — rate limiting, cookie-session auth, input sanitization, validation, error handler.
- **Auth:** Simple password-based admin login with timing-safe comparison, cookie-session, and rate-limited login endpoint.

### Frontend (Vanilla JS)

- `public/index.html` — main site (retro OS desktop UI)
- `public/admin.html` — admin panel
- `public/js/script.js` — main site logic
- `public/js/admin/` — admin panel scripts
- `public/css/styles.css`, `98.css`, `mobile.css` — styling (Windows 98-inspired theme)

### Data Storage

- **SQLite DB:** `data/band.db` (dev) or `~/dema-data/band.db` on Hostinger (prod). Tables: tours, countdown, gallery, settings, songs, releases, release_songs (plus renamed `releases_legacy`/`tracks_legacy` kept as unused safety copies).
- **Discography model:** songs are first-class (lyrics, duration, recording info, optional audio — the public music player was removed, but the admin still stores audio); releases (album/ep/single/other) link songs via `release_songs` with per-release positions. `published = 0` hides a release from the public API.
- **File uploads:** Gallery images, song audio, and release covers stored on disk. Paths differ by environment (see `src/config.js`).
- **DB file is gitignored.** `data/band-info.json` exists as legacy seed data.

### Deployment

- Hostinger Business (Node.js app) auto-deploys every push to `main`. See `DEPLOY.md`.
- Branches: `main` is production (protected, PR + green CI only), `dev` is the default integration branch. Branch work off `dev`, PR into `dev`, release with a `dev` → `main` PR. CI is `.github/workflows/ci.yml`.
- Never commit large media (audio masters, huge images): every deploy clones the whole repo.

## Key Patterns

- The DB facade in `src/db/index.js` is injected into route modules as a function argument — routes receive `db` and call methods on it.
- Each domain (tours, gallery, releases, tracks, settings, countdown) has its own module under `src/db/` with pure functions that take `(db, ...)` args.
- All API responses and error messages use Catalan.
- No build step for frontend — files are served directly from `public/`.
