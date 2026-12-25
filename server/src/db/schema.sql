-- Rihla base schema (idempotent). Applied at startup by src/db/migrate.ts, followed by migrations/*.sql.
-- Agencies, wallet, service requests and users live here. Fly4all offers and bookings
-- are in migrations/001-003. The legacy `bookings` table below is no longer used.


CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  phone         text,
  role          text NOT NULL CHECK (role IN ('admin', 'agency', 'visitor')),
  -- Add REFERENCES agencies(id) once agencies are stored in Postgres.
  agency_id     uuid,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agencies (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL,
  license_no     text NOT NULL,
  city           text NOT NULL,
  phone          text NOT NULL,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended')),
  discount_pct   numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 50),
  wallet_balance numeric(12,2) NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id  uuid NOT NULL REFERENCES agencies(id),
  type       text NOT NULL CHECK (type IN ('topup', 'booking', 'refund', 'adjustment')),
  amount     numeric(12,2) NOT NULL,
  note       text NOT NULL DEFAULT '',
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookings (
  ref          text PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('flight', 'hotel')),
  user_id      uuid REFERENCES users(id),
  agency_id    uuid REFERENCES agencies(id),
  status       text NOT NULL CHECK (status IN ('confirmed', 'pending', 'cancelled')),
  total        numeric(12,2) NOT NULL,
  public_total numeric(12,2) NOT NULL,
  summary      jsonb NOT NULL,
  passengers   jsonb NOT NULL,
  contact      jsonb NOT NULL,
  payment      text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS price_settings (
  id                 boolean PRIMARY KEY DEFAULT true CHECK (id),
  flights_adjust_pct numeric(5,2) NOT NULL DEFAULT 0,
  hotels_adjust_pct  numeric(5,2) NOT NULL DEFAULT 0,
  updated_at         timestamptz NOT NULL DEFAULT now()
);
INSERT INTO price_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS service_requests (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service    text NOT NULL,
  name       text NOT NULL,
  phone      text NOT NULL,
  details    text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bookings_user_idx ON bookings(user_id);
CREATE INDEX IF NOT EXISTS bookings_agency_idx ON bookings(agency_id);
CREATE INDEX IF NOT EXISTS wallet_agency_idx ON wallet_transactions(agency_id);
