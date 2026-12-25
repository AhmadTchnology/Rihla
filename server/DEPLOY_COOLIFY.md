# Deploying `server/` to Coolify

The step-by-step guide lives in [`../DEPLOY.md`](../DEPLOY.md). Short version:

- Application from this repo, build pack **Dockerfile**, base directory **/server**, port **4697**, health path **/health**.
- The image is a slim Node 22 image (about 15 MB of production dependencies). No browser is needed: fares come from an HTTP API.
- PostgreSQL is a separate Coolify resource; put its internal URL in `DATABASE_URL`.
- Required env: `JWT_SECRET`, `DATABASE_URL`, `CORS_ORIGINS`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NOTIFY_EMAIL` and one email channel (`SMTP_*` or `N8N_BOOKING_WEBHOOK_URL`). See `.env.example`.
- Startup runs the migrations, creates the admin, seeds popular routes, and (with `FLY4ALL_SCHEDULE=true`) warms the fare cache about 20 seconds later.
- Run the CLI against a running container if you want to pre-load specific dates: `npm run scrape:fly4all -- --routes BGW-IST --in 14,30` (inside `server/`, with `DATABASE_URL` set).
