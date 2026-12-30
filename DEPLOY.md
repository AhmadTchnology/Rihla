# Deploying Rihla to production

```
Browser ──► Netlify (static site + /api edge proxy) ──► Coolify: Rihla API (Docker) ──► Coolify: PostgreSQL
                                                              └──► Shati and SafarAra flight APIs (search, book, tickets)
```

- **Netlify** serves the React site. An edge function forwards `/api/*` to your API, so the browser talks to one origin (first-party cookies, no CORS, works in Safari).
- **Coolify** runs the API from `server/Dockerfile` and the PostgreSQL database. Everything is stored in Postgres: users, agencies, wallets, fares, bookings.
- There is **no mock data**. If the database or a flight supplier is unreachable, the site says so instead of showing invented prices.

## 1. Coolify: database and API

1. Create a **PostgreSQL** resource. Copy its internal connection URL.
2. Create an **Application** from this Git repository:
   - Build pack: **Dockerfile**, Base Directory: **`/server`**, Port: **4697**, Health check path: **`/health`**.
   - Attach a domain such as `api.yourdomain.com` (HTTPS is handled by Coolify).
3. Set the environment variables (full list with explanations in `server/.env.example`). Minimum:

   | Variable | Value |
   |---|---|
   | `JWT_SECRET` | `openssl rand -base64 48` |
   | `DATABASE_URL_API` | the Postgres internal URL (the database must exist) |
   | `SHATI_API_BASE_URL`, `SHATI_API_KEY` | `https://core.shati.net/api` and your token |
   | `SAFARARA_API_BASE_URL`, `SAFARARA_API_KEY` | `https://api.safarara.com/connect/v1` and your key |
   | `BOOK_WITHOUT_PAYMENT` | `false` (default): public visitors cannot book. `true`: anyone can, spending your wallet |
   | `CORS_ORIGINS` | `https://yourdomain.com,https://yoursite.netlify.app` |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | your admin login (password 10+ characters) |
   | `API_PROXY_SECRET` | `openssl rand -base64 32` (same value in Netlify) |
   | `ADMIN_NOTIFY_EMAIL` | where booking emails are sent to you |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | your mail account (or use n8n, see `/n8n`) |

4. Deploy. On start the API creates every table itself (`schema_migrations` tracks it), creates the admin account if none exists. The server **refuses to start** with a missing/weak secret, no database, no provider key, no CORS origin, or a weak admin password, and the log tells you why.
5. Check `https://api.yourdomain.com/api/health` shows `"db": true` and your email channel.

## 2. Netlify: the site

1. Import the repository. `netlify.toml` already sets the build (`npm run build:netlify`), publish folder (`client/dist`), security headers and SPA routing. Leave base directory empty.
2. Environment variables: `API_ORIGIN=https://api.yourdomain.com` and `API_PROXY_SECRET=<same as the server>`.
3. Deploy, then open the site and check `https://yoursite/api/health` returns the same JSON as the API.

## 3. After the first deploy (5 minutes in the admin)

1. Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` and go to **Pricing**:
   - set the **flight raise %** (applied at read time: change it and every search changes instantly; customers never see the supplier fare);
   - set the **USD to IQD rate** shown to customers.
2. In **Pricing**, set the IRR exchange rate, then check the providers panel: keys set, Shati live, email alerts ready, and both wallet balances.
3. Make a test booking, confirm the admin email arrives, and mark it ticketed or cancelled in **Bookings**.

## How booking works

1. The server searches Shati and SafarAra at the same time with the customer's travelers. If one is down, the other's flights still show. The same itinerary with the same baggage is listed once, at the lower price.
2. Supplier prices are converted to USD with the rates in Admin > Pricing (OMR is preset; **set IRR yourself and keep it current**, otherwise IRR flights are hidden). Then your raise and the agency discount apply.
3. On confirm, every flight is first prepared (no money moves), then booked. A changed price is shown to the customer first.
4. You get an email with passengers, provider order ids, fare and margin. PNR and e-ticket numbers are collected automatically and sent to the customer.
5. Neither API can cancel a completed booking. Customers cannot self-cancel; when you cancel in the admin (which refunds an agency wallet), cancel in the provider panel too.

## Operating notes

- **Backups:** enable scheduled backups on the Coolify Postgres resource. The bookings table is your order book.
- **Agencies:** wallet top-ups are *requests*; the balance changes only after you press "Confirm & credit" on the Agencies page.
- **Scaling:** the API keeps rate-limit counters in memory, so run one instance (enough for this workload) or move the limiter to Redis before adding replicas.
- **Troubleshooting:** `GET /api/health` (database, configured providers, email channel), the providers panel under Pricing (recent searches and errors), and the container logs.

## Upgrading from the Fly4all scraper version

- Set the provider variables above. Remove `FLIGHT_PROVIDER` and every `FLY4ALL_*` variable.
- **Check the database first.** Rihla uses `DATABASE_URL_API`, or else the `rihla-api` database next to `DATABASE_URL`. If you ran the scraper, your users, wallets and bookings are in the `DATABASE_URL` database: set `DATABASE_URL_API` to that same URL to keep them.
- Migrations `005` and `006` run at startup. They add columns and clear only the fare cache.
- Deploy the API before the site. The old `/api/fly4all` path still works.

## Local development

```bash
docker compose -f docker-compose.dev.yml up -d        # PostgreSQL
cp server/.env.example server/.env                    # set DATABASE_URL_API, SHATI_API_KEY, JWT_SECRET (any), ADMIN_* ; NODE_ENV=development
npm install
npm run dev                                           # API :4697, site http://localhost:5173
TEST_DATABASE_URL=postgres://rihla:rihla@localhost:5432/rihla_test npm test
```
