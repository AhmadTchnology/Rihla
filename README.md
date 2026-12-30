# رحلة (Rihla)

Flight and hotel booking template for Iraqi travelers. Arabic (RTL) and English, TypeScript, React, Node.js. Flights are searched and booked through the Shati and SafarAra APIs, everything is stored in PostgreSQL, and every booking is emailed to the admin.

## Run it

```bash
docker compose -f docker-compose.dev.yml up -d   # local PostgreSQL
cp server/.env.example server/.env               # set DATABASE_URL_API, SHATI_API_KEY and/or SAFARARA_API_KEY, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm install
npm run dev                                      # API on :4697, site on http://localhost:5173
```

Production: see [DEPLOY.md](DEPLOY.md) (Netlify site + API and PostgreSQL on Coolify). Tests: `TEST_DATABASE_URL=postgres://... npm test`.

There are no demo accounts and no mock data. The first admin is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` on first start.

## Roles

- **Visitor**: search, book as a guest or with an account, track a booking with reference + email.
- **Agency**: "Register your company" creates a pending agency. After the admin approves it, the agency gets a dashboard, a shared team wallet, agency rates, group booking from a name list, and team accounts. Wallet top-ups are requests that the admin confirms once the money arrived.
- **Admin**: sets the flight price raise and the USD/IQD rate, manages agencies (status, discount, wallet), confirms top-ups, sees bookings with the Shati fare, raise, margin, order IDs, PNR and e-tickets, sees the Shati wallet balance, and sees service requests.

Customer price = supplier total converted to USD x (1 + admin raise) x (1 - agency discount), rounded to cents per flight (`server/src/lib/pricing.ts`). A booking is refused with `PRICE_CHANGED` if the price moved since the customer saw it.

## Flights and bookings

- Providers live in `server/src/lib/providers/` (`shati.ts`, `safarara.ts`). Search runs with the exact passengers; offers are cached in PostgreSQL and expire after 14 minutes.
- Booking prepares every flight, then commits (`server/src/lib/bookingService.ts`). Committing spends the provider wallet, so unpaid public bookings need `BOOK_WITHOUT_PAYMENT=true`.
- A background job collects PNR and e-ticket numbers and alerts the admin if a provider drops an order.
- Hotels have no data source yet and show "coming soon".

## Airports

`server/src/data/worldAirports.json` holds every airport with scheduled service (OurAirports, public domain). Neither flight API publishes its own list, so a listed airport may have no fares. Regenerate with `server/scripts/build-airports.py`; Arabic names are in `server/src/data/airports.ts`.

## Front end notes

- Language and currency (USD/IQD, rate set by the admin in Pricing) switch from the navbar. Copy is inline as `tr('عربي', 'English')`; move to JSON if you add a third language.
- Logo: `client/src/components/Logo.tsx` (also `public/logo.svg`, `logo-white.svg`). White over the home hero, color once the navbar turns white on scroll.
- Hero slideshow: SVG scenes in `components/Scenes.tsx` (Istanbul, Paris, Dubai, Giza). For photos, render an `<img>` per slide in `HeroSlides.tsx`.
- Pages are code-split; home ships about 72 KB gzipped JS. No UI framework, one font family.
- No online payment is taken: the customer picks a preferred method and the team arranges payment after the booking (agencies pay from their wallet). To add a gateway, charge in `createBooking` (`server/src/lib/bookingService.ts`) before the insert.
- Legal pages and About text are placeholders: replace them with your real terms, privacy policy and company details before launch.
