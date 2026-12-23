-- Fly4all scraper schema. Applied idempotently by the migrate runner
-- (src/db/migrate.ts) at server startup and via `npm run db:migrate`.
-- Only raw Fly4all prices are stored here; the admin raise percentage is
-- applied at read time (see src/routes/fly4all.ts) and never persisted.

CREATE TABLE IF NOT EXISTS fly4all_offers (
  id              text PRIMARY KEY,              -- stable id from extract.ts
  from_iata       text NOT NULL,
  to_iata         text NOT NULL,
  depart_date     text NOT NULL,                 -- YYYY-MM-DD
  airline         text,
  airline_logo    text,
  flight_numbers  text[] NOT NULL DEFAULT '{}',
  depart_at       text,
  arrive_at       text,
  duration_minutes integer,
  stops           integer,
  base_price      numeric(12,2) NOT NULL,        -- raw Fly4all price, USD
  currency        text NOT NULL DEFAULT 'USD',
  deep_link       text NOT NULL,
  fetched_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz                    -- booking deadline (fetched_at + max age)
);

CREATE INDEX IF NOT EXISTS fly4all_offers_route_idx  ON fly4all_offers (from_iata, to_iata, depart_date);
CREATE INDEX IF NOT EXISTS fly4all_offers_fetched_idx ON fly4all_offers (fetched_at);
CREATE INDEX IF NOT EXISTS fly4all_offers_price_idx  ON fly4all_offers (from_iata, to_iata, depart_date, base_price);

CREATE TABLE IF NOT EXISTS fly4all_search_runs (
  id           bigserial PRIMARY KEY,
  route        text NOT NULL,                    -- 'BGW-IST'
  depart_date  text,
  status       text NOT NULL CHECK (status IN ('ok', 'error')),
  offers_count integer NOT NULL DEFAULT 0,
  error        text,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);

CREATE TABLE IF NOT EXISTS fly4all_watch_routes (
  from_iata   text NOT NULL,
  to_iata     text NOT NULL,
  days_ahead  integer[] NOT NULL DEFAULT '{14,30}',
  active      boolean NOT NULL DEFAULT true,
  PRIMARY KEY (from_iata, to_iata)
);

-- Fly4all flight bookings. Separate from the legacy `bookings` table in
-- schema.sql (unused by code) to avoid clashing shapes and destructive ALTERs.
CREATE TABLE IF NOT EXISTS fly4all_bookings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference           text NOT NULL UNIQUE,      -- RHL-XXXXXX
  offer_id            text NOT NULL REFERENCES fly4all_offers(id),
  offer_snapshot      jsonb NOT NULL,            -- full offer at booking time
  base_price          numeric(12,2) NOT NULL,    -- raw Fly4all price at booking
  markup_percent      numeric(5,2) NOT NULL,     -- admin raise % applied at booking
  final_price         numeric(12,2) NOT NULL,    -- what the customer is charged
  currency            text NOT NULL DEFAULT 'USD',
  passengers          jsonb NOT NULL,
  contact_name        text NOT NULL DEFAULT '',
  contact_email       text NOT NULL,
  contact_phone       text NOT NULL,
  status              text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'ticketed', 'cancelled')),
  admin_email_sent_at timestamptz,
  payment             text NOT NULL DEFAULT 'office',
  agency_id           uuid,
  user_id             uuid,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fly4all_bookings_status_idx ON fly4all_bookings (status, created_at);
CREATE INDEX IF NOT EXISTS fly4all_bookings_email_idx  ON fly4all_bookings (contact_email);
