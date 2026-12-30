-- 005: Shati is the only flight provider. Table names keep their historical fly4all_ prefix so existing
-- bookings, wallets and history are untouched.

ALTER TABLE fly4all_offers
  ADD COLUMN IF NOT EXISTS pax_adults   integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS pax_children integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pax_infants  integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_price  numeric(12,2),          -- wholesale total for the whole passenger mix
  ADD COLUMN IF NOT EXISTS details      jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS listed       boolean NOT NULL DEFAULT true; -- part of the latest search result

-- Cached offers without a passenger mix or total cannot be booked any more. Bookings keep their own snapshot.
DELETE FROM fly4all_offers WHERE total_price IS NULL;

ALTER TABLE fly4all_search_runs ADD COLUMN IF NOT EXISTS pax text NOT NULL DEFAULT '1-0-0';

ALTER TABLE fly4all_bookings ADD COLUMN IF NOT EXISTS provider_info jsonb NOT NULL DEFAULT '{}';
