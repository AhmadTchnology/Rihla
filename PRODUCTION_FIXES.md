# Production readiness fixes (on top of 8620fba)

> Historical note: this describes the earlier scraper-based version. The scraper has since been removed; see README.md.

Everything below is implemented in this branch, covered by tests where it matters (`npm test`: 13 unit/edge tests plus 25 end-to-end tests against real PostgreSQL with a fake Fly4all provider and a fake email webhook).

## Prices (wrong or missing)

| Problem found | Fix |
|---|---|
| Multi-traveler bookings charged **one** fare (`price` was the per-adult fare, never multiplied) | Server prices every paying traveler (adults + children); the checkout shows the server's quote (`POST /api/fly4all/quote`). |
| The price the customer saw could differ from what was charged | Booking requires `expectedTotal`; if the live price differs the API answers `409 PRICE_CHANGED` with the new total and the checkout asks the customer to confirm it. |
| Fares up to 24 h old could be booked | A fare older than 15 min is re-checked on Fly4all before booking; an itinerary that vanished cannot be booked. Without live search, the booking window is 3 h. |
| Offer ids came from the provider's per-search id, so every re-scrape replaced them and open results/checkouts broke | Deterministic itinerary ids (route, date, flights, times); a re-scrape updates prices in place. The cheapest fare per itinerary is kept (duplicates collapsed). |
| A booked offer made the next scrape fail (foreign key on delete) and froze the cache forever | Bookings keep a snapshot, no foreign key. |
| An empty/partial/timed-out provider answer **deleted** the cached fares | Cache is only pruned after a complete, non-empty answer. Outages serve stale fares (with a banner) for up to 24 h. |
| Round trip, cabin class and agency rates were ignored (searched one-way economy, labelled "round trip") | Round trips work (outbound then return, priced per leg); the cabin selector was removed (economy only); agency viewers get agency prices. |
| `1 stop · undefined`, wrong stop counts | Connection airports and stop counts come from the segments. |
| Home page destinations were empty (only matched one exact date) | Cheapest fresh fare over the next 90 days, admin raise applied. |
| IQD rate hard-coded at 1310; cents rounded away | Admin sets the USD/IQD rate; USD shows cents when needed. |
| Non-USD fares would have been marked up as dollars | Only USD fares are accepted. |
| Provider result count vs returned count was invisible | Recorded per run and shown in Admin > Pricing > Fare data (e.g. "38 / 40 flights, partial"). |

## Security

- **The login page published the admin credentials** (demo box) and the server created `Admin@12345` by default: removed; production refuses to start without a strong `ADMIN_PASSWORD`.
- **Agencies could credit their own wallet** (the top-up endpoint added money instantly): top-ups are now requests the admin confirms.
- Booking lookup by reference alone exposed passenger data: now needs reference + email (owners/admin excepted); passports are masked for customers; the wholesale fare/raise never leaves admin endpoints.
- `GET /api/fly4all/flights?refresh=1` is admin-only; airport codes are validated; searches are de-duplicated, concurrency-limited and queue-capped (no scrape storm); failures are remembered for 3 minutes.
- CORS was hard-coded to one Netlify URL: now `CORS_ORIGINS` (also the CSRF check for cookie auth). `trust proxy` and a signed real-client-IP header so rate limits work behind Coolify and Netlify (before, every visitor shared one limit bucket).
- JWT secret strength enforced; login timing no longer reveals which emails exist; DB pool errors no longer crash the process; advisory lock so two containers cannot migrate at once; graceful shutdown on SIGTERM; rate-limit memory is pruned.
- n8n workflow: the admin email (with wholesale price and margin) **fell back to the customer's address** when `adminNotifyEmail` was missing. Fixed.
- Netlify headers: CSP, HSTS, frame/referrer/permissions policies.

## Data that was lost on every restart

Agencies, wallet transactions, service requests and the price-raise settings that the dashboards read lived in memory (`store.ts`) while users were in Postgres, so a redeploy orphaned every agency user and wiped wallet balances. All of it is now PostgreSQL (`db/agencies.ts`, `db/requests.ts`, `db/settings.ts`); the old in-memory store and the always-503 legacy booking route are gone. The admin overview, agency dashboard and "My bookings" (which always showed nothing) now read the real bookings. Migration `003` repairs orphaned agency users.

## Booking flow

- Passenger validation like an airline: Latin names, date of birth that matches adult/child/infant on the travel date, nationality, passport valid 6 months after the trip, at most 9 travelers (60 for agencies).
- Idempotency key (double clicks do not double book), unique references (`RHL-XXXXXXXX`), contact email normalised.
- Wallet payment is atomic (row lock); cancelling refunds it exactly once; customers cannot cancel a ticketed booking.
- Admin email is **retried every minute** until delivered, via SMTP (nodemailer) or the n8n webhook; the admin overview warns while any are undelivered, and Bookings has a Resend button, internal notes and a detail view with passport data.
- The checkout no longer pretends to take payments (no more fake Qi Card/ZainCash/Visa with "demo" text). It says what really happens: the team contacts the customer to arrange payment.

## Deployment

- `server/Dockerfile`: slim Node 22 image (about 15 MB of production dependencies instead of the 1.5 GB Playwright image; Playwright was no longer used), lockfile, non-root user, health check, graceful shutdown on SIGTERM so redeploys do not drop requests.
- `netlify/functions/api.ts` imported a function that did not exist and omitted the Fly4all routes: removed. Replaced with an **edge function proxy** (`netlify/edge-functions/api-proxy.ts`) driven by `API_ORIGIN` / `API_PROXY_SECRET`, so cookies stay first-party. Search no longer holds a request for 90 s (Netlify proxies time out at ~26 s): the API answers `202 searching` and the client polls.
- `netlify.toml` builds only the client; `DEPLOY.md`, `server/.env.example`, `.env.example` and the Coolify guide were rewritten (the old ones described a mock-data mode that no longer exists).
- CI workflow (typecheck, build, tests with a Postgres service, Docker build) and `docker-compose.dev.yml` for local Postgres.
- Placeholder contact details and fake claims removed; legal pages now contain accurate drafts (set `VITE_LEGAL_REVIEWED=true` after a lawyer reviews them).

## Not verified / decisions for you

1. **Fly4all's API was not reachable from my environment.** The provider mapping is the one already in the repo; I verified everything around it with a fake provider. After the first deploy check Admin > Pricing > Fare data: if "returned / total" differ (for example 40 / 120) the provider paginates and the scraper needs the page parameter.
2. `duration` from the provider is assumed to be minutes.
3. Using Fly4all's service: the scraper calls their public API and sends the `Origin`/`Referer` of fly4all.com. Make sure you have the right to use and resell those fares, ideally in writing, before launching commercially.
4. Infants are not priced online (flagged in the booking and the email); children use the adult fare; economy, one-way legs.
5. The rate limiter is in memory: run a single API instance, or move it to Redis before adding replicas.
6. I could not build the Docker image or open the UI in a browser here. The image steps were reproduced by hand (`npm ci`, `npm run build`, production-only install, boot with production settings) and CI builds it; the UI was checked with typecheck, production build and API-level tests only. Do one manual booking end to end after deploying.
