BEGIN;
ALTER TABLE payment_attempts
  ADD COLUMN IF NOT EXISTS previous_id uuid REFERENCES payment_transactions(id),
  ADD COLUMN IF NOT EXISTS next_method text,
  ADD COLUMN IF NOT EXISTS target text,
  ADD COLUMN IF NOT EXISTS retry_at timestamptz DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS one_transfer_attempt ON payment_attempts(previous_id);
ALTER TABLE payment_transactions
  ADD COLUMN IF NOT EXISTS replaces_id uuid REFERENCES payment_transactions(id),
  ADD COLUMN IF NOT EXISTS checkout_target text,
  ADD COLUMN IF NOT EXISTS checkout_table_code varchar(10);
CREATE UNIQUE INDEX IF NOT EXISTS one_replacement ON payment_transactions(replaces_id);
COMMIT;
