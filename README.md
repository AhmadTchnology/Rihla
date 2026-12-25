# رحلة (Rihla)

Flight and hotel booking template for Iraqi travelers. Arabic (RTL) and English, TypeScript, React, Node.js. Flights come from Fly4all, everything is stored in PostgreSQL, bookings are emailed to the admin for manual ticketing.

## Run it

```bash
docker compose -f docker-compose.dev.yml up -d   # local PostgreSQL
cp server/.env.example server/.env               # set DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm install
npm run dev                                      # API on :4697, site on http://localhost:5173
```

Production: see [DEPLOY.md](DEPLOY.md) (Netlify site + API and PostgreSQL on Coolify). Tests: `TEST_DATABASE_URL=postgres://... npm test`.

There are no demo accounts and no mock data. The first admin is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` on first start.

## Roles

- **Visitor**: search, book as a guest or with an account, track a booking with reference + email.
- **Agency**: "Register your company" creates a pending agency. After the admin approves it, the agency gets a dashboard, a shared team wallet, agency rates, group booking from a name list, and team accounts. Wallet top-ups are requests that the admin confirms once the money arrived.
- **Admin**: sets the flight price raise and the USD/IQD rate, manages agencies (status, discount, wallet), confirms top-ups, sees bookings with the Fly4all fare, raise and margin, marks bookings ticketed, manages which routes are refreshed, and sees service requests.

Customer price = Fly4all fare x (1 + admin raise) x (1 - agency discount), per traveler, rounded to cents, times the number of paying travelers (adults and children). The server computes it (`server/src/lib/fly4allPricing.ts`); the client only displays it, and a booking is refused with `PRICE_CHANGED` if the price moved since the customer saw it.

## Fly4all fares and bookings

`server/src/scrapers/fly4all` fetches one-adult economy fares from Fly4all's public search service and stores them in PostgreSQL (`fly4all_offers`). `server/src/lib/fly4allSearch.ts` serves them cache-first, refreshes them in the background (`FLY4ALL_SCHEDULE`) and on demand (`FLY4ALL_LIVE`), and re-checks a fare before it can be booked. Bookings are stored in `fly4all_bookings` with an offer snapshot and are emailed to the admin for manual ticketing (`server/src/lib/mailer.ts`: SMTP or the n8n workflow in `/n8n`). Hotels have no data source yet and show "coming soon".

## Front end notes

- Language and currency (USD/IQD, rate set by the admin in Pricing) switch from the navbar. Copy is inline as `tr('عربي', 'English')`; move to JSON if you add a third language.
- Logo: `client/src/components/Logo.tsx` (also `public/logo.svg`, `logo-white.svg`). White over the home hero, color once the navbar turns white on scroll.
- Hero slideshow: SVG scenes in `components/Scenes.tsx` (Istanbul, Paris, Dubai, Giza). For photos, render an `<img>` per slide in `HeroSlides.tsx`.
- Pages are code-split; home ships about 72 KB gzipped JS. No UI framework, one font family.
- No online payment is taken: the customer picks a preferred method and the team arranges payment after the booking (agencies pay from their wallet). To add a gateway, charge in `createBooking` (`server/src/lib/fly4allBookingService.ts`) before the insert.
- Legal pages and About text are placeholders: replace them with your real terms, privacy policy and company details before launch.
