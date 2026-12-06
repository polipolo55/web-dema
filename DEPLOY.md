# Deployment

The site runs as a Node.js app on a **Hostinger Business** shared hosting account, on the domain
`demabcn.cat`.

## How deploys work

- Hostinger is connected to this GitHub repository and **auto-deploys the `main` branch**.
- On every push to `main` it clones the commit, runs `npm install`, and restarts the app
  (about 10 seconds). Other branches are never deployed.
- If a build fails, the previous version keeps running. The build log is in hPanel:
  **Websites → demabcn.cat → Despliegue desde GitHub**.
- Build settings: Node.js 22, app type Express, entry file `server.js`, no build command,
  root directory `public_html` (the default).

Hostinger does not wait for CI itself; instead `main` is protected on GitHub so it only changes
through a pull request whose CI check ("Syntax, smoke test and audit") has passed. Releases are
pull requests from `dev` into `main` (see the workflow in the README).

### Rolling back

Revert the bad commit and push: `git revert <sha> && git push`. Hostinger redeploys the reverted
state.

## Environment variables

Set in hPanel (Node.js app → environment variables) or with the Hostinger API. They persist across
deploys. There is no `.env` file in production.

| Variable | Production value | Notes |
|---|---|---|
| `NODE_ENV` | `production` | |
| `TRUST_PROXY` | `1` | Required: Hostinger proxies requests. Without it admin login breaks and all visitors share one rate limit. |
| `ADMIN_PASSWORD` | *(secret)* | Admin panel password. |
| `ADMIN_SESSION_SECRET` | *(secret)* | Random 64-hex string, different from the password. |
| `DATABASE_PATH` | `/home/<user>/dema-data/band.db` | |
| `GALLERY_PATH` | `/home/<user>/dema-data/gallery` | |
| `TRACKS_PATH` | `/home/<user>/dema-data/tracks` | Song audio (the public player was removed). |
| `COVERS_PATH` | `/home/<user>/dema-data/covers` | |
| `BLOG_IMAGES_PATH` | `/home/<user>/dema-data/blog` | |
| `BACKUP_PATH` | *(optional)* | Defaults to `backups/` next to the database. |

Do **not** set `PORT`; Hostinger provides it. Other optional variables are listed in
`.env.example`.

## Data

All content lives in `~/dema-data/` on the hosting account, **outside** the deployed app folder,
so deploys never touch it:

```
~/dema-data/
  band.db        SQLite database (bio, members, concerts, releases, blog, settings)
  gallery/       Gallery photos
  covers/        Release covers
  blog/          Blog images
  tracks/        Song audio
  backups/       Database backups
```

On startup the app only runs `CREATE TABLE IF NOT EXISTS` and additive migrations; it never drops
or wipes data.

## Backups

- Hostinger's own daily account backups include `~/dema-data`.
- The admin panel's backup button and `npm run backup` write a consistent SQLite copy to
  `~/dema-data/backups/`.
- To download everything, use SSH (below): `tar czf dema-data.tgz -C ~ dema-data`.

## SSH access

Enabled in hPanel under **Websites → demabcn.cat → Advanced → SSH Access** (port 65002). Hostinger
only accepts Ed25519 keys (or RSA ≥ 3072 bits). The running app lives in
`~/domains/demabcn.cat/hbuilds/current/nodejs`.

## Restarting the app

hPanel → Node.js app → Restart, or `hosting_nodejs_restart-application` through the Hostinger API.

## Health check

`GET /api/health` returns `{"ok":true,"db":"ok"}` when the app and database are healthy.
