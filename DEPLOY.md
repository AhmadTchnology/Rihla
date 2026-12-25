# Deploying Rihla to production

```
Browser ──► Netlify (static site + /api edge proxy) ──► Coolify: Rihla API (Docker) ──► Coolify: PostgreSQL
                                                              └──► Fly4all fares (fetched, cached in Postgres)
```

- **Netlify** serves the React site. An edge function forwards `/api/*` to your API, so the browser talks to one origin (first-party cookies, no CORS, works in Safari).
- **Coolify** runs the API from `server/Dockerfile` and the PostgreSQL database. Everything is stored in Postgres: users, agencies, wallets, fares, bookings.
- There is **no mock data**. If the database or Fly4all is unreachable, the site says so instead of showing invented prices.

## 1. Coolify: database and API

1. Create a **PostgreSQL** resource. Copy its internal connection URL.
2. Create an **Application** from this Git repository:
   - Build pack: **Dockerfile**, Base Directory: **`/server`**, Port: **4697**, Health check path: **`/health`**.
   - Attach a domain such as `api.yourdomain.com` (HTTPS is handled by Coolify).
3. Set the environment variables (full list with explanations in `server/.env.example`). Minimum:

   | Variable | Value |
   |---|---|
   | `JWT_SECRET` | `openssl rand -base64 48` |
   | `DATABASE_URL` | the Postgres internal URL |
   | `CORS_ORIGINS` | `https://yourdomain.com,https://yoursite.netlify.app` |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | your admin login (password 10+ characters) |
   | `API_PROXY_SECRET` | `openssl rand -base64 32` (same value in Netlify) |
   | `ADMIN_NOTIFY_EMAIL` | where booking emails are sent to you |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | your mail account (or use n8n, see `/n8n`) |
   | `FLY4ALL_LIVE`, `FLY4ALL_SCHEDULE` | `true` and `true` |

4. Deploy. On start the API creates every table itself (`schema_migrations` tracks it), creates the admin account if none exists, and seeds a list of popular Iraq routes. The server **refuses to start** with a missing/weak secret, no database, no CORS origin, or a weak admin password, and the log tells you why.
5. Check `https://api.yourdomain.com/api/health` shows `"db": true` and your email channel.

## 2. Netlify: the site

1. Import the repository. `netlify.toml` already sets the build (`npm run build:netlify`), publish folder (`client/dist`), security headers and SPA routing. Leave base directory empty.
2. Environment variables: `API_ORIGIN=https://api.yourdomain.com` and `API_PROXY_SECRET=<same as the server>`.
3. Deploy, then open the site and check `https://yoursite/api/health` returns the same JSON as the API.

## 3. After the first deploy (5 minutes in the admin)

1. Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` and go to **Pricing**:
   - set the **flight raise %** (applied at read time: change it and every search changes instantly; customers never see the Fly4all fare);
   - set the **USD to IQD rate** shown to customers.
2. In **Pricing > Fare data** check the green badges (live search, scheduled refresh, email alerts) and the routes that are refreshed in the background. Add the routes you care about.
3. Make a test booking, confirm the admin email arrives, and mark it ticketed or cancelled in **Bookings**.

## How booking works

1. Customer searches. Fares come from Postgres (refreshed in the background and on demand). If a live fetch takes a few seconds the page shows progress.
2. At checkout the server re-prices the trip (raise, agency discount, number of travelers). If the cached fare is older than 15 minutes it is **re-checked on Fly4all first**. If the price moved, the customer sees the new price and must confirm again. A flight that disappeared cannot be booked.
3. The booking is saved with a snapshot, the customer sees a confirmation page, and **you get an email** with every passenger detail, the Fly4all fare, the raise and your margin. Emails are retried every minute until they are delivered; the admin overview warns while any are missing.
4. You book the itinerary manually on Fly4all, then press **Mark ticketed**. Customers can cancel while it is only confirmed; agencies are refunded to their wallet automatically.

## Operating notes

- **Backups:** enable scheduled backups on the Coolify Postgres resource. The bookings table is your order book.
- **Agencies:** wallet top-ups are *requests*; the balance changes only after you press "Confirm & credit" on the Agencies page.
- **Infants** are not priced online (the Fly4all search is per adult); the booking and the email flag them so you can quote the infant fare.
- **Children** are charged the adult fare.
- **Scaling:** the API keeps rate-limit counters in memory, so run one instance (enough for this workload) or move the limiter to Redis before adding replicas.
- **Fare provider terms:** the fares come from Fly4all's public search service. Make sure you are allowed to use and resell them, or agree access with Fly4all, before you go live commercially.
- **Troubleshooting:** `GET /api/health` (database, email channel), the Fare data panel (recent fetches and errors), and the container logs.

## Local development

```bash
docker compose -f docker-compose.dev.yml up -d        # PostgreSQL
cp server/.env.example server/.env                    # set DATABASE_URL, JWT_SECRET (any), ADMIN_* ; NODE_ENV=development
npm install
npm run dev                                           # API :4697, site http://localhost:5173
TEST_DATABASE_URL=postgres://rihla:rihla@localhost:5432/rihla_test npm test
```
