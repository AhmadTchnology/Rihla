# Deploying `server/` to Coolify

The step-by-step guide lives in [`../DEPLOY.md`](../DEPLOY.md). Short version:

- Application from this repo, build pack **Dockerfile**, base directory **/server**, port **4697**, health path **/health**.
- The image is a slim Node 22 image (about 15 MB of production dependencies). No browser is needed: flights come from the Shati HTTP API.
- PostgreSQL is a separate Coolify resource; put its internal URL in `DATABASE_URL_API`.
- Required env: `JWT_SECRET`, `DATABASE_URL_API`, `SHATI_API_BASE_URL`, `SHATI_API_KEY`, `CORS_ORIGINS`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NOTIFY_EMAIL` and one email channel (`SMTP_*` or `N8N_BOOKING_WEBHOOK_URL`). See `.env.example`.
- Startup runs the migrations and creates the admin.
