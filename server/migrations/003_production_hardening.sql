-- 003: production hardening.
-- * bookings no longer FK to offers (offers are replaced on every scrape; the booking keeps a snapshot)
-- * passenger counts, wallet payment bookkeeping, idempotency, email retry state
-- * wallet top-up requests (an agency can no longer credit its own wallet)
-- * IQD rate editable by the admin, scrape completeness tracking, offer "via" airports

ALTER TABLE fly4all_bookings DROP CONSTRAINT IF EXISTS fly4all_bookings_offer_id_fkey;

ALTER TABLE fly4all_bookings
  ADD COLUMN IF NOT EXISTS return_offer_id        text,
  ADD COLUMN IF NOT EXISTS public_price           numeric(12,2),
  ADD COLUMN IF NOT EXISTS pax_adults             integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS pax_children           integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pax_infants            integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS idempotency_key        text,
  ADD COLUMN IF NOT EXISTS email_attempts         integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_email_error       text,
  ADD COLUMN IF NOT EXISTS customer_email_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS wallet_charged         numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS wallet_refunded        boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ticketed_at            timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at           timestamptz,
  ADD COLUMN IF NOT EXISTS admin_notes            text NOT NULL DEFAULT '';

UPDATE fly4all_bookings SET contact_email = lower(contact_email) WHERE contact_email <> lower(contact_email);
UPDATE fly4all_bookings SET public_price = final_price WHERE public_price IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS fly4all_bookings_idem_idx   ON fly4all_bookings (idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX        IF NOT EXISTS fly4all_bookings_user_idx   ON fly4all_bookings (user_id);
CREATE INDEX        IF NOT EXISTS fly4all_bookings_agency_idx ON fly4all_bookings (agency_id);
CREATE INDEX        IF NOT EXISTS fly4all_bookings_unsent_idx ON fly4all_bookings (created_at) WHERE admin_email_sent_at IS NULL;

ALTER TABLE fly4all_offers      ADD COLUMN IF NOT EXISTS via text[] NOT NULL DEFAULT '{}';
ALTER TABLE fly4all_search_runs ADD COLUMN IF NOT EXISTS total_flights integer;
ALTER TABLE fly4all_search_runs ADD COLUMN IF NOT EXISTS complete boolean;
CREATE INDEX IF NOT EXISTS fly4all_runs_started_idx ON fly4all_search_runs (started_at);

ALTER TABLE price_settings ADD COLUMN IF NOT EXISTS usd_to_iqd numeric(10,2) NOT NULL DEFAULT 1310;

CREATE TABLE IF NOT EXISTS wallet_topup_requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id   uuid NOT NULL REFERENCES agencies(id),
  amount      numeric(12,2) NOT NULL CHECK (amount > 0),
  method      text NOT NULL,
  reference   text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by text
);
CREATE INDEX IF NOT EXISTS wallet_topup_status_idx ON wallet_topup_requests (status, created_at);

-- Agencies used to live in memory, so some agency users may point at agencies that no longer exist.
UPDATE users SET role = 'visitor', agency_id = NULL
 WHERE agency_id IS NOT NULL AND agency_id NOT IN (SELECT id FROM agencies);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_agency_fk') THEN
    ALTER TABLE users ADD CONSTRAINT users_agency_fk FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'new';
