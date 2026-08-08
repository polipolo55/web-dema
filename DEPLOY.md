# Deployment guide (v2)

## How the database works (dev vs deployed)

- **Development** (`NODE_ENV` not set or `development`):
  - Database file: `./data/band.db` (relative to project root).
  - Gallery files: `./public/assets/gallery`
  - Track files: `./public/assets/audio/tracks`
  - Release covers: `./public/assets/covers`
  - Blog images: `./public/assets/blog`
  - Created automatically on first run if missing.

- **Production** (`NODE_ENV=production`), e.g. on your Oracle VM:
  - Database file: `/app/data/band.db` (or `DATABASE_PATH` if set).
  - Gallery files: `/app/data/gallery` (or `GALLERY_PATH`).
  - Track files: `/app/data/tracks` (or `TRACKS_PATH`).
  - Release covers: `/app/data/covers` (or `COVERS_PATH`).
  - Blog images: `/app/data/blog` (or `BLOG_IMAGES_PATH`).
  - The app creates the directory and empty DB only if they do not exist.

**Your data is never replaced when you deploy.**

- On startup the app only runs **CREATE TABLE IF NOT EXISTS** and **migrations** (new tables/columns). It does **not** drop tables or wipe data.
- Deploying new code (e.g. `git pull` + restart) uses the **same** data directory. So the same `band.db` and the same `gallery/` and `tracks/` folders are reused. Existing concerts, gallery, band info, and tracks stay as they are.
- To keep data across deploys: point the app at a **persistent** data path (e.g. `/app/data` or a mounted volume) and do **not** overwrite that directory when you deploy. The deploy scripts create `/app/data` once and set permissions; later deploys leave it in place and just restart the Node process.

## Environment variables

Set these in `.env` (or export before starting the app).

| Variable | Required | Description |
|----------|----------|-------------|
| `ADMIN_PASSWORD` | **Yes** (production) | Admin panel password. |
| `NODE_ENV` | No | `production` or `development`. Default: development. |
| `PORT` | No | Server port. Default: 3001 (dev), 3000 (prod). |
| `DATABASE_PATH` | No | SQLite DB path. Default: `./data/band.db` (dev), `/app/data/band.db` (prod). |
| `GALLERY_PATH` | No | Gallery uploads directory. Default: `./public/assets/gallery` (dev), `/app/data/gallery` (prod). |
| `TRACKS_PATH` | No | Audio tracks directory. Default: `./public/assets/audio/tracks` (dev), `/app/data/tracks` (prod). |
| `COVERS_PATH` | No | Release cover directory. Default: `./public/assets/covers` (dev), `/app/data/covers` (prod). |
| `BLOG_IMAGES_PATH` | No | Blog image directory. Default: `./public/assets/blog` (dev), `/app/data/blog` (prod). |
| `ADMIN_SESSION_SECRET` | No | Secret for signed session cookie. Defaults to `ADMIN_PASSWORD`. |
| `ADMIN_SESSION_COOKIE_NAME` | No | Cookie name. Default: `dema_admin_session`. |
| `ADMIN_SESSION_TTL_MS` | No | Session TTL in ms. Default: 8 hours. |
| `TRUST_PROXY` | No | Set to `1` or `true` when behind nginx/reverse proxy. |
| `RATE_LIMIT_WINDOW_MS` | No | Rate limit window (default 60000). |
| `RATE_LIMIT_MAX` | No | Max requests per window (default 100). |

## Data directory

- In production the app expects a writable data directory (e.g. `/app/data`).
- The app creates `band.db`, `gallery/`, `tracks/`, `covers/`, and `blog/` inside that directory on startup if they do not exist.
- Ensure the process user has read/write access to the data directory.

## Health check

- `GET /api/health` returns `200` with `{ ok: true, db: 'ok' }` when the app and database are healthy.
- Use this for monitoring or container health checks.

## Updating the site (Podman)

Just re-run the deploy script — it detects the existing repo and does a `git pull`, rebuilds the image, and restarts the container. Data is never touched.

```bash
bash ~/web-dema/deploy-podman.sh
```

## Updating the site (PM2 / bare Node.js)

```bash
cd ~/web-dema        # or wherever you deployed
git pull origin main
npm install --omit=dev
pm2 restart dema-website
```



- Use `deploy-to-oracle-linux.sh` or `deploy-minimal-oracle-linux.sh`.
- The deploy script uses `./src/db` (createDb) for database initialization.
- Nginx: `client_max_body_size` is set to 200M for gallery uploads.

## Container (Podman/Docker)

Use `deploy-podman.sh` — it handles everything from a fresh Oracle Linux VM:

1. Installs podman, git, nginx, certbot
2. Configures the firewall (ports 80/443) and SELinux
3. Clones the repo (or pulls latest code on re-run)
4. Sets up `.env` (prompts you to set `ADMIN_PASSWORD` on first run)
5. Builds the container image
6. Runs database migrations (safe/additive — data is never wiped)
7. Starts the container
8. Sets up systemd auto-start (survives reboots)
9. Configures nginx as a reverse proxy (port 80/443 → container)
10. Optionally sets up HTTPS via Let's Encrypt (certbot)

### First deploy (fresh VM)

```bash
curl -fsSL https://raw.githubusercontent.com/polipolo55/web-dema/main/deploy-podman.sh | bash
# or if you already cloned:
bash ~/web-dema/deploy-podman.sh
```

### Updating

Just run the same script again — it pulls new code, rebuilds the image, and restarts the container. Your data is never touched.

```bash
bash ~/web-dema/deploy-podman.sh
```


