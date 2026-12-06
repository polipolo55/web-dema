# Web Demà

Website of the band **Demà** — [demabcn.cat](https://demabcn.cat). A retro, Windows 98-style desktop
with windows for the band bio, releases, concerts, gallery and blog, plus an admin panel to manage
all of it.

- **Frontend:** vanilla HTML/CSS/JS in `public/` (no build step). UI text is in Catalan.
- **Backend:** Node.js + Express (`server.js`, `src/`), SQLite via `better-sqlite3`.
- **Hosting:** Hostinger Business (Node.js app), deployed automatically from `main`.

## Running locally

Requires Node.js 22.12 or newer.

```bash
npm install
cp .env.example .env      # then set ADMIN_PASSWORD
npm run dev               # http://localhost:3001, admin at /admin
```

In development the database is `data/band.db` and uploads go to `public/assets/{gallery,covers,blog}`.
All of these are gitignored.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm start` | Start the server |
| `npm test` | Syntax check + smoke test (what CI runs) |
| `npm run check` | `node --check` on every JS file |
| `npm run smoke` | Boot the server against a throwaway DB and hit the main endpoints |
| `npm run db:check` | Diagnose database connectivity |
| `npm run backup` | Back up the database next to it, in `backups/` |
| `npm run cleanup-photos` | Remove gallery files no longer referenced by the DB |
| `npm run migrate-json-db` | One-off import of the legacy `data/band-info.json` |

## Workflow

`main` is what's live: every push to it deploys to demabcn.cat within seconds.

1. Create a branch: `git switch -c feature/something`
2. Commit and push it, then open a pull request into `main`.
3. CI (GitHub Actions) runs `npm test` and `npm audit`; wait for it to pass.
4. Merge the PR. Hostinger builds and restarts the site automatically.

Dependabot opens weekly PRs for dependency updates; they go through the same CI.

## Project layout

```
server.js              Express app: security headers, static files, routes
src/config.js          All configuration, read from environment variables
src/db/                SQLite schema, migrations and one module per domain
src/routes/            Public API (/api), admin API (/admin/api), admin uploads
src/middleware.js      Auth, rate limiting, validation, error handler
public/                Site (index.html) and admin panel (admin.html)
scripts/               Maintenance and test scripts
docs/                  Design notes
```

See [DEPLOY.md](DEPLOY.md) for hosting, environment variables, data and backups.
