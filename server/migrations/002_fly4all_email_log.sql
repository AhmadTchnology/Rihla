-- Audit log for booking notification emails (best-effort; never blocks booking).
CREATE TABLE IF NOT EXISTS fly4all_email_log (
  id         bigserial PRIMARY KEY,
  booking_id uuid REFERENCES fly4all_bookings(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('admin', 'customer')),
  to_email   text,
  ok         boolean NOT NULL DEFAULT false,
  error      text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fly4all_email_log_booking_idx ON fly4all_email_log (booking_id, created_at);
