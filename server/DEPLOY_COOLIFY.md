# Deploy `server/` to Coolify

This deploys the Rihla API (Express + Postgres + Fly4all scraper) as a single Docker service.
The Docker build context is the **`server/` folder only** (no files outside `server/` are required).

## 1) Create services in Coolify

1. **PostgreSQL**: create a Postgres service (Coolify "Database" -> PostgreSQL). Note its internal connection URL.
2. **API (this repo)**: create a new Application from this Git repo.
   - **Base Directory / Build Context**: `server`
   - **Dockerfile Location**: `Dockerfile` (inside `server/`)
   - **Port**: `4697` (or whatever you set as `PORT`)
   - **Health Check Path**: `/health` (the image also defines a Docker HEALTHCHECK)

> No git push is performed by this repo; deploy from the branch/commit you choose in Coolify.

## 2) Environment variables (set in Coolify)

Required:
- `DATABASE_URL` = postgres://USER:PASSWORD@HOST:5432/DB (Coolify internal DB URL)
- `JWT_SECRET` = long random string
- `PORT` = 4697 (Coolify usually injects this; the app respects it and listens on `0.0.0.0`)

Bootstrap admin (created on startup ONLY if no admin user exists yet):
- `ADMIN_EMAIL` = your admin email
- `ADMIN_PASSWORD` = strong password
- `ADMIN_NAME` = Rihla Admin (optional)
- `ADMIN_PHONE` = optional

Fly4all (live search is OFF by default to be polite/safe):
- `FLY4ALL_LIVE` = `false` (set `true` only if you want on-demand live scraping)
- `FLY4ALL_TTL_MINUTES` = `60`
- `FLY4ALL_BOOKING_MAX_AGE_MINUTES` = `1440`
- `FLY4ALL_API_BASE` = `https://api.tourscope.site/public/v1` (default)
- `FLY4ALL_BASE_URL` = `https://fly4all.com` (default)
- `FLY4ALL_DEBUG_DIR` = `/tmp/fly4all` (default; writable)

Scheduler (optional, polite, one search at a time, 3s+ between searches):
- `FLY4ALL_SCHEDULE` = `false` (set `true` to enable)
- `FLY4ALL_CRON` = `15 3 * * *` (daily 03:15 server time)
- `FLY4ALL_SCHEDULE_DELAY_MS` = `5000` (must be >= 3000)

Email (optional but recommended so admin gets manual-booking alerts):
- `SMTP_HOST` = your SMTP host
- `SMTP_PORT` = `587`
- `SMTP_USER` = smtp user
- `SMTP_PASS` = smtp password
- `SMTP_FROM` = `bookings@yourdomain.com`
- `ADMIN_NOTIFY_EMAIL` = ops/admin address to receive "manual booking required" emails

See `server/.env.example` for the full list.

## 3) What happens on startup

- Runs idempotent SQL migrations from `migrations/` (`CREATE TABLE IF NOT EXISTS`, tracked in `schema_migrations`).
- Ensures a bootstrap admin exists (only when there is no admin yet).
- Starts the API on `0.0.0.0:$PORT`.
- Starts the Fly4all refresh scheduler only when `FLY4ALL_SCHEDULE=true`.

## 4) Seeding Fly4all offers

With `FLY4ALL_LIVE=false` (recommended initially), the API serves only cached offers from Postgres.
Populate the cache by running the scraper (one route/date at a time, polite 3s delay):

```sh
# inside the running container / or locally with DATABASE_URL set
npm run scrape:fly4all -- --routes BGW-IST,BGW-DXB --in 14,30
# or a single date
npm run scrape:fly4all -- --routes BGW-IST --date 2027-01-15 --discover
```

Or enable `FLY4ALL_SCHEDULE=true` and add active watch routes (admin API) so the scheduler refreshes them.

## 5) Verify

- `GET /health` -> `{ "ok": true }`
- `GET /api/fly4all/flights?from=BGW&to=IST&date=YYYY-MM-DD` -> cached offers (final price only; no `base_price`/markup)
- Admin (after login as admin): `GET/PUT /api/admin/pricing`, `GET/POST /api/fly4all/watch-routes`, `GET /api/fly4all/bookings`

## Notes / safety

- The scraper uses the public tourscope search endpoint Fly4all's site uses; it is rate-limited in-app (one search at a time, 3s+ delay, scheduler sequential). Do not run parallel scrapes.
- No stealth/proxy/bypass behaviour. If fly4all returns a challenge/block or robots/terms disallow this use, stop and report.
- Public API responses never expose `base_price` or markup percent; booking recomputes price server-side from the stored base price + current markup.

