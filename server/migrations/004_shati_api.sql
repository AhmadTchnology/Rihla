-- Shati API provider: store the order UUID(s) returned by Pre-Reserve.
-- Applied idempotently to both the scraper and rihla-api databases.

ALTER TABLE fly4all_bookings ADD COLUMN IF NOT EXISTS shati_order_ids text[] NOT NULL DEFAULT '{}';
