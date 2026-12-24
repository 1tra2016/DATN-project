BEGIN;
CREATE SCHEMA IF NOT EXISTS legacy_checkout;
ALTER TABLE checkout_reservations ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE checkout_reservations ADD COLUMN IF NOT EXISTS release_at timestamptz;
UPDATE checkout_reservations SET expires_at=created_at+interval '15 minutes',release_at=created_at+interval '17 minutes' WHERE expires_at IS NULL;
ALTER TABLE checkout_reservations ALTER COLUMN expires_at SET NOT NULL, ALTER COLUMN release_at SET NOT NULL;
ALTER TABLE checkout_reservations DROP COLUMN IF EXISTS method;
ALTER TABLE checkout_results ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE checkout_results ADD COLUMN IF NOT EXISTS processed_at timestamptz DEFAULT now();
DO $$
BEGIN
 IF to_regclass('public.processed_events') IS NOT NULL THEN
   IF EXISTS(SELECT FROM processed_events) THEN ALTER TABLE processed_events SET SCHEMA legacy_checkout;
   ELSE DROP TABLE processed_events; END IF;
 END IF;
 IF to_regclass('public.checkout_transfers') IS NOT NULL THEN
   IF EXISTS(SELECT FROM checkout_transfers) THEN ALTER TABLE checkout_transfers SET SCHEMA legacy_checkout;
   ELSE DROP TABLE checkout_transfers; END IF;
 END IF;
END $$;
COMMIT;
