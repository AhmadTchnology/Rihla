# رحلة (Rihla)

Flight and hotel booking template for Iraqi travelers. Arabic (RTL) and English, TypeScript, React, Node.js. Runs on mock data today; PostgreSQL and the data API plug in later.

## Run it

```bash
npm install
npm run dev          # API on :4000, site on http://localhost:5173
```

Production-style: `npm run build && npm start` (the API also serves the built client on :4000).

## Demo accounts (seeded)

| Role | Email | Password |
|---|---|---|
| Admin | admin@rihla.iq | Admin@12345 |
| Agency (active, 6% discount, $12,500 wallet) | agency@rihla.iq | Agency@12345 |
| Visitor | visitor@rihla.iq | Visitor@12345 |

Change or remove these in `server/src/db/users.ts` before going live.

## Roles

- **Visitor**: search, book as guest or with an account, track bookings by reference + email.
- **Agency**: "Register your company" creates a pending agency. After the admin approves it, the agency gets a dashboard, a shared team wallet, agency rates, team accounts, and group booking from a pasted passenger list.
- **Admin**: sets the flight and hotel price adjustment (negative lowers, positive raises), sets each agency's discount, creates/approves/suspends agencies, adjusts wallets, sees all bookings, users and requests.

Price = provider price x (1 + admin adjustment) x (1 - agency discount). Pricing runs on the server (`server/src/lib/pricing.ts`) and bookings are re-priced at checkout, so the client cannot change a price.

## Connect PostgreSQL (login system)

1. Copy `server/.env.example` to `server/.env`, set `DATABASE_URL` and a long `JWT_SECRET`.
2. `npm run db:migrate` creates the tables from `server/src/db/schema.sql` and seeds the demo users.
3. Restart. Users and logins now live in Postgres (`server/src/db/users.ts`).

Agencies, wallet ledger, bookings, price settings and requests are still in memory (`server/src/store.ts`). Their tables already exist in `schema.sql`; move each collection over when you have data to store. `users.agency_id` has no foreign key yet for that reason.

## Connect the real data API

Mock search lives in `server/src/lib/flights.ts` and `server/src/lib/hotels.ts` (data in `server/src/data/`). Replace `buildOffers` / `searchHotels` with provider calls that return the same shapes; pricing, booking and UI stay the same.

## Front end notes

- Language and currency (USD/IQD, demo rate in `client/src/lib/i18n.tsx`) switch from the navbar. Copy is inline as `tr('عربي', 'English')`; move to JSON if you add a third language.
- Logo: `client/src/components/Logo.tsx` (also `public/logo.svg`, `logo-white.svg`). White over the home hero, color once the navbar turns white on scroll.
- Hero slideshow: SVG scenes in `components/Scenes.tsx` (Istanbul, Paris, Dubai, Giza). For photos, render an `<img>` per slide in `HeroSlides.tsx`.
- Hotel images are generated placeholders (`HotelArt`); fill `images` in `server/src/data/hotels.ts` for real photos.
- Pages are code-split; home ships about 72 KB gzipped JS. No UI framework, one font family.
- Payments are mocked; wire ZainCash, Qi Card, FastPay or a card gateway in `server/src/routes/bookings.ts`.
- Legal pages and About text are placeholders.
