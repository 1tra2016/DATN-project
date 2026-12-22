ALTER TYPE payment_transactions_status_enum ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TYPE payment_transactions_status_enum ADD VALUE IF NOT EXISTS 'CANCELLED';
ALTER TYPE payment_transactions_status_enum ADD VALUE IF NOT EXISTS 'SUPERSEDED';
ALTER TYPE payment_transactions_status_enum ADD VALUE IF NOT EXISTS 'SUCCEEDED_LATE';

BEGIN;
ALTER TABLE payment_transactions ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
CREATE TABLE IF NOT EXISTS payment_exceptions (
  payment_id uuid PRIMARY KEY REFERENCES payment_transactions(id),
  exception_type text NOT NULL,
  previous_status text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount>0),
  status text NOT NULL DEFAULT 'REQUIRES_REVIEW' CHECK(status IN ('REQUIRES_REVIEW','RESOLVED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  released_at timestamptz,
  resolution text
);
ALTER TABLE payment_outbox_events DROP CONSTRAINT IF EXISTS payment_outbox_events_aggregate_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS payment_outbox_result ON payment_outbox_events(aggregate_id)
  WHERE event_type <> 'payment.payment.requires_review';
CREATE UNIQUE INDEX IF NOT EXISTS payment_outbox_review ON payment_outbox_events(aggregate_id)
  WHERE event_type = 'payment.payment.requires_review';
CREATE UNIQUE INDEX IF NOT EXISTS payment_confirmed_reference ON payment_transactions(provider,gateway_transaction_no)
  WHERE status='SUCCESS' OR confirmed_at IS NOT NULL;
COMMIT;
