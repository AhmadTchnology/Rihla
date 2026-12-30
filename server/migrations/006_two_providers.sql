-- 006: Shati and SafarAra side by side.
ALTER TABLE fly4all_offers
  ADD COLUMN IF NOT EXISTS provider          text NOT NULL DEFAULT 'shati',
  ADD COLUMN IF NOT EXISTS provider_amount   text NOT NULL DEFAULT '',   -- exactly what the provider quoted
  ADD COLUMN IF NOT EXISTS provider_currency text NOT NULL DEFAULT 'USD';
DELETE FROM fly4all_offers WHERE provider_amount = '';

-- Units of each provider currency per 1 USD. OMR is pegged; set others (for example IRR) in Admin > Pricing.
ALTER TABLE price_settings ADD COLUMN IF NOT EXISTS fx_rates jsonb NOT NULL DEFAULT '{"OMR": 0.3845}';
